import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { dialogsChanged } from "./Toasts.tsx";

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  wide?: boolean;
  /** Tela grande de ajustes: as abas (.tabs) viram um menu à esquerda, como no Discord. */
  settings?: boolean;
  /** Sem cabeçalho nem moldura: o conteúdo é o próprio cartão (ex.: perfil). */
  bare?: boolean;
}

export interface SettingsNavTab<T extends string> {
  id: T;
  label: string;
  /** Selo vermelho ao lado do nome: um número (pendências) ou um texto curto ("Novo"). */
  badge?: number | string;
  /** Títulos (h3) da página: viram subitens embaixo da aba aberta, como no Discord. */
  sections?: readonly string[];
}

/**
 * Menu lateral dos ajustes. É uma navegação (não um tablist) porque os subitens, botões que rolam até
 * uma seção, não podem ficar dentro de um tablist.
 */
export function SettingsNav<T extends string>({
  tabs,
  current,
  onSelect,
}: {
  tabs: readonly SettingsNavTab<T>[];
  current: T | undefined;
  onSelect(id: T): void;
}) {
  return (
    <nav className="tabs" aria-label="Seções dos ajustes">
      {tabs.map((t) => (
        <Fragment key={t.id}>
          <button type="button" className="tab" aria-current={current === t.id ? "page" : undefined} onClick={() => onSelect(t.id)}>
            {t.label}
            {!!t.badge && <span className="tab-badge">{t.badge}</span>}
          </button>
          {current === t.id && t.sections && t.sections.length > 1 && (
            <div className="tab-subs">
              {t.sections.map((s) => (
                <button key={s} type="button" className="tab-sub" onClick={(e) => scrollToSection(e.currentTarget, s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

/** Rola o painel até o h3 com esse texto (o das seções e os que a aba Conta já tinha). */
function scrollToSection(from: HTMLElement, title: string) {
  const headings = Array.from(from.closest(".modal")?.querySelectorAll(".tab-panel h3") ?? []);
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  headings.find((h) => h.textContent === title)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
}

/** Um bloco com título numa aba de ajustes: assim coisas pequenas dividem a mesma página. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** Diálogo nativo (<dialog>): foco preso, Esc fecha e leitores de tela entendem. */
export function Modal({ title, onClose, children, wide, settings, bare }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Guardado em ref para o efeito abaixo rodar só uma vez, mesmo com onClose inline.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialogsChanged();
    const onCancel = (e: Event) => {
      // o "cancel" de um <input type="file"> (fechar a janela de arquivos) também sobe até aqui
      if (e.target !== dialog) return;
      e.preventDefault();
      closeRef.current();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      dialog.close();
      dialogsChanged();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      data-wide={wide || undefined}
      data-settings={settings || undefined}
      data-bare={bare || undefined}
      aria-label={title}
      onMouseDown={(e) => {
        // O fundo escurecido e a barra de rolagem do diálogo dão o mesmo alvo; só o que cai fora da caixa fecha.
        const box = e.currentTarget.getBoundingClientRect();
        const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
        if (e.target === e.currentTarget && !inside) closeRef.current();
      }}
    >
      {bare ? (
        children
      ) : (
      <div className="modal-body">
        <header className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={() => closeRef.current()} aria-label="Fechar">
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
      )}
    </dialog>
  );
}
