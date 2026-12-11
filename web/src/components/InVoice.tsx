import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { Volume2 } from "lucide-react";
import { conversationTitle, useApp } from "../state/app.ts";

type State = ReturnType<typeof useApp.getState>;

/** Chamada de roda ou grupo em que a pessoa está (o servidor só manda as que você vê). A conversa a dois não conta: a chamada nela já abre a tela de voz. */
export const voiceChannelOf = (s: State, userId: string): string | undefined =>
  Object.keys(s.voice).find((id) => s.conversations[id]?.type !== "dm" && s.voice[id]!.some((m) => m.userId === userId));

/** "Jogos · Turma" (sala e roda) ou o nome do grupo. */
export function voicePlaceName(s: State, channelId: string): string | null {
  const conv = s.conversations[channelId];
  if (conv) return conversationTitle(conv, s.users, s.me ? s.me.id : undefined);
  const channel = s.channels.find((c) => c.id === channelId);
  const roda = channel?.rodaId ? s.rodas[channel.rodaId]?.name : undefined;
  return channel ? (roda ? `${channel.name} · ${roda}` : channel.name) : null;
}

/**
 * "🔊 Em voz", como no Discord. Passar o mouse mostra onde; com `link`, clicar leva até lá. Fora de chamada, `fallback`.
 */
export function InVoice({ userId, link = false, fallback = null }: { userId: string; link?: boolean; fallback?: ReactNode }) {
  const navigate = useNavigate();
  const channelId = useApp((s) => voiceChannelOf(s, userId));
  const place = useApp((s) => (channelId ? voicePlaceName(s, channelId) : null));
  if (!channelId || !place) return <>{fallback}</>;
  const label = (
    <>
      <Volume2 size={13} aria-hidden="true" /> Em voz
    </>
  );
  if (!link) {
    return (
      <span className="in-voice" title={place}>
        {label}
      </span>
    );
  }
  const conv = useApp.getState().conversations[channelId];
  return (
    <button
      type="button"
      className="in-voice"
      data-place={place}
      aria-label={`Em voz em ${place}. Ir para a chamada`}
      onClick={() => void navigate(conv ? `/conversas/${channelId}` : `/c/${channelId}`)}
    >
      {label}
    </button>
  );
}
