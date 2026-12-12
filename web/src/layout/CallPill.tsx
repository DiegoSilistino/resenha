import { Link } from "react-router";
import { conversationTitle, useApp } from "../state/app.ts";
import { keyLabel, useSettings } from "../state/settings.ts";
import { currentRoom, leaveVoice, toggleMute, toggleScreenShare, unlockAudio, useVoice } from "../voice/controller.ts";
import { SignalIcon } from "../voice/SignalIcon.tsx";

export const CALL_STATUS_TEXT = {
  connecting: "Conectando…",
  reconnecting: "Reconectando…",
} as const;

/** Onde é a chamada em andamento: nome da sala (ou da conversa), a roda e o link para voltar. null = sem chamada. */
export function useCallPlace() {
  const status = useVoice((s) => s.status);
  const channelId = useVoice((s) => s.channelId);
  const channel = useApp((s) => s.channels.find((c) => c.id === channelId));
  // chamada numa conversa privada: o nome da pessoa ou do grupo
  const convName = useApp((s) => {
    const conv = channelId ? s.conversations[channelId] : undefined;
    return conv ? conversationTitle(conv, s.users, s.me ? s.me.id : undefined) : null;
  });
  const rodaName = useApp((s) => (channel?.rodaId ? s.rodas[channel.rodaId]?.name : undefined));
  useVoice((s) => s.version); // a qualidade muda junto com a sala
  const ping = useVoice((s) => s.pings[currentRoom()?.localParticipant.identity ?? ""]);
  if (status === "idle" || !channelId) return null;
  return {
    status,
    connected: status === "connected",
    name: convName ?? channel?.name ?? "Canal de voz",
    inConversation: !!convName,
    rodaName,
    href: convName ? `/conversas/${channelId}` : `/c/${channelId}`,
    quality: currentRoom()?.localParticipant.connectionQuality,
    ping,
  };
}

/** Pílula branca da chamada em andamento, no celular (acima do menu de baixo). No computador, o painel da voz faz esse papel. */
export function CallPill() {
  const place = useCallPlace();
  const sharing = useVoice((s) => s.screenSharing);
  const muted = useVoice((s) => s.muted || s.deafened);
  const audioBlocked = useVoice((s) => s.audioBlocked);
  const ptt = useSettings((s) => s.pttEnabled);
  const pttKey = useSettings((s) => s.pttKey);
  if (!place) return null;
  const { connected, name } = place;

  return (
    <div className="call-pill" data-status={place.status} role="region" aria-label="Chamada em andamento">
      {connected ? <SignalIcon quality={place.quality} ping={place.ping} /> : <span className="call-pill-dot" aria-hidden="true" />}
      <Link to={place.href} className="call-pill-label" title={`Voltar para ${name}`}>
        {connected
          ? place.inConversation
            ? `call com ${name}`
            : place.rodaName
              ? `${name} · ${place.rodaName}`
              : name
          : CALL_STATUS_TEXT[place.status as keyof typeof CALL_STATUS_TEXT]}
      </Link>
      {audioBlocked && (
        <button type="button" className="call-pill-btn" data-on onClick={() => void unlockAudio()}>
          Ativar som
        </button>
      )}
      <button
        type="button"
        className="call-pill-btn"
        data-muted={muted || undefined}
        aria-pressed={muted}
        onClick={toggleMute}
        aria-label={muted ? "Ligar microfone" : "Desligar microfone"}
        title={ptt ? `Aperte ${keyLabel(pttKey)} para falar` : muted ? "Ligar microfone" : "Desligar microfone"}
      >
        {muted ? "Mudo" : "Mic"}
      </button>
      <button
        type="button"
        className="call-pill-btn"
        data-live={sharing || undefined}
        aria-pressed={sharing}
        disabled={!connected}
        onClick={() => void toggleScreenShare()}
        aria-label={sharing ? "Parar de compartilhar a tela" : "Compartilhar a tela"}
      >
        {sharing ? "Parar tela" : "Tela"}
      </button>
      <button type="button" className="call-pill-btn call-pill-leave" onClick={() => void leaveVoice()} aria-label="Sair da chamada">
        Sair
      </button>
    </div>
  );
}
