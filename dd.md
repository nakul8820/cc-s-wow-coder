# DeepSeek Harness: Run Commands Cheatsheet

Here are all the primary commands you can use to start the system, depending on whether you are doing development, using local models (like Ollama), or using cloud API models.

## 1. Using Local Models (Ollama)
These commands apply the configuration patches to route the agent's logic to your local models. Make sure your local provider (e.g., `ollama serve`) is running first.

```bash
# Run with the local.patch.yml (disables complex tools for 7B-14B models)
pnpm dsh web --patch local.patch.yml

# Run with the ollama.patch.yml
pnpm dsh web --patch ollama.patch.yml
```

## 2. Using Cloud API Models
This command overrides the default models and uses cloud APIs (like GPT-4o). Ensure you have your `OPENAI_API_KEY` set in your `.env` file.

```bash
# Run with cloud APIs and strict system prompts
pnpm dsh web --patch api.patch.yml
```

## 3. Standard UI (No Patches)
To run the system with its default configuration (as defined in the core project), simply start the web profile:

```bash
pnpm dsh web
```

## 4. Active Frontend Development (Hot-Reloading)
If you are actively modifying the UI (e.g., CSS, React components) and want instant updates without rebuilding, use the dev script. *(Note: Requires Node < 22.22 or patched `import-without-cache`)*

```bash
pnpm run dev:web
```

## 5. Headless / CLI Mode
To run a one-off task directly from the terminal without launching the web interface:

```bash
pnpm dsh --profile headless "your task description here"
```

> [!TIP]
> All `--patch` files (like `api.patch.yml`) are highly customizable. You can stack multiple patches or edit them to enable/disable specific tools (like `tool-goal` or `tool-subagent`) based on the capabilities of the model you are actively testing!
