import { useEffect, useRef, type MouseEvent, type TouchEvent } from "react";
import { useLocation } from "react-router";
import { Menu } from "lucide-react";
import { rodaActivity } from "../lib/rodaNav.ts";
import { useApp } from "../state/app.ts";
import { useUi } from "../state/ui.ts";
import { RodaRail } from "./RodaRail.tsx";
import { SideColumn } from "./SideColumn.tsx";

const close = () => useUi.getState().setDrawerOpen(false);
const SWIPE = 50;

/**
 * Celular: a gaveta da esquerda, com o trilho das rodas e a lista de salas (ou as conversas), por cima da tela.
 * Abre no botão do topo ou arrastando da borda esquerda; fecha ao escolher uma sala, tocando fora ou arrastando de volta.
 */
export function MobileDrawer() {
  const open = useUi((s) => s.drawerOpen);
  const path = useLocation().pathname;
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  // trocar de roda pelo trilho muda a tela de trás, mas a gaveta fica aberta para escolher a sala
  const keepOpen = useRef(false);

  // trocou de tela por fora (notificação, voltar do navegador) ou escolheu uma sala: a gaveta fecha
  useEffect(() => {
    if (keepOpen.current) keepOpen.current = false;
    else close();
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("[aria-current='page'], a, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  // Escolher uma sala, conversa ou página fecha; trocar de roda no trilho deixa aberta para escolher a sala.
  function onClick(e: MouseEvent) {
    const link = (e.target as Element).closest("a");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!link.closest(".rail") || href === "/rodas") close();
    else if (href !== path) keepOpen.current = true; // o Link já trocou o endereço; `path` ainda é o de antes
  }
  const onTouchStart = (e: TouchEvent) => (start.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY });
  function onTouchMove(e: TouchEvent) {
    const from = start.current;
    if (!from) return;
    const dx = e.touches[0]!.clientX - from.x;
    if (dx < -SWIPE && Math.abs(e.touches[0]!.clientY - from.y) < Math.abs(dx)) {
      start.current = null;
      close();
    }
  }

  return (
    <div className="drawer-layer">
      <div className="drawer-backdrop" onClick={close} aria-hidden="true" />
      <div
        ref={panel}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Rodas e salas"
        onClick={onClick}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
      >
        <RodaRail />
        <SideColumn />
      </div>
    </div>
  );
}

/** Botão do topo do celular que abre a gaveta; com bolinha quando alguma roda tem novidade. */
export function DrawerButton() {
  const news = useApp((s) =>
    Object.keys(s.rodas).some((id) => {
      const a = rodaActivity(s, id);
      return a.unread || a.mentions > 0;
    }),
  );
  return (
    <button
      type="button"
      className="icon-btn icon-btn-round drawer-btn"
      data-news={news || undefined}
      onClick={() => useUi.getState().setDrawerOpen(true)}
      aria-label={news ? "Abrir rodas e salas (tem novidade)" : "Abrir rodas e salas"}
      title="Rodas e salas"
    >
      <Menu size={22} />
    </button>
  );
}

/** Arrastar da borda esquerda da tela (no celular) abre a gaveta, como no Discord. */
export function useEdgeSwipe() {
  useEffect(() => {
    let from: { x: number; y: number } | null = null;
    const narrow = matchMedia("(max-width: 760px)");
    const onStart = (e: globalThis.TouchEvent) => {
      const t = e.touches[0];
      from = narrow.matches && t && t.clientX <= 24 && !useUi.getState().drawerOpen ? { x: t.clientX, y: t.clientY } : null;
    };
    const onMove = (e: globalThis.TouchEvent) => {
      const t = e.touches[0];
      if (!from || !t) return;
      const dx = t.clientX - from.x;
      if (dx > SWIPE && Math.abs(t.clientY - from.y) < dx) {
        from = null;
        useUi.getState().setDrawerOpen(true);
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
    };
  }, []);
}
