import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { LEGAL_SITES } from "@/lib/legal-sites";

export const maxDuration = 30;

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface CountryResult {
  country: string;
  countryCode: string;
  flag: string;
  results: SearchResult[];
  error?: string;
  duration?: number;
  strategy?: string;
}

// ─────────────────────────────────────────────────────────────
// Simple in-memory cache — avoids re-hitting external sites
// for the same query during a session
// ─────────────────────────────────────────────────────────────
const cache = new Map<string, { data: CountryResult; ts: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCached(key: string): CountryResult | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) { cache.delete(key); return null; }
  return entry.data;
}
function setCache(key: string, data: CountryResult) {
  cache.set(key, { data, ts: Date.now() });
  // Keep cache small
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

// ─────────────────────────────────────────────────────────────
// Small delay utility — prevents simultaneous DDG hammering
// ─────────────────────────────────────────────────────────────
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─────────────────────────────────────────────────────────────
// Strategy A — Direct site scrape
// Works for EUR-Lex (server-side rendered), Italy (Normattiva),
// and any site that serves real HTML search results
// ─────────────────────────────────────────────────────────────
async function scrapeDirectly(
  countryCode: string,
  query: string
): Promise<SearchResult[]> {
  const site = LEGAL_SITES[countryCode];

  const controller = new AbortController();
  const to = setTimeout(() => controller.abort(), 10_000);

  let response: Response;
  try {
    response = await fetch(site.searchUrl(query), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        Connection: "keep-alive",
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(to);
  }

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const html = await response.text();
  const $ = cheerio.load(html);
  $("script, style, noscript, iframe, nav, footer, header, .cookie-banner").remove();

  const results: SearchResult[] = [];

  $(site.resultSelector).each((i, el) => {
    if (i >= 5) return false;
    const titleEl = $(el).find(site.titleSelector).first();
    const snippetEl = $(el).find(site.snippetSelector).first();
    const linkEl = $(el).find(site.linkSelector).first();

    const title = titleEl.text().trim();
    let href = linkEl.attr("href") || "";
    const snippet = snippetEl.text().replace(/\s+/g, " ").trim().slice(0, 300);

    if (!title || title.length < 5) return;
    if (href && !href.startsWith("http")) {
      const clean = href.replace(/^\.\//, "/");
      href = `https://${site.domain}${clean.startsWith("/") ? "" : "/"}${clean}`;
    }
    if (!href) return;
    results.push({ title, url: href, snippet: snippet || "Official source.", source: site.domain });
  });

  return results;
}

// ─────────────────────────────────────────────────────────────
// Strategy B1 — DuckDuckGo Lite POST  (site: filter)
// Best for sites whose search results are JS-rendered
// ─────────────────────────────────────────────────────────────
async function searchDDG(
  query: string,
  domain: string,
  regionCode = "en-us"
): Promise<SearchResult[]> {
  const q = `${query} site:${domain}`;
  const body = new URLSearchParams({ q, kl: regionCode });

  const response = await fetch("https://lite.duckduckgo.com/lite/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
      Referer: "https://lite.duckduckgo.com/",
      Origin: "https://lite.duckduckgo.com",
    },
    body: body.toString(),
  });

  if (!response.ok) throw new Error(`DDG HTTP ${response.status}`);

  const html = await response.text();

  // Detect CAPTCHA / bot-detection page
  if (html.includes("anomaly") || html.includes("captcha") || html.includes("robot")) {
    throw new Error("DDG_BLOCKED");
  }

  const $ = cheerio.load(html);
  const results: SearchResult[] = [];
  const rows = $("tr").toArray();

  for (let i = 0; i < rows.length && results.length < 5; i++) {
    const row = $(rows[i]);
    const link = row.find("a.result-link").first();
    if (!link.length) continue;

    const title = link.text().trim();
    const rawHref = link.attr("href") || "";
    let url = "";

    if (rawHref.includes("uddg=")) {
      const m = rawHref.match(/uddg=([^&]+)/);
      if (m) { try { url = decodeURIComponent(m[1]); } catch { url = rawHref; } }
    } else if (rawHref.startsWith("http")) {
      url = rawHref;
    }

    const snippetRow = $(rows[i + 1]);
    const snippet = snippetRow.find("td").text().replace(/\s+/g, " ").trim().slice(0, 300);

    if (title && url && url.includes(domain.replace("www.", ""))) {
      results.push({ title, url, snippet: snippet || "No preview available.", source: domain });
    }
  }

  return results;
}

// ─────────────────────────────────────────────────────────────
// Strategy B2 — Bing HTML search (site: filter)
// Fallback when DDG is rate-limited / CAPTCHA-blocked
// ─────────────────────────────────────────────────────────────
async function searchBing(query: string, domain: string): Promise<SearchResult[]> {
  const q = encodeURIComponent(`${query} site:${domain}`);
  const url = `https://www.bing.com/search?q=${q}&count=10`;

  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  if (!response.ok) throw new Error(`Bing HTTP ${response.status}`);

  const html = await response.text();
  const $ = cheerio.load(html);
  const results: SearchResult[] = [];

  // Bing result structure: li.b_algo > h2 > a, p.b_lineclamp2 or .b_caption p
  $("li.b_algo").each((i, el) => {
    if (i >= 5) return false;
    const titleEl = $(el).find("h2 a").first();
    const snippetEl = $(el).find(".b_caption p, p.b_lineclamp2, .b_descript").first();
    const title = titleEl.text().trim();
    const href = titleEl.attr("href") || "";
    const snippet = snippetEl.text().replace(/\s+/g, " ").trim().slice(0, 300);

    if (!title || !href || !href.includes(domain.replace("www.", ""))) return;
    results.push({ title, url: href, snippet: snippet || "Official source.", source: domain });
  });

  return results;
}

// ─────────────────────────────────────────────────────────────
// Strategy C — Germany broad DDG (no site: filter)
// gesetze-im-internet.de has no search form;
// we search broadly and filter to known German legal domains
// ─────────────────────────────────────────────────────────────
const DE_LEGAL_DOMAINS = [
  "gesetze-im-internet.de", "bundesgerichtshof.de",
  "bundesverfassungsgericht.de", "bmj.de", "bmas.de",
  "recht.bund.de", "bgbl.de", "dejure.org", "rewis.io",
];

async function searchGermany(query: string): Promise<SearchResult[]> {
  const q = `${query} Bundesrecht Deutschland Gesetz`;
  const body = new URLSearchParams({ q, kl: "de-de" });

  const response = await fetch("https://lite.duckduckgo.com/lite/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0",
      Accept: "text/html,application/xhtml+xml",
      Referer: "https://lite.duckduckgo.com/",
      Origin: "https://lite.duckduckgo.com",
    },
    body: body.toString(),
  });

  if (!response.ok) throw new Error(`DDG HTTP ${response.status}`);

  const html = await response.text();
  const $ = cheerio.load(html);
  const results: SearchResult[] = [];
  const rows = $("tr").toArray();

  for (let i = 0; i < rows.length && results.length < 5; i++) {
    const row = $(rows[i]);
    const link = row.find("a.result-link").first();
    if (!link.length) continue;

    const title = link.text().trim();
    const rawHref = link.attr("href") || "";
    let url = "";
    if (rawHref.includes("uddg=")) {
      const m = rawHref.match(/uddg=([^&]+)/);
      if (m) { try { url = decodeURIComponent(m[1]); } catch { url = rawHref; } }
    } else if (rawHref.startsWith("http")) {
      url = rawHref;
    }

    if (!DE_LEGAL_DOMAINS.some((d) => url.includes(d))) continue;

    const snippetRow = $(rows[i + 1]);
    const snippet = snippetRow.find("td").text().replace(/\s+/g, " ").trim().slice(0, 300);
    if (title && url) {
      results.push({ title, url, snippet: snippet || "German federal law.", source: "gesetze-im-internet.de" });
    }
  }

  return results;
}

// ─────────────────────────────────────────────────────────────
// Per-country orchestrator
// Order:
//   EU    → direct scrape (EUR-Lex server-renders results)
//   DE    → broad DDG (no site: filter, domain whitelist)
//   Other → DDG with site: filter first, direct scrape fallback
// ─────────────────────────────────────────────────────────────
async function searchCountry(
  countryCode: string,
  query: string,
  ddgDelayMs = 0
): Promise<CountryResult> {
  const site = LEGAL_SITES[countryCode];
  if (!site) throw new Error(`${countryCode} not supported`);

  const cacheKey = `${countryCode}::${query.toLowerCase().trim()}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, strategy: `${cached.strategy} (cached)` };

  const start = Date.now();
  const errors: string[] = [];

  // ── EU: direct scrape ──────────────────────────────────────
  if (countryCode === "EU") {
    try {
      const results = await scrapeDirectly("EU", query);
      const out: CountryResult = {
        country: site.country, countryCode, flag: site.flag,
        results, duration: Date.now() - start, strategy: "direct",
      };
      if (results.length > 0) setCache(cacheKey, out);
      return out;
    } catch (e) {
      errors.push(`Direct: ${e instanceof Error ? e.message : "error"}`);
    }
  }

  // ── DE: broad DDG + domain filter ─────────────────────────
  if (countryCode === "DE") {
    if (ddgDelayMs > 0) await delay(ddgDelayMs);
    try {
      const results = await searchGermany(query);
      const out: CountryResult = {
        country: site.country, countryCode, flag: site.flag,
        results, duration: Date.now() - start, strategy: "ddg-broad",
        ...(results.length === 0 ? { error: "No results in German legal domains" } : {}),
      };
      if (results.length > 0) setCache(cacheKey, out);
      return out;
    } catch (e) {
      return {
        country: site.country, countryCode, flag: site.flag,
        results: [], duration: Date.now() - start,
        error: e instanceof Error ? e.message : "Search failed",
      };
    }
  }

  // ── All other countries: DDG → Bing → direct scrape ──────
  if (ddgDelayMs > 0) await delay(ddgDelayMs);

  const regionMap: Record<string, string> = {
    FR: "fr-fr", ES: "es-es", NL: "nl-nl", IT: "it-it",
    BE: "fr-be", PT: "pt-pt", PL: "pl-pl", SE: "sv-se",
  };

  // Pass 1: DDG
  try {
    const results = await searchDDG(query, site.domain, regionMap[countryCode] ?? "en-us");
    if (results.length > 0) {
      const out: CountryResult = {
        country: site.country, countryCode, flag: site.flag,
        results, duration: Date.now() - start, strategy: "ddg",
      };
      setCache(cacheKey, out);
      return out;
    }
    errors.push("DDG: 0 results");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    errors.push(`DDG: ${msg}`);
    // If DDG is CAPTCHA-blocked, immediately try Bing before direct scrape
    if (msg === "DDG_BLOCKED") {
      try {
        const results = await searchBing(query, site.domain);
        if (results.length > 0) {
          const out: CountryResult = {
            country: site.country, countryCode, flag: site.flag,
            results, duration: Date.now() - start, strategy: "bing",
          };
          setCache(cacheKey, out);
          return out;
        }
        errors.push("Bing: 0 results");
      } catch (be) {
        errors.push(`Bing: ${be instanceof Error ? be.message : "error"}`);
      }
    }
  }

  // Pass 2: direct scrape
  try {
    const results = await scrapeDirectly(countryCode, query);
    const out: CountryResult = {
      country: site.country, countryCode, flag: site.flag,
      results, duration: Date.now() - start, strategy: "direct-fallback",
      ...(results.length === 0 ? { error: `No results (${errors.join(", ")})` } : {}),
    };
    if (results.length > 0) setCache(cacheKey, out);
    return out;
  } catch (e) {
    errors.push(`Direct: ${e instanceof Error ? e.message : "error"}`);
  }

  return {
    country: site.country, countryCode, flag: site.flag,
    results: [], error: errors.join(" | "),
    duration: Date.now() - start,
  };
}

// ─────────────────────────────────────────────────────────────
// POST /api/legal-search
// Runs EU + DE immediately (no DDG), other countries staggered
// by 150ms to avoid simultaneous DDG rate-limiting
// ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, countries } = body as { query: string; countries: string[] };

    if (!query?.trim()) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }
    if (!countries?.length) {
      return NextResponse.json({ error: "At least one country is required" }, { status: 400 });
    }

    const valid = countries.filter((c) => LEGAL_SITES[c]);

    // Give each DDG-dependent country a staggered delay (150ms apart)
    // to avoid hammering DDG simultaneously
    let ddgSlot = 0;
    const settled = await Promise.allSettled(
      valid.map((code) => {
        const needsDDG = code !== "EU";
        const d = needsDDG ? ddgSlot++ * 150 : 0;
        return searchCountry(code, query, d);
      })
    );

    const data: CountryResult[] = settled.map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      const s = LEGAL_SITES[valid[i]];
      return {
        country: s?.country || valid[i], countryCode: valid[i],
        flag: s?.flag || "🏳", results: [],
        error: r.reason?.message || "Unknown error",
      };
    });

    return NextResponse.json({ data, query });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
