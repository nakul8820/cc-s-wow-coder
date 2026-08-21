# Smart LLM Router and Ollama Local Adapter
**Status:** implemented
**Packages:** `dsh-llm-router`, `dsh-llm-ollama`
**Date:** 2026-08-21

## What was built

Two new plugin packages that extend the LLM seam without modifying any existing code:

### `dsh-llm-ollama`

A thin adapter that wraps `DeepSeekAdapter` against a local [Ollama](https://ollama.com) server. Ollama exposes an OpenAI-compatible SSE endpoint at `http://localhost:11434/v1`, so the existing serialize/translate/sse machinery in `dsh-llm-deepseek` applies directly. The only differences from the DeepSeek adapter are:

- No credential resolution: Ollama ignores the `Authorization` header; the adapter injects the placeholder string `"ollama"`.
- Model discovery via `GET /api/tags`: the adapter queries the Ollama native API at startup to populate the catalog with actually-pulled models. Failure is silent — the adapter mounts successfully even when `ollama serve` is not running.
- Provider route: `ollama-local`.

The OpenAI and Anthropic providers are already covered by `dsh-llm-pi-ai`, which ships with catalog entries for both. No new adapter for those was needed.

### `dsh-llm-router`

A four-layer routing plugin that intercepts every `llm/stream` waterfall call and rewrites `options.model` before calling `next()`. The rest of the harness is unaware of the routing decision.

## Why four layers — design rationale

A pure keyword heuristic was proposed and then rejected as the sole mechanism because:

1. Short messages can be deeply hard ("fix this" on a race condition).
2. Long messages can be trivially easy ("rename all X to Y across 50 files").
3. A heuristic with no feedback loop keeps routing to the wrong model after it has already failed.
4. No cost ceiling means a runaway session can exhaust the API budget.

The four layers address each failure mode independently:

| Layer | What it fixes |
|-------|--------------|
| L1 multi-signal scorer | Reduces false positives/negatives vs. single-keyword heuristic |
| L2 failure escalation | Routes to power model after the fast model has already failed |
| L3 agent self-routing | Lets the model signal when it is struggling, before it spirals |
| L4 budget guard | Hard ceiling prevents runaway spend on one session |

## Why `llm/stream` waterfall and not `agent/pre-step`

The `llm/stream` waterfall is documented explicitly for routing (the README says "routing" as a use case). It receives the fully assembled `GenerateOptions` including all messages, which gives the scorer access to message history, token counts, and tool-call depth. `agent/pre-step` fires earlier and carries less assembled information.

## Why no extra LLM call for classification

An extra LLM call to classify complexity would:
- Add latency to every request.
- Add cost proportional to every request (defeating the purpose of routing).
- Introduce a circular dependency (which model classifies the classification call?).

The multi-signal scorer plus the feedback loop produces comparable decision quality for the agentic coding workload without any of those costs.

## Why `escalate_model` is a tool (Layer 3)

Registering `escalate_model` as a first-class tool rather than injecting it via the system prompt means:

- The model calls it at a natural tool-call boundary, not mid-response.
- The call is logged as a session event (tool/call + tool/result), giving full auditability.
- The harness treats it like any other tool: timeout, cancellation, and post-execute policy apply normally.
- One fast-model call makes the routing decision — far cheaper than always using the power model.

## What was intentionally left out

- **Splitting one request across two models**: the model is locked once a request starts because `llm/stream` is a single streaming operation. Mid-stream switching would require buffering the entire output, which is expensive and breaks the streaming contract.
- **Semantic embedding for classification**: would require a third API call and a vector store, adding latency and complexity beyond what the hackathon scope justifies.
- **Per-tool routing** (different models for bash vs. read_file): tool routing belongs on `tools/execute`, not `llm/stream`, and is a separate concern.

## Deployment pattern (cordis.yml)

```yaml
# Existing DeepSeek adapter — untouched
- id: llm-deepseek
  name: '@deepseek-ai/dsh-llm-deepseek'

# OpenAI via the existing pi-ai adapter (catalog route)
- id: llm-pi-ai
  name: '@deepseek-ai/dsh-llm-pi-ai'
  config:
    providers:
      openai-official:
        apiKeyEnv: OPENAI_API_KEY
        models:
          - id: gpt-4o-mini
            contextWindow: 128000
          - id: gpt-4o
            contextWindow: 128000

# Local Ollama (offline / privacy fallback)
- id: llm-ollama
  name: '@deepseek-ai/dsh-llm-ollama'

# Smart router — sits in the llm/stream waterfall
- id: llm-router
  name: '@deepseek-ai/dsh-llm-router'
  config:
    provider: openai-official
    fastModel: gpt-4o-mini
    powerModel: gpt-4o
    complexityThreshold: 0.6
    sessionBudgetUsd: 0.50
```
