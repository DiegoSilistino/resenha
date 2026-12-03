/**
 * Texto das mensagens que o site e o servidor leem igual: menções (@usuario) e o texto puro
 * das notificações (o servidor monta o push do celular com as mesmas regras do site).
 */
import type { Message } from "./types.ts";

/** @todos menciona todo mundo do grupo ou da roda (por isso ninguém pode ter esse usuário). */
export const EVERYONE = "todos";

// "-" fica de fora: fora de colchetes ele não é especial, e "\-" é erro com a flag "u".
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Usuários podem ter ".", "-" e "_" no nome: "@diego." no fim da frase menciona "diego", mas "@diego.silva" é outra pessoa. */
export function mentionsUser(content: string, username: string): boolean {
  if (!username) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}_.@-])@${escape(username)}(?![\\p{L}\\p{N}_-])(?!\\.[\\p{L}\\p{N}_-])`, "iu");
  return re.test(content);
}

export const GIF_URL = /^https:\/\/(?:media\d*|i)\.giphy\.com\/\S+\.mp4(?:\?\S*)?(?:#\d+x\d+)?$/i;

/** A mensagem é só um GIF (o seletor manda a URL do MP4 com as dimensões no "#"). */
export function parseGifMessage(content: string): { src: string; width: number; height: number } | null {
  const text = content.trim();
  if (!GIF_URL.test(text)) return null;
  const [src, size] = text.split("#");
  const [w, h] = (size ?? "").split("x").map(Number);
  return { src: src!, width: w && w > 0 ? w : 480, height: h && h > 0 ? h : 270 };
}

/** Figurinha do caramelo: a mensagem é só "[figurinha:<id>]", que o seletor manda. */
const STICKER = /^\[figurinha:([a-z0-9-]+)\]$/;
export const stickerMessage = (id: string) => `[figurinha:${id}]`;
export function parseStickerMessage(content: string): string | null {
  return STICKER.exec(content.trim())?.[1] ?? null;
}

/**
 * Texto puro de uma mensagem, para citações de resposta e notificações: sem marcação,
 * com spoiler escondido e GIF descrito (nunca a URL crua).
 */
export function plainText(content: string): string {
  if (parseGifMessage(content)) return "GIF";
  if (parseStickerMessage(content)) return "Figurinha";
  return content
    .replace(/```[a-z0-9]*\n?([\s\S]*?)```/gi, "$1")
    .replace(/\|\|[^|\n]+?\|\|/g, "▒▒▒▒")
    .replace(/(\*\*|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Texto curto para a notificação: sem marcação, e anexos viram uma descrição. */
export function notificationBody(m: Pick<Message, "content" | "attachments">): string {
  const text = plainText(m.content);
  if (text === "GIF") return "Enviou um GIF";
  if (text) return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  const n = m.attachments.length;
  if (n === 0) return "";
  const images = m.attachments.every((a) => a.mime.startsWith("image/"));
  if (images) return n === 1 ? "Enviou uma imagem" : `Enviou ${n} imagens`;
  return n === 1 ? "Enviou um arquivo" : `Enviou ${n} arquivos`;
}
