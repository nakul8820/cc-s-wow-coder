# @deepseek-ai/dsh-llm-ollama

Ollama local model adapter for the DeepSeek Harness LLM seam.

## What it does

Wraps the existing `DeepSeekAdapter` (OpenAI-compatible SSE) against a locally running [Ollama](https://ollama.com) server. No API key is required — Ollama ignores the `Authorization` header. The adapter:

- Queries `GET /api/tags` at startup to populate the model catalog with whatever models are actually pulled on the machine.
- Falls back gracefully (empty catalog, server unavailable) so the plugin mounts successfully before `ollama serve` is running.
- Registers the `ollama-local` provider route on `ctx.llm`.

## Hardware requirements

Tested on Apple Silicon M4 16 GB. Recommended models:

| Model | Disk | VRAM | Speed on M4 | Notes |
|-------|------|------|-------------|-------|
| `qwen2.5-coder:7b` | 4.7 GB | ~5 GB | 40–60 tok/s | Best for code |
| `llama3.1:8b` | 4.9 GB | ~6 GB | 35–50 tok/s | General purpose |
| `deepseek-r1:7b` | 4.7 GB | ~5 GB | 30–45 tok/s | Reasoning |
| `codellama:13b` | 7.4 GB | ~9 GB | 20–30 tok/s | Larger code model |

## Setup

```sh
brew install ollama
ollama pull qwen2.5-coder:7b
ollama serve            # runs at http://localhost:11434
```

## cordis.yml

```yaml
- id: llm-ollama
  name: '@deepseek-ai/dsh-llm-ollama'
  config:
    baseURL: http://localhost:11434/v1   # default; change for remote Ollama
    # models: is optional — omit to auto-discover from /api/tags
    models:
      - id: qwen2.5-coder:7b
        contextWindow: 32768
      - id: llama3.1:8b
        contextWindow: 32768
```

Then in the agent config:

```yaml
- id: agent-spine
  name: '@deepseek-ai/dsh-agent-spine-demo'
  config:
    agents:
      - id: main
        provider: ollama-local
        model: qwen2.5-coder:7b
```

## No API key needed

Ollama validates no credential. The adapter injects the placeholder string `"ollama"` to satisfy the provider contract; Ollama ignores whatever the `Bearer` header contains.

## Combining with the router

Use `dsh-llm-router` to route complex tasks to an API provider and simple tasks to local Ollama:

```yaml
- id: llm-router
  name: '@deepseek-ai/dsh-llm-router'
  config:
    provider: openai-official
    fastModel: gpt-4o-mini
    powerModel: gpt-4o
    complexityThreshold: 0.7
```

Ollama runs in parallel as the `ollama-local` provider; set specific agents to use it for private or offline workloads.
