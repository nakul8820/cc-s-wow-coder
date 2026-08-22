/**
 * Multi-signal complexity scoring for the LLM router.
 *
 * Produces a 0–1 float from independent weak signals that are combined with
 * configurable weights. No LLM call is made; all signals derive from the
 * request object that is already assembled before the model is called.
 *
 * @module dsh-llm-router/scorer
 */

import type { GenerateOptions, Message } from '@deepseek-ai/dsh-llm'

/** Signals extracted from a single request. */
export interface RequestSignals {
  /** Approximate token count of all messages (chars / 4). */
  estimatedTokens: number
  /** Number of distinct files mentioned in message content. */
  fileCount: number
  /** Number of code fences across all messages. */
  codeBlockCount: number
  /** Whether any hard-complexity keyword appears in the last user message. */
  hardKeywordMatch: boolean
  /** Whether any simple-operation keyword appears and no hard keyword does. */
  simpleKeywordMatch: boolean
  /** Whether an error stack trace appears in any message. */
  hasStackTrace: boolean
  /** Whether test-failure output appears in any message. */
  hasTestFailure: boolean
  /** Number of tool-call messages in history (proxy for steps taken so far). */
  toolCallCount: number
}

/** Configurable keyword sets exposed through the plugin config. */
export interface ScorerConfig {
  keywordsHard: readonly string[]
  keywordsSimple: readonly string[]
  /** 0–1 threshold; requests with a score at or above this route to the power model. */
  complexityThreshold: number
}

/** Defaults match common coding-agent workloads. */
export const DEFAULT_KEYWORDS_HARD: readonly string[] = [
  'plan', 'planning', 'architect', 'architecture', 'design', 'debug', 'diagnose',
  'why', 'explain', 'investigate', 'refactor', 'build', 'create', 'implement',
  'performance', 'security', 'vulnerability', 'concurrency', 'race condition',
  'memory leak', 'optimize', 'deep dive', 'multi-step', 'step 1',
]

export const DEFAULT_KEYWORDS_SIMPLE: readonly string[] = [
  'rename', 'format', 'add comment', 'fix typo', 'add import',
  'update version', 'change the name', 'what is', 'list all',
]

/** Extract the text content of a message as a plain string. */
function messageText(message: Message): string {
  if (typeof message.content === 'string') return message.content
  return message.content
    .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
    .map(b => b.text)
    .join(' ')
}

/**
 * Extract complexity signals from a request without making any additional
 * API call.
 * @param options - the fully assembled generate options for the upcoming call.
 * @param config - optional scorer config overrides.
 * @returns signals derived from the message history and request metadata.
 */
export function extractSignals(
  options: GenerateOptions,
  config?: { keywordsHard?: readonly string[]; keywordsSimple?: readonly string[] },
): RequestSignals {
  const { messages } = options
  let estimatedTokens = 0
  let fileCount = 0
  let codeBlockCount = 0
  let toolCallCount = 0
  let hasStackTrace = false
  let hasTestFailure = false

  const hardKeywords = config?.keywordsHard ?? DEFAULT_KEYWORDS_HARD
  const simpleKeywords = config?.keywordsSimple ?? DEFAULT_KEYWORDS_SIMPLE

  // Approximate file references: patterns like `src/foo.ts` or `path/to/file`.
  const filePattern = /\b[\w./\\-]+\.\w{1,6}\b/g

  for (const message of messages) {
    const text = messageText(message)
    estimatedTokens += Math.ceil(text.length / 4)
    codeBlockCount += (text.match(/```/g)?.length ?? 0) / 2
    fileCount += new Set(text.match(filePattern) ?? []).size
    if (!hasStackTrace) hasStackTrace = /at \w+.*\(.*:\d+:\d+\)/.test(text)
    if (!hasTestFailure) hasTestFailure = /\bfailed\b.*\btest\b|\btest\b.*\bfailed\b|\bFAIL\b/i.test(text)
    if (message.role === 'assistant') {
      // Count tool calls as steps already taken.
      const toolCalls = message.content instanceof Array
        ? message.content.filter(b => b.type === 'tool-call').length
        : 0
      toolCallCount += toolCalls
    }
  }

  // Examine only the last user message for keyword matching to avoid false
  // positives from earlier exchanges.
  const lastUser = [...messages].reverse().find(m => m.role === 'user')
  const lastUserText = lastUser !== undefined ? messageText(lastUser).toLowerCase() : ''

  const hardKeywordMatch = hardKeywords.some(kw => lastUserText.includes(kw.toLowerCase()))
  const simpleKeywordMatch = !hardKeywordMatch
    && simpleKeywords.some(kw => lastUserText.includes(kw.toLowerCase()))

  return {
    estimatedTokens,
    fileCount: Math.min(fileCount, 20), // cap to avoid weight explosion
    codeBlockCount: Math.min(Math.floor(codeBlockCount), 10),
    hardKeywordMatch,
    simpleKeywordMatch,
    hasStackTrace,
    hasTestFailure,
    toolCallCount: Math.min(toolCallCount, 10),
  }
}

/**
 * Compute a 0–1 complexity score from extracted signals.
 *
 * Weights are deliberately asymmetric: hard positive signals (stack traces,
 * test failures, hard keywords) contribute more than soft ones (token count,
 * file count) to avoid routing long-but-simple tasks to the power model.
 *
 * @param signals - from {@link extractSignals}.
 * @returns a score in [0, 1]; the caller compares against a threshold.
 */
export function scoreComplexity(signals: RequestSignals): number {
  let score = 0

  // Hard positive signals (any of these easily trigger the power tier threshold of 0.3-0.5)
  if (signals.hardKeywordMatch) score += 0.50
  if (signals.hasStackTrace) score += 0.40
  if (signals.hasTestFailure) score += 0.30

  // Soft positive signals
  if (signals.estimatedTokens > 1_000) score += 0.10
  if (signals.estimatedTokens > 3_000) score += 0.10
  if (signals.fileCount > 4) score += 0.10
  if (signals.codeBlockCount > 3) score += 0.10
  if (signals.toolCallCount > 3) score += 0.10 // already in a long task

  // Simple-operation discount: reduce score when signals indicate a trivial op
  if (signals.simpleKeywordMatch) score -= 0.30

  return Math.max(0, Math.min(1, score))
}
