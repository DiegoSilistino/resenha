import { Link } from "react-router";
import { Headphones, HeadphoneOff, Mic, MicOff, MonitorUp, PhoneOff, Settings, Video, VideoOff } from "lucide-react";
import { Avatar } from "../components/Avatar.tsx";
import { Nick } from "../components/Nick.tsx";
import { statusLine } from "../lib/look.ts";
import { useApp } from "../state/app.ts";
import { keyLabel, useSettings } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";
import { leaveVoice, toggleCamera, toggleDeafen, toggleMute, toggleScreenShare, unlockAudio, useVoice } from "../voice/controller.ts";
import { SignalIcon } from "../voice/SignalIcon.tsx";
import { CALL_STATUS_TEXT, useCallPlace } from "./CallPill.tsx";

/**
 * Você, sempre embaixo da coluna lateral (como no Discord): foto e status (abre o seu perfil),
 * microfone e fone (valem mesmo antes de entrar numa chamada) e as Configurações.
 */
export function UserPanel() {
  const me = useApp((s) => s.me);
  const game = useApp((s) => (s.me ? s.games[s.me.id] : undefined));
  const muted = useVoice((s) => s.muted);
  const deafened = useVoice((s) => s.deafened);
  const ptt = useSettings((s) => s.pttEnabled);
  const pttKey = useSettings((s) => s.pttKey);
  if (!me) return null;
  const micOff = muted || deafened;
  const micLabel = micOff ? "Ligar microfone" : "Desligar microfone";

  return (
    <div className="user-panel">
      <button
        type="button"
        className="user-panel-me"
        onClick={() => useUi.getState().openProfile(me.id)}
        aria-label="Seu perfil e status"
        title="Seu perfil e status"
      >
        <Avatar user={me} size={36} online />
        <span className="user-panel-names">
          <Nick user={me} className="user-panel-name" />
          <span className="user-panel-sub">{statusLine(me, me.status, game)}</span>
        </span>
      </button>
      <button
        type="button"
        className="icon-btn user-panel-btn"
        data-off={micOff || undefined}
        aria-pressed={micOff}
        onClick={toggleMute}
        aria-label={micLabel}
        title={ptt ? `${micLabel} · aperte ${keyLabel(pttKey)} para falar` : micLabel}
      >
        {micOff ? <MicOff size={18} /> : <Mic size={18} />}
      </button>
      <button
        type="button"
        className="icon-btn user-panel-btn"
        data-off={deafened || undefined}
        aria-pressed={deafened}
        onClick={toggleDeafen}
        aria-label={deafened ? "Voltar a ouvir" : "Ensurdecer"}
        title={deafened ? "Voltar a ouvir" : "Ensurdecer"}
      >
        {deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}
      </button>
      <button
        type="button"
        className="icon-btn user-panel-btn"
        onClick={() => useUi.getState().setSettingsOpen(true)}
        aria-label="Configurações"
        title="Configurações"
      >
        <Settings size={18} />
      </button>
    </div>
  );
}

/** A chamada em andamento, logo acima de você: onde é, a conexão e os botões de câmera, tela e sair. */
export function VoicePanel() {
  const place = useCallPlace();
  const sharing = useVoice((s) => s.screenSharing);
  const camera = useVoice((s) => s.cameraOn);
  const audioBlocked = useVoice((s) => s.audioBlocked);
  if (!place) return null;
  const { connected } = place;

  return (
    <section className="voice-panel" data-status={place.status} aria-label="Chamada em andamento">
      <div className="voice-panel-head">
        {connected ? (
          <SignalIcon quality={place.quality} ping={place.ping} size={16} />
        ) : (
          <span className="call-pill-dot" aria-hidden="true" />
        )}
        <span className="voice-panel-names">
          <span className="voice-panel-status">
            {connected ? "Voz conectada" : CALL_STATUS_TEXT[place.status as keyof typeof CALL_STATUS_TEXT]}
          </span>
          <Link to={place.href} className="voice-panel-where" title={`Voltar para ${place.name}`}>
            {place.inConversation ? `call com ${place.name}` : place.rodaName ? `${place.name} · ${place.rodaName}` : place.name}
          </Link>
        </span>
      </div>
      {audioBlocked && (
        <button type="button" className="btn btn-small btn-primary" onClick={() => void unlockAudio()}>
          Ativar som
        </button>
      )}
      <div className="voice-panel-actions">
        <button
          type="button"
          className="voice-panel-btn"
          aria-pressed={camera}
          disabled={!connected}
          onClick={() => void toggleCamera()}
          aria-label={camera ? "Desligar câmera" : "Ligar câmera"}
          title={camera ? "Desligar câmera" : "Ligar câmera"}
        >
          {camera ? <VideoOff size={18} /> : <Video size={18} />}
        </button>
        <button
          type="button"
          className="voice-panel-btn"
          data-live={sharing || undefined}
          aria-pressed={sharing}
          disabled={!connected}
          onClick={() => void toggleScreenShare()}
          aria-label={sharing ? "Parar de compartilhar a tela" : "Compartilhar a tela"}
          title={sharing ? "Parar de compartilhar a tela" : "Compartilhar a tela"}
        >
          <MonitorUp size={18} />
        </button>
        <button
          type="button"
          className="voice-panel-btn voice-panel-leave"
          onClick={() => void leaveVoice()}
          aria-label="Sair da chamada"
          title="Sair da chamada"
        >
          <PhoneOff size={18} />
        </button>
      </div>
    </section>
  );
}
