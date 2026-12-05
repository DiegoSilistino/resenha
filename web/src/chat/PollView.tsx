import { useEffect, useState } from "react";
import { BarChart3, Check } from "lucide-react";
import type { Message, Poll } from "@resenha/shared";
import { api } from "../lib/api.ts";
import { clock } from "../lib/realtime.ts";
import { displayNameOf, useApp, useChannelPerm } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

/** "em 3 h", "em 2 dias"… até o fim da enquete. */
export function timeLeft(ms: number): string {
  const days = Math.round(ms / 86_400_000);
  if (days >= 1) return `em ${days} ${days === 1 ? "dia" : "dias"}`;
  if (ms >= 3_600_000) return `em ${Math.round(ms / 3_600_000)} h`;
  return `em ${Math.max(1, Math.round(ms / 60_000))} min`;
}

/** Enquete no chat: um toque vota (de novo, tira o voto); barras com a porcentagem e quem votou em cada. */
export function PollView({ message, poll }: { message: Message; poll: Poll }) {
  const me = useApp((s) => s.me);
  const users = useApp((s) => s.users);
  const moderator = useChannelPerm(message.channelId, "expulsar");
  const [now, setNow] = useState(() => clock.serverNow());
  const closed = poll.endsAt <= now;
  useEffect(() => {
    if (closed) return;
    const timer = setInterval(() => setNow(clock.serverNow()), 30_000);
    return () => clearInterval(timer);
  }, [closed]);

  const votes = poll.options.reduce((n, o) => n + o.voterIds.length, 0);
  const voters = new Set(poll.options.flatMap((o) => o.voterIds)).size;
  const top = Math.max(...poll.options.map((o) => o.voterIds.length));
  const mine = new Set(poll.options.filter((o) => !!me && o.voterIds.includes(me.id)).map((o) => o.id));
  const canEnd = !closed && !!me && (me.id === message.authorId || moderator);

  async function choose(optionId: number) {
    if (closed) return;
    const next = poll.multiple
      ? mine.has(optionId)
        ? [...mine].filter((id) => id !== optionId)
        : [...mine, optionId]
      : mine.has(optionId)
        ? []
        : [optionId];
    try {
      useApp.getState().upsertMessage((await api.votePoll(message.id, next)).message);
    } catch (err) {
      toast.fromError(err);
    }
  }

  async function end() {
    if (!confirm("Encerrar a enquete agora? Ninguém mais vai poder votar.")) return;
    try {
      useApp.getState().upsertMessage((await api.endPoll(message.id)).message);
    } catch (err) {
      toast.fromError(err);
    }
  }

  return (
    <div className="poll" data-closed={closed || undefined}>
      <p className="poll-question">
        <BarChart3 size={18} aria-hidden="true" /> {message.content}
      </p>
      <span className="poll-hint">{closed ? "Enquete encerrada" : poll.multiple ? "Escolha uma ou mais respostas" : "Escolha uma resposta"}</span>
      <ul className="poll-options">
        {poll.options.map((o) => {
          const pct = votes ? Math.round((o.voterIds.length * 100) / votes) : 0;
          const chosen = mine.has(o.id);
          return (
            <li key={o.id}>
              <button
                type="button"
                className="poll-option"
                data-chosen={chosen || undefined}
                data-winner={(closed && top > 0 && o.voterIds.length === top) || undefined}
                aria-pressed={chosen}
                aria-disabled={closed}
                title={o.voterIds.length ? o.voterIds.map((id) => displayNameOf(users, id)).join(", ") : "Ninguém votou ainda"}
                onClick={() => void choose(o.id)}
              >
                <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                <span className="poll-option-text">
                  {chosen && <Check size={14} aria-label="seu voto" />} {o.text}
                </span>
                <span className="poll-option-count">
                  {o.voterIds.length} · {pct}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="poll-footer">
        <span>
          {voters} {voters === 1 ? "pessoa votou" : "pessoas votaram"} · {closed ? "encerrada" : `termina ${timeLeft(poll.endsAt - now)}`}
        </span>
        {canEnd && (
          <button type="button" className="link-btn" onClick={() => void end()}>
            Encerrar agora
          </button>
        )}
      </div>
    </div>
  );
}
