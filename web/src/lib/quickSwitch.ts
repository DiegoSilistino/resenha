import type { Channel, Conversation, FriendEntry, Me, NotifyPref, PublicUser, Roda, VoiceMember } from "@resenha/shared";
import { fold } from "../chat/mentions.ts";
import { conversationTitle, isSilenced, otherMember } from "../state/app.ts";
import { orderRodas, rodaHref } from "./rodaNav.ts";

/** Um lugar para onde o Ctrl+K e os atalhos levam: uma roda, uma sala, uma conversa ou um amigo. */
export interface QuickItem {
  kind: "roda" | "sala" | "voz" | "conversa" | "pessoa";
  id: string;
  label: string;
  sub: string;
  /** Para onde vai; amigo sem conversa ainda não tem (abre uma ao escolher). */
  href: string | null;
  /** Mensagens novas (ou menções, na roda) que ainda não viu. */
  unread: number;
}

export interface QuickScope {
  me: Me | null | false;
  users: Record<string, PublicUser>;
  online: Record<string, true>;
  channels: Channel[];
  conversations: Record<string, Conversation>;
  friends: Record<string, FriendEntry>;
  rodas: Record<string, Roda>;
  notifyPrefs: Record<string, NotifyPref>;
  unread: Record<string, number>;
  mentions: Record<string, number>;
  voice: Record<string, VoiceMember[]>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** As salas de texto de uma roda na ordem da lista lateral: as soltas e depois as de cada categoria. */
export function textRoomsInOrder(roda: Pick<Roda, "id" | "categories">, channels: Channel[]): Channel[] {
  const rooms = channels.filter((c) => c.rodaId === roda.id && c.kind === "text");
  const cats = roda.categories ?? [];
  const loose = rooms.filter((c) => !c.categoryId || !cats.some((k) => k.id === c.categoryId));
  return [...loose, ...cats.flatMap((cat) => rooms.filter((c) => c.categoryId === cat.id))];
}

/** Tudo o que dá para abrir pelo Ctrl+K, já com o que tem de novo. */
export function quickItems(s: QuickScope, rodaOrder: string[], lastRoomByRoda: Record<string, string>): QuickItem[] {
  const meId = s.me ? s.me.id : undefined;
  const items: QuickItem[] = [];
  for (const roda of orderRodas(Object.values(s.rodas), rodaOrder)) {
    const rooms = s.channels.filter((c) => c.rodaId === roda.id);
    const inCall = rooms.reduce((n, c) => n + (s.voice[c.id]?.length ?? 0), 0);
    items.push({
      kind: "roda",
      id: roda.id,
      label: roda.name,
      sub: [plural(Object.keys(roda.members).length, "membro", "membros"), inCall ? `${inCall} em call` : ""].filter(Boolean).join(" · "),
      href: rodaHref(roda.id, s.channels, lastRoomByRoda[roda.id]),
      unread: rooms.reduce((n, c) => n + (s.mentions[c.id] ?? 0), 0),
    });
    for (const c of rooms) {
      const people = s.voice[c.id]?.length ?? 0;
      const unread = c.kind === "text" && !isSilenced(s, c.id) ? (s.unread[c.id] ?? 0) : (s.mentions[c.id] ?? 0);
      items.push({
        kind: c.kind === "voice" ? "voz" : "sala",
        id: c.id,
        label: c.kind === "voice" ? c.name : `#${c.name}`,
        sub: [roda.name, people ? `${people} na call` : "", unread ? plural(unread, "nova", "novas") : ""].filter(Boolean).join(" · "),
        href: `/c/${c.id}`,
        unread,
      });
    }
  }
  const withConversation = new Set<string>();
  for (const c of Object.values(s.conversations)) {
    if (c.type === "dm") withConversation.add(otherMember(c, meId));
    const unread = isSilenced(s, c.id) ? 0 : (s.unread[c.id] ?? 0);
    const other = c.type === "dm" ? s.users[otherMember(c, meId)] : undefined;
    items.push({
      kind: "conversa",
      id: c.id,
      label: conversationTitle(c, s.users, meId),
      sub:
        c.type === "group"
          ? `Grupo · ${plural(c.memberIds.length, "pessoa", "pessoas")}`
          : [other ? `@${other.username}` : "", s.online[other?.id ?? ""] ? "online" : ""].filter(Boolean).join(" · "),
      href: `/conversas/${c.id}`,
      unread,
    });
  }
  for (const f of Object.values(s.friends)) {
    const u = s.users[f.userId];
    if (f.status !== "friend" || !u || u.removed || withConversation.has(u.id)) continue;
    items.push({ kind: "pessoa", id: u.id, label: u.displayName, sub: `@${u.username}`, href: null, unread: 0 });
  }
  return items;
}

const KINDS_BY_PREFIX: Record<string, QuickItem["kind"][]> = {
  "#": ["sala", "voz"],
  "@": ["conversa", "pessoa"],
  "!": ["roda"],
};

/**
 * O que mostrar para o que foi digitado: "#" só salas, "@" só pessoas e conversas, "!" só rodas.
 * Sem acento; primeiro o que começa com o texto, depois o que o tem no nome, depois no detalhe.
 * Sem nada digitado: o que tem novidade e, depois, as conversas e rodas.
 */
export function searchQuick(items: QuickItem[], query: string, limit = 8): QuickItem[] {
  const raw = query.trim();
  const kinds = KINDS_BY_PREFIX[raw.charAt(0)];
  const pool = kinds ? items.filter((i) => kinds.includes(i.kind)) : items;
  const term = fold((kinds ? raw.slice(1) : raw).trim());
  if (!term) {
    if (kinds) return pool.slice(0, limit);
    const fresh = pool.filter((i) => i.unread > 0).sort((a, b) => b.unread - a.unread);
    const rest = pool.filter((i) => i.unread === 0 && (i.kind === "conversa" || i.kind === "roda"));
    return [...fresh, ...rest].slice(0, limit);
  }
  const name = (i: QuickItem) => fold(i.label.replace(/^#/, ""));
  const starts = pool.filter(
    (i) =>
      name(i).startsWith(term) ||
      name(i)
        .split(/\s+/)
        .some((w) => w.startsWith(term)),
  );
  const inName = pool.filter((i) => !starts.includes(i) && name(i).includes(term));
  const inSub = pool.filter((i) => !starts.includes(i) && !inName.includes(i) && fold(i.sub).includes(term));
  return [...starts, ...inName, ...inSub].slice(0, limit);
}

/** Onde você está, como lugar do atalho: a sala ou a conversa aberta (a página da roda conta como "antes da primeira sala"). */
export function placeOfPath(path: string): { id: string | null; rodaId: string | null } {
  const room = /^\/(?:c|conversas)\/([^/?#]+)/.exec(path);
  const roda = /^\/r\/([^/?#]+)/.exec(path);
  return { id: room ? decodeURIComponent(room[1]!) : null, rodaId: roda ? decodeURIComponent(roda[1]!) : null };
}

/**
 * Alt+↑/↓: a sala de cima ou de baixo na lista (ou a conversa, nas conversas). Alt+Shift+↑/↓: o próximo lugar com
 * mensagem nova, em qualquer roda ou conversa, dando a volta. null = não há para onde ir.
 */
export function stepPlace(s: QuickScope, rodaOrder: string[], path: string, dir: 1 | -1, onlyUnread: boolean): string | null {
  const here = placeOfPath(path);
  const roomOf = (id: string | null) => (id ? s.channels.find((c) => c.id === id) : undefined);
  const current = roomOf(here.id);
  const rodaId = here.rodaId ?? current?.rodaId ?? null;
  const conversations = Object.values(s.conversations).sort(
    (a, b) => (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt),
  );
  const unreadOf = (id: string) => (isSilenced(s, id) ? 0 : (s.unread[id] ?? 0));

  if (!onlyUnread) {
    // dentro da roda (ou das conversas), sem dar a volta
    let list: string[];
    if (rodaId && s.rodas[rodaId]) list = textRoomsInOrder(s.rodas[rodaId], s.channels).map((c) => c.id);
    else if (here.id && s.conversations[here.id]) list = conversations.map((c) => c.id);
    else return null;
    const at = here.id ? list.indexOf(here.id) : -1;
    const next = at < 0 ? (dir === 1 ? list[0] : list.at(-1)) : list[at + dir];
    if (!next) return null;
    return s.conversations[next] ? `/conversas/${next}` : `/c/${next}`;
  }

  const all = [
    ...orderRodas(Object.values(s.rodas), rodaOrder).flatMap((r) => textRoomsInOrder(r, s.channels).map((c) => c.id)),
    ...conversations.map((c) => c.id),
  ];
  if (all.length === 0) return null;
  let at = here.id ? all.indexOf(here.id) : -1;
  if (at < 0 && rodaId) at = all.findIndex((id) => roomOf(id)?.rodaId === rodaId) - (dir === 1 ? 1 : 0);
  for (let step = 1; step <= all.length; step++) {
    const id = all[(((at + dir * step) % all.length) + all.length) % all.length]!;
    if (id !== here.id && unreadOf(id) > 0) return s.conversations[id] ? `/conversas/${id}` : `/c/${id}`;
  }
  return null;
}
