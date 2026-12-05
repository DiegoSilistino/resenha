/**
 * Prévia de links no chat, como no Discord: o servidor abre a página, lê as etiquetas que os sites
 * deixam para isso (Open Graph) e devolve nome do site, título, resumo e imagem. A imagem passa pelo
 * servidor (o site só carrega imagens de endereços conhecidos, e assim o IP de quem lê não vai para
 * o site de fora). Vídeo do YouTube usa o oEmbed e toca na própria conversa.
 *
 * Segurança: só http(s) na porta padrão, e endereço interno (a própria VPS, rede local, nuvem) é
 * recusado na hora de conectar, inclusive depois de redirecionamentos, para ninguém usar a prévia
 * para cutucar o servidor por dentro.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";
import { parseYouTubeVideoId, youTubeThumbnailUrl, type LinkPreview } from "@resenha/shared";
import { sniffMime } from "../uploads/sniff.ts";
import type { TitleFetcher } from "../watch/oembed.ts";

export interface Fetched {
  /** Endereço final, depois dos redirecionamentos. */
  url: string;
  contentType: string;
  body: Buffer;
}

/** Busca uma página ou imagem da internet (substituível em testes). null = não deu. */
export type LinkFetcher = (url: string, kind: "page" | "image") => Promise<Fetched | null>;

const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 4;
/** Página: o começo basta (as etiquetas ficam no <head>). Imagem: maior que isso não vale a prévia. */
const MAX_BYTES = { page: 1_000_000, image: 5_000_000 };
const ACCEPT = {
  page: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
  image: "image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.5",
};
const USER_AGENT = "Mozilla/5.0 (compatible; ResenhaBot/1.0; +link-preview)";
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

// ---------------------------------------------------------------- endereços que não saem para a internet

const internal = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  internal.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  // IPv4 escrito como IPv6 (::ffff:127.0.0.1) já cai nas regras de IPv4 acima: uma regra ::ffff:0:0/96 bloquearia todo IPv4
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  internal.addSubnet(net, prefix, "ipv6");
}

/** IP que dá na internet de verdade (nada de loopback, rede local, metadados da nuvem…). */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  return family !== 0 && !internal.check(ip, family === 4 ? "ipv4" : "ipv6");
}

/** Resolve o nome e recusa se der em endereço interno. Vale na conexão, então redirecionar ou trocar o DNS não fura. */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
    if (err) return callback(err, "");
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error(`${hostname} aponta para um endereço interno`), { code: "EBLOCKED" }), "");
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

/** Só http(s), na porta padrão, sem usuário e senha; IP escrito direto só se for público. */
function allowedUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) return null;
  return url;
}

type Hop = { location: string } | Omit<Fetched, "url"> | null;

function decoded(res: IncomingMessage): Readable {
  const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
  if (encoding === "gzip") return res.pipe(zlib.createGunzip());
  if (encoding === "br") return res.pipe(zlib.createBrotliDecompress());
  if (encoding === "deflate") return res.pipe(zlib.createInflate());
  return res;
}

function hop(url: URL, kind: "page" | "image", signal: AbortSignal): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      {
        headers: { "user-agent": USER_AGENT, accept: ACCEPT[kind], "accept-language": "pt-BR,pt;q=0.9,en;q=0.7", "accept-encoding": "gzip, deflate, br" },
        lookup: guardedLookup,
        signal,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ location: res.headers.location });
        }
        const contentType = String(res.headers["content-type"] ?? "").toLowerCase();
        if (status !== 200) {
          res.resume();
          return resolve(null);
        }
        // link direto para uma imagem: basta saber que é imagem (ela vem depois, pelo outro caminho)
        if (kind === "page" && contentType.startsWith("image/")) {
          res.destroy();
          return resolve({ contentType, body: Buffer.alloc(0) });
        }
        const stream = decoded(res);
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size < MAX_BYTES[kind]) return;
          stream.destroy();
          res.destroy();
          resolve(kind === "page" ? { contentType, body: Buffer.concat(chunks) } : null);
        });
        stream.on("end", () => resolve({ contentType, body: Buffer.concat(chunks) }));
        stream.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** A busca de verdade, com as proteções acima, tempo limite e no máximo 4 redirecionamentos. */
export const safeFetch: LinkFetcher = async (raw, kind) => {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = allowedUrl(raw);
  for (let i = 0; url && i <= MAX_REDIRECTS; i++) {
    const res = await hop(url, kind, signal).catch(() => null);
    if (!res) return null;
    if (!("location" in res)) return { url: url.href, ...res };
    url = allowedUrl(new URL(res.location, url).href);
  }
  return null;
};

// ---------------------------------------------------------------- leitura da página

const MARKS: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", tilde: "̃", uml: "̈", cedil: "̧" };
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  laquo: "«",
  raquo: "»",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
};

/** &amp;, &#233;, &eacute; (e os outros acentos do português) viram o caractere. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    const accented = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(entity);
    if (accented) return (accented[1]! + MARKS[accented[2]!.toLowerCase()]!).normalize("NFC");
    return NAMED[entity] ?? NAMED[entity.toLowerCase()] ?? whole;
  });
}

const clean = (s: string | undefined) => (s ? decodeEntities(s).replace(/\s+/g, " ").trim() : "") || null;
const cut = (s: string | null, max: number) => (s && s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function attributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([^\s=<>"'/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs[m[1]!.toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

/** Título, resumo, imagem e nome do site, pelas etiquetas Open Graph (senão, pelo <title> e pela descrição). */
export function parsePreview(html: string, pageUrl: string): Omit<LinkPreview, "url" | "youtubeId"> | null {
  const end = html.search(/<\/head\s*>/i);
  const head = end >= 0 ? html.slice(0, end) : html.slice(0, 300_000);
  const meta = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key && attrs.content !== undefined && !meta.has(key)) meta.set(key, attrs.content);
  }
  const pick = (...keys: string[]) => keys.map((k) => clean(meta.get(k))).find(Boolean) ?? null;
  const title = pick("og:title", "twitter:title") ?? clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]);
  const description = pick("og:description", "twitter:description", "description");
  if (!title && !description) return null;
  const imageRaw = pick("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src");
  let image: string | null = null;
  try {
    const abs = imageRaw ? new URL(imageRaw, pageUrl) : null;
    if (abs && (abs.protocol === "https:" || abs.protocol === "http:")) image = abs.href;
  } catch {
    // imagem com endereço quebrado: segue sem
  }
  return {
    siteName: pick("og:site_name") ?? new URL(pageUrl).hostname.replace(/^www\./, ""),
    title: cut(title, 200),
    description: cut(description, 300),
    image,
  };
}

/** Texto da página no charset que ela declara (cabeçalho ou <meta charset>), senão UTF-8. */
function decodeHtml(body: Buffer, contentType: string): string {
  const declared =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString("latin1"))?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(declared).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

// ---------------------------------------------------------------- o serviço (com cache)

const OK_TTL_MS = 6 * 60 * 60 * 1000;
const FAIL_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX = 500;

export class LinkPreviewService {
  /** Cada link é buscado uma vez e vale para todo mundo por algumas horas. */
  private readonly cache = new Map<string, { expires: number; value: Promise<LinkPreview | null> }>();
  /** Assina os endereços de imagem que o próprio servidor deu (o caminho da imagem não vira um proxy aberto). */
  private readonly key = randomBytes(32);

  constructor(
    private readonly fetcher: LinkFetcher,
    private readonly fetchTitle: TitleFetcher,
  ) {}

  preview(url: string): Promise<LinkPreview | null> {
    const hit = this.cache.get(url);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = this.load(url).catch(() => null);
    const entry = { expires: Date.now() + FAIL_TTL_MS, value };
    this.cache.delete(url);
    this.cache.set(url, entry);
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    void value.then((v) => {
      if (v) entry.expires = Date.now() + OK_TTL_MS;
    });
    return value;
  }

  /** A imagem de uma prévia, se a assinatura for a que este servidor deu e for mesmo uma imagem. */
  async image(url: string, signature: string): Promise<{ mime: string; body: Buffer } | null> {
    const expected = Buffer.from(this.sign(url));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const res = await this.fetcher(url, "image");
    if (!res) return null;
    const { mime } = sniffMime(res.body.subarray(0, 64));
    return IMAGE_TYPES.has(mime) ? { mime, body: res.body } : null;
  }

  private sign(url: string): string {
    return createHmac("sha256", this.key).update(url).digest("base64url").slice(0, 32);
  }

  private imageUrl(url: string): string {
    return `/api/link-preview/image?u=${encodeURIComponent(url)}&s=${this.sign(url)}`;
  }

  private async load(url: string): Promise<LinkPreview | null> {
    if (!allowedUrl(url)) return null;
    const videoId = parseYouTubeVideoId(url);
    if (videoId) {
      const found = await this.fetchTitle(videoId);
      // vídeo que não deixa incorporar segue como link comum
      if (found.ok) {
        return { url, siteName: "YouTube", title: found.title, description: null, image: youTubeThumbnailUrl(videoId), youtubeId: videoId };
      }
    }
    const page = await this.fetcher(url, "page");
    if (!page) return null;
    if (page.contentType.startsWith("image/")) {
      return { url, siteName: null, title: null, description: null, image: this.imageUrl(page.url), youtubeId: null };
    }
    if (!/text\/html|application\/xhtml/.test(page.contentType)) return null;
    const parsed = parsePreview(decodeHtml(page.body, page.contentType), page.url);
    if (!parsed) return null;
    return { url, ...parsed, image: parsed.image ? this.imageUrl(parsed.image) : null, youtubeId: null };
  }
}
