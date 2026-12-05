import { Sparkles, TrendingUp, Wrench } from "lucide-react";
import { Modal } from "../components/Modal.tsx";
import { LATEST_RELEASE, unseenChanges } from "../lib/changelog.ts";
import { useSettings } from "../state/settings.ts";

const SECTIONS = [
  { key: "novidades", label: "Novidades", Icon: Sparkles },
  { key: "melhorias", label: "Melhorias", Icon: TrendingUp },
  { key: "correcoes", label: "Correções", Icon: Wrench },
] as const;

/** Rever a tela (Configurações > Conta): mostra as últimas 3 atualizações juntas. */
export function reopenWhatsNew() {
  useSettings.getState().set({ changelogSeenId: Math.max(0, LATEST_RELEASE - 3) });
}

/** Depois de uma atualização, mostra uma vez o que mudou desde a última visita neste aparelho. */
export function WhatsNew() {
  const seen = useSettings((s) => s.changelogSeenId);
  if (seen >= LATEST_RELEASE) return null;
  const changes = unseenChanges(seen);
  const close = () => useSettings.getState().set({ changelogSeenId: LATEST_RELEASE });

  return (
    <Modal title="O que mudou no Resenha" onClose={close}>
      {SECTIONS.map(
        ({ key, label, Icon }) =>
          changes[key].length > 0 && (
            <section key={key} className="whats-new">
              <h3>
                <Icon size={18} aria-hidden="true" />
                {label}
              </h3>
              <ul>
                {changes[key].map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          ),
      )}
      <button type="button" className="btn btn-primary whats-new-ok" onClick={close}>
        Entendi
      </button>
    </Modal>
  );
}
