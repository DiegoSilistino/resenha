import { parseGifMessage, type GifResult, type Message } from "@resenha/shared";

/** Quanto durou a chamada, como o Discord escreve: "alguns segundos", "3 minutos", "uma hora", "2 horas". */
export function callDuration(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "alguns segundos";
  if (min < 2) return "um minuto";
  if (min < 60) return `${min} minutos`;
  const hours = Math.floor(min / 60);
  return hours < 2 ? "uma hora" : `${hours} horas`;
}

/** A chamada no histórico, em volta do nome de quem ligou: perdeu (não entrou) e quanto durou, depois de acabar. */
export function callLine(m: Message, meId: string | null | undefined): { missed: boolean; before: string; after: string } {
  const { endedAt, participantIds } = m.call!;
  if (endedAt === null) return { missed: false, before: "", after: " iniciou uma chamada." };
  const took = callDuration(endedAt - m.createdAt);
  return meId && !participantIds.includes(meId)
    ? { missed: true, before: "Você perdeu uma chamada de ", after: ` que durou ${took}.` }
    : { missed: false, before: "", after: ` iniciou uma chamada que durou ${took}.` };
}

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

/**
 * Links que ganham prévia (sem repetir, no máximo 3): fora de código e de spoiler, e sem os do próprio
 * site (convite já tem cartão próprio). O padrão é o mesmo que vira link no texto.
 */
export function previewLinks(content: string, origin = location.origin): string[] {
  const visible = content.replace(/```[\s\S]*?```|`[^`\n]+`|\|\|[^|\n]+?\|\|/g, " ");
  const urls = (visible.match(/https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/gi) ?? []).filter((url) => {
    try {
      return new URL(url).origin !== origin;
    } catch {
      return false;
    }
  });
  return [...new Set(urls)].slice(0, 3);
}

/** Letras dos códigos de sala da Sala de Jogos (sem I e O). */
const ROOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

/** "Jogar junto": link de uma sala nova da Sala de Jogos; quem abrir primeiro cria a sala (?criar=1). */
export function newGameRoomUrl(base: string): string {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => ROOM_LETTERS[b % ROOM_LETTERS.length]).join("");
  return `${base}/sala/${code}?criar=1`;
}

/** Código da sala, se o link é de uma sala da Sala de Jogos: vira cartão com "Entrar" no lugar da prévia. */
export function gameRoomCode(url: string, base: string | undefined): string | null {
  if (!base || !url.startsWith(`${base}/sala/`)) return null;
  return /^\/sala\/([A-Za-z]{4})\/?(?:[?#]|$)/.exec(url.slice(base.length))?.[1]?.toUpperCase() ?? null;
}

/** Códigos dos links de convite de roda deste servidor numa mensagem (sem repetir, no máximo 3). */
export function inviteCodes(content: string, origin = location.origin): string[] {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const codes = [...content.matchAll(new RegExp(`${escaped}/convite/([A-Za-z0-9_-]+)`, "g"))].map((m) => m[1]!);
  return [...new Set(codes)].slice(0, 3);
}
