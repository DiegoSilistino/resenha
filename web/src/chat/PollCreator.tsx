import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { LIMITS, POLL_HOURS, type Channel } from "@resenha/shared";
import { Modal } from "../components/Modal.tsx";
import { api } from "../lib/api.ts";
import { useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

const DURATION_LABEL: Record<(typeof POLL_HOURS)[number], string> = {
  1: "1 hora",
  4: "4 horas",
  8: "8 horas",
  24: "1 dia",
  72: "3 dias",
  168: "1 semana",
};

/** Nova enquete, como no Discord: pergunta, de 2 a 10 respostas, uma ou várias escolhas e prazo. */
export function PollCreator({ channel, onClose }: { channel: Channel; onClose(): void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [hours, setHours] = useState<number>(24);
  const [busy, setBusy] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { message } = await api.createPoll(channel.id, { question, options: filled, multiple, hours });
      useApp.getState().upsertMessage(message);
      onClose();
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova enquete" onClose={onClose}>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>Pergunta</span>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={LIMITS.pollQuestionMax}
            placeholder="Que dia a gente joga?"
            autoFocus
            required
          />
        </label>
        <fieldset className="field poll-creator-options">
          <legend>Respostas</legend>
          {options.map((value, i) => (
            <div key={i} className="poll-creator-option">
              <input
                value={value}
                onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
                maxLength={LIMITS.pollOptionMax}
                placeholder={`Resposta ${i + 1}`}
                aria-label={`Resposta ${i + 1}`}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOptions(options.filter((_, j) => j !== i))}
                  aria-label={`Tirar a resposta ${i + 1}`}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
          {options.length < LIMITS.pollOptionsMax && (
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setOptions([...options, ""])}>
              <Plus size={16} aria-hidden="true" /> Outra resposta
            </button>
          )}
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />
          <span>Dá para escolher mais de uma</span>
        </label>
        <label className="field">
          <span>Termina em</span>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {POLL_HOURS.map((h) => (
              <option key={h} value={h}>
                {DURATION_LABEL[h]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !question.trim() || filled.length < 2}>
          Criar enquete
        </button>
      </form>
    </Modal>
  );
}
