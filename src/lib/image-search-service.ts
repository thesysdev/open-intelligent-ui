// Image search for SearchImage. Order:
//   1. The custom API configured in Settings or .env (when present and working).
//   2. China-region engines: Baidu, 360, Bing China.
//   3. International engines: Wikipedia / Wikimedia Commons.
//
// Every request runs on the server, with timeouts and a short-lived result
// cache, so a slow or blocked upstream does not stall the page.

import type { ImageSearchApiConfig } from "./image-search-config";
import { resolveImageSearchConfig } from "./server-image-search-config";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const ACCEPT_LANG = "zh-CN,zh;q=0.9,en;q=0.8";
const SKIP_URL = /\.svg(\?|$)|icon|logo|avatar|sprite|flag|seal|coat_of_arms|signature|diagram/i;
const TIMEOUT_MS = 6000;
const WIKI_TIMEOUT_MS = 8000;
const MAX_IMAGES = 6;
const CACHE_TTL_MS = 30 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 60 * 1000;

interface CacheEntry {
  images: string[];
  expires: number;
}

const cache = new Map<string, CacheEntry>();

export function clearImageSearchCache() {
  cache.clear();
}

function cacheGet(key: string): string[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  return entry.images;
}

function cacheSet(key: string, images: string[]) {
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  cache.set(key, {
    images,
    expires: Date.now() + (images.length > 0 ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS),
  });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function browserHeaders(referer: string, accept = "application/json,text/plain,*/*"): Record<string, string> {
  return {
    "User-Agent": UA,
    Accept: accept,
    "Accept-Language": ACCEPT_LANG,
    Referer: referer,
  };
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function cleanUrls(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    let url = raw.trim();
    if (!/^https?:\/\//i.test(url)) continue;
    url = decodeEntities(url);
    // Prefer HTTPS for the image CDNs we know support it; mixed content is
    // blocked on HTTPS pages.
    url = url.replace(
      /^http:\/\/(img\d+\.baidu\.com|gips\d+\.baidu\.com|p\d+\.ssl\.qhimgs\d+\.com|ts\d+\.mm\.bing\.net)\//i,
      "https://$1/",
    );
    if (SKIP_URL.test(url)) continue;
    if (!out.includes(url)) out.push(url);
  }
  return out.sort((a, b) => Number(b.startsWith("https://")) - Number(a.startsWith("https://")));
}

// ---------------------------------------------------------------------------
// Custom API

const STRONG_KEYS = new Set([
  "image",
  "images",
  "imageurl",
  "image_url",
  "img",
  "imgurl",
  "img_url",
  "thumbnail",
  "thumbnailurl",
  "thumbnail_url",
  "thumb",
  "thumburl",
  "thumb_url",
  "thumb_bak",
  "_thumb",
  "src",
  "pic",
  "picurl",
  "pic_url",
  "murl",
  "turl",
  "middleurl",
  "hoverurl",
  "large",
  "largeurl",
  "original",
  "originalurl",
  "largentimageurl",
]);

function looksLikeImageUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  return (
    /\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i.test(url) ||
    /(image|img|photo|pic|cdn|thumb|mm\.bing\.net|qhimgs|baidu\.com)/i.test(url)
  );
}

function pathValue(data: unknown, responsePath: string): unknown {
  const path = responsePath
    .trim()
    .replace(/^\$\.?/, "")
    .replace(/\[(\d+)\]/g, ".$1");
  if (!path) return data;
  let target: unknown = data;
  for (const part of path.split(".").filter(Boolean)) {
    if (target && typeof target === "object" && part in (target as Record<string, unknown>)) {
      target = (target as Record<string, unknown>)[part];
    } else {
      return data;
    }
  }
  return target;
}

function extractFromJson(data: unknown, responsePath: string): string[] {
  const target = pathValue(data, responsePath);
  const explicitPath = responsePath.trim().length > 0;
  const out: string[] = [];

  const visit = (value: unknown, depth: number) => {
    if (out.length >= 16 || depth > 8) return;
    if (typeof value === "string") {
      const text = value.trim();
      if (looksLikeImageUrl(text)) out.push(text);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (!value || typeof value !== "object") return;
    const obj = value as Record<string, unknown>;
    const hasStrong = Object.keys(obj).some((key) => STRONG_KEYS.has(key.toLowerCase()));
    for (const [key, child] of Object.entries(obj)) {
      const lower = key.toLowerCase();
      if (typeof child === "string") {
        const text = child.trim();
        if (!/^https?:\/\//i.test(text)) continue;
        const weakUrlKey = lower === "url" || lower === "link" || lower === "href";
        if (
          STRONG_KEYS.has(lower) ||
          looksLikeImageUrl(text) ||
          (weakUrlKey && (explicitPath || hasStrong))
        ) {
          out.push(text);
        }
      } else {
        visit(child, depth + 1);
      }
    }
  };

  visit(target, 0);
  return out;
}

function extractFromText(text: string): string[] {
  const out: string[] = [];
  const og = /property=["']og:image["'][^>]*content=["']([^"']+)/i.exec(text);
  if (og?.[1]) out.push(decodeEntities(og[1]));
  for (const match of text.matchAll(/https?:\/\/[^\s"'<>\\]+/g)) {
    const url = decodeEntities(match[0].replace(/[),.;]+$/, ""));
    if (looksLikeImageUrl(url)) out.push(url);
    if (out.length >= 12) break;
  }
  return out;
}

function buildCustomUrl(config: ImageSearchApiConfig, query: string, limit: number): string {
  const key = config.apiKey;
  let url = config.url.trim();
  const hasQuery = url.includes("{query}");
  if (hasQuery) url = url.replaceAll("{query}", encodeURIComponent(query));
  url = url.replaceAll("{key}", encodeURIComponent(key)).replaceAll("{limit}", String(limit));
  if (!hasQuery) {
    const parsed = new URL(url);
    parsed.searchParams.set("q", query);
    url = parsed.toString();
  }
  return url;
}

async function searchCustom(config: ImageSearchApiConfig, query: string): Promise<string[]> {
  const url = buildCustomUrl(config, query, 12);
  const headers: Record<string, string> = {
    "User-Agent": UA,
    Accept: "application/json,text/plain,*/*",
    "Accept-Language": ACCEPT_LANG,
  };

  const headerName = config.headerName.trim();
  const headerValue = config.headerValue.trim();
  if (headerName) {
    const template = headerValue || (headerName.toLowerCase() === "authorization" ? "Bearer {key}" : "{key}");
    headers[headerName] = template.replaceAll("{key}", config.apiKey);
  } else if (config.apiKey && !config.url.includes("{key}")) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`custom API ${response.status}`);
  const text = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return extractFromText(text);
  }
  return extractFromJson(data, config.responsePath);
}

// ---------------------------------------------------------------------------
// China-region engines

type BaiduItem = {
  thumbURL?: string;
  middleURL?: string;
  hoverURL?: string;
  largeTnImageUrl?: string;
};

async function searchBaidu(query: string): Promise<string[]> {
  const url = `https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&ct=201326592&is=&fp=result&word=${encodeURIComponent(query)}&pn=0&rn=12`;
  const response = await fetch(url, {
    headers: browserHeaders("https://image.baidu.com/"),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`baidu ${response.status}`);
  const data = (await response.json()) as { data?: BaiduItem[] };
  const out: string[] = [];
  for (const item of data.data ?? []) {
    for (const image of [item.middleURL, item.thumbURL, item.hoverURL, item.largeTnImageUrl]) {
      if (image) out.push(image);
    }
  }
  return cleanUrls(out);
}

type SoItem = { img?: string; thumb?: string; _thumb?: string; thumb_bak?: string };

async function search360(query: string): Promise<string[]> {
  const url = `https://image.so.com/j?q=${encodeURIComponent(query)}&src=srp&sn=0&pn=12`;
  const response = await fetch(url, {
    headers: browserHeaders("https://image.so.com/"),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`360 ${response.status}`);
  const data = (await response.json()) as { list?: SoItem[] };
  const out: string[] = [];
  for (const item of data.list ?? []) {
    for (const image of [item.img, item.thumb, item._thumb, item.thumb_bak]) {
      if (image) out.push(image);
    }
  }
  return cleanUrls(out);
}

async function searchBingChina(query: string): Promise<string[]> {
  const url = `https://cn.bing.com/images/async?q=${encodeURIComponent(query)}&first=0&count=16&mmasync=1`;
  const response = await fetch(url, {
    headers: browserHeaders("https://cn.bing.com/", "text/html,application/xhtml+xml,*/*"),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`bing ${response.status}`);
  const html = await response.text();
  const out: string[] = [];
  for (const match of html.matchAll(/m="([^"]+)"/g)) {
    const raw = match[1];
    if (!raw.includes("murl") && !raw.includes("turl")) continue;
    try {
      const meta = JSON.parse(decodeEntities(raw)) as { murl?: string; turl?: string };
      if (meta.turl) out.push(meta.turl);
      if (meta.murl) out.push(meta.murl);
    } catch {
      // Ignore malformed metadata blocks.
    }
  }
  return cleanUrls(out);
}

const CHINA_ENGINES: { name: string; search: (query: string) => Promise<string[]> }[] = [
  { name: "baidu", search: searchBaidu },
  { name: "360", search: search360 },
  { name: "bing-cn", search: searchBingChina },
];

// ---------------------------------------------------------------------------
// International fallback: Wikipedia / Wikimedia Commons

type WikiPage = {
  index?: number;
  title?: string;
  thumbnail?: { source?: string };
  imageinfo?: { thumburl?: string; url?: string; mime?: string }[];
};

const WIKI_UA = "open-intelligent-ui (https://github.com/thesysdev/open-intelligent-ui)";
const CJK_RE = /[㐀-鿿]/;

function wikiHosts(query: string): string[] {
  return CJK_RE.test(query) ? ["zh.wikipedia.org", "en.wikipedia.org"] : ["en.wikipedia.org"];
}

async function wikiQuery(host: string, params: Record<string, string>): Promise<WikiPage[]> {
  const url = `https://${host}/w/api.php?${new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    ...params,
  })}`;
  const response = await fetch(url, {
    headers: { "User-Agent": WIKI_UA, "Accept-Language": ACCEPT_LANG },
    signal: AbortSignal.timeout(WIKI_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${host} ${response.status}`);
  const data = (await response.json()) as { error?: unknown; query?: { pages?: WikiPage[] } };
  if (data.error) throw new Error(`${host} error`);
  return (data.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 3 || CJK_RE.test(word));
}

async function searchWikiArticles(query: string): Promise<string[]> {
  const images: string[] = [];
  const wanted = new Set(words(query));
  for (const host of wikiHosts(query)) {
    try {
      const pages = await wikiQuery(host, {
        generator: "search",
        gsrsearch: query,
        gsrlimit: "6",
        prop: "pageimages",
        piprop: "thumbnail",
        pithumbsize: "960",
      });
      for (const page of pages) {
        if (!words(page.title ?? "").some((word) => wanted.has(word))) continue;
        const source = page.thumbnail?.source;
        if (source) images.push(source);
      }
      if (images.length > 0) break;
    } catch {
      // Try the next wiki host.
    }
  }
  return cleanUrls(images);
}

async function searchWikiCommons(query: string): Promise<string[]> {
  const images: string[] = [];
  const terms = query.split(/\s+/);
  const tries = [...new Set([terms.join(" "), terms.slice(0, 3).join(" "), terms.slice(0, 2).join(" ")])];
  for (const term of tries) {
    if (images.length >= 4) break;
    try {
      const pages = await wikiQuery("commons.wikimedia.org", {
        generator: "search",
        gsrsearch: `${term} filetype:bitmap`,
        gsrnamespace: "6",
        gsrlimit: "6",
        prop: "imageinfo",
        iiprop: "url|mime",
        iiurlwidth: "960",
      });
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (info?.mime?.startsWith("image/")) {
          const url = info.thumburl ?? info.url;
          if (url) images.push(url);
        }
      }
    } catch {
      // Try a shorter query term.
    }
  }
  return cleanUrls(images);
}

type WikiSummary = { thumbnail?: { source?: string } };
type WikiMedia = { items?: { type?: string; srcset?: { src: string }[] }[] };

async function wikiRestJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, {
    headers: { "User-Agent": WIKI_UA },
    signal: AbortSignal.timeout(WIKI_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Wikipedia ${response.status}`);
  return (await response.json()) as T;
}

async function searchWikiRest(query: string): Promise<string[]> {
  const title = encodeURIComponent(query.replace(/ /g, "_"));
  for (const host of wikiHosts(query)) {
    try {
      const [summary, media] = await Promise.all([
        wikiRestJson<WikiSummary>(`https://${host}/api/rest_v1/page/summary/${title}`),
        wikiRestJson<WikiMedia>(`https://${host}/api/rest_v1/page/media-list/${title}`),
      ]);
      const photos: string[] = [];
      if (summary?.thumbnail?.source) photos.push(summary.thumbnail.source);
      for (const item of media?.items ?? []) {
        if (item.type !== "image" || !item.srcset?.length) continue;
        const src = item.srcset[0].src;
        if (/\.svg|icon|logo|map|flag|seal/i.test(src)) continue;
        photos.push(src.startsWith("//") ? `https:${src}` : src);
        if (photos.length >= 3) break;
      }
      if (photos.length > 0) return cleanUrls(photos);
    } catch {
      // Try the next wiki host.
    }
  }
  return [];
}

async function searchInternational(query: string): Promise<string[]> {
  const results = await Promise.allSettled([
    searchWikiArticles(query),
    searchWikiCommons(query),
    searchWikiRest(query),
  ]);
  const images: string[] = [];
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const url of result.value) {
      if (!images.includes(url)) images.push(url);
    }
  }
  return images;
}

// ---------------------------------------------------------------------------
// Public entry point

export async function searchImages(query: string): Promise<string[]> {
  const config = await resolveImageSearchConfig();
  const cacheKey = `${query}\n${config ? JSON.stringify(config) : "default"}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const images: string[] = [];
  const errors: string[] = [];
  const add = (list: string[]) => {
    for (const url of cleanUrls(list)) {
      if (!images.includes(url)) images.push(url);
    }
  };

  // A configured custom API is authoritative: if it answers, use it.
  if (config) {
    try {
      add(await searchCustom(config, query));
    } catch (err) {
      errors.push(`custom: ${errorMessage(err)}`);
    }
    if (images.length > 0) {
      const out = images.slice(0, MAX_IMAGES);
      cacheSet(cacheKey, out);
      return out;
    }
  }

  // China-region engines first; stop once we have enough candidates.
  for (const engine of CHINA_ENGINES) {
    if (images.length >= 4) break;
    try {
      add(await engine.search(query));
    } catch (err) {
      errors.push(`${engine.name}: ${errorMessage(err)}`);
    }
  }
  if (images.length > 0) {
    const out = images.slice(0, MAX_IMAGES);
    cacheSet(cacheKey, out);
    return out;
  }

  // International engines only when the China-region engines found nothing.
  try {
    add(await searchInternational(query));
  } catch (err) {
    errors.push(`wiki: ${errorMessage(err)}`);
  }

  const out = images.slice(0, MAX_IMAGES);
  if (out.length === 0 && errors.length > 0) {
    console.warn(`[image-search] no images for "${query}" (${errors.join("; ")})`);
  }
  cacheSet(cacheKey, out);
  return out;
}
