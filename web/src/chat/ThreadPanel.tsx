import { useEffect, useLayoutEffect, useRef } from "react";
import { MessagesSquare, X } from "lucide-react";
import type { Channel } from "@resenha/shared";
import { api } from "../lib/api.ts";
import { useApp, useChannelPerm } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { Composer, type ComposerHandle } from "./Composer.tsx";
import { MessageItem } from "./MessageItem.tsx";

const GROUP_WINDOW_MS = 7 * 60 * 1000;

/** Tópico aberto ao lado da sala, como no Discord: a mensagem que o abriu, as respostas e uma caixa só dele. */
export function ThreadPanel({ channel, rootId }: { channel: Channel; rootId: number }) {
  const thread = useApp((s) => s.threads[rootId]);
  const canSend = useChannelPerm(channel.id, "enviar");
  const canAttach = useChannelPerm(channel.id, "anexar");
  const composer = useRef<ComposerHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const close = () => useUi.getState().openThread(null);

  // carrega ao abrir e de novo se sumir (reconexão); a de origem apagada fecha o painel
  const missing = !thread;
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    api
      .getThread(rootId)
      .then((r) => !cancelled && useApp.getState().setThread(rootId, { root: r.root, items: r.messages }))
      .catch((err) => {
        if (cancelled) return;
        toast.fromError(err, "Não foi possível abrir o tópico");
        close();
      });
    return () => {
      cancelled = true;
    };
  }, [rootId, missing]);

  // ao fechar, esquece o tópico (as respostas novas aparecem pelo número na mensagem de origem)
  useEffect(() => () => useApp.getState().setThread(rootId, null), [rootId]);

  // resposta nova: desce até ela
  const count = thread?.items.length ?? 0;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  return (
    <aside className="thread-panel" aria-label="Tópico">
      <header className="thread-head">
        <MessagesSquare size={18} aria-hidden="true" />
        <strong>Tópico</strong>
        {thread && (
          <span className="muted">
            {count} {count === 1 ? "resposta" : "respostas"}
          </span>
        )}
        <button type="button" className="icon-btn" onClick={close} aria-label="Fechar o tópico" title="Fechar">
          <X size={18} />
        </button>
      </header>
      <div className="thread-scroll" ref={scroller} role="log" aria-live="polite">
        {thread ? (
          <>
            <MessageItem message={thread.root} grouped={false} inThread />
            <div className="day-divider" role="separator">
              <span>{count === 0 ? "Seja o primeiro a responder" : "Respostas"}</span>
            </div>
            {thread.items.map((m, i) => {
              const prev = thread.items[i - 1];
              const grouped = !!prev && prev.authorId === m.authorId && m.createdAt - prev.createdAt < GROUP_WINDOW_MS;
              return <MessageItem key={m.id} message={m} grouped={grouped} inThread />;
            })}
          </>
        ) : (
          <p className="messages-loading">Carregando o tópico…</p>
        )}
      </div>
      <div className="chat-bottom">
        {canSend ? (
          <Composer ref={composer} channel={channel} canAttach={canAttach} threadRoot={rootId} />
        ) : (
          <p className="composer-blocked">Seu cargo nesta roda não manda mensagens aqui.</p>
        )}
      </div>
    </aside>
  );
}
