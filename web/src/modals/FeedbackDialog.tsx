import { useState, type FormEvent } from "react";
import { APP_NAME } from "@resenha/shared";
import { Modal } from "../components/Modal.tsx";
import { api } from "../lib/api.ts";
import { toast } from "../state/toasts.ts";

const FEEDBACK_KINDS = ["Sugestão", "Problema", "Elogio"] as const;
const FEEDBACK_MAX = 1_000;

/** Feedback: vai direto para o painel do admin (Erros e feedback), com o aviso de novidade. */
export function FeedbackDialog({ onClose }: { onClose(): void }) {
  const [kind, setKind] = useState<(typeof FEEDBACK_KINDS)[number]>("Sugestão");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    setBusy(true);
    try {
      await api.sendFeedback(`${kind}: ${message}`);
      toast.info(`Valeu! Seu feedback chegou para quem administra o ${APP_NAME}.`);
      onClose();
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Mandar feedback" onClose={onClose}>
      <form className="form feedback-form" onSubmit={send}>
        <p className="muted">Achou um problema ou tem uma ideia? Conta aqui: vai direto para quem administra o {APP_NAME}.</p>
        <div className="choice-row" role="group" aria-label="Tipo de feedback">
          {FEEDBACK_KINDS.map((k) => (
            <button key={k} type="button" className="choice" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
        <textarea
          rows={4}
          maxLength={FEEDBACK_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={kind === "Problema" ? "O que aconteceu? O que você estava fazendo?" : "Escreva aqui…"}
          aria-label="Seu feedback"
          autoFocus
        />
        <div className="feedback-foot">
          <small className="muted">
            {text.length}/{FEEDBACK_MAX}
          </small>
          <button className="btn btn-primary" disabled={busy || !text.trim()}>
            {busy ? "Enviando…" : "Enviar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
