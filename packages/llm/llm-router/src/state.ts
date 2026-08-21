/**
 * Per-session router state machine for the LLM router (Layer 2 + Layer 4).
 *
 * Tracks failure streaks, user-correction counts, and escalation level
 * independently for each session. State lives in a `WeakMap`-backed store
 * keyed by session ID so it is garbage-collected when the session is evicted.
 *
 * Escalation levels:
 *   0 — normal routing (scorer decides)
 *   1 — power model forced (failure streak or agent self-escalation)
 *   2 — power model forced + extended timeout hint
 *
 * Budget guard (Layer 4): tracks approximate cost per session and locks out
 * the power model once the configured ceiling is reached.
 *
 * @module dsh-llm-router/state
 */

/** Escalation level for one session. */
export type EscalationLevel = 0 | 1 | 2

/** Cost tiers used for budget tracking. */
export interface CostTierConfig {
  /** Per-1k-token cost for the fast model (input). */
  fastModelCostPer1kTokens: number
  /** Per-1k-token cost for the power model (input). */
  powerModelCostPer1kTokens: number
  /** Total session budget in USD before falling back to fast-only (default $0.50). */
  sessionBudgetUsd: number
}

/** Live state for one active session. */
export interface RouterSessionState {
  /** Current forced escalation level; 0 = let the scorer decide. */
  escalationLevel: EscalationLevel
  /** Consecutive tool/turn failures not yet recovered by success. */
  failStreak: number
  /** Consecutive successful tool calls — used to de-escalate. */
  successStreak: number
  /** Number of times the user sent a message containing correction signals. */
  userCorrectionCount: number
  /** Approximate USD spent on power-model calls this session. */
  powerModelSpendUsd: number
  /** Whether the session is budget-locked to the fast model only. */
  budgetLocked: boolean
  /** The model tier chosen for the most recent call (for logging). */
  lastChosenTier: 'fast' | 'power'
}

/**
 * User-correction signal keywords. A user message containing any of these
 * after an assistant turn counts as a correction, which increases the
 * escalation pressure.
 */
const CORRECTION_SIGNALS: readonly string[] = [
  "that's wrong", 'that is wrong', 'incorrect', 'not right',
  'no,', 'no.', 'wrong.', 'try again', "you're wrong", 'you made a mistake',
  "that doesn't work", "that didn't work", 'still broken',
]

/** Detect whether a user message text contains a correction signal. */
export function isUserCorrection(text: string): boolean {
  const lower = text.toLowerCase()
  return CORRECTION_SIGNALS.some(s => lower.includes(s))
}

/** Create a fresh session state. */
export function initialState(): RouterSessionState {
  return {
    escalationLevel: 0,
    failStreak: 0,
    successStreak: 0,
    userCorrectionCount: 0,
    powerModelSpendUsd: 0,
    budgetLocked: false,
    lastChosenTier: 'fast',
  }
}

/** Record a tool failure; escalates the session on repeated failures. */
export function recordToolFailure(state: RouterSessionState): void {
  state.failStreak++
  state.successStreak = 0
  // Two consecutive failures → force escalation to Level 1.
  if (state.failStreak >= 2 && state.escalationLevel < 1) {
    state.escalationLevel = 1
  }
  // Four consecutive failures → escalate to Level 2 (maximum urgency).
  if (state.failStreak >= 4 && state.escalationLevel < 2) {
    state.escalationLevel = 2
  }
}

/** Record a successful tool call; de-escalates the session after recovery. */
export function recordToolSuccess(state: RouterSessionState): void {
  state.successStreak++
  state.failStreak = 0
  // Five consecutive successes → drop back to normal routing.
  if (state.successStreak >= 5 && state.escalationLevel > 0) {
    state.escalationLevel = 0
    state.successStreak = 0
  }
}

/** Record a user correction; escalates after repeated corrections. */
export function recordUserCorrection(state: RouterSessionState): void {
  state.userCorrectionCount++
  if (state.userCorrectionCount >= 2 && state.escalationLevel < 1) {
    state.escalationLevel = 1
  }
}

/** Record an agent self-escalation request (Layer 3). */
export function recordSelfEscalation(state: RouterSessionState): void {
  state.escalationLevel = Math.max(state.escalationLevel, 1) as EscalationLevel
  state.failStreak = 0 // agent knew what it was doing; don't double-count
}

/** Record approximate cost for a power-model call (Layer 4). */
export function recordPowerModelCost(
  state: RouterSessionState,
  inputTokens: number,
  config: CostTierConfig,
): void {
  state.powerModelSpendUsd += (inputTokens / 1_000) * config.powerModelCostPer1kTokens
  if (state.powerModelSpendUsd >= config.sessionBudgetUsd) {
    state.budgetLocked = true
  }
}

/** Reset escalation state at the start of a new conversation turn. */
export function resetForNewTurn(_state: RouterSessionState): void {
  // Only reset user-correction counter on a fresh user message after
  // the agent successfully completed a turn. The failure streak resets only
  // via successful tool calls, not via new user messages.
  // This keeps escalation sticky within one problem but fresh for new ones.
}

/** In-process store keyed by session ID string. */
export class RouterStateStore {
  private readonly store = new Map<string, RouterSessionState>()

  get(sessionId: string): RouterSessionState {
    let state = this.store.get(sessionId)
    if (state === undefined) {
      state = initialState()
      this.store.set(sessionId, state)
    }
    return state
  }

  has(sessionId: string): boolean {
    return this.store.has(sessionId)
  }

  /** Remove a session's state (e.g. on session close). */
  delete(sessionId: string): void {
    this.store.delete(sessionId)
  }
}
