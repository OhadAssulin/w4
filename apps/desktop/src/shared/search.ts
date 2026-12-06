// Searching the web from what you type: Google, everywhere (the main process, the UI, phones).

/** A Google search for `q`. */
export const searchUrl = (q: string): string => `https://www.google.com/search?q=${encodeURIComponent(q.trim())}`;

/** A search engine's results page (history keeps the pages you found, not the searches). */
export const isSearchUrl = (url: string): boolean => /^https:\/\/(www\.)?google\.[a-z.]+\/search\?|^https:\/\/duckduckgo\.com\/\?/.test(url);
