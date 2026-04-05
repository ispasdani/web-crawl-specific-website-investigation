"use client";

import { useState } from "react";
import { LEGAL_SITES } from "@/lib/legal-sites";
import type { CountryResult, SearchResult } from "@/app/api/legal-search/route";

const ALL_COUNTRIES = Object.keys(LEGAL_SITES);

export default function Home() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>(ALL_COUNTRIES);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<CountryResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchingUrl, setFetchingUrl] = useState<string | null>(null);
  const [fullText, setFullText] = useState<{ title: string; text: string; url: string } | null>(null);
  const [fullTextLoading, setFullTextLoading] = useState(false);

  function toggleCountry(code: string) {
    setSelected((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || !selected.length) return;

    setLoading(true);
    setError(null);
    setResults(null);
    setFullText(null);

    try {
      const res = await fetch("/api/legal-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, countries: selected }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Search failed");
      setResults(data.data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Search failed";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchFullText(result: SearchResult) {
    if (!result.url) return;
    setFullTextLoading(true);
    setFetchingUrl(result.url);
    setFullText(null);

    try {
      const res = await fetch("/api/legal-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: result.url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFullText({ title: data.title, text: data.text, url: result.url });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to fetch";
      setFullText({ title: "Error", text: message, url: result.url });
    } finally {
      setFullTextLoading(false);
      setFetchingUrl(null);
    }
  }

  const totalResults = results?.reduce((acc, c) => acc + c.results.length, 0) ?? 0;

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100">
      {/* Header */}
      <div className="border-b border-gray-800 bg-gray-900">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-sm">⚖️</div>
          <div>
            <h1 className="text-lg font-semibold text-white">European Legal Search</h1>
            <p className="text-xs text-gray-400">Crawls official government law databases across Europe</p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Search Form */}
        <form onSubmit={handleSearch} className="space-y-5">
          <div className="flex gap-3">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='e.g. "GDPR data breach notification" or "employment dismissal rights"'
              className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
            />
            <button
              type="submit"
              disabled={loading || !query.trim() || !selected.length}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium rounded-xl transition flex items-center gap-2 whitespace-nowrap"
            >
              {loading ? (
                <>
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Searching…
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  Search
                </>
              )}
            </button>
          </div>

          {/* Country selector */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-gray-400 uppercase tracking-wide">Search in countries</span>
              <div className="flex gap-3 text-xs">
                <button type="button" onClick={() => setSelected(ALL_COUNTRIES)} className="text-blue-400 hover:text-blue-300 transition">All</button>
                <button type="button" onClick={() => setSelected([])} className="text-gray-500 hover:text-gray-400 transition">None</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_COUNTRIES.map((code) => {
                const site = LEGAL_SITES[code];
                const isSelected = selected.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleCountry(code)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition border ${
                      isSelected
                        ? "bg-blue-600/20 border-blue-500 text-blue-300"
                        : "bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-600"
                    }`}
                  >
                    <span>{site.flag}</span>
                    <span>{code === "EU" ? "EU" : site.country.split(" ")[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </form>

        {/* Error */}
        {error && (
          <div className="bg-red-950 border border-red-800 rounded-xl px-4 py-3 text-red-300 text-sm">
            ⚠️ {error}
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="text-center py-16 space-y-3">
            <div className="text-4xl animate-pulse">⚖️</div>
            <p className="text-gray-400 text-sm">Crawling {selected.length} legal databases…</p>
            <p className="text-gray-600 text-xs">This may take up to 15 seconds</p>
          </div>
        )}

        {/* Results */}
        {results && !loading && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-gray-400">
                Found <span className="text-white font-semibold">{totalResults} results</span> across{" "}
                <span className="text-white font-semibold">{results.length} countries</span>
              </h2>
            </div>

            <div className="grid gap-4">
              {results.map((countryData) => (
                <div key={countryData.countryCode} className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                  {/* Country header */}
                  <div className="flex items-center justify-between px-5 py-3 border-b border-gray-800 bg-gray-900/50">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{countryData.flag}</span>
                      <span className="font-medium text-white">{countryData.country}</span>
                      <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded-full">
                        {countryData.results.length} result{countryData.results.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {countryData.duration && (
                        <span className="text-xs text-gray-600">{countryData.duration}ms</span>
                      )}
                      {countryData.error && (
                        <span className="text-xs bg-red-950 text-red-400 border border-red-900 px-2 py-0.5 rounded-full">
                          {countryData.error}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Results list */}
                  {countryData.results.length > 0 ? (
                    <div className="divide-y divide-gray-800">
                      {countryData.results.map((result, i) => (
                        <div key={i} className="px-5 py-4 hover:bg-gray-800/30 transition group">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm font-medium text-blue-300 group-hover:text-blue-200 truncate">
                                {result.title}
                              </h3>
                              {result.snippet && (
                                <p className="text-xs text-gray-400 mt-1 line-clamp-2">{result.snippet}</p>
                              )}
                              <p className="text-xs text-gray-600 mt-1">{result.source}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => fetchFullText(result)}
                                disabled={fullTextLoading && fetchingUrl === result.url}
                                className="text-xs px-3 py-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-gray-600 text-gray-300 rounded-lg transition disabled:opacity-50"
                              >
                                {fullTextLoading && fetchingUrl === result.url ? "Loading…" : "Full Text"}
                              </button>
                              {result.url && (
                                <a
                                  href={result.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 border border-blue-700 text-blue-300 rounded-lg transition"
                                >
                                  Source ↗
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : !countryData.error ? (
                    <div className="px-5 py-6 text-center text-gray-500 text-sm">
                      No results found for this query
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Full text panel */}
        {fullText && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-800">
              <div>
                <h3 className="text-sm font-medium text-white">{fullText.title}</h3>
                <p className="text-xs text-gray-500 mt-0.5 truncate max-w-xl">{fullText.url}</p>
              </div>
              <button
                onClick={() => setFullText(null)}
                className="text-gray-500 hover:text-gray-300 transition text-xl leading-none"
              >
                ×
              </button>
            </div>
            <div className="p-5">
              <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono leading-relaxed max-h-96 overflow-y-auto">
                {fullText.text}
              </pre>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
