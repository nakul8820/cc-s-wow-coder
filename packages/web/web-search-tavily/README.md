# @deepseek-ai/dsh-web-search-tavily

Tavily search provider for the DeepSeek Harness web capability seam (`ctx.web`).

## Config

```yaml
- id: web-search-tavily
  name: '@deepseek-ai/dsh-web-search-tavily'
  config:
    apiKey: !!js process.env.TAVILY_API_KEY
    searchDepth: basic    # basic | advanced
    includeAnswer: true
    maxResults: 5
```

## Environment Variable

```bash
export TAVILY_API_KEY="tvly-..."
```
