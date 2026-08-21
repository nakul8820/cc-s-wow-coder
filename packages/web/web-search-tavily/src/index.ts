/**
 * `@deepseek-ai/dsh-web-search-tavily`: registers a Tavily-backed `WebSearchProvider`
 * with `ctx.web`. Resolves `TAVILY_API_KEY` from the launch environment.
 *
 * @module @deepseek-ai/dsh-web-search-tavily
 */

import type { Context } from '@deepseek-ai/cordis'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-web'
import {
  TavilySearchProvider,
  TAVILY_DEFAULT_BASE_URL,
} from './provider.ts'

export {
  TAVILY_DEFAULT_BASE_URL,
  TAVILY_PROVIDER_ID,
  TavilySearchProvider,
} from './provider.ts'
export type { TavilySearchProviderOptions } from './provider.ts'

export const name = 'web-search-tavily'
export const inject = ['web']

export interface Config {
  /** Tavily API key. Falls back to `$TAVILY_API_KEY`. */
  apiKey?: string
  /** Endpoint base; defaults to `https://api.tavily.com`. */
  baseURL?: string
  /** Search depth: `basic` or `advanced`. Defaults to `basic`. */
  searchDepth?: 'basic' | 'advanced'
  /** Include generated answer in results. Defaults to `true`. */
  includeAnswer?: boolean
  /** Default max results. Defaults to 5. */
  maxResults?: number
}

export const Config: z<Config> = z.object({
  apiKey: z.string(),
  baseURL: z.string().default(TAVILY_DEFAULT_BASE_URL),
  searchDepth: z.union(['basic', 'advanced'] as const).default('basic'),
  includeAnswer: z.boolean().default(true),
  maxResults: z.number().step(1).min(1).default(5),
})

export function apply(ctx: Context, config: Config): void {
  ctx.web.registerSearchProvider(new TavilySearchProvider({
    apiKey: config.apiKey ?? launchEnvironmentOf(ctx).get('TAVILY_API_KEY')?.value ?? '',
    baseURL: config.baseURL ?? TAVILY_DEFAULT_BASE_URL,
    searchDepth: config.searchDepth ?? 'basic',
    includeAnswer: config.includeAnswer ?? true,
    maxResults: config.maxResults ?? 5,
  }))
}
