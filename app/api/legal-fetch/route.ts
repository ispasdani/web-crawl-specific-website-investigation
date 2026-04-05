import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { ALLOWED_DOMAINS } from "@/lib/legal-sites";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json();

    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    let hostname: string;
    try {
      hostname = new URL(url).hostname.replace("www.", "");
    } catch {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }

    const isAllowed = ALLOWED_DOMAINS.some((d) => hostname.endsWith(d));
    if (!isAllowed) {
      return NextResponse.json(
        { error: "Domain not in allowed legal sources list" },
        { status: 403 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // Remove noise
    $(
      "script, style, noscript, nav, footer, header, .cookie-banner, .cookie-notice, .ads, .advertisement, .sidebar, #sidebar"
    ).remove();

    // Try to find main content
    const mainContent =
      $("main, article, .content, #content, .law-text, .legal-text, [role=main]")
        .first()
        .text() ||
      $("body").text();

    const text = mainContent
      .replace(/\s+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 10000); // Limit for LLM context window

    const title = $("title").text().trim() || $("h1").first().text().trim();

    return NextResponse.json({ text, title, url, chars: text.length });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch page";
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
