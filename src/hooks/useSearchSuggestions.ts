'use client';

import { useEffect, useState } from 'react';

export interface SearchSuggestion {
  name: string;
  slug: string;
  categoryName: string;
  categorySlug: string;
  imageUrl: string | null;
  price: number;
  available: boolean;
  stock: number;
}

export interface UseSearchSuggestionsOptions {
  /** Shortest query that triggers a request. */
  minLength?: number;
  /** Debounce before the request fires. */
  debounceMs?: number;
}

export interface UseSearchSuggestionsResult {
  suggestions: SearchSuggestion[];
  loading: boolean;
  /** True after the request for the current query settled (success or failure). */
  searched: boolean;
}

/**
 * Debounced suggestion lookup with stale-response protection.
 *
 * Each new query aborts the previous fetch and clears the previous list, so a
 * slow response for "net" can never overwrite the results for "netflix".
 */
export function useSearchSuggestions(
  query: string,
  options: UseSearchSuggestionsOptions = {},
): UseSearchSuggestionsResult {
  const { minLength = 2, debounceMs = 250 } = options;
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < minLength) {
      setSuggestions([]);
      setLoading(false);
      setSearched(false);
      return;
    }
    setSuggestions([]);
    setLoading(true);
    setSearched(false);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/search/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((d: { suggestions?: SearchSuggestion[] }) => {
          if (controller.signal.aborted) return;
          setSuggestions(d.suggestions ?? []);
          setLoading(false);
          setSearched(true);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setSuggestions([]);
          setLoading(false);
          setSearched(true);
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, minLength, debounceMs]);

  return { suggestions, loading, searched };
}
