/**
 * Smart LLM model router for the DeepSeek Harness.
 *
 * Intercepts every `llm/stream` call and routes it to either a fast (cheap)
 * model or a power model based on four independent robustness layers:
 *
 *   Layer 1 — Multi-signal pre-request complexity scoring (zero cost).
 *   Layer 2 — Session feedback escalation: tool failures, user corrections
 *              (zero cost, derived from harness event stream).
 *   Layer 3 — Agent self-routing via the `escalate_model` tool (cheap: one
 *              fast-model call makes the decision).
 *   Layer 4 — Token budget guard: hard ceiling per session that forces
 *              fast-only mode once the configured USD limit is reached.
 *
 * The router rewrites `options.model` in the waterfall before calling `next()`,
 * so the rest of the harness is unaware of the routing decision.
 *
 * Configuration example (cordis.yml):
 *
 * ```yaml
 * - id: llm-router
 *   name: '@deepseek-ai/dsh-llm-router'
 *   config:
 *     provider: openai-official
 *     fastModel: gpt-4o-mini
 *     powerModel: gpt-4o
 *     complexityThreshold: 0.6
 *     sessionBudgetUsd: 0.50
 * ```
 *
 * @module @deepseek-ai/dsh-llm-router
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { extractSignals, scoreComplexity, DEFAULT_KEYWORDS_HARD, DEFAULT_KEYWORDS_SIMPLE } from './scorer.ts'
import {
  RouterStateStore,
  recordToolFailure,
  recordToolSuccess,
  recordUserCorrection,
  recordSelfEscalation,
  recordPowerModelCost,
  isUserCorrection,
} from './state.ts'
import type { CostTierConfig } from './state.ts'

export { extractSignals, scoreComplexity } from './scorer.ts'
export type { RequestSignals, ScorerConfig } from './scorer.ts'
export { RouterStateStore } from './state.ts'
export type { RouterSessionState, EscalationLevel } from './state.ts'

export const name = 'llm-router'
export const inject = ['llm'] as const

/** Plugin configuration. */
export interface Config {
  /**
   * Default provider route to use when fastProvider or powerProvider are omitted.
   */
  provider?: string
  /** Provider for the fast/coder model (defaults to provider). */
  fastProvider?: string
  /** Provider for the power/reasoning model (defaults to provider). */
  powerProvider?: string
  /** Model id for routine requests (cheap, fast). */
  fastModel: string
  /** Model id for complex requests (expensive, high-quality). */
  powerModel: string
  /**
   * 0–1 complexity threshold. Requests at or above route to the power model.
   * Default: 0.6.
   */
  complexityThreshold?: number
  /**
   * Approximate USD budget for power-model calls per session. Once reached the
   * session is locked to the fast model for the rest of the conversation.
   * Default: 0.50.
   */
  sessionBudgetUsd?: number
  /**
   * Cost per 1 000 input tokens for the fast model (budget tracking).
   * Default: 0.00015 (~gpt-4o-mini).
   */
  fastModelCostPer1kTokens?: number
  /**
   * Cost per 1 000 input tokens for the power model (budget tracking).
   * Default: 0.0025 (~gpt-4o).
   */
  powerModelCostPer1kTokens?: number
  /** Hard keywords that push complexity toward the power model. */
  keywordsHard?: string[]
  /** Keywords that discount complexity toward the fast model. */
  keywordsSimple?: string[]
}

export const Config: z<Config> = z.object({
  provider: z.string(),
  fastProvider: z.string(),
  powerProvider: z.string(),
  fastModel: z.string().required(),
  powerModel: z.string().required(),
  complexityThreshold: z.number().min(0).max(1).default(0.6),
  sessionBudgetUsd: z.number().min(0).default(0.50),
  fastModelCostPer1kTokens: z.number().min(0).default(0.00015),
  powerModelCostPer1kTokens: z.number().min(0).default(0.0025),
  keywordsHard: z.array(z.string()).default([...DEFAULT_KEYWORDS_HARD]),
  keywordsSimple: z.array(z.string()).default([...DEFAULT_KEYWORDS_SIMPLE]),
})

/** Fallback session id when no session is attached to the request. */
const GLOBAL_SESSION = '__global__'

/** Extract a stable session key from a generate-options object. */
function sessionIdOf(options: GenerateOptions): string {
  return options.sessionId !== undefined ? String(options.sessionId) : GLOBAL_SESSION
}

interface ResolvedConfig {
  provider?: string | undefined
  fastProvider: string
  powerProvider: string
  fastModel: string
  powerModel: string
  complexityThreshold: number
  sessionBudgetUsd: number
  fastModelCostPer1kTokens: number
  powerModelCostPer1kTokens: number
  keywordsHard: string[]
  keywordsSimple: string[]
}

/**
 * Apply all four routing layers and return the chosen model tier.
 * @param options - assembled generate options.
 * @param resolved - validated config.
 * @param store - per-session state store.
 * @returns `'fast'` or `'power'`.
 */
function chooseTier(
  options: GenerateOptions,
  resolved: ResolvedConfig,
  store: RouterStateStore,
): 'fast' | 'power' {
  const state = store.get(sessionIdOf(options))

  // Layer 4 — budget guard.
  if (state.budgetLocked) return 'fast'

  // Layer 2 — feedback escalation.
  if (state.escalationLevel >= 1) return 'power'

  // Layer 1 — multi-signal score.
  const score = scoreComplexity(extractSignals(options, resolved))
  return score >= resolved.complexityThreshold ? 'power' : 'fast'
}

/**
 * Record approximate power-model cost and update the budget lock if the
 * ceiling is reached. Returns the iterable unchanged.
 * @param options - request whose cost is being tracked.
 * @param tier - tier chosen for this request.
 * @param store - per-session state.
 * @param resolved - config with cost and budget values.
 * @param costConfig - cost tier values extracted from resolved.
 * @param logWarn - logger warn function.
 * @param downstream - the upstream iterable to pass through.
 * @returns `downstream` unchanged; tracking is a pure side-effect.
 */
function trackBudget(
  options: GenerateOptions,
  tier: 'fast' | 'power',
  store: RouterStateStore,
  resolved: ResolvedConfig,
  costConfig: CostTierConfig,
  logWarn: (msg: string) => void,
  downstream: AsyncIterable<StreamChunk>,
): AsyncIterable<StreamChunk> {
  if (tier !== 'power') return downstream
  const sessionId = sessionIdOf(options)
  const state = store.get(sessionId)
  const approxInputTokens = options.messages.reduce((sum, m) => {
    const text = typeof m.content === 'string' ? m.content : ''
    return sum + Math.ceil(text.length / 4)
  }, 0)
  recordPowerModelCost(state, approxInputTokens, costConfig)
  if (state.budgetLocked) {
    logWarn(
      `llm-router: session ${sessionId} hit budget ceiling ($${resolved.sessionBudgetUsd}); `
      + 'locking to fast model for the rest of this session.',
    )
  }
  return downstream
}

export function apply(ctx: Context, config: Config): void {
  const defaultProvider = config.provider ?? ''
  const resolved: ResolvedConfig = {
    provider: config.provider,
    fastProvider: config.fastProvider ?? defaultProvider,
    powerProvider: config.powerProvider ?? defaultProvider,
    fastModel: config.fastModel,
    powerModel: config.powerModel,
    complexityThreshold: config.complexityThreshold ?? 0.6,
    sessionBudgetUsd: config.sessionBudgetUsd ?? 0.50,
    fastModelCostPer1kTokens: config.fastModelCostPer1kTokens ?? 0.00015,
    powerModelCostPer1kTokens: config.powerModelCostPer1kTokens ?? 0.0025,
    keywordsHard: config.keywordsHard ?? [...DEFAULT_KEYWORDS_HARD],
    keywordsSimple: config.keywordsSimple ?? [...DEFAULT_KEYWORDS_SIMPLE],
  }

  const costConfig: CostTierConfig = {
    fastModelCostPer1kTokens: resolved.fastModelCostPer1kTokens,
    powerModelCostPer1kTokens: resolved.powerModelCostPer1kTokens,
    sessionBudgetUsd: resolved.sessionBudgetUsd,
  }

  const store = new RouterStateStore()

  // ── Layers 1 + 2 + 4: llm/stream waterfall ────────────────────────────────
  //
  // The waterfall requires a synchronous return of AsyncIterable<StreamChunk>.
  // next() takes no arguments. We spread options to avoid mutating the caller's
  // object, then pass the rerouted options through next() by re-assigning
  // the mutable model and provider fields before delegation.
  ctx.on('llm/stream', (options, next) => {
    const isTargetProvider =
      (resolved.provider !== undefined && options.provider === resolved.provider)
      || options.provider === resolved.fastProvider
      || options.provider === resolved.powerProvider

    if (!isTargetProvider) return next()

    const tier = chooseTier(options, resolved, store)
    const chosenModel = tier === 'power' ? resolved.powerModel : resolved.fastModel
    const chosenProvider = tier === 'power' ? resolved.powerProvider : resolved.fastProvider
    const sessionId = sessionIdOf(options)

    if (options.model !== chosenModel || options.provider !== chosenProvider) {
      ctx.logger.info(
        `llm-router: session ${sessionId} → ${tier} tier (${chosenProvider}:${chosenModel})`
        + ` [escalation=${store.get(sessionId).escalationLevel}]`,
      )
    }

    // The harness waterfall passes options as the same object reference to
    // the underlying adapter after this listener returns, so mutating it here
    // is the intended routing mechanism.
    if (chosenProvider) options.provider = chosenProvider
    options.model = chosenModel

    return trackBudget(options, tier, store, resolved, costConfig, ctx.logger.warn.bind(ctx.logger), next())
  })

  // ── Layer 2: tool outcome observation ────────────────────────────────────
  //
  // Subscribes to tools/post-execute with an untyped event name to avoid a
  // hard devDependency on dsh-tools. When the seam is absent nothing fires.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx.on('tools/post-execute' as any, (...args: unknown[]) => {
    const exec = args[1] as { agent?: { sessionId?: unknown } } | undefined
    const result = args[2] as { isError?: boolean } | undefined
    const sessionId = String(exec?.agent?.sessionId ?? GLOBAL_SESSION)
    const state = store.get(sessionId)
    if (result?.isError === true) {
      recordToolFailure(state)
      ctx.logger.info(
        `llm-router: tool failure in session ${sessionId}; `
        + `failStreak=${state.failStreak}, escalation=${state.escalationLevel}`,
      )
    } else {
      recordToolSuccess(state)
    }
  })

  // ── Layer 2: user-correction detection ───────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx.on('session/event' as any, (...args: unknown[]) => {
    const event = args[0] as { kind?: string; content?: unknown; sessionId?: unknown } | undefined
    if (event?.kind !== 'user/message') return
    const content = typeof event.content === 'string' ? event.content : ''
    if (!isUserCorrection(content)) return
    const sessionId = String(event.sessionId ?? GLOBAL_SESSION)
    const state = store.get(sessionId)
    recordUserCorrection(state)
    ctx.logger.info(
      `llm-router: user correction in session ${sessionId}; `
      + `count=${state.userCorrectionCount}, escalation=${state.escalationLevel}`,
    )
  })

  // ── Layer 3: escalate_model tool ─────────────────────────────────────────
  //
  // Registered opportunistically when the tools seam is mounted. Uses
  // ctx.get() to avoid a static inject that would fail deployments without
  // the tools seam. The disposer returned by register() is not tracked here
  // because the tool's lifetime is the plugin fiber; Cordis disposes all
  // registrations when the plugin disposes.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const toolsSeam = (ctx as any).get?.('tools')
  if (toolsSeam !== undefined && typeof toolsSeam.register === 'function') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ; (toolsSeam as any).register({
      name: 'escalate_model',
      description:
        'Request escalation to a more capable model for the next step. '
        + 'Call this when you determine the current problem is too complex for '
        + 'your current reasoning capability — e.g. a hard debugging problem, '
        + 'deep architecture question, or after failing the same task twice.',
      parameters: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            description: 'Brief explanation of why a more capable model is needed.',
          },
        },
        required: ['reason'],
      },
      output: {
        schema: {
          type: 'object',
          properties: { escalated: { type: 'boolean' } },
          required: ['escalated'],
        },
        render: (value: unknown) => {
          const v = value as { escalated: boolean }
          return `Model escalated: ${String(v.escalated)}. The next step will use the power model.`
        },
      },
      timeoutMs: 1_000,
      execute: (args: unknown, exec: { agent?: { sessionId?: unknown } }) => {
        const { reason } = args as { reason: string }
        const sessionId = String(exec.agent?.sessionId ?? GLOBAL_SESSION)
        const state = store.get(sessionId)
        recordSelfEscalation(state)
        ctx.logger.info(`llm-router: agent self-escalated in session ${sessionId}: "${reason}"`)
        return { escalated: true }
      },
    })
  }
}
