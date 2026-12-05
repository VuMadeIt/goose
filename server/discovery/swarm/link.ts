import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF-guarded read of a public page a profile explicitly links to (`research_link`, spec §5.2).
 * Public HTTPS on 443 only, every hop's host must resolve to public addresses only, at most two
 * redirects (each re-checked), text only, size and time capped. Pages are untrusted data: only
 * a short plain-text summary is kept, never the raw page.
 * Residual risk: the address is checked before fetch resolves it again (DNS rebinding), which is
 * why `research_link` stays off unless `GOOSE_RESEARCH_LINKS=1`.
 */
export interface LinkedPage {
  url: string;
  title: string | null;
  text: string;
  /** Absolute https links on the page (up to 60), e.g. to the person's other public profiles. */
  links?: string[];
}

export interface LinkFetchOptions {
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

export class LinkRejected extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "LinkRejected";
  }
}

const v4 = (ip: string) => ip.split(".").map(Number);
const inV4 = (ip: string, base: string, bits: number) => {
  const toInt = (a: number[]) => ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) >>> 0;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (toInt(v4(ip)) & mask) === (toInt(v4(base)) & mask);
};
const PRIVATE_V4: Array<[string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !PRIVATE_V4.some(([b, n]) => inV4(ip, b, n));
  if (kind !== 6) return false;
  const a = ip.toLowerCase();
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicAddress(mapped[1]);
  if (a === "::" || a === "::1" || a.startsWith("::ffff:")) return false;
  const first = parseInt(a.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return false;
  if (a.startsWith("64:ff9b:") || a.startsWith("2001:db8:") || a.startsWith("2002:") || /^2001:0?:/.test(a)) return false;
  return true;
}

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|home|lan|corp)$/i;

export function checkLinkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LinkRejected("not a URL");
  }
  if (url.protocol !== "https:") throw new LinkRejected("only https links are read");
  if (url.username || url.password) throw new LinkRejected("links with credentials are not read");
  if (url.port && url.port !== "443") throw new LinkRejected("non-standard port");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOST.test(host) || (!isIP(host) && !host.includes("."))) throw new LinkRejected("not a public host");
  return url;
}

const defaultLookup = async (host: string) => (await dnsLookup(host, { all: true, verbatim: true })).map((r) => r.address);

async function assertPublicHost(url: URL, lookup: (h: string) => Promise<string[]>) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [host] : await lookup(host).catch(() => []);
  if (!addrs.length || addrs.some((a) => !isPublicAddress(a))) throw new LinkRejected("host is not public");
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(size, maxBytes));
  let off = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, all.length - off);
    all.set(c.subarray(0, take), off);
    off += take;
    if (off >= all.length) break;
  }
  return new TextDecoder().decode(all);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]);
const squash = (s: string) => decode(s).replace(/\s+/g, " ").trim();

export function summarizePage(url: string, body: string, contentType: string): LinkedPage {
  if (!/html/i.test(contentType)) return { url, title: null, text: squash(body).slice(0, 1000) };
  const title = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const desc = body.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ?? body.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1];
  const visible = body
    .replace(/<(script|style|noscript|svg|template|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ");
  const links = [...new Set([...body.matchAll(/<a\b[^>]*\bhref=["'](https:\/\/[^"'\s<>]+)["']/gi)].map((m) => decode(m[1])))].slice(0, 60);
  return { url, title: title ? squash(title).slice(0, 120) : null, text: [desc ? squash(desc) : "", squash(visible)].filter(Boolean).join(" ").slice(0, 1000), links };
}

export async function fetchLinkedPage(raw: string, o: LinkFetchOptions = {}): Promise<LinkedPage> {
  const fetchImpl = o.fetchImpl ?? fetch;
  const lookup = o.lookup ?? defaultLookup;
  const maxRedirects = o.maxRedirects ?? 2;
  let url = checkLinkUrl(raw);
  for (let hop = 0; ; hop++) {
    await assertPublicHost(url, lookup);
    let res: Response;
    try {
      res = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(o.timeoutMs ?? 5000), headers: { accept: "text/html,text/plain;q=0.9", "user-agent": "GooseResearch/0.1" } });
    } catch {
      throw new LinkRejected("page did not load");
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || hop >= maxRedirects) throw new LinkRejected("too many redirects");
      url = checkLinkUrl(new URL(loc, url).toString());
      continue;
    }
    if (!res.ok) throw new LinkRejected(`status ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!/^text\/(html|plain)\b/i.test(type)) throw new LinkRejected("not a text page");
    return summarizePage(url.toString(), await readCapped(res, o.maxBytes ?? 200_000), type);
  }
}
