import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Captions as CaptionsIcon,
  Gamepad2,
  Headphones,
  HeadphoneOff,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Tv,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { Track } from "livekit-client";
import { useLocation } from "react-router";
import type { Channel } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { MuteButton } from "../components/MuteButton.tsx";
import { ChatPanel } from "../chat/ChatPanel.tsx";
import { newGameRoomUrl } from "../chat/plain.ts";
import { api } from "../lib/api.ts";
import { toast } from "../state/toasts.ts";
import { BackToRoda } from "../layout/BackToRoda.tsx";
import { displayNameOf, useApp, useChannelPerm } from "../state/app.ts";
import dormindo from "../assets/mascote/dormindo.webp";
import { useSettings } from "../state/settings.ts";
import { SearchButton } from "../search/SearchButton.tsx";
import { useUi } from "../state/ui.ts";
import { WatchPanel } from "../watch/WatchPanel.tsx";
import { useWatchSlot } from "../watch/slot.ts";
import { useWatchUi, useWatchVisibility, type WatchVisibility } from "../watch/visibility.ts";
import { Captions } from "./Captions.tsx";
import {
  joinVoice,
  leaveVoice,
  listDevices,
  roomParticipants,
  toggleCamera,
  toggleDeafen,
  toggleMute,
  toggleScreenShare,
  unlockAudio,
  useVoice,
} from "./controller.ts";
import { fitGrid } from "./grid.ts";
import { SoundboardControl } from "./SoundboardPanel.tsx";
import { ParticipantTile, ScreenTile } from "./Tiles.tsx";
import { OutgoingRing } from "../layout/IncomingCall.tsx";

/**
 * Cadeado da chamada (como no Discord): abre o código de segurança. Todo mundo da chamada vê o mesmo
 * código; se for diferente para alguém, alguém está no meio.
 */
function EncryptionBadge() {
  const e2ee = useVoice((s) => s.e2ee);
  const users = useApp((s) => s.users);
  if (!e2ee) return null;
  const waiting = e2ee.waiting.map((id) => displayNameOf(users, id));
  return (
    <details className="e2ee-badge">
      <summary title="Chamada criptografada de ponta a ponta">
        <Lock size={13} aria-hidden="true" /> {waiting.length ? "Combinando chaves…" : "Ponta a ponta"}
      </summary>
      <div className="e2ee-pop">
        <p>
          <strong>Criptografada de ponta a ponta.</strong> Voz, câmera, tela e legendas saem cifradas do seu aparelho: nem o
          servidor ouve ou vê.
        </p>
        {waiting.length > 0 ? (
          <p className="muted">
            Combinando as chaves com {waiting.join(", ")}. Se não terminar em alguns segundos, peça para recarregar a página
            (deve ser uma versão antiga do app).
          </p>
        ) : (
          <>
            <span className="mono-label">código de segurança</span>
            <code className="e2ee-code">{e2ee.code}</code>
            <p className="muted small-note">
              Compare com quem está na chamada (lendo em voz alta, por exemplo). Se for igual para todos, ninguém está no meio. Ele
              muda quando alguém entra ou sai.
            </p>
          </>
        )}
      </div>
    </details>
  );
}

export function VoiceView({ channel }: { channel: Channel }) {
  const status = useVoice((s) => s.status);
  const voiceChannelId = useVoice((s) => s.channelId);
  const here = voiceChannelId === channel.id && status !== "idle";

  // Em tela larga o chat fica ao lado (e a escolha é lembrada); em tela estreita ele cobre a
  // chamada, então começa fechado e vale só nesta visita.
  const narrow = useMediaQuery("(max-width: 1100px)");
  const savedOpen = useSettings((s) => s.voiceChatOpen);
  const location = useLocation();
  const [narrowOpen, setNarrowOpen] = useState(() => !!(location.state as { openChat?: boolean } | null)?.openChat);
  // "Voltar para a call" do mini player: em tela estreita o chat cobre a chamada (e o vídeo), então fecha.
  useEffect(() => {
    if ((location.state as { showCall?: boolean } | null)?.showCall) setNarrowOpen(false);
  }, [location]);
  const chatOpen = narrow ? narrowOpen : savedOpen;
  const toggleChat = () => (narrow ? setNarrowOpen(!chatOpen) : useSettings.getState().set({ voiceChatOpen: !chatOpen }));
  const unread = useApp((s) => (s.unread[channel.id] ?? 0) > 0);
  const inCall = useApp((s) => s.voice[channel.id]?.length ?? 0);
  const rodaName = useApp((s) => (channel.rodaId ? s.rodas[channel.rodaId]?.name : undefined)) ?? "";

  useEffect(() => {
    useUi.getState().setPageTitle(channel.name);
  }, [channel.name]);

  // Pulo para uma mensagem deste chat (busca, citação): abre o painel do chat para ela aparecer.
  const jumpNonce = useUi((s) => (s.jump?.channelId === channel.id ? s.jump.nonce : 0));
  useEffect(() => {
    if (!jumpNonce) return;
    if (narrow) setNarrowOpen(true);
    else useSettings.getState().set({ voiceChatOpen: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpNonce]);

  return (
    <main className="main voice-view">
      <header className="main-header">
        {channel.conversation ? <BackToRoda to="/conversas" label="Voltar para as conversas" /> : <BackToRoda to={channel.rodaId ? `/r/${channel.rodaId}` : "/rodas"} />}
        <div className="main-titles">
          <span className="mono-label">{channel.conversation ? "chamada privada" : `sala de voz · ${rodaName}`}</span>
          <h1 className="main-title">{channel.name}</h1>
        </div>
        <span className="mono-label voice-count">{inCall > 0 ? `${inCall} na call` : "ninguém na call"}</span>
        {here && status === "connected" && <EncryptionBadge />}
        <div className="header-actions">
          <MuteButton id={channel.id} name={channel.name} levels={!channel.conversation} />
          <SearchButton />
          <button
            type="button"
            className="icon-btn header-action"
            data-badge={!chatOpen && unread ? true : undefined}
            aria-pressed={chatOpen}
            aria-label={chatOpen ? "Fechar o chat da chamada" : "Abrir o chat da chamada"}
            title={chatOpen ? "Fechar o chat" : "Abrir o chat"}
            onClick={toggleChat}
          >
            <MessageSquare size={20} />
          </button>
        </div>
      </header>
      <div className="voice-body" data-chat-open={chatOpen || undefined}>
        {here ? <Stage channel={channel} /> : <JoinCard channel={channel} />}
        {chatOpen && (
          <aside className="voice-chat" aria-label={`Chat de ${channel.name}`}>
            <ChatPanel channel={channel} />
          </aside>
        )}
      </div>
    </main>
  );
}

function JoinCard({ channel }: { channel: Channel }) {
  const members = useApp((s) => s.voice[channel.id]) ?? [];
  const users = useApp((s) => s.users);
  const status = useVoice((s) => s.status);
  const currentVoiceId = useVoice((s) => (s.status !== "idle" ? s.channelId : null));
  const canTalk = useChannelPerm(channel.id, "voz");
  const otherChannel = useApp((s) =>
    currentVoiceId && currentVoiceId !== channel.id ? s.channels.find((c) => c.id === currentVoiceId) : undefined,
  );

  return (
    <div className="join-card">
      {members.length > 0 ? (
        <>
          <div className="join-avatars">
            {members.map((m) => (
              <Avatar key={m.userId} user={users[m.userId]} size={56} />
            ))}
          </div>
          <p>
            {members.length === 1
              ? `${users[members[0]!.userId]?.displayName ?? "Alguém"} está aqui.`
              : `${members.length} pessoas estão aqui.`}
          </p>
        </>
      ) : (
        <>
          <img className="join-mascot" src={dormindo} alt="" width={480} height={408} decoding="async" />
          <p>Ninguém na call ainda. Entre e chame a turma.</p>
        </>
      )}
      {otherChannel && <p className="join-note">Você está em {otherChannel.name}. Entrar aqui troca de canal.</p>}
      <button
        type="button"
        className="btn btn-primary btn-lg"
        disabled={status === "connecting" || !canTalk}
        onClick={() => void joinVoice(channel.id)}
      >
        {status === "connecting" ? "Conectando…" : canTalk ? "Entrar na call" : "Seu cargo não entra nas calls daqui"}
      </button>
    </div>
  );
}

function Stage({ channel }: { channel: Channel }) {
  useVoice((s) => s.version);
  const status = useVoice((s) => s.status);
  const audioBlocked = useVoice((s) => s.audioBlocked);
  const micSilent = useVoice((s) => s.micSilent);
  const captionsView = useSettings((s) => s.captionsView);
  const watch = useApp((s) => s.watch[channel.id]);
  const visibility = useWatchVisibility(channel.id, watch);

  const watching = useVoice((s) => s.watching);
  const focusedId = useVoice((s) => s.focused);
  const participants = roomParticipants();
  const screens = participants.filter((p) => p.getTrackPublication(Track.Source.ScreenShare)?.track);
  // Fixada só vale enquanto a tela existe e você a assiste (parou de transmitir: volta para a grade).
  const focus = screens.find((p) => p.identity === focusedId && (p.isLocal || watching[p.identity]));
  const tiles = [
    ...screens
      .filter((p) => p !== focus)
      .map((p) => <ScreenTile key={`tela:${p.identity}`} participant={p} />),
    ...participants.map((p) => <ParticipantTile key={p.identity} participant={p} channelId={channel.id} />),
  ];

  return (
    <div className="stage">
      <OutgoingRing channelId={channel.id} />
      {status === "reconnecting" && <div className="stage-banner">Conexão instável, reconectando a voz…</div>}
      {audioBlocked && (
        <button type="button" className="stage-banner stage-banner-action" onClick={() => void unlockAudio()}>
          O navegador bloqueou o som. Clique aqui para ouvir a turma.
        </button>
      )}
      {micSilent && (
        <button type="button" className="stage-banner stage-banner-action" onClick={() => useUi.getState().setSettingsOpen(true, "audio")}>
          Não está saindo som do seu microfone. Confira se ele não está mudo e clique aqui para escolher o microfone certo.
        </button>
      )}

      {/* Fora da área que rola: o player (posicionado sobre a vaga) nunca sobe por cima do cabeçalho.
          Tocando, o link e a fila ficam numa gaveta do próprio player; aqui só antes do primeiro vídeo. */}
      {visibility.areaVisible && (
        <div className="watch-area">
          {visibility.playerVisible ? <WatchSlot /> : <WatchPanel channelId={channel.id} state={watch} />}
        </div>
      )}

      <div className="stage-scroll">
        {focus ? (
          <>
            <ScreenTile key={`tela:${focus.identity}`} participant={focus} focused />
            <div className="tiles-strip" style={{ "--tile-w": `${STRIP_TILE_W}px` } as React.CSSProperties}>
              {tiles}
            </div>
          </>
        ) : (
          <TileGrid count={tiles.length}>{tiles}</TileGrid>
        )}
      </div>

      {captionsView && <Captions />}

      <ControlBar channelId={channel.id} watch={visibility} />
    </div>
  );
}

const TILE_GAP = 12;
/** Abaixo disso, rolar é melhor que quadradinhos microscópicos. */
const MIN_TILE_W = 150;
/** Largura dos quadradinhos na faixa embaixo da tela fixada. */
const STRIP_TILE_W = 220;

/** Grade centralizada: com pouca gente os quadros são grandes; entrando mais, diminuem para caber todos. */
function TileGrid({ count, children }: { count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure(); // antes de pintar: sem piscar quadradinhos pequenos ao entrar
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { cols, tileWidth } = fitGrid(count, box.width, box.height, TILE_GAP, 16 / 9);
  const w = Math.max(MIN_TILE_W, tileWidth);
  return (
    <div className="tiles" ref={ref}>
      {/* a largura máxima força o número de colunas calculado (5 pessoas: 3 + 2, não 4 + 1) */}
      <div
        className="tiles-fit"
        style={{ "--tile-w": `${w}px`, maxWidth: cols * w + (cols - 1) * TILE_GAP } as React.CSSProperties}
      >
        {children}
      </div>
    </div>
  );
}

/** Vaga onde o player do YouTube (montado no app) se posiciona. */
function WatchSlot() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    useWatchSlot.getState().setSlot(ref.current);
    return () => {
      if (useWatchSlot.getState().slot === ref.current) useWatchSlot.getState().setSlot(null);
    };
  }, []);
  return <div ref={ref} className="watch-slot" />;
}

/**
 * Botão da TV:
 * - nada tocando: abre/fecha o painel para colocar um vídeo;
 * - tocando e visível: esconde SÓ para você (os outros continuam assistindo);
 * - tocando e escondido: mostra de novo (o pontinho avisa que tem algo rolando).
 */
function toggleWatch(channelId: string, watch: WatchVisibility) {
  const ui = useWatchUi.getState();
  if (watch.active && watch.sessionId) {
    if (watch.playerVisible) ui.hide(channelId, watch.sessionId);
    else ui.show(channelId);
    return;
  }
  ui.setPanelOpen(channelId, !watch.areaVisible);
}

function watchButtonLabel(watch: WatchVisibility): string {
  if (watch.active) {
    return watch.playerVisible
      ? "Esconder o Assistir juntos (só para você)"
      : "Voltar ao Assistir juntos (tem vídeo tocando)";
  }
  return watch.areaVisible ? "Fechar Assistir juntos" : "Assistir juntos";
}

/** Abre uma sala nova na Sala de Jogos e manda o link no chat da call, onde vira cartão com "Entrar". */
function playTogether(channelId: string, base: string) {
  const url = newGameRoomUrl(base);
  window.open(url, "_blank", "noopener"); // antes de esperar o envio: depois, o navegador bloqueia a janela
  api
    .sendMessage(channelId, `🎮 Bora jogar? ${url}`, [])
    .then(({ message }) => useApp.getState().upsertMessage(message))
    .catch((err: unknown) => toast.fromError(err));
}

function ControlBar({ channelId, watch }: { channelId: string; watch: WatchVisibility }) {
  const canScreen = useChannelPerm(channelId, "tela");
  const canSend = useChannelPerm(channelId, "enviar");
  const salaDeJogos = useApp((s) => s.features.salaDeJogos);
  const muted = useVoice((s) => s.muted);
  const deafened = useVoice((s) => s.deafened);
  const sharing = useVoice((s) => s.screenSharing);
  const camera = useVoice((s) => s.cameraOn);
  const connected = useVoice((s) => s.status === "connected");
  const captionsView = useSettings((s) => s.captionsView);
  const micOff = muted || deafened;

  return (
    <div className="control-bar" role="toolbar" aria-label="Controles da chamada">
      <ControlButton
        label={micOff ? "Ligar microfone" : "Desligar microfone"}
        active={!micOff}
        danger={micOff}
        onClick={toggleMute}
      >
        {micOff ? <MicOff /> : <Mic />}
      </ControlButton>
      <ControlButton label={deafened ? "Voltar a ouvir" : "Ensurdecer"} danger={deafened} onClick={toggleDeafen}>
        {deafened ? <HeadphoneOff /> : <Headphones />}
      </ControlButton>
      <SpeakerControl connected={connected} />
      {canScreen && (
        <ControlButton
          label={sharing ? "Parar de compartilhar a tela" : "Compartilhar a tela"}
          active={sharing}
          disabled={!connected}
          onClick={() => void toggleScreenShare()}
        >
          {sharing ? <MonitorOff /> : <Monitor />}
        </ControlButton>
      )}
      <ControlButton
        label={camera ? "Desligar câmera" : "Ligar câmera"}
        active={camera}
        disabled={!connected}
        onClick={() => void toggleCamera()}
      >
        {camera ? <Video /> : <VideoOff />}
      </ControlButton>
      <SoundboardControl />
      {salaDeJogos && canSend && (
        <ControlButton label="Jogar junto (abre uma sala na Sala de Jogos e chama a call)" onClick={() => playTogether(channelId, salaDeJogos)}>
          <Gamepad2 />
        </ControlButton>
      )}
      <ControlButton
        label={captionsView ? "Esconder legendas" : "Mostrar legendas"}
        active={captionsView}
        onClick={() => useSettings.getState().set({ captionsView: !captionsView })}
      >
        <CaptionsIcon />
      </ControlButton>
      <ControlButton
        label={watchButtonLabel(watch)}
        active={watch.areaVisible}
        badge={watch.active && !watch.playerVisible}
        onClick={() => toggleWatch(channelId, watch)}
      >
        <Tv />
      </ControlButton>
      <ControlButton label="Sair da chamada" danger solid onClick={() => void leaveVoice()}>
        <PhoneOff />
        <span className="control-text">Sair da call</span>
      </ControlButton>
    </div>
  );
}

/**
 * Viva-voz (Android): o Chrome decide por onde sai o som da chamada pelo "microfone" escolhido,
 * que lá vem como "Speakerphone" (alto-falante), "Headset earpiece" (o fone de ouvido do celular),
 * "Wired headset", "Bluetooth headset" ou "USB audio". No padrão ele usa o fone conectado e, sem fone,
 * o alto-falante: por isso a chamada já começa no viva-voz.
 */
function SpeakerControl({ connected }: { connected: boolean }) {
  const micId = useSettings((s) => s.micDeviceId);
  const [route, setRoute] = useState<{ speaker: string; earpiece: string; headset: boolean } | null>(null);
  useEffect(() => {
    if (!connected || !/Android/.test(navigator.userAgent)) return;
    let hadHeadset = false;
    const refresh = () =>
      void listDevices("audioinput").then((mics) => {
        const speaker = mics.find((d) => /speaker/i.test(d.label))?.deviceId;
        const earpiece = mics.find((d) => /earpiece/i.test(d.label))?.deviceId;
        const headset = mics.some((d) => /wired|bluetooth|usb/i.test(d.label));
        setRoute(speaker && earpiece ? { speaker, earpiece, headset } : null);
        // Fone conectado (no começo da chamada ou no meio): o som vai para ele, como num app de ligação,
        // mesmo que o viva-voz ou o fone do celular tenham ficado salvos de antes.
        const s = useSettings.getState();
        if (headset && !hadHeadset && s.micDeviceId && (s.micDeviceId === speaker || s.micDeviceId === earpiece)) {
          s.set({ micDeviceId: null });
        }
        hadHeadset = headset;
      });
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh); // fone conectado no meio da chamada
    return () => navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, [connected]);
  if (!route) return null;
  const on = micId === route.speaker || (!micId && !route.headset);
  // Desligar com fone conectado volta ao padrão (o fone); sem fone, vai para o fone de ouvido do celular.
  const next = on ? (route.headset ? null : route.earpiece) : route.speaker;
  return (
    <ControlButton
      label={on ? "Desligar viva-voz" : "Ligar viva-voz"}
      active={on}
      onClick={() => useSettings.getState().set({ micDeviceId: next })}
    >
      <Volume2 />
    </ControlButton>
  );
}

function ControlButton({
  label,
  active,
  danger,
  solid,
  badge,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  solid?: boolean;
  /** Pontinho âmbar: algo acontecendo que você não está vendo. */
  badge?: boolean;
  disabled?: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="control-btn"
      data-active={active || undefined}
      data-badge={badge || undefined}
      data-danger={danger || undefined}
      data-solid={solid || undefined}
      aria-pressed={active}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
  );
}
