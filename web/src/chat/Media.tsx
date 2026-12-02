import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Download, ExternalLink, Pause, Play, Volume2, VolumeX, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Attachment } from "@resenha/shared";
import { Modal } from "../components/Modal.tsx";
import { formatBytes, formatDuration } from "../lib/format.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { waveformOf } from "./waveform.ts";
import { NO_ZOOM, panBy, zoomAt, type ZoomView } from "./zoom.ts";

/** Foto do chat: clicar abre ampliada aqui mesmo (como no Discord); Ctrl+clique ou o botão do meio ainda abrem outra aba. */
export function ImageAttachment({ a }: { a: Attachment }) {
  const [open, setOpen] = useState(false);
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    setOpen(true);
  };
  return (
    <>
      <a href={a.url} target="_blank" rel="noreferrer" className="attachment-image" onClick={onClick}>
        <img src={a.url} alt={a.filename} loading="lazy" />
      </a>
      {open && (
        <Modal title={a.filename} onClose={() => setOpen(false)} bare>
          <figure className="lightbox">
            <ZoomableImage src={a.url} alt={a.filename} onClose={() => setOpen(false)} />
          </figure>
        </Modal>
      )}
    </>
  );
}

const ZOOM_STEP = 1.5;
const DOUBLE_TAP_MS = 300;

/** Foto ampliada com zoom: rodinha, pinça com dois dedos, arrastar para mover e duplo clique (ou toque) para alternar. */
function ZoomableImage({ src, alt, onClose }: { src: string; alt: string; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ZoomView>(NO_ZOOM);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const tap = useRef({ t: 0, x: 0, y: 0, moved: false });

  /** Aplica uma mudança com o tamanho da moldura e o ponto (da tela) convertido para dentro dela. */
  const change = (f: (v: ZoomView, px: number, py: number, w: number, h: number) => ZoomView, cx?: number, cy?: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setView((v) => f(v, (cx ?? r.left + r.width / 2) - r.left, (cy ?? r.top + r.height / 2) - r.top, r.width, r.height));
  };

  // Rodinha do mouse: ouvinte nativo (não passivo) para a página não rolar junto.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      setView((v) => zoomAt(v, factor, e.clientX - r.left, e.clientY - r.top, r.width, r.height));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) tap.current.moved = false;
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const ps = pointers.current;
    const prev = ps.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) tap.current.moved = true;
    const other = [...ps].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      // pinça: zoom pela mudança de distância entre os dedos, em volta do meio deles, e o meio arrasta
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const midX = (prev.x + other.x) / 2;
      const midY = (prev.y + other.y) / 2;
      if (before > 0) change((v, px, py, w, h) => panBy(zoomAt(v, after / before, px, py, w, h), dx / 2, dy / 2, w, h), midX, midY);
    } else {
      change((v, _px, _py, w, h) => panBy(v, dx, dy, w, h));
    }
    ps.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const wasSingle = pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    if (!wasSingle || tap.current.moved) return;
    const last = tap.current;
    const now = e.timeStamp;
    if (now - last.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
      change((v, px, py, w, h) => (v.scale > 1 ? NO_ZOOM : zoomAt(v, 2.5, px, py, w, h)), e.clientX, e.clientY);
      tap.current = { t: 0, x: 0, y: 0, moved: false };
    } else {
      tap.current = { t: now, x: e.clientX, y: e.clientY, moved: false };
    }
  };

  const zoomed = view.scale > 1;
  return (
    <>
      <div className="lightbox-frame">
        <div
          ref={box}
          className="lightbox-zoom"
          data-zoomed={zoomed || undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          />
        </div>
        <button type="button" className="lightbox-close" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">
          <X size={20} />
        </button>
      </div>
      <figcaption>
        <button type="button" className="link-btn" onClick={() => change((v, px, py, w, h) => zoomAt(v, 1 / ZOOM_STEP, px, py, w, h))} disabled={!zoomed}>
          <ZoomOut size={14} aria-hidden="true" /> Diminuir
        </button>
        <button type="button" className="link-btn" onClick={() => change((v, px, py, w, h) => zoomAt(v, ZOOM_STEP, px, py, w, h))}>
          <ZoomIn size={14} aria-hidden="true" /> Aumentar
        </button>
        <a href={src} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Abrir no navegador
        </a>
      </figcaption>
    </>
  );
}

/** Barras do desenho do áudio no chat. */
const WAVE_BARS = 40;
/** Acima disso (ex.: uma música enviada) o tocador não baixa o arquivo inteiro só para desenhar. */
const WAVE_MAX_BYTES = 2 * 1024 * 1024;
const FLAT_WAVE: number[] = new Array<number>(WAVE_BARS).fill(0.25);
/** Desenho já calculado de cada áudio: rolar a conversa e voltar não baixa de novo. */
const waves = new Map<string, Promise<{ bars: number[]; duration: number } | null>>();

function loadWave(url: string) {
  let wave = waves.get(url);
  if (!wave) {
    wave = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((buf) => new OfflineAudioContext(1, 1, 48_000).decodeAudioData(buf))
      .then((audio) => ({ bars: waveformOf(audio.getChannelData(0), WAVE_BARS), duration: audio.duration }))
      .catch(() => null); // sem o desenho o áudio toca igual, com barras retas
    waves.set(url, wave);
  }
  return wave;
}

// o volume escolhido vale para os próximos áudios desta sessão
let lastVolume = 1;

// shortcut: o áudio gravado no chat é reconhecido pelo nome que o Composer dá; para distinguir de verdade, marcar o anexo no servidor
const isVoiceNote = (a: Attachment) => /^Áudio\.\w+$/.test(a.filename);

/**
 * Áudio no chat (como no WhatsApp): tocar, o desenho do áudio (clique ou arraste nele para pular), o
 * tempo e o volume. Áudio gravado no chat não mostra nome nem tamanho; arquivo de áudio enviado mostra, com o baixar.
 */
export function AudioAttachment({ a }: { a: Attachment }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bars, setBars] = useState(FLAT_WAVE);
  /** Pulou para o fim só para o navegador medir a duração (webm sem duração). */
  const measuring = useRef(false);
  const [volume, setVolume] = useState(lastVolume);
  const [muted, setMuted] = useState(false);

  // curva perceptual, como nos sons do app: 50% no controle soa como metade
  const apply = (v: number, mute: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.volume = v ** 2;
    el.muted = mute;
  };

  useEffect(() => {
    if (a.size > WAVE_MAX_BYTES) return;
    let alive = true;
    void loadWave(a.url).then((wave) => {
      if (!alive || !wave) return;
      setBars(wave.bars);
      setDuration((d) => d || wave.duration); // webm gravado no navegador pode vir sem duração
    });
    return () => {
      alive = false;
    };
  }, [a.url, a.size]);

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => toast.error("Não deu para tocar esse áudio."));
    else el.pause();
  }

  const played = duration ? (time / duration) * WAVE_BARS : 0;
  return (
    <div className="voice-note">
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? "Pausar" : "Tocar"}>
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <div className="voice-note-body">
        <div className="voice-wave">
          {bars.map((h, i) => (
            <span key={i} style={{ height: `${Math.round(h * 100)}%` }} data-played={i < played || undefined} />
          ))}
          {/* invisível por cima das barras: clicar, arrastar e as setas do teclado mudam a posição */}
          <input
            type="range"
            className="voice-seek"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            disabled={!duration}
            aria-label="Posição do áudio"
            aria-valuetext={formatDuration(time)}
            onChange={(e) => {
              const t = Number(e.target.value);
              if (ref.current) ref.current.currentTime = t;
              setTime(t);
            }}
          />
        </div>
        {!isVoiceNote(a) && (
          <div className="voice-file">
            <span className="attachment-file-name">{a.filename}</span>
            <span>{formatBytes(a.size)}</span>
            <a href={a.url} download={a.filename} aria-label={`Baixar ${a.filename}`} title="Baixar">
              <Download size={14} />
            </a>
          </div>
        )}
      </div>
      <span className="voice-time">
        {playing || time > 0 ? formatDuration(time) : duration ? formatDuration(duration) : "--:--"}
      </span>
      <button
        type="button"
        className="icon-btn voice-mute"
        onClick={() => {
          setMuted(!muted);
          apply(volume, !muted);
        }}
        aria-label={muted ? "Ligar o som" : "Silenciar"}
        title={muted ? "Ligar o som" : "Silenciar"}
      >
        {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      {/* no celular some (não cabe ao lado do desenho): lá o volume é o dos botões do aparelho */}
      <input
        type="range"
        className="voice-volume"
        min={0}
        max={1}
        step={0.01}
        value={muted ? 0 : volume}
        aria-label="Volume"
        aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)}%`}
        onChange={(e) => {
          const v = Number(e.target.value);
          lastVolume = v;
          setVolume(v);
          setMuted(false);
          apply(v, false);
        }}
      />
      <audio
        ref={ref}
        src={a.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          // áudio gravado no navegador (webm) vem sem duração: pular para o fim faz o navegador medi-la
          if (el.duration === Infinity) {
            measuring.current = true;
            el.currentTime = 1e101;
          }
          setDuration((d) => (Number.isFinite(el.duration) ? el.duration : d));
          apply(volume, muted);
          // toca na saída de som escolhida nas configurações (fone, caixa…), como as chamadas
          const sink = useSettings.getState().speakerDeviceId;
          if (sink && "setSinkId" in el) void el.setSinkId(sink).catch(() => undefined);
        }}
        onDurationChange={(e) => {
          const el = e.currentTarget;
          if (!Number.isFinite(el.duration)) return;
          if (measuring.current) {
            measuring.current = false;
            el.currentTime = 0; // volta do fim depois da medição acima
          }
          setDuration(el.duration);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={(e) => {
          // como no WhatsApp: terminou, volta para o começo
          e.currentTarget.currentTime = 0;
          setTime(0);
        }}
      />
    </div>
  );
}
