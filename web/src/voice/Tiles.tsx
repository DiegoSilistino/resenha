import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  Eye,
  EyeOff,
  Maximize,
  Minimize,
  MicOff,
  HeadphoneOff,
  Pin,
  PinOff,
  SlidersHorizontal,
  SquareArrowOutUpRight,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Track, type Participant, type RemoteVideoTrack, type VideoTrack } from "livekit-client";
import { outranks, roleBelow, type VoiceModerateBody } from "@resenha/shared";
import { placePopover } from "../chat/popover.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Submenu } from "../components/UserMenu.tsx";
import { api } from "../lib/api.ts";
import { desktop } from "../lib/desktop.ts";
import { nicknameIn, rodaPerms, useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { setFocused, setWatching, toggleDeafen, toggleMute, toggleStreamMuted, useVoice } from "./controller.ts";
import { SignalIcon } from "./SignalIcon.tsx";
import { useVoiceModTarget, VoiceModActions } from "./VoiceModActions.tsx";
import { PLAY_MARK_MS } from "./soundboard.ts";
import { popOutScreen } from "./streamWindow.ts";

/** Fecha o painel ao clicar fora dele ou apertar Esc. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", esc);
    };
  }, [ref, open, close]);
}

/**
 * Painel de volume solto na tela (position: fixed), colado no botão. Preso dentro do
 * quadradinho, ele era cortado pela borda e ficava pela metade nos quadros pequenos.
 */
function usePopPosition(box: RefObject<HTMLElement | null>, pop: RefObject<HTMLElement | null>, open: boolean) {
  const version = useVoice((s) => s.version); // a grade mudou: o botão pode ter saído do lugar
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const anchor = box.current?.querySelector("button");
      if (anchor && pop.current) setPos(placePopover(anchor, pop.current.offsetWidth, pop.current.offsetHeight));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, version, box, pop]);
  return pos ?? { visibility: "hidden" as const };
}

function VideoView({
  track,
  mirror,
  contain,
  onElement,
}: {
  track: VideoTrack;
  mirror?: boolean;
  contain?: boolean;
  /** Recebe o elemento <video> (para medir a qualidade recebida). */
  onElement?: (el: HTMLVideoElement | null) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    onElement?.(el);
    return () => {
      track.detach(el);
      onElement?.(null);
    };
  }, [track, onElement]);
  return (
    <video
      ref={ref}
      className="tile-video"
      data-mirror={mirror || undefined}
      data-contain={contain || undefined}
      autoPlay
      playsInline
      muted
    />
  );
}

export function ParticipantTile({ participant, channelId }: { participant: Participant; channelId: string }) {
  const userId = participant.identity;
  const user = useApp((s) => s.users[userId]);
  const member = useApp((s) => s.voice[channelId]?.find((m) => m.userId === userId));
  const speaking = useVoice((s) => !!s.speaking[userId]);
  const ping = useVoice((s) => s.pings[userId]);
  useVoice((s) => s.version); // redesenha quando a sala muda

  const cam = participant.getTrackPublication(Track.Source.Camera);
  const camTrack = cam && !cam.isMuted ? (cam.track as VideoTrack | undefined) : undefined;
  const mic = participant.getTrackPublication(Track.Source.Microphone);
  const micOff = !mic || mic.isMuted;
  const nickname = useApp((s) => nicknameIn(s, channelId, userId));
  const name = nickname ?? user?.displayName ?? participant.name ?? "…";
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  return (
    <div
      className="tile"
      data-speaking={speaking || undefined}
      data-video={!!camTrack || undefined}
      style={user ? ({ "--tint": user.avatarColor } as React.CSSProperties) : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {menu && <TileMenu userId={userId} name={name} channelId={channelId} self={participant.isLocal} at={menu} onClose={() => setMenu(null)} />}
      {camTrack ? (
        <VideoView track={camTrack} mirror={participant.isLocal} />
      ) : (
        <Avatar user={user} size={72} speaking={speaking} />
      )}
      <div className="tile-label">
        <span className="tile-name">
          {name}
          {participant.isLocal && " (você)"}
        </span>
        {member?.serverDeafened || member?.deafened ? (
          <HeadphoneOff size={14} data-forced={member.serverDeafened || undefined} aria-label={member.serverDeafened ? "sem som pela moderação" : "ensurdecido"} />
        ) : member?.serverMuted || micOff ? (
          <MicOff size={14} data-forced={member?.serverMuted || undefined} aria-label={member?.serverMuted ? "microfone desligado pela moderação" : "microfone desligado"} />
        ) : null}
        <SignalIcon quality={participant.connectionQuality} ping={ping} />
      </div>
      <SoundMark userId={userId} />
      {!participant.isLocal && <VolumeControl userId={userId} name={name} channelId={channelId} />}
    </div>
  );
}

const MENU_WIDTH = 240;

/**
 * Menu do clique direito (no celular, toque longo) no quadradinho de alguém na chamada, como o do Discord:
 * perfil, silenciar e volume, cargo e mover de sala, e a moderação de quem está abaixo de você.
 */
function TileMenu({
  userId,
  name,
  channelId,
  self,
  at,
  onClose,
}: {
  userId: string;
  name: string;
  channelId: string;
  self: boolean;
  at: { x: number; y: number };
  onClose(): void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useDismiss(panel, true, onClose);
  const me = useApp((s) => s.me);
  const channels = useApp((s) => s.channels);
  const rodaId = channels.find((c) => c.id === channelId)?.rodaId;
  const roda = useApp((s) => (rodaId ? s.rodas[rodaId] : undefined));
  const mod = useVoiceModTarget(channelId, userId);
  const muted = useVoice((s) => s.muted);
  const deafened = useVoice((s) => s.deafened);
  const volume = useSettings((s) => s.userVolumes[userId] ?? 1);

  useLayoutEffect(() => {
    const h = panel.current?.offsetHeight ?? 0;
    setPos({ top: Math.max(8, Math.min(at.y, innerHeight - h - 8)), left: Math.max(8, Math.min(at.x, innerWidth - MENU_WIDTH - 8)) });
    panel.current?.querySelector("button")?.focus();
  }, [at]);

  const admin = !!me && me.role === "admin";
  const canRole = !!roda && !!me && rodaPerms(roda, me).has("cargos") && outranks(roda, me.id, userId, admin);
  const givable = canRole ? roda.roles.filter((r) => roleBelow(roda, me.id, r, admin)) : [];
  const rooms = mod ? channels.filter((c) => c.rodaId === mod.rodaId && c.kind === "voice" && c.id !== channelId) : [];
  // perto da borda direita, os submenus abrem para a esquerda
  const flip = !!pos && pos.left + MENU_WIDTH * 2 > innerWidth;

  const moderate = (body: VoiceModerateBody) => void api.moderateVoice(userId, body).catch((err) => toast.fromError(err));
  const done = (task: () => void) => {
    onClose();
    task();
  };
  const check = (label: string, on: boolean, toggle: () => void, danger = false) => (
    <button type="button" role="menuitemcheckbox" aria-checked={on} data-danger={danger || undefined} onClick={toggle}>
      {label}
    </button>
  );

  function onKeyDown(e: ReactKeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    // só os itens à vista: o submenu fechado não entra na conta
    const items = [...panel.current!.querySelectorAll("button")].filter((b) => b.getClientRects().length > 0);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  }

  return createPortal(
    <div
      ref={panel}
      className="mute-menu tile-menu"
      role="menu"
      aria-label={`Opções de ${name}`}
      data-flip={flip || undefined}
      style={pos ? { top: pos.top, left: pos.left, width: MENU_WIDTH } : { visibility: "hidden", width: MENU_WIDTH }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation(); // pelo portal, o evento subiria até o quadradinho e reabriria o menu
      }}
    >
      <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().openProfile(userId))}>
        Perfil
      </button>
      <hr />
      {self ? (
        <>
          {check("Silenciar", muted || deafened, toggleMute)}
          {check("Desativar áudio", deafened, toggleDeafen)}
          {roda && me && (
            <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().setNicknameRoda(roda.id))}>
              Mudar apelido na roda
            </button>
          )}
        </>
      ) : (
        <>
          {/* shortcut: silenciar zera o volume e reativar volta a 100% (perde um volume diferente escolhido antes) */}
          {check("Silenciar", volume === 0, () => useSettings.getState().setUserVolume(userId, volume === 0 ? 1 : 0))}
          <label className="tile-menu-volume">
            <span>Volume da voz: {Math.round(volume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(volume * 100)}
              onChange={(e) => useSettings.getState().setUserVolume(userId, Number(e.target.value) / 100)}
            />
          </label>
        </>
      )}
      {(givable.length > 0 || rooms.length > 0) && <hr />}
      {givable.length > 0 && (
        <Submenu label="Cargo">
          {givable.map((r) => (
            <button
              key={r.id}
              type="button"
              role="menuitemradio"
              aria-checked={roda!.members[userId] === r.id}
              onClick={() => done(() => void api.setMemberRole(roda!.id, userId, r.id).catch((err) => toast.fromError(err)))}
            >
              <span>
                <span className="status-dot" style={{ background: r.color }} aria-hidden="true" /> {r.name}
              </span>
            </button>
          ))}
        </Submenu>
      )}
      {rooms.length > 0 && (
        <Submenu label="Mover para">
          {rooms.map((c) => (
            <button key={c.id} type="button" role="menuitem" onClick={() => done(() => moderate({ action: "move", channelId: c.id }))}>
              {c.name}
            </button>
          ))}
        </Submenu>
      )}
      {mod && (
        <>
          <hr />
          {check("Silenciar voz no servidor", !!mod.member.serverMuted, () => moderate({ action: mod.member.serverMuted ? "unmute" : "mute" }), true)}
          {check("Desativar áudio no servidor", !!mod.member.serverDeafened, () => moderate({ action: mod.member.serverDeafened ? "undeafen" : "deafen" }), true)}
          <button type="button" role="menuitem" data-danger onClick={() => done(() => moderate({ action: "disconnect" }))}>
            Desconectar da chamada
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

/** Figurinha do som que a pessoa acabou de tocar na mesa de sons (some sozinha). */
function SoundMark({ userId }: { userId: string }) {
  const play = useVoice((s) => s.soundPlays[userId]);
  const sound = play?.sound;
  const [, expire] = useState(0);
  const left = play ? play.at + PLAY_MARK_MS - Date.now() : 0;
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => expire((n) => n + 1), left);
    return () => clearTimeout(t);
  }, [left, play?.at]);
  if (!sound || left <= 0) return null;
  return (
    <span key={play!.at} className="sound-mark" role="status" title={`Tocou "${sound.name}"`}>
      <span aria-hidden="true">{sound.emoji}</span>
      <span className="sr-only">tocou o som {sound.name}</span>
    </span>
  );
}

function VolumeControl({ userId, name, channelId }: { userId: string; name: string; channelId: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useDismiss(box, open, () => setOpen(false));
  const popStyle = usePopPosition(box, pop, open);
  const volume = useSettings((s) => s.userVolumes[userId] ?? 1);
  return (
    <div className="tile-volume" ref={box} data-open={open || undefined}>
      <button
        type="button"
        className="icon-btn"
        aria-expanded={open}
        aria-label={`Volume da voz de ${name}`}
        title={`Volume da voz de ${name}`}
        onClick={() => setOpen((o) => !o)}
      >
        <SlidersHorizontal size={16} />
      </button>
      {open && (
        <div className="volume-pop" ref={pop} style={popStyle}>
          <label className="volume-pop-slider">
            <span>
              Voz de {name}: {Math.round(volume * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(volume * 100)}
              onChange={(e) => useSettings.getState().setUserVolume(userId, Number(e.target.value) / 100)}
            />
          </label>
          <VoiceModActions channelId={channelId} userId={userId} />
        </div>
      )}
    </div>
  );
}

interface VideoStats {
  width: number;
  height: number;
  fps: number;
  mbps: number;
}

/** Mede o que está chegando de fato: resolução e quadros exibidos, e a taxa de dados do LiveKit. */
function useVideoStats(el: HTMLVideoElement | null, track: VideoTrack | undefined): VideoStats | null {
  const [stats, setStats] = useState<VideoStats | null>(null);
  useEffect(() => {
    if (!el || !track) {
      setStats(null);
      return;
    }
    let lastFrames = el.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
    let lastAt = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const frames = el.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
      const fps = ((frames - lastFrames) * 1000) / Math.max(1, now - lastAt);
      lastFrames = frames;
      lastAt = now;
      setStats({
        width: el.videoWidth,
        height: el.videoHeight,
        fps: Math.max(0, Math.round(fps)),
        mbps: track.currentBitrate / 1_000_000,
      });
    }, 1_000);
    return () => clearInterval(id);
  }, [el, track]);
  return stats;
}

function formatStats(s: VideoStats): string {
  const parts = [`${s.height}p`, `${s.fps} fps`];
  if (s.mbps > 0) parts.push(`${s.mbps.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} Mbps`);
  return parts.join(" · ");
}

/**
 * Tela de alguém, como no Discord: antes de clicar em Assistir é só um quadradinho (nada de
 * vídeo chegando); assistindo, mostra o vídeo, e clicar nele fixa no quadro grande.
 * A sua própria tela aparece direto (não gasta internet).
 */
export function ScreenTile({ participant, focused = false }: { participant: Participant; focused?: boolean }) {
  const id = participant.identity;
  const user = useApp((s) => s.users[id]);
  const watched = useVoice((s) => participant.isLocal || !!s.watching[id]);
  const ref = useRef<HTMLDivElement>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  useVoice((s) => s.version);
  const pub = participant.getTrackPublication(Track.Source.ScreenShare);
  const track = pub?.track as VideoTrack | undefined;
  const stats = useVideoStats(videoEl, watched ? track : undefined);
  // O som da tela é uma faixa à parte: só existe se a pessoa marcou "compartilhar áudio".
  const hasAudio = !!participant.getTrackPublication(Track.Source.ScreenShareAudio);
  const fullscreen = useIsFullscreen(ref);
  if (!track) return null;
  const name = user?.displayName ?? participant.name ?? "Alguém";
  const title = participant.isLocal ? "Sua tela" : `Tela de ${name}`;
  const label = (
    <div className="tile-label">
      <span className="live-chip">ao vivo</span>
      <span className="tile-name">{title}</span>
    </div>
  );

  if (!watched) {
    return (
      <div className="screen-tile" data-idle>
        <button type="button" className="btn btn-primary btn-small" onClick={() => setWatching(id, true)}>
          <Eye size={16} aria-hidden="true" />
          Assistir
        </button>
        {label}
      </div>
    );
  }

  // Já em tela cheia, o mesmo botão sai dela (antes só o Esc saía).
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const el = ref.current;
    const video = videoEl as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (el?.requestFullscreen) {
      void el
        .requestFullscreen()
        .then(() => {
          // celular em pé: vira de lado para a tela (deitada) ocupar a tela toda; sai sozinho ao fechar
          const wide = !video || video.videoWidth >= video.videoHeight;
          const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          if (wide) return orientation.lock?.("landscape");
        })
        .catch(() => undefined);
    } else if (video?.webkitEnterFullscreen) {
      // iPhone: o Safari não põe um <div> em tela cheia, só o próprio <video> (player nativo),
      // e pausa o vídeo ao sair dele
      video.addEventListener("webkitendfullscreen", () => void video.play().catch(() => undefined), { once: true });
      video.webkitEnterFullscreen();
    }
  }
  const onVideo = (e: React.MouseEvent) => !(e.target as Element).closest(".screen-controls");

  return (
    <div
      className="screen-tile"
      ref={ref}
      data-focused={focused || undefined}
      title={focused || fullscreen ? undefined : "Clique para fixar no centro"}
      onClick={(e) => {
        if (!focused && !fullscreen && onVideo(e)) setFocused(id);
      }}
      onDoubleClick={(e) => {
        // no quadro grande, duplo clique no vídeo alterna a tela cheia (como no YouTube); nos botões, não
        if ((focused || fullscreen) && onVideo(e)) toggleFullscreen();
      }}
    >
      <VideoView track={track} contain onElement={setVideoEl} />
      <ScreenViewers streamerId={id} />
      {label}
      {stats && stats.height > 0 && (
        <span
          className="screen-stats"
          title={`${stats.width}×${stats.height}, ${participant.isLocal ? "enviando" : "recebendo"} agora`}
        >
          {formatStats(stats)}
        </span>
      )}
      <div className="screen-controls">
        {!participant.isLocal && hasAudio && <StreamVolume userId={id} name={name} />}
        {/* em tela cheia somem: trocar de lugar recriaria o quadro e sairia da tela cheia */}
        {!fullscreen && (
          <button
            type="button"
            className="icon-btn"
            aria-label={focused ? "Desafixar (voltar para a grade)" : "Fixar no centro"}
            title={focused ? "Desafixar (voltar para a grade)" : "Fixar no centro"}
            onClick={() => setFocused(focused ? null : id)}
          >
            {focused ? <PinOff size={18} /> : <Pin size={18} />}
          </button>
        )}
        {!fullscreen && !participant.isLocal && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Parar de assistir"
            title="Parar de assistir"
            onClick={() => setWatching(id, false)}
          >
            <EyeOff size={18} />
          </button>
        )}
        {!fullscreen && !participant.isLocal && desktop?.streamWindow && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Abrir em outra janela"
            title="Abrir em outra janela"
            onClick={() => popOutScreen(id, track as RemoteVideoTrack, title)}
          >
            <SquareArrowOutUpRight size={18} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
          title={fullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia (ou duplo clique no vídeo)"}
          onClick={toggleFullscreen}
        >
          {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      </div>
    </div>
  );
}

/** Cabe no menor quadro da grade (150 px) junto com o olho e o "+N". */
const MAX_VIEWER_FACES = 3;

/** Quem está assistindo a tela, como no Discord: os rostinhos no topo e o nome ao passar o mouse. */
function ScreenViewers({ streamerId }: { streamerId: string }) {
  const peerWatching = useVoice((s) => s.peerWatching);
  const users = useApp((s) => s.users);
  const ids = Object.keys(peerWatching).filter((v) => peerWatching[v]!.includes(streamerId));
  if (ids.length === 0) return null;
  const names = ids.map((v) => users[v]?.displayName ?? "Alguém");
  const shown = ids.slice(0, MAX_VIEWER_FACES);
  return (
    <div className="screen-viewers">
      <Eye size={14} aria-hidden="true" />
      <span aria-hidden="true" title={names.join(", ")}>
        {ids.length}
      </span>
      <span className="sr-only">Assistindo: {names.join(", ")}</span>
      <span className="screen-viewers-faces">
        {shown.map((v, i) => (
          <span key={v} title={names[i]}>
            <Avatar user={users[v]} size={22} plain />
          </span>
        ))}
        {ids.length > shown.length && (
          <span className="screen-viewers-more" title={names.slice(shown.length).join(", ")} aria-hidden="true">
            +{ids.length - shown.length}
          </span>
        )}
      </span>
    </div>
  );
}

/** Este elemento está em tela cheia agora? (acompanha também o Esc e o F11 do navegador) */
export function useIsFullscreen(ref: RefObject<HTMLElement | null>): boolean {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(!!ref.current && document.fullscreenElement === ref.current);
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [ref]);
  return full;
}

/**
 * Volume do som da tela de uma pessoa (jogo, vídeo), separado da voz dela.
 * Fica no próprio vídeo, inclusive em tela cheia.
 */
function StreamVolume({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useDismiss(box, open, () => setOpen(false));
  const popStyle = usePopPosition(box, pop, open);
  const volume = useSettings((s) => s.streamVolumes[userId] ?? 1);
  const muted = useVoice((s) => !!s.streamMuted[userId]);
  const silent = muted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const label = `Som da tela de ${name}`;

  return (
    <div className="stream-volume" ref={box} data-muted={silent || undefined} data-open={open || undefined}>
      <button
        type="button"
        className="icon-btn"
        aria-expanded={open}
        aria-label={`${label}${silent ? " (silenciado)" : ""}`}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon size={18} />
      </button>
      {open && (
        <div className="volume-pop stream-volume-pop" ref={pop} style={popStyle}>
          <label className="stream-volume-slider">
            <span>
              {label}: {muted ? "silenciado" : `${Math.round(volume * 100)}%`}
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(volume * 100)}
              onChange={(e) => {
                useSettings.getState().setStreamVolume(userId, Number(e.target.value) / 100);
                if (muted) toggleStreamMuted(userId); // mexer no volume já reativa o som
              }}
            />
          </label>
          <div className="stream-volume-actions">
            <button type="button" className="btn btn-small" onClick={() => toggleStreamMuted(userId)}>
              {muted ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
              {muted ? "Ativar som" : "Silenciar"}
            </button>
            {volume !== 1 && (
              <button
                type="button"
                className="btn btn-small btn-ghost"
                onClick={() => useSettings.getState().setStreamVolume(userId, 1)}
              >
                Voltar a 100%
              </button>
            )}
          </div>
          <small>Só muda o que você ouve. A voz de {name} continua no volume dela.</small>
        </div>
      )}
    </div>
  );
}
