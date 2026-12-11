import { useEffect, useReducer } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useToasts } from "../state/toasts.ts";

const DIALOGS_EVENT = "resenha:dialogs";
/** Chame quando um <dialog> abrir ou fechar com showModal(): os avisos mudam de camada. */
export const dialogsChanged = () => window.dispatchEvent(new Event(DIALOGS_EVENT));

export function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  const [, relayer] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener(DIALOGS_EVENT, relayer);
    return () => window.removeEventListener(DIALOGS_EVENT, relayer);
  }, []);
  // um <dialog> aberto com showModal() fica acima de qualquer z-index e deixa o resto inerte: o aviso vai para dentro dele
  const host = Array.from(document.querySelectorAll("dialog[open]")).at(-1) ?? document.body;
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" data-level={t.level}>
          <span>{t.text}</span>
          <button type="button" className="icon-btn" onClick={() => dismiss(t.id)} aria-label="Dispensar aviso">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>,
    host,
  );
}
