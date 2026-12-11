import { useEffect, type RefObject } from "react";

/** Posição fixa na tela para um painel: abaixo do botão, ou acima se não couber; nunca para fora. */
export function placePopover(anchor: HTMLElement, width: number, height: number, gap = 6): { top: number; left: number } {
  const r = anchor.getBoundingClientRect();
  const below = r.bottom + gap + height <= window.innerHeight;
  const top = below ? r.bottom + gap : Math.max(8, r.top - gap - height);
  const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
  return { top, left: Math.max(8, left) };
}

/** Fecha ao clicar fora, ao rolar o que leva o botão junto (ele sairia do lugar) ou ao redimensionar. */
export function usePopoverDismiss(panel: RefObject<HTMLElement | null>, anchor: HTMLElement, onClose: () => void) {
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    // a conversa rolando com mensagem nova não fecha o que foi aberto da lista de membros ou do compositor
    const scroll = (e: Event) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && t.contains(anchor)) onClose();
    };
    // O teclado do celular só muda a altura: fechar aí sumia com o painel ao tocar na busca.
    const width = window.innerWidth;
    const resize = () => {
      if (window.innerWidth !== width) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", resize);
    };
  }, [panel, anchor, onClose]);
}
