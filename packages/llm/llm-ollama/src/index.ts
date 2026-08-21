/**
 * Ollama local model adapter for the DeepSeek Harness LLM seam.
 *
 * Wraps {@link DeepSeekAdapter} (which speaks the OpenAI-compatible SSE
 * protocol) against a locally running Ollama server. No API key is needed:
 * Ollama ignores the `Authorization` header, so the adapter injects the
 * placeholder string `"ollama"` to satisfy the provider contract without
 * reading any credential store.
 *
 * Ollama also exposes `GET /api/tags` to list installed models; this adapter
 * fetches that list dynamically so the UI always shows what is actually
 * pulled on the machine.
 *
 * Default provider route: `ollama-local`.
 * Default base URL: `http://localhost:11434/v1`.
 *
 * @module @deepseek-ai/dsh-llm-ollama
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveRetryPolicy, RetryPolicySchema } from '@deepseek-ai/dsh-llm'
import type { RetryPolicyConfig } from '@deepseek-ai/dsh-llm'
import { deepEqualJson, installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  DeepSeekAdapter,
} from '@deepseek-ai/dsh-llm-deepseek'
import type { DeepSeekCatalogModel, DeepSeekConnectionOptions } from '@deepseek-ai/dsh-llm-deepseek'

export { DeepSeekAdapter as OllamaAdapter } from '@deepseek-ai/dsh-llm-deepseek'
export type { DeepSeekCatalogModel as OllamaCatalogModel } from '@deepseek-ai/dsh-llm-deepseek'

export const name = 'llm-ollama'
export const inject = ['llm']

const NS = settingsNamespace('llm-ollama')

/** The single provider route this plugin owns. */
const PROVIDER = 'ollama-local'

/** Placeholder bearer token; Ollama validates no credential. */
const OLLAMA_PLACEHOLDER_KEY = 'ollama'

/** Published OpenAI-compat base for Ollama's local server. */
export const DEFAULT_BASE_URL = 'http://localhost:11434/v1'

/** Wire shape returned by Ollama's `GET /api/tags` endpoint. */
interface OllamaTagsResponse {
  models?: Array<{ name: string; details?: { parameter_size?: string } }>
}

/**
 * Fetch the list of pulled models from the Ollama REST API.
 * Returns an empty array when the server is unreachable or returns a bad body,
 * so the plugin mounts successfully even before `ollama serve` is running.
 * @param baseURL - root URL of the Ollama server, e.g. `http://localhost:11434`.
 * @returns discovered catalog models, or `[]` on any failure.
 */
async function fetchOllamaModels(baseURL: string): Promise<DeepSeekCatalogModel[]> {
  // Strip the OpenAI-compat `/v1` suffix to reach the native Ollama API.
  const apiBase = baseURL.endsWith('/v1') ? baseURL.slice(0, -3) : baseURL
  try {
    const response = await fetch(`${apiBase}/api/tags`, { signal: AbortSignal.timeout(3_000) })
    if (!response.ok) return []
    const body = await response.json() as OllamaTagsResponse
    return (body.models ?? []).map(m => ({
      id: m.name,
      name: m.name,
      // Ollama does not publish exact context windows; use the safe default.
      contextWindow: DEFAULT_CONTEXT_WINDOW,
    }))
  } catch {
    // Server offline or unreachable: return an empty catalog rather than
    // failing loudly, because the plugin is still useful once the server starts.
    return []
  }
}

/** Plugin configuration for the Ollama adapter. */
export interface Config {
  /** Ollama server base URL (OpenAI-compat path); defaults to `http://localhost:11434/v1`. */
  baseURL?: string
  /**
   * Advisory model list shown in the UI. When omitted, the adapter queries
   * Ollama's `/api/tags` endpoint at startup to discover pulled models.
   */
  models?: DeepSeekCatalogModel[]
  /** Default per-request output cap (default 256 000 tokens). */
  maxTokens?: number
  /** Maximum provider idle time per stream read (default five minutes). */
  streamIdleTimeoutMs?: number
  /** Provider-owned retry policy; defaults to normal mode with five retries. */
  retryPolicy?: RetryPolicyConfig
}

const catalogModel: z<DeepSeekCatalogModel> = z.object({
  id: z.string().required(),
  name: z.string(),
  contextWindow: z.number().step(1).min(1),
})

export const Config: z<Config> = z.object({
  baseURL: z.string().default(DEFAULT_BASE_URL),
  models: z.array(catalogModel),
  maxTokens: z.number().step(1).min(1).default(DEFAULT_MAX_TOKENS),
  streamIdleTimeoutMs: z
    .number()
    .min(Number.MIN_VALUE)
    .max(MAX_TIMER_DELAY_MS)
    .default(DEFAULT_STREAM_IDLE_TIMEOUT_MS),
  retryPolicy: RetryPolicySchema,
})

/** Resolve validated connection facts from raw config. */
function resolveConnection(config: Config, models: DeepSeekCatalogModel[]): DeepSeekConnectionOptions {
  return {
    // Ollama ignores the Authorization header; inject a placeholder to satisfy
    // the provider contract without touching the credential store.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    apiKeyEnv: OLLAMA_PLACEHOLDER_KEY as any,
    baseURL: config.baseURL ?? DEFAULT_BASE_URL,
    defaults: {},
    maxTokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
    defaultContextWindow: DEFAULT_CONTEXT_WINDOW,
    models,
    streamIdleTimeoutMs: config.streamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    maxRequestImageBytes: 0,
    retryPolicy: resolveRetryPolicy(config.retryPolicy, 'llm-ollama: retryPolicy'),
  }
}

export function apply(ctx: Context, config: Config): void {
  let current: () => Config = () => config
  let lastRaw: Config | undefined
  let lastConnection: DeepSeekConnectionOptions | undefined
  // Models may come from config or from a live Ollama query.
  let discoveredModels: DeepSeekCatalogModel[] = []

  const connection = (): DeepSeekConnectionOptions => {
    const raw = current()
    if (raw === lastRaw && lastConnection !== undefined) return lastConnection
    const models = raw.models ?? discoveredModels
    const next = resolveConnection(raw, models)
    lastRaw = raw
    lastConnection = next
    return next
  }

  // Discover models asynchronously; the adapter serves any model name the
  // caller requests even when the catalog is empty, so a successful start
  // never depends on this completing.
  void fetchOllamaModels(config.baseURL ?? DEFAULT_BASE_URL).then((found) => {
    if (found.length > 0 && current().models === undefined) {
      discoveredModels = found
      lastRaw = undefined // force recompute on next access
    }
  })

  // Ollama needs no credential: the placeholder key satisfies the adapter
  // contract and Ollama itself ignores whatever value the Bearer header carries.
  const resolveApiKey = (_conn: DeepSeekConnectionOptions): Promise<string> =>
    Promise.resolve(OLLAMA_PLACEHOLDER_KEY)

  const adapter = new DeepSeekAdapter({
    options: connection,
    resolveApiKey,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolveUserId: () => 'ollama-local' as any,
  })

  ctx.llm.registerConfigurableProviders([
    { provider: PROVIDER, displayName: 'Ollama (local)', settingsNs: NS, settingsPath: [] },
  ])

  const registration = ctx.llm.registerAdapter([PROVIDER], adapter)
  let registeredPolicy = connection().retryPolicy

  const ensureRegistrationFacts = (): void => {
    const policy = connection().retryPolicy
    if (deepEqualJson(policy, registeredPolicy)) return
    registration.replace([PROVIDER])
    registeredPolicy = policy
  }

  installSettingsSection(ctx, NS, Config, config, {
    setSource: (source) => { current = source },
    onChange: ensureRegistrationFacts,
  })
}
