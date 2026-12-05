import { EVERYONE, mentionsUser, notificationBody, type Message, type NotifyLevel, type NotifyPref, type RodaEvent } from "@resenha/shared";
import type { Hub } from "../realtime/hub.ts";
import type { Store } from "../store.ts";
import type { PushSender } from "./fcm.ts";

/** O que vai no push; o app Android monta a notificação com isto. */
export interface PushData extends Record<string, string> {
  kind: "message" | "call" | "event";
  title: string;
  body: string;
  /** Uma notificação por canal: a nova substitui a anterior. */
  tag: string;
  /** Página que abre ao tocar. */
  path: string;
}

/**
 * Deve avisar no celular? As mesmas regras do site (web/src/lib/notify.ts): silenciado (sala, roda,
 * conversa ou quem escreveu) não avisa; o aviso da sala, senão o da roda, senão o do aparelho decide;
 * chat de canal de voz só avisa menção.
 */
export function shouldPush(input: {
  prefs: Map<string, NotifyPref>;
  channelId: string;
  rodaId: string | null;
  authorId: string;
  voiceChat: boolean;
  mentioned: boolean;
  mode: NotifyLevel;
  now: number;
}): boolean {
  const { prefs, channelId, rodaId, authorId, now } = input;
  const muted = (id: string | null) => !!id && (prefs.get(id)?.mutedUntil ?? 0) > now;
  if (muted(channelId) || muted(authorId) || muted(rodaId)) return false;
  if (input.voiceChat && !input.mentioned) return false;
  const level = prefs.get(channelId)?.level ?? (rodaId ? prefs.get(rodaId)?.level : null) ?? input.mode;
  return level === "all" || (level === "mentions" && input.mentioned);
}

/** Push para quem não está com o Resenha na frente (em nenhum aparelho). Desligado sem a chave do Firebase. */
export class PushService {
  constructor(
    private readonly store: Store,
    private readonly hub: Hub,
    private readonly sender: PushSender,
    private readonly log: { warn(obj: object, msg: string): void },
  ) {}

  message(m: Message): void {
    const channel = this.store.channelById(m.channelId);
    const author = this.store.userById(m.authorId);
    if (!channel || !author) return;
    const conv = channel.conversation;
    // conversa privada é com você (conta como menção); @todos vale no grupo e para cargo com a permissão.
    // Encaminhada não menciona: o @ era para quem estava na conversa original.
    const pings = !m.forwarded;
    const everyone =
      pings && mentionsUser(m.content, EVERYONE) && (!!conv || this.store.channelPerms(author, channel.id).has("todos"));
    const where = conv
      ? conv === "group"
        ? ` em ${channel.name || "Grupo"}`
        : ""
      : channel.kind === "voice"
        ? ` no chat de ${channel.name}`
        : ` em #${channel.name}`;
    const data: PushData = {
      kind: "message",
      title: `${author.displayName}${where}`,
      body: notificationBody(m),
      tag: `canal-${channel.id}`,
      path: conv ? `/conversas/${channel.id}` : `/c/${channel.id}`,
    };
    const now = Date.now();
    // resposta de tópico avisa só quem abriu o tópico e quem foi mencionado (como no Discord)
    const threadOwner = m.threadRoot ? (this.store.messageById(m.threadRoot)?.authorId ?? null) : null;
    for (const userId of this.store.channelAudience(channel.id) ?? []) {
      if (userId === author.id || this.hub.isActive(userId)) continue;
      const tokens = this.store.pushTokens(userId);
      const user = tokens.length ? this.store.userById(userId) : null;
      if (!user || this.store.blockedIds(userId).includes(author.id)) continue;
      const mentioned =
        !!conv || everyone || m.replyTo?.authorId === userId || threadOwner === userId || (pings && mentionsUser(m.content, user.username));
      if (m.threadRoot && !mentioned) continue;
      const prefs = new Map(this.store.notifyPrefs(userId).map((p) => [p.targetId, p]));
      for (const t of tokens) {
        const base = { prefs, channelId: channel.id, rodaId: channel.rodaId ?? null, authorId: author.id, now };
        if (shouldPush({ ...base, voiceChat: channel.kind === "voice", mentioned, mode: t.mode })) this.send(t.token, data);
      }
    }
  }

  /** Chamada tocando na conversa privada: avisa quem está sendo chamado, como o toque do site. */
  ring(channelId: string, callerId: string, pending: string[]): void {
    const channel = this.store.channelById(channelId);
    const caller = this.store.userById(callerId);
    if (!channel || !caller) return;
    const data: PushData = {
      kind: "call",
      title: channel.conversation === "group" ? `${caller.displayName} está ligando em ${channel.name || "Grupo"}` : `${caller.displayName} está te ligando`,
      body: "Abra o Resenha para atender ou recusar.",
      tag: `chamada-${channelId}`,
      path: `/conversas/${channelId}`,
    };
    for (const userId of pending) {
      if (this.hub.isActive(userId)) continue;
      for (const t of this.store.pushTokens(userId)) this.send(t.token, data);
    }
  }

  /** O evento da roda começou: avisa quem disse "Vou" e não está com o Resenha na frente (mesmo com a roda silenciada). */
  event(rodaId: string, e: RodaEvent, userIds: string[]): void {
    const roda = this.store.rodaById(rodaId);
    if (!roda) return;
    const data: PushData = {
      kind: "event",
      title: `Começou: ${e.title}`,
      body: e.description || `Evento da roda ${roda.name}`,
      tag: `evento-${e.id}`,
      path: e.channelId ? `/c/${e.channelId}` : `/r/${rodaId}`,
    };
    for (const userId of userIds) {
      if (this.hub.isActive(userId)) continue;
      for (const t of this.store.pushTokens(userId)) this.send(t.token, data);
    }
  }

  private send(token: string, data: PushData): void {
    this.sender.send(token, data).then(
      (result) => {
        if (result === "gone") this.store.deletePushToken(token);
      },
      (err: unknown) => this.log.warn({ err }, "push para o celular falhou"),
    );
  }
}
