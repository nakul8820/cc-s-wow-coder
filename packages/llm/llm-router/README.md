# @deepseek-ai/dsh-llm-router

Smart model router for the DeepSeek Harness LLM seam. Routes every model
request to either a **fast (cheap) model** or a **power model** based on four
independent robustness layers, with no extra LLM calls.

## Why this exists

Running every request through `gpt-4o` or `deepseek-v4-pro` wastes ~85 % of
spend on routine tasks. A pure keyword heuristic is brittle. This plugin
combines four signals into a decision that adapts to the session's actual
difficulty in real time.

## Four layers

### Layer 1 — Multi-signal complexity scoring

Scores every request 0–1 before it reaches the model. Zero cost.

| Signal | Weight |
|--------|--------|
| Hard keyword match (`debug`, `architect`, `why`…) | +0.30 |
| Error stack trace in context | +0.25 |
| Test failure output in context | +0.20 |
| Message length > 3 000 estimated tokens | +0.10 |
| File count in context > 4 | +0.10 |
| Code blocks > 3 | +0.10 |
| Tool-call depth > 3 (long task) | +0.10 |
| Simple-operation keyword (`rename`, `format`…) | −0.20 |

Score ≥ `complexityThreshold` (default 0.6) → power model.

### Layer 2 — Session feedback escalation

Observes the harness event stream after each request. No cost.

- Two consecutive tool failures → force power model (escalation level 1).
- Four consecutive failures → escalation level 2 (maximum urgency).
- Two user corrections in one session → force power model.
- Five consecutive tool successes → drop back to normal routing.

### Layer 3 — Agent self-routing (`escalate_model` tool)

Registers a tool the fast model can call when it determines the problem is
beyond its capability:

```
escalate_model(reason="This bug requires deep stack analysis")
```

Cost: one fast-model call to make the decision; the very next step uses the
power model. The fast model's attempt is preserved in context so the power
model sees what was already tried.

### Layer 4 — Budget guard

Tracks approximate power-model spend (input tokens × configured cost) per
session. Once the configured USD ceiling is reached, the session is locked to
the fast model for the rest of the conversation.

## Configuration

```yaml
- id: llm-router
  name: '@deepseek-ai/dsh-llm-router'
  config:
    provider: openai-official        # provider route both models live under
    fastModel: gpt-4o-mini           # cheap model for ~70-80% of calls
    powerModel: gpt-4o               # powerful model for complex tasks
    complexityThreshold: 0.6         # raise to use mini more (default 0.6)
    sessionBudgetUsd: 0.50           # hard ceiling per session (default $0.50)
    fastModelCostPer1kTokens: 0.00015   # gpt-4o-mini input pricing
    powerModelCostPer1kTokens: 0.0025   # gpt-4o input pricing
    # Optionally override keyword sets:
    keywordsHard:
      - debug
      - architect
      - why does
      - explain
      - performance
    keywordsSimple:
      - rename
      - format
      - add comment
```

## Typical cost savings

Assuming 75 % of calls route to the fast model:

| Scenario | All gpt-4o | With router |
|----------|-----------|-------------|
| 100 calls, avg 1k tokens | $0.25 | ~$0.05 |
| 1 000 calls, avg 1k tokens | $2.50 | ~$0.48 |

**~80 % cost reduction** on realistic workloads.

## How the layers interact

```
Request arrives
  ↓
[L4] Budget locked? → force fast, done
  ↓
[L2] Session escalation flag set? → force power, done
  ↓
[L1] Score the request → fast or power?
  ↓
Request sent to chosen model
  ↓
[L2] Observe outcome → update session state
     [L3] Agent called escalate_model? → flag next step for power
```

## What it does NOT do

- No extra LLM call to classify (pure heuristics + event stream).
- No mid-stream model switching (model is locked once a request starts).
- No splitting one request across two models.
- No modification to the DeepSeek, OpenAI, Anthropic, or Ollama adapters.
