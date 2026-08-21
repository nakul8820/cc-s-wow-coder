/**
 * Wire types for Tavily search API (`POST https://api.tavily.com/search`).
 *
 * @module dsh-web-search-tavily/types
 */

export interface TavilyResult {
  title?: string
  url: string
  content?: string
  score?: number
  raw_content?: string
  published_date?: string
}

export interface TavilySearchResponse {
  query?: string
  answer?: string
  results?: TavilyResult[]
  response_time?: number
}

export interface TavilyError {
  detail?: { error?: string } | string
  message?: string
}
