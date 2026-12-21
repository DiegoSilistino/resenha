import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Link } from "react-router";
import { ExternalLink, ListPlus, Maximize, Maximize2, Minimize, Pause, Play, Settings, SkipForward, Square, Volume2, X } from "lucide-react";
import { WATCH_RATES, watchPositionAt, youTubeWatchUrl, type WatchClientAction, type WatchState } from "@resenha/shared";
import { clock, realtime } from "../lib/realtime.ts";
import { formatDuration } from "../lib/format.ts";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { useVoice } from "../voice/controller.ts";
import { useIsFullscreen } from "../voice/Tiles.tsx";
import { useWatchSlot } from "./slot.ts";
import { WatchPanel } from "./WatchPanel.tsx";
import { useWatchUi, useWatchVisibility } from "./visibility.ts";
import { loadYouTubeApi, YT_STATE, type CaptionTrack, type YTPlayer } from "./youtube.ts";

/** Diferença tolerada entre o seu player e o relógio do servidor antes de corrigir. */
const DRIFT_PLAYING_S = 1.5;
const DRIFT_PAUSED_S = 1;
/** Mouse parado por este tempo em tela cheia esconde os controles. */
const IDLE_MS = 2_500;

export function WatchDock() {
  const channelId = useVoice((s) => (s.status !== "idle" ? s.channelId : null));
  const state = useApp((s) => (channelId ? s.watch[channelId] : undefined));
  const { playerVisible, sessionId } = useWatchVisibility(channelId, state);
  // Escondido = o player é desmontado: sem som e sem gastar internet.
  if (!channelId || !state?.current || !playerVisible || !sessionId) return null;
  return <Dock state={state} sessionId={sessionId} />;
}

function Dock({ state, sessionId }: { state: WatchState; sessionId: string }) {
  const slot = useWatchSlot((s) => s.slot);
  const style = useSlotStyle(slot);
  const dockRef = useRef<HTMLElement>(null);
  const fullscreen = useIsFullscreen(dockRef);
  // Tela cheia: os controles somem com o mouse parado e voltam ao mexer ou tocar, como num player de vídeo.
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef(0);
  const tapWakes = useRef(false);
  const wake = (e: PointerEvent<HTMLElement>) => {
    if (!fullscreen) return;
    setIdle(false);
    clearTimeout(idleTimer.current);
    // em cima dos controles ou da fila, continuam à mostra
    if (!(e.target as Element).closest(".watch-controls, .watch-drawer, .watch-settings")) idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => {
    if (!fullscreen) return;
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
    return () => {
      clearTimeout(idleTimer.current);
      setIdle(false);
    };
  }, [fullscreen]);
  /** Por cima do vídeo: a gaveta do link e da fila ou o menu da engrenagem (fechados, não tampam nada). */
  const [panel, setPanel] = useState<"queue" | "settings" | null>(null);
  const toggle = (p: "queue" | "settings") => setPanel(panel === p ? null : p);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const loadedItemRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [duration, setDuration] = useState(0);
  const [, setTick] = useState(0);

  const volume = useSettings((s) => s.watchVolume);
  const captions = useSettings((s) => s.watchCaptions);
  const [tracks, setTracks] = useState<CaptionTrack[]>([]);
  const miniWidth = useSettings((s) => s.watchMiniWidth);
  const deafened = useVoice((s) => s.deafened);

  const send = useCallback((action: WatchClientAction) => {
    realtime.send({ type: "watch", channelId: stateRef.current.channelId, action });
  }, []);
  /** Posição sendo arrastada na barra (só vai ao servidor quando solta). */
  const [scrub, setScrub] = useState<number | null>(null);
  const commitScrub = () => {
    if (scrub === null) return;
    send({ kind: "seek", seconds: scrub });
    setScrub(null);
  };

  /** Alinha o player com o estado do servidor. Roda a cada mudança e a cada segundo. */
  const sync = useCallback(() => {
    const p = playerRef.current;
    const s = stateRef.current;
    if (!p || !s.current) return;
    const expected = watchPositionAt(s, clock.serverNow());

    if (loadedItemRef.current !== s.current.id) {
      loadedItemRef.current = s.current.id;
      setDuration(0);
      setTracks([]); // as do vídeo novo chegam pelo onApiChange
      const opts = { videoId: s.current.videoId, startSeconds: expected };
      if (s.playing) p.loadVideoById(opts);
      else p.cueVideoById(opts);
      return;
    }

    if (p.getPlaybackRate() !== s.rate) p.setPlaybackRate(s.rate);
    const ps = p.getPlayerState();
    const now = p.getCurrentTime();
    const d = p.getDuration();
    if (d > 0) setDuration(d);
    const canSeek = ps === YT_STATE.PLAYING || ps === YT_STATE.PAUSED || ps === YT_STATE.CUED;

    if (s.playing) {
      if (ps === YT_STATE.ENDED) return; // aguardando o servidor avançar a fila
      if (ps !== YT_STATE.PLAYING && ps !== YT_STATE.BUFFERING) p.playVideo();
      if (canSeek && Math.abs(now - expected) > DRIFT_PLAYING_S) p.seekTo(expected, true);
    } else {
      if (ps === YT_STATE.PLAYING || ps === YT_STATE.BUFFERING) p.pauseVideo();
      if (canSeek && Math.abs(now - expected) > DRIFT_PAUSED_S) p.seekTo(expected, true);
    }
  }, []);

  /**
   * Liga a legenda escolhida se o vídeo tiver essa faixa; senão desliga. Sem isso o YouTube
   * liga sozinho a legenda quando o vídeo não é no idioma do navegador.
   */
  const applyCaptions = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      const all = p.getOption("captions", "tracklist") ?? [];
      // a manual e a gerada automaticamente podem ter o mesmo idioma: o YouTube escolhe entre elas
      const list = all.filter((t, i) => all.findIndex((u) => u.languageCode === t.languageCode) === i);
      setTracks(list);
      const lang = useSettings.getState().watchCaptions;
      p.setOption("captions", "track", list.some((t) => t.languageCode === lang) ? { languageCode: lang } : {});
    } catch {
      // API fora da documentação: se o YouTube mudá-la, o vídeo segue tocando, só sem o menu de legendas
    }
  }, []);

  // Cria o player uma vez.
  useEffect(() => {
    let destroyed = false;
    const mount = document.createElement("div");
    hostRef.current?.appendChild(mount);
    loadYouTubeApi()
      .then((YT) => {
        if (destroyed) return;
        playerRef.current = new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: {
            controls: 0, // os controles são nossos: toda ação passa pelo servidor
            disablekb: 1,
            rel: 0,
            playsinline: 1,
            iv_load_policy: 3,
            fs: 0,
            origin: location.origin,
          },
          events: {
            onReady: () => setReady(true),
            onAutoplayBlocked: () => setBlocked(true),
            onApiChange: applyCaptions,
            onStateChange: (e) => {
              if (e.data === YT_STATE.PLAYING) setBlocked(false);
              const cur = stateRef.current.current;
              if (e.data === YT_STATE.ENDED && cur && loadedItemRef.current === cur.id) {
                send({ kind: "ended", itemId: cur.id });
              }
            },
            onError: () => {
              const cur = stateRef.current.current;
              if (!cur) return;
              toast.error(`Não foi possível tocar "${cur.title}". Pulando.`);
              send({ kind: "ended", itemId: cur.id });
            },
          },
        });
      })
      .catch((err: Error) => toast.error(err.message));
    const host = hostRef.current;
    return () => {
      destroyed = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      loadedItemRef.current = null;
      host?.replaceChildren(); // não deixa div órfã empurrando o próximo player
      setReady(false);
    };
  }, [send, applyCaptions]);

  useEffect(() => {
    if (ready) applyCaptions();
  }, [ready, captions, applyCaptions]);

  useEffect(() => {
    if (ready) sync();
  }, [ready, state, sync]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      sync();
      setTick((t) => t + 1); // atualiza a barra de progresso
    }, 1_000);
    return () => clearInterval(id);
  }, [ready, sync]);

  useEffect(() => {
    if (ready) playerRef.current?.setVolume(deafened ? 0 : volume);
  }, [ready, volume, deafened]);

  // Se o navegador não deixar tocar sozinho, mostra um botão para tocar junto.
  useEffect(() => {
    if (!ready || !state.playing) return;
    const id = setTimeout(() => {
      const ps = playerRef.current?.getPlayerState();
      if (ps === YT_STATE.UNSTARTED || ps === YT_STATE.CUED) setBlocked(true);
    }, 4_000);
    return () => clearTimeout(id);
  }, [ready, state.playing, state.current?.id]);

  const current = state.current!;
  const position = Math.min(watchPositionAt(state, clock.serverNow()), duration || Infinity);
  const mini = !style;

  // O player inteiro (vídeo e controles) vai para a tela cheia; o mesmo botão sai dela.
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else
      void dockRef.current
        ?.requestFullscreen()
        // celular em pé: vira de lado, como na tela transmitida
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
        .catch(() => undefined);
  };

  return (
    <section
      ref={dockRef}
      className="watch-dock"
      data-mini={mini || undefined}
      style={mini ? ({ "--watch-mini-w": `${miniWidth}px` } as CSSProperties) : style}
      aria-label="Assistir juntos"
      data-idle={(fullscreen && idle) || undefined}
      onPointerMove={wake}
      onPointerDown={wake}
    >
      <div className="watch-video">
        <div ref={hostRef} className="watch-iframe-host" />
        {/* clicar no iframe pausaria só o seu player (e o sync desfazia): esta camada pausa para todos.
            Também percebe o mouse que o iframe engoliria, para os controles da tela cheia */}
        <div
          className="watch-catcher"
          // controles escondidos (toque na tela cheia): o primeiro toque só os mostra, como num player de vídeo
          onPointerDown={() => {
            tapWakes.current = fullscreen && idle;
          }}
          onClick={() => !tapWakes.current && send({ kind: state.playing ? "pause" : "resume" })}
        />
        {mini && <MiniResize />}
        {mini && (
          <Link
            to={`/c/${state.channelId}`}
            state={{ showCall: true }}
            className="icon-btn watch-expand"
            aria-label="Voltar o vídeo para a tela da call"
            title="Voltar para a call"
          >
            <Maximize2 size={16} />
          </Link>
        )}
        {panel === "queue" && !mini && (
          <div className="watch-drawer" onKeyDown={(e) => e.key === "Escape" && setPanel(null)}>
            <WatchPanel channelId={state.channelId} state={state} />
          </div>
        )}
        {panel === "settings" && !mini && (
          <div className="watch-settings" role="group" aria-label="Configurações do vídeo" onKeyDown={(e) => e.key === "Escape" && setPanel(null)}>
            <label>
              <span>
                Velocidade <small>(para todos)</small>
              </span>
              <select value={state.rate} onChange={(e) => send({ kind: "rate", rate: Number(e.target.value) })}>
                {WATCH_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r === 1 ? "Normal" : `${r.toLocaleString("pt-BR")}×`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                Legenda <small>(só para você)</small>
              </span>
              <select
                value={tracks.some((t) => t.languageCode === captions) ? captions : ""}
                disabled={!tracks.length}
                onChange={(e) => useSettings.getState().set({ watchCaptions: e.target.value })}
              >
                <option value="">{tracks.length ? "Desativada" : "Nenhuma neste vídeo"}</option>
                {tracks.map((t) => (
                  <option key={t.languageCode} value={t.languageCode}>
                    {t.displayName}
                  </option>
                ))}
              </select>
            </label>
            <p>Qualidade: automática. O YouTube escolhe pela internet de cada um, sem atrapalhar os outros.</p>
          </div>
        )}
        {blocked && (
          <button
            type="button"
            className="watch-unblock"
            onClick={() => {
              playerRef.current?.playVideo();
              setBlocked(false);
              sync();
            }}
          >
            <Play size={20} /> Tocar junto com a turma
          </button>
        )}
      </div>

      <div className="watch-controls">
        <button
          type="button"
          className="icon-btn"
          onClick={() => send({ kind: state.playing ? "pause" : "resume" })}
          aria-label={state.playing ? "Pausar para todos" : "Continuar para todos"}
        >
          {state.playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button type="button" className="icon-btn" onClick={() => send({ kind: "skip" })} aria-label="Pular vídeo">
          <SkipForward size={18} />
        </button>

        <div className="watch-meta">
          {mini ? (
            <Link to={`/c/${state.channelId}`} state={{ showCall: true }} className="watch-title" title={current.title}>
              {current.title}
            </Link>
          ) : (
            <span className="watch-title" title={current.title}>
              {current.title}
            </span>
          )}
          <input
            type="range"
            className="watch-progress"
            min={0}
            max={Math.max(1, Math.floor(duration))}
            step={1}
            value={Math.floor(scrub ?? position)}
            disabled={!duration}
            aria-label="Posição do vídeo"
            aria-valuetext={formatDuration(scrub ?? position)}
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={commitScrub}
            onKeyUp={commitScrub}
            onBlur={commitScrub}
          />
        </div>
        <span className="watch-time">
          {formatDuration(scrub ?? position)}
          {duration ? ` / ${formatDuration(duration)}` : ""}
        </span>

        {!mini && (
          <label className="watch-volume" title="Volume (só para você)">
            <Volume2 size={16} aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              aria-label="Volume do vídeo, só para você"
              onChange={(e) => useSettings.getState().set({ watchVolume: Number(e.target.value) })}
            />
          </label>
        )}
        {!mini && (
          <a
            className="icon-btn"
            href={youTubeWatchUrl(current.videoId)}
            target="_blank"
            rel="noreferrer"
            aria-label="Abrir no YouTube"
            title="Abrir no YouTube"
          >
            <ExternalLink size={16} />
          </a>
        )}
        {!mini && (
          <button
            type="button"
            className="icon-btn"
            aria-expanded={panel === "settings"}
            aria-label="Velocidade, legenda e qualidade"
            title="Velocidade, legenda e qualidade"
            onClick={() => toggle("settings")}
          >
            <Settings size={18} />
          </button>
        )}
        {!mini && (
          <button
            type="button"
            className="icon-btn watch-queue-btn"
            aria-expanded={panel === "queue"}
            aria-label={`Adicionar vídeo e ver a fila${state.queue.length ? ` (${state.queue.length} na fila)` : ""}`}
            title="Adicionar vídeo e ver a fila"
            onClick={() => toggle("queue")}
          >
            <ListPlus size={18} />
            {state.queue.length > 0 && <span className="watch-queue-count">{state.queue.length}</span>}
          </button>
        )}
        {!mini && document.fullscreenEnabled && (
          <button
            type="button"
            className="icon-btn"
            aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
            title={fullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia"}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          data-danger
          aria-label="Encerrar para todos"
          title="Encerrar para todos"
          onClick={() => {
            const queued = state.queue.length;
            if (queued > 0 && !confirm(`Encerrar para todos e limpar a fila (${queued} na fila)?`)) return;
            send({ kind: "clear" });
            useWatchUi.getState().setPanelOpen(state.channelId, false); // fecha tudo para quem encerrou
          }}
        >
          <Square size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Esconder só para você"
          title="Esconder só para você (continua para os outros)"
          onClick={() => useWatchUi.getState().hide(state.channelId, sessionId)}
        >
          <X size={18} />
        </button>
      </div>
    </section>
  );
}

/** Menor largura do mini player: o YouTube pede vídeo com pelo menos 200 px de altura. */
const MINI_MIN_W = 360;

/** Largura que cabe na tela (o mini player fica preso embaixo à direita, acima do campo de mensagem). */
function clampMiniWidth(w: number): number {
  const fitHeight = ((window.innerHeight - 180) * 16) / 9;
  return Math.round(Math.min(Math.max(MINI_MIN_W, w), window.innerWidth - 32, Math.max(MINI_MIN_W, fitHeight)));
}

/** Canto de cima à esquerda do mini player: como ele fica preso embaixo à direita, cresce para cima e para a esquerda. */
function MiniResize() {
  const start = useRef<{ x: number; y: number; w: number } | null>(null);
  const setWidth = (w: number) => useSettings.getState().set({ watchMiniWidth: clampMiniWidth(w) });
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    start.current = null;
    e.currentTarget.closest(".watch-dock")?.removeAttribute("data-resizing");
  };
  return (
    <button
      type="button"
      className="watch-resize"
      aria-label="Redimensionar o vídeo (arraste ou use as setas)"
      title="Arraste para redimensionar"
      onPointerDown={(e) => {
        const dock = e.currentTarget.closest(".watch-dock");
        if (!dock) return;
        start.current = { x: e.clientX, y: e.clientY, w: dock.getBoundingClientRect().width };
        e.currentTarget.setPointerCapture(e.pointerId);
        dock.setAttribute("data-resizing", ""); // o iframe do YouTube não engole o arraste
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const dx = s.x - e.clientX;
        const dy = ((s.y - e.clientY) * 16) / 9; // arrastar para cima também cresce, na proporção do vídeo
        setWidth(s.w + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        const step = ({ ArrowLeft: 40, ArrowUp: 40, ArrowRight: -40, ArrowDown: -40 } as Record<string, number>)[e.key];
        const dock = e.currentTarget.closest(".watch-dock");
        if (!step || !dock) return;
        e.preventDefault();
        setWidth(dock.getBoundingClientRect().width + step);
      }}
    />
  );
}

/**
 * Posiciona o dock exatamente sobre a vaga registrada (ou deixa o CSS do mini player agir).
 * Lê a posição a cada quadro e só re-renderiza quando ela muda: assim acompanha
 * redimensionamento, rolagem e avisos que empurram a vaga, sem depender de eventos.
 */
function useSlotStyle(slot: HTMLElement | null): CSSProperties | undefined {
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    if (!slot) {
      setRect(null);
      return;
    }
    let frame = 0;
    let last = "";
    const tick = () => {
      const r = slot.getBoundingClientRect();
      const key = `${r.top}|${r.left}|${r.width}|${r.height}`;
      if (key !== last) {
        last = key;
        // vaga escondida (ex.: o chat cobre a chamada em tela estreita): vira mini player
        setRect(r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [slot]);

  if (!slot || !rect) return undefined;
  return { position: "fixed", ...rect };
}
