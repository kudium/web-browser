import { useEffect, useState } from 'react';
import { browser } from '../../browser/client';
import { suggestableQuery } from '../../browser/searchSuggestions';

/** Live suggestions from the search engine, without flicker between letters. */
export function useSearchSuggestions(query: string, enabled: boolean, engineId?: string): string[] {
  const [result, setResult] = useState<{ query: string; engineId?: string; items: string[] }>({ query: '', items: [] });
  const term = query.trim().toLowerCase();
  const wanted = enabled && suggestableQuery(term);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      browser.searchSuggestions(term, engineId)
        .then((items) => { if (live) setResult({ query: term, engineId, items }); return null; })
        .catch(() => { /* Typing and local results never depend on the network. */ });
    }, 100);
    return () => { live = false; clearTimeout(timer); };
  }, [term, wanted, engineId]);
  if (!wanted || result.engineId !== engineId || !result.query) return [];
  if (result.query === term) return result.items;
  // While the next reply is on its way, keep the ones that still fit.
  return term.startsWith(result.query)
    ? result.items.filter((item) => item.toLowerCase().startsWith(term) && item.toLowerCase() !== term)
    : [];
}
