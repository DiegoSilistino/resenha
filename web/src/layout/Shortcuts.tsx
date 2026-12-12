import { useEffect } from "react";
import { useNavigate } from "react-router";
import { Modal } from "../components/Modal.tsx";
import { stepPlace } from "../lib/quickSwitch.ts";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { toggleDeafen, toggleMute } from "../voice/controller.ts";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl";

/** A lista que o Ctrl+/ mostra (e o rodapé do Ctrl+K lembra). */
export const SHORTCUTS: { keys: string; what: string }[] = [
  { keys: `${MOD}+K`, what: "Ir para uma roda, sala, conversa ou amigo" },
  { keys: "Alt+↑ / Alt+↓", what: "Sala de cima ou de baixo (nas conversas, a conversa)" },
  { keys: "Alt+Shift+↑ / ↓", what: "Próxima sala ou conversa com mensagem nova" },
  { keys: `${MOD}+Shift+M`, what: "Ligar e desligar o microfone" },
  { keys: `${MOD}+Shift+D`, what: "Ensurdecer e voltar a ouvir" },
  { keys: `${MOD}+/`, what: "Esta lista" },
];

/** Atalhos de teclado do app inteiro, como os do Discord. */
export function useShortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const ui = useUi.getState();
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.setQuickOpen(!ui.quickOpen);
      } else if (mod && !e.altKey && (e.key === "/" || e.code === "Slash")) {
        e.preventDefault();
        ui.setShortcutsOpen(!ui.shortcutsOpen);
      } else if (mod && e.shiftKey && !e.altKey && e.code === "KeyM") {
        e.preventDefault();
        toggleMute();
      } else if (mod && e.shiftKey && !e.altKey && e.code === "KeyD") {
        e.preventDefault();
        toggleDeafen();
      } else if (e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        // com um diálogo aberto (ajustes, Ctrl+K), as setas são dele
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        const href = stepPlace(
          useApp.getState(),
          useSettings.getState().rodaOrder,
          location.pathname,
          e.key === "ArrowDown" ? 1 : -1,
          e.shiftKey,
        );
        if (href) void navigate(href);
        else if (e.shiftKey) toast.info("Nada novo por enquanto.");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}

/** Ctrl+/: os atalhos de teclado. */
export function ShortcutsHelp() {
  return (
    <Modal title="Atalhos de teclado" onClose={() => useUi.getState().setShortcutsOpen(false)}>
      <dl className="shortcut-list">
        {SHORTCUTS.map((s) => (
          <div key={s.keys} className="shortcut-row">
            <dt>
              <kbd>{s.keys}</kbd>
            </dt>
            <dd>{s.what}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small-note">Alguns navegadores guardam atalhos para eles; no app do Windows todos funcionam.</p>
    </Modal>
  );
}
