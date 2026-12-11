import type { NavigateFunction } from "react-router";
import type { Conversation } from "@resenha/shared";
import { useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { joinVoice } from "../voice/controller.ts";
import { api } from "./api.ts";

/** Abre (ou cria) a conversa com essas pessoas e vai até ela. 1 pessoa sem nome = conversa a dois. */
export async function openConversationWith(
  userIds: string[],
  navigate: NavigateFunction,
  name?: string,
): Promise<Conversation | null> {
  try {
    const { conversation } = await api.openConversation(userIds, name);
    // o evento também chega pelo tempo real; aplicar já evita a tela piscar "não encontrada"
    useApp.getState().applyEvent({ type: "conversation.upsert", conversation });
    void navigate(`/conversas/${conversation.id}`);
    return conversation;
  } catch (err) {
    toast.fromError(err);
    return null;
  }
}

/** Manda o link da roda no privado do amigo, sem sair da tela onde você está. */
export async function sendRodaInvite(rodaName: string, inviteUrl: string, userId: string): Promise<void> {
  const { conversation } = await api.openConversation([userId]);
  useApp.getState().applyEvent({ type: "conversation.upsert", conversation });
  await api.sendMessage(conversation.id, `Bora entrar na roda ${rodaName}? ${inviteUrl}`, []);
}

/** Bloquear (perguntando antes) ou desbloquear alguém. */
export async function toggleBlock(userId: string, name: string, blocked: boolean): Promise<void> {
  const ask =
    `Bloquear ${name}?\n\nA amizade é desfeita, vocês não conversam nem se ligam no privado e as mensagens ` +
    `de ${name} nas rodas ficam escondidas para você. Dá para desbloquear depois.`;
  if (!blocked && !confirm(ask)) return;
  try {
    await (blocked ? api.unblock(userId) : api.block(userId));
    toast.info(blocked ? `Você desbloqueou ${name}.` : `Você bloqueou ${name}.`);
  } catch (err) {
    toast.fromError(err);
  }
}

/** "Ligar": abre a conversa a dois e entra na chamada dela. */
export async function callFriend(userId: string, navigate: NavigateFunction): Promise<void> {
  const c = await openConversationWith([userId], navigate);
  if (c) await joinVoice(c.id);
}
