/**
 * `TavilySearchProvider`: a `WebSearchProvider` backed by the Tavily search API
 * (`POST https://api.tavily.com/search`). Maps snippets and generated answers
 * to the harness normalized `WebSearchResult`.
 *
 * @module @deepseek-ai/dsh-web-search-tavily/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebSearchProvider,
  WebSearchRequest,
  WebSearchResult,
  WebSearchSource,
} from '@deepseek-ai/dsh-web'
import type { TavilyError, TavilyResult, TavilySearchResponse } from './types.ts'

export const TAVILY_PROVIDER_ID = 'tavily-official'
export const TAVILY_DEFAULT_BASE_URL = 'https://api.tavily.com'
const USER_AGENT = 'deepseek-harness/0.1.0'

export interface TavilySearchProviderOptions {
  apiKey: string
  baseURL: string
  searchDepth: 'basic' | 'advanced'
  includeAnswer: boolean
  maxResults?: number
}

function isValidBaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function mapTavilyResult(result: TavilyResult): WebSearchSource | undefined {
  if (!result.url || result.url.trim().length === 0) return undefined
  const snippet = result.content?.trim() ?? ''
  return {
    url: result.url,
    ...result.title != null && result.title.length > 0 ? { title: result.title } : {},
    ...snippet.length > 0 ? { snippet } : {},
    ...result.published_date != null && result.published_date.length > 0 ? { publishedAt: result.published_date } : {},
  }
}

export function mapTavilyResponse(response: TavilySearchResponse): WebSearchResult {
  const sources = (response.results ?? [])
    .map(mapTavilyResult)
    .filter((s): s is WebSearchSource => s !== undefined)

  return {
    sources,
    ...response.answer != null && response.answer.length > 0 ? { content: response.answer } : {},
    truncated: false,
  }
}

export class TavilySearchProvider implements WebSearchProvider {
  readonly id = TAVILY_PROVIDER_ID

  constructor(private readonly options: TavilySearchProviderOptions) {}

  available(): boolean {
    return this.options.apiKey.length > 0 && isValidBaseUrl(this.options.baseURL)
  }

  async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
    const maxResults = request.maxResults ?? this.options.maxResults ?? 5
    let response: Response

    try {
      response = await fetch(`${this.options.baseURL.replace(/\/+$/, '')}/search`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
        },
        body: JSON.stringify({
          api_key: this.options.apiKey,
          query: request.query,
          search_depth: this.options.searchDepth,
          include_answer: this.options.includeAnswer,
          max_results: maxResults,
        }),
        ...signal !== undefined ? { signal } : {},
      })
    } catch (error: unknown) {
      if (signal?.aborted) {
        throw new WebError('Tavily search aborted', 'WEB_ABORTED', { cause: error })
      }
      throw new WebError(
        `Tavily search request failed: ${error instanceof Error ? error.message : String(error)}`,
        'WEB_PROVIDER_ERROR',
        { cause: error },
      )
    }

    if (!response.ok) {
      let message = `Tavily HTTP ${response.status}`
      try {
        const body = (await response.json()) as TavilyError
        if (typeof body.detail === 'string') message = body.detail
        else if (body.detail?.error) message = body.detail.error
        else if (body.message) message = body.message
      } catch {
        // preserve HTTP message
      }
      throw new WebError(`Tavily search error: ${message}`, 'WEB_PROVIDER_ERROR')
    }

    let parsed: TavilySearchResponse
    try {
      parsed = (await response.json()) as TavilySearchResponse
    } catch (error: unknown) {
      throw new WebError('Tavily returned unprocessable response body', 'WEB_PROVIDER_ERROR', { cause: error })
    }

    return mapTavilyResponse(parsed)
  }
}
