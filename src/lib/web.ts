/**
 * Minimal, dependency-free web page reader used by research tools.
 * It only fetches public http(s) pages and never follows private addresses,
 * so an agent cannot be steered into the internal network.
 */

export type PageAnalysis = {
  ok: boolean;
  url: string;
  finalUrl?: string;
  error?: string;
  title?: string;
  description?: string;
  text?: string;
  emails?: string[];
  phones?: string[];
  socials?: Record<string, string>;
  hasViewport?: boolean;
  hasBooking?: boolean;
  https?: boolean;
  copyrightYear?: number | null;
  generator?: string;
};

const PRIVATE_HOST = /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|.*\.local)$/i;

export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("That is not a valid URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only http and https URLs can be read.");
  }
  if (PRIVATE_HOST.test(url.hostname)) {
    throw new Error("Private and local addresses cannot be fetched.");
  }
  return url;
}

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

export function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSocials(html: string): Record<string, string> {
  const socials: Record<string, string> = {};
  const patterns: [string, RegExp][] = [
    ["instagram", /https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9_.]+/i],
    ["facebook", /https?:\/\/(?:www\.)?facebook\.com\/[A-Za-z0-9_.\-/]+/i],
    ["linkedin", /https?:\/\/(?:[a-z]{2}\.)?linkedin\.com\/(?:company|in)\/[A-Za-z0-9_\-%]+/i],
    ["tiktok", /https?:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9_.]+/i],
    ["x", /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[A-Za-z0-9_]+/i],
    ["whatsapp", /https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s"'<]+/i],
  ];
  for (const [key, re] of patterns) {
    const match = html.match(re);
    if (match) socials[key] = match[0];
  }
  return socials;
}

export async function analyzePage(rawUrl: string): Promise<PageAnalysis> {
  let url: URL;
  try {
    url = assertPublicUrl(rawUrl);
  } catch (err) {
    return { ok: false, url: rawUrl, error: err instanceof Error ? err.message : "Invalid URL" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; CHWIXResearchBot/1.0; +https://chwix.agency)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    const html = (await res.text()).slice(0, 500_000);
    const finalUrl = res.url || url.toString();
    const title = decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
    const description = decodeEntities(
      html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
      )?.[1] ??
        html.match(
          /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i,
        )?.[1] ??
        "",
    ).trim();
    const text = htmlToText(html).slice(0, 20_000);
    const emails = Array.from(
      new Set((html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []).slice(0, 10)),
    );
    const phones = Array.from(
      new Set(
        (html.match(/(?:\+?\d[\d\s().-]{7,17}\d)/g) ?? [])
          .map((p) => p.trim())
          .filter((p) => p.replace(/\D/g, "").length >= 8 && p.replace(/\D/g, "").length <= 15)
          .slice(0, 10),
      ),
    );
    const yearMatch = text.match(/(?:©|copyright)\s*(?:19|20)\d{2}/i);
    const copyrightYear = yearMatch ? Number(yearMatch[0].match(/(19|20)\d{2}/)?.[0]) : null;
    const generator = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']*)["']/i)?.[1] ?? "";

    return {
      ok: res.ok,
      url: rawUrl,
      finalUrl,
      error: res.ok ? undefined : `HTTP ${res.status}`,
      title,
      description,
      text,
      emails,
      phones,
      socials: extractSocials(html),
      hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
      hasBooking: /(book|booking|appointment|احجز|موعد)/i.test(html),
      https: finalUrl.startsWith("https://"),
      copyrightYear,
      generator,
    };
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      error:
        err instanceof Error && err.name === "AbortError"
          ? "The site did not respond within 15 seconds."
          : err instanceof Error
            ? err.message
            : "Request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
