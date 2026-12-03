import { parseGifMessage, type GifResult } from "@resenha/shared";

/** Texto puro, GIF e figurinha vêm do shared: o servidor usa as mesmas regras no push do celular. */
export { GIF_URL, parseGifMessage, parseStickerMessage, plainText, stickerMessage } from "@resenha/shared";

/**
 * GIF da conversa como item dos favoritos. O id do GIPHY sai do link (/media/<id>/giphy.mp4), o
 * mesmo que o seletor usa: favoritar aqui ou lá marca o mesmo GIF.
 */
export function gifFromMessage(content: string): GifResult | null {
  const gif = parseGifMessage(content);
  if (!gif) return null;
  const url = new URL(gif.src);
  const parts = url.pathname.split("/");
  const id = parts.at(-2);
  if (!id || parts.length < 3) return null;
  const base = `${url.origin}${parts.slice(0, -1).join("/")}/`;
  // shortcut: a capa (200.webp) é o nome padrão do GIPHY, não vem na mensagem; se faltar, escolher como capa avisa o erro
  return { id, title: "GIF", previewUrl: gif.src, mp4Url: gif.src, imageUrl: `${base}200.webp`, width: gif.width, height: gif.height };
}

/** Códigos dos links de convite de roda deste servidor numa mensagem (sem repetir, no máximo 3). */
export function inviteCodes(content: string, origin = location.origin): string[] {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const codes = [...content.matchAll(new RegExp(`${escaped}/convite/([A-Za-z0-9_-]+)`, "g"))].map((m) => m[1]!);
  return [...new Set(codes)].slice(0, 3);
}
