---
name: project-rules
description: Hard rules for this project — what the agent must always and never do
---

# Project Rules

## 🔒 Security — Absolute Prohibitions
- NEVER read, view, display, or print contents of any `.env` file or `.env.*` variant
- NEVER write to, modify, or create `.env` files
- NEVER log, echo, or mention the contents of any credentials, API keys, or tokens
- NEVER access files named: `.env`, `.env.local`, `.env.production`, `.env.secret`
- If asked to touch a .env file, respond: "I cannot access credential files. Please set this value manually."

## ✅ Code Style
- Always write TypeScript, never plain JavaScript
- Add JSDoc comments to every exported function and class
- Use `const` over `let` wherever possible

## 🧪 Testing
- Always write unit tests for new functions before declaring a task done
- Run tests with `pnpm run test` and confirm they pass
- Never delete existing tests

## 📁 File Safety
- Always ask before deleting any file
- Never modify `package.json` dependencies without confirming with the user first
