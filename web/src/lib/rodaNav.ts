import type { Channel, Conversation, Me, NotifyPref, Roda, VoiceMember } from "@resenha/shared";
import { isSilenced } from "../state/app.ts";

/**
 * Navegação entre rodas, como no trilho do Discord: cada roda abre na última sala de texto
 * que você viu nela; sem nenhuma (ou se ela sumiu ou mudou de roda), na Visão geral.
 */
export function rodaHref(rodaId: string, channels: Pick<Channel, "id" | "rodaId" | "kind">[], lastRoomId: string | undefined): string {
  const room = lastRoomId ? channels.find((c) => c.id === lastRoomId) : undefined;
  return room && room.rodaId === rodaId && room.kind === "text" ? `/c/${room.id}` : `/r/${rodaId}`;
}

/** A roda da tela aberta: a página da roda ou a sala dela. null = fora de roda (Início, conversas…). */
export function rodaOfPath(pathname: string, channels: Pick<Channel, "id" | "rodaId">[]): string | null {
  const roda = /^\/r\/([^/]+)/.exec(pathname);
  if (roda) return decodeURIComponent(roda[1]!);
  const room = /^\/c\/([^/]+)/.exec(pathname);
  if (!room) return null;
  const id = decodeURIComponent(room[1]!);
  return channels.find((c) => c.id === id)?.rodaId ?? null;
}

/** Suas rodas na ordem que você arrumou no trilho; as que ainda não estão nela vêm depois, da mais antiga. */
export function orderRodas<R extends Pick<Roda, "id" | "createdAt">>(rodas: R[], order: string[]): R[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...rodas].sort((a, b) => {
    const pa = pos.get(a.id) ?? Infinity;
    const pb = pos.get(b.id) ?? Infinity;
    return pa === pb ? a.createdAt - b.createdAt : pa - pb;
  });
}

export interface RodaActivity {
  /** Alguma sala de texto com mensagem nova (as silenciadas não contam). */
  unread: boolean;
  /** Menções a você nas salas da roda (texto e chat das salas de voz). */
  mentions: number;
  /** Quantas pessoas estão em call nas salas da roda. */
  inCall: number;
}

interface ActivityScope {
  me: Me | null | false;
  channels: Channel[];
  conversations: Record<string, Conversation>;
  notifyPrefs: Record<string, NotifyPref>;
  unread: Record<string, number>;
  mentions: Record<string, number>;
  voice: Record<string, VoiceMember[]>;
}

/** O que acende o ícone da roda no trilho. */
export function rodaActivity(s: ActivityScope, rodaId: string): RodaActivity {
  let unread = false;
  let mentions = 0;
  let inCall = 0;
  for (const c of s.channels) {
    if (c.rodaId !== rodaId) continue;
    mentions += s.mentions[c.id] ?? 0;
    inCall += s.voice[c.id]?.length ?? 0;
    if (!unread && c.kind === "text" && (s.unread[c.id] ?? 0) > 0 && !isSilenced(s, c.id)) unread = true;
  }
  return { unread, mentions, inCall };
}
