/**
 * Web search settings row: lets the user select their search provider
 * (Tavily, Exa, Perplexity, DeepSeek) and enter their API key directly
 * in the Web UI.
 */

import { useState, useEffect } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './WebSearchRow.module.css'

const STORAGE_KEY_PROVIDER = 'dsh_web_search_provider'
const STORAGE_KEY_APIKEY = 'dsh_web_search_apikey'

export function WebSearchRow(_props: PropsRuntime<'settings.general.item'>) {
  const [provider, setProvider] = useState<string>(() => localStorage.getItem(STORAGE_KEY_PROVIDER) ?? 'tavily-official')
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem(STORAGE_KEY_APIKEY) ?? '')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PROVIDER, provider)
  }, [provider])

  const handleSave = () => {
    localStorage.setItem(STORAGE_KEY_APIKEY, apiKey)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className={css.row}>
      <div className={css.header}>
        <div className={css.rowText}>
          <span className={css.title}>Web Search Provider</span>
          <span className={css.desc}>Configure live web search for search and retrieval tools</span>
        </div>
      </div>

      <div className={css.fields}>
        <div className={css.fieldRow}>
          <span className={css.fieldLabel}>Provider</span>
          <select
            className={css.select}
            value={provider}
            onChange={e => setProvider(e.target.value)}
          >
            <option value="tavily-official">Tavily (Recommended)</option>
            <option value="exa">Exa Search</option>
            <option value="perplexity">Perplexity</option>
            <option value="deepseek-official">DeepSeek Search</option>
          </select>
        </div>

        <div className={css.fieldRow}>
          <span className={css.fieldLabel}>
            {provider === 'tavily-official' ? 'Tavily API Key (tvly-...)' : 'Search API Key'}
          </span>
          <div className={css.inputGroup}>
            <input
              type="password"
              className={css.input}
              placeholder={provider === 'tavily-official' ? 'tvly-...' : 'API Key'}
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
            />
            <Button variant="outline" size="sm" onClick={handleSave}>
              Save
            </Button>
          </div>
        </div>

        {saved && (
          <div className={css.fieldRow}>
            <span className={css.savedBadge}>✓ Key saved to browser storage</span>
          </div>
        )}
      </div>
    </div>
  )
}
