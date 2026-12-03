import { useEffect, useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff } from "lucide-react";
import { MUTE_FOREVER, type NotifyLevel, type NotifyPref } from "@resenha/shared";
import { placePopover, usePopoverDismiss } from "../chat/popover.ts";
import { formatTime, sameDay } from "../lib/format.ts";
import { setNotifyPref } from "../lib/notify.ts";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";

const MIN = 60_000;
const DURATIONS = [
  { label: "Por 15 minutos", ms: 15 * MIN },
  { label: "Por 1 hora", ms: 60 * MIN },
  { label: "Por 3 horas", ms: 3 * 60 * MIN },
  { label: "Por 8 horas", ms: 8 * 60 * MIN },
  { label: "Por 24 horas", ms: 24 * 60 * MIN },
  { label: "Até eu reativar", ms: null },
];
const LEVELS: Record<NotifyLevel, string> = { all: "Todas as mensagens", mentions: "Apenas @menções", none: "Nada" };

/** "até 14:30", "até amanhã, 09:00" ou "até você reativar" (o silêncio mais longo com hora é de 24 horas). */
export function mutedUntilText(until: number, now = Date.now()): string {
  if (until >= MUTE_FOREVER) return "até você reativar";
  return sameDay(until, now) ? `até ${formatTime(until)}` : `até amanhã, ${formatTime(until)}`;
}

/** Silenciado agora; redesenha sozinho quando o tempo acaba. */
function useMutedNow(until: number | null): boolean {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const muted = until !== null && until > Date.now();
  useEffect(() => {
    if (!muted || until! >= MUTE_FOREVER) return;
    const timer = setTimeout(tick, until! - Date.now() + 100);
    return () => clearTimeout(timer);
  }, [muted, until]);
  return muted;
}

interface Props {
  /** Roda, sala, conversa ou pessoa. */
  id: string;
  name: string;
  /** Rodas e salas: escolher também do que avisar ali (todas, só menções, nada). */
  levels?: boolean;
  className?: string;
  size?: number;
  /** No perfil: o texto "Silenciar" no lugar do sino. */
  text?: boolean;
}

/** Sino que abre o menu de silenciar (por quanto tempo) e de avisos, como o do Discord. Vale em todos os aparelhos. */
export function MuteButton({ id, name, levels = false, className = "icon-btn header-action", size = 20, text = false }: Props) {
  const until = useApp((s) => s.notifyPrefs[id]?.mutedUntil ?? null);
  const muted = useMutedNow(until);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-label={text ? undefined : `Notificações de ${name}`}
        title={muted ? `Silenciado ${mutedUntilText(until!)}` : `Silenciar ou escolher os avisos de ${name}`}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        {text ? (muted ? "Silenciado" : "Silenciar") : muted ? <BellOff size={size} /> : <Bell size={size} />}
      </button>
      {anchor && <MuteMenu anchor={anchor} id={id} name={name} levels={levels} onClose={() => setAnchor(null)} />}
    </>
  );
}

/** Clique direito (no Android, toque longo) abre o mesmo menu onde está o mouse, como na roda do Discord. */
export function useMuteContextMenu(id: string, name: string) {
  const [open, setOpen] = useState<{ anchor: HTMLElement; at?: { x: number; y: number } } | null>(null);
  return {
    onContextMenu(e: MouseEvent<HTMLElement>) {
      e.preventDefault();
      // pelo teclado (Shift+F10) não há mouse: o menu sai colado no elemento
      setOpen({ anchor: e.currentTarget, at: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined });
    },
    menu: open && <MuteMenu anchor={open.anchor} at={open.at} id={id} name={name} levels onClose={() => setOpen(null)} />,
  };
}

const WIDTH = 240;

function MuteMenu({
  anchor,
  at,
  id,
  name,
  levels,
  onClose,
}: {
  anchor: HTMLElement;
  at?: { x: number; y: number };
  id: string;
  name: string;
  levels: boolean;
  onClose(): void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const pref = useApp((s) => s.notifyPrefs[id]);
  const muted = useMutedNow(pref?.mutedUntil ?? null);
  // o padrão de uma sala é o da roda dela; o da roda, o das Configurações
  const rodaLevel = useApp((s) => {
    const rodaId = s.channels.find((c) => c.id === id)?.rodaId;
    return rodaId ? (s.notifyPrefs[rodaId]?.level ?? null) : null;
  });
  const globalLevel = useSettings((s) => s.notifyMode);
  const inherited = rodaLevel ?? globalLevel;

  useLayoutEffect(() => {
    const h = panel.current?.offsetHeight ?? 0;
    setPos(
      at
        ? { top: Math.max(8, Math.min(at.y, innerHeight - h - 8)), left: Math.max(8, Math.min(at.x, innerWidth - WIDTH - 8)) }
        : placePopover(anchor, WIDTH, h),
    );
    panel.current?.querySelector("button")?.focus();
  }, [anchor, at]);
  usePopoverDismiss(panel, anchor, onClose);

  const pick = (patch: Partial<Pick<NotifyPref, "mutedUntil" | "level">>) => {
    void setNotifyPref(id, patch);
    onClose();
    anchor.focus();
  };

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault(); // dentro do perfil, o Esc fecharia o diálogo junto
      e.stopPropagation();
      onClose();
      anchor.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...panel.current!.querySelectorAll("button")];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    }
  }

  const radio = (level: NotifyLevel | null, label: string, hint?: string) => (
    <button key={level ?? "padrao"} type="button" role="menuitemradio" aria-checked={(pref?.level ?? null) === level} onClick={() => pick({ level })}>
      <span>
        {label} {hint && <small>({hint})</small>}
      </span>
    </button>
  );

  return createPortal(
    <div
      ref={panel}
      className="mute-menu"
      role="menu"
      aria-label={`Notificações de ${name}`}
      style={pos ? { top: pos.top, left: pos.left, width: WIDTH } : { visibility: "hidden", width: WIDTH }}
      onKeyDown={onKeyDown}
    >
      {muted ? (
        <>
          <p className="mute-menu-head">Silenciado {mutedUntilText(pref!.mutedUntil!)}</p>
          <button type="button" role="menuitem" onClick={() => pick({ mutedUntil: null })}>
            Dessilenciar
          </button>
        </>
      ) : (
        <>
          <p className="mute-menu-head">Silenciar {name}</p>
          {DURATIONS.map((d) => (
            <button key={d.label} type="button" role="menuitem" onClick={() => pick({ mutedUntil: d.ms ? Date.now() + d.ms : MUTE_FOREVER })}>
              {d.label}
            </button>
          ))}
        </>
      )}
      {levels && (
        <>
          <p className="mute-menu-head">Avisar de</p>
          {radio(null, "Padrão", LEVELS[inherited])}
          {(Object.keys(LEVELS) as NotifyLevel[]).map((l) => radio(l, LEVELS[l]))}
        </>
      )}
    </div>,
    // o perfil é um <dialog> (camada de cima): fora dele o menu ficaria escondido atrás
    anchor.closest("dialog") ?? document.body,
  );
}
