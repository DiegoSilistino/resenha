import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Phone } from "lucide-react";
import type { Channel, Message } from "@resenha/shared";
import { api } from "../lib/api.ts";
import { formatDay, formatFull, formatTime, sameDay } from "../lib/format.ts";
import { displayNameOf, readPositionOf, useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { MessageItem } from "./MessageItem.tsx";
import { callLine } from "./plain.ts";
import { loadMessages } from "./prefetch.ts";

/** Mensagens do mesmo autor, em até 7 minutos, ficam agrupadas sem repetir nome e avatar. */
const GROUP_WINDOW_MS = 7 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

export function MessageList({ channel }: { channel: Channel }) {
  const state = useApp((s) => s.messages[channel.id]);
  const meId = useApp((s) => (s.me ? s.me.id : null));
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastTop = useRef(0);
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  const [showJump, setShowJump] = useState(false);

  const items = state?.items ?? [];
  const lastId = items.at(-1)?.id;

  // Linha "Novas", como no Discord: marca onde você tinha parado de ler ao abrir e fica até sair da sala.
  // Só aparece se havia novas dos outros ao carregar (as que chegam com a sala aberta você já está vendo).
  const [readAtOpen] = useState(() => readPositionOf(useApp.getState(), channel));
  const hadNew = useMemo(
    () => !!state?.loaded && readAtOpen > 0 && firstUnreadId(items, readAtOpen, meId, false) !== null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state?.loaded],
  );
  const firstNewId = hadNew ? firstUnreadId(items, readAtOpen, meId, !!state?.hasMore) : null;
  const newLine = useRef<HTMLDivElement>(null);

  // Primeira carga do canal (se a lista de salas já não adiantou ao passar o mouse).
  useEffect(() => loadMessages(channel.id), [channel.id, state?.loaded]);

  /** Carrega a página anterior; com `since`, tudo até essa mensagem de uma vez (pulo para antiga). */
  const loadOlder = useCallback((since?: number): Promise<void> => {
    const s = useApp.getState().messages[channel.id];
    const el = scroller.current;
    if (!s?.loaded || s.loading || !s.hasMore || !el) return Promise.resolve();
    const oldest = s.items[0]?.id;
    if (!oldest) return Promise.resolve();
    useApp.getState().setMessages(channel.id, { loading: true });
    prependAnchor.current = { height: el.scrollHeight, top: el.scrollTop };
    return api
      .messages(channel.id, oldest, since)
      .then((r) => useApp.getState().prependMessages(channel.id, r.messages, r.hasMore))
      .catch((err) => {
        prependAnchor.current = null;
        useApp.getState().setMessages(channel.id, { loading: false });
        toast.fromError(err);
      });
  }, [channel.id]);

  // Clique numa citação ou num resultado da busca: rola até a mensagem (carregando as antigas
  // de uma vez, se preciso) e a destaca. O pedido é consumido: voltar ao canal depois não pula de novo.
  const jump = useUi((s) => (s.jump?.channelId === channel.id ? s.jump : null));
  useEffect(() => {
    if (!jump) return;
    let cancelled = false;
    const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    void (async () => {
      let fetchedRange = false;
      for (let tries = 0; tries < 80 && !cancelled; tries++) {
        const el = document.getElementById(`msg-${jump.messageId}`);
        if (el) {
          // Perto: rola suave (dá para acompanhar). Longe: vai direto, sem animação de vários segundos.
          const box = scroller.current;
          const far = !box || Math.abs(el.getBoundingClientRect().top - box.getBoundingClientRect().top) > 2 * box.clientHeight;
          el.scrollIntoView({ block: "center", behavior: far ? "instant" : "smooth" });
          el.dataset.flash = "true";
          setTimeout(() => delete el.dataset.flash, 1_800);
          break;
        }
        const s = useApp.getState().messages[channel.id];
        const oldest = s?.items[0]?.id;
        if (!s?.loaded || s.loading) await new Promise((r) => setTimeout(r, 100)); // página ainda chegando
        else if (!s.hasMore || fetchedRange || (oldest !== undefined && oldest <= jump.messageId)) {
          toast.info("Não achei essa mensagem nesta conversa (pode ter sido apagada).");
          break;
        } else {
          fetchedRange = true;
          await loadOlder(jump.messageId);
          await nextFrame(); // o React desenha a faixa nova antes de procurar de novo
          await nextFrame();
        }
      }
      if (!cancelled && useUi.getState().jump?.nonce === jump.nonce) useUi.setState({ jump: null });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.nonce]);

  const scrollToBottom = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setShowJump(false);
  }, []);

  // Depois de renderizar: mantém a posição ao carregar antigas, ou cola no fim.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (prependAnchor.current) {
      const a = prependAnchor.current;
      el.scrollTop = el.scrollHeight - a.height + a.top;
      prependAnchor.current = null;
      return;
    }
    const lastIsMine = items.at(-1)?.authorId === meId;
    if (atBottom.current || lastIsMine) scrollToBottom();
    else if (items.length) setShowJump(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, items.length]);

  // Abriu com novas acima da tela: começa na linha "Novas" em vez do fim (o botão desce até o fim).
  useLayoutEffect(() => {
    const line = newLine.current;
    const el = scroller.current;
    if (!hadNew || !line || !el || line.getBoundingClientRect().top >= el.getBoundingClientRect().top) return;
    line.scrollIntoView({ block: "start" });
    atBottom.current = false;
    setShowJump(true);
  }, [hadNew]);

  // Imagens que terminam de carregar mudam a altura: se estava no fim, continua no fim.
  useEffect(() => {
    const el = content.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    // Só você subindo a tela solta do fim. O aviso da nossa própria descida chega um quadro depois: se uma foto
    // terminou de carregar nesse meio tempo, a conta dava "longe do fim" e a conversa ficava parada no meio.
    if (near || el.scrollTop < lastTop.current) atBottom.current = near;
    lastTop.current = el.scrollTop;
    if (atBottom.current) setShowJump(false);
    if (el.scrollTop < 300) void loadOlder();
  };

  return (
    <div className="messages-wrap">
      <div className="messages" ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label={`Mensagens em ${channel.name}`}>
        <div ref={content} className="messages-inner">
          {state?.loaded && !state.hasMore && (
            <div className="channel-start">
              {channel.conversation ? (
                <>
                  <h2>{channel.conversation === "dm" ? `Você e ${channel.name}` : channel.name}</h2>
                  <p>
                    {channel.conversation === "dm"
                      ? "Conversa privada. Só vocês dois veem."
                      : "Grupo privado. Só quem está aqui vê as mensagens."}
                  </p>
                </>
              ) : channel.kind === "voice" ? (
                <>
                  <h2>Chat de {channel.name}</h2>
                  <p>Para mandar link, print ou GIF durante a call. Fica salvo como num canal de texto.</p>
                </>
              ) : (
                <>
                  <h2>Bem-vindo a #{channel.name}</h2>
                  <p>Este é o começo do canal.</p>
                </>
              )}
            </div>
          )}
          {state?.loading && state.loaded && <p className="messages-loading">Carregando mensagens…</p>}
          {!state?.loaded && <MessagesSkeleton />}
          {items.map((m, i) => {
            const prev = items[i - 1];
            const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
            return (
              <div key={m.id}>
                {newDay && (
                  <div className="day-divider" role="separator">
                    <span>{formatDay(m.createdAt)}</span>
                  </div>
                )}
                {m.id === firstNewId && (
                  <div className="new-divider" role="separator" ref={newLine}>
                    <span>Novas</span>
                  </div>
                )}
                {m.call ? <CallLogItem message={m} /> : <MessageItem message={m} grouped={!newDay && isGrouped(prev, m)} />}
              </div>
            );
          })}
          {channel.conversation && <ReadReceipt channelId={channel.id} last={items.at(-1)} />}
        </div>
      </div>
      {showJump && (
        <button type="button" className="jump-latest" onClick={scrollToBottom}>
          <ArrowDown size={16} aria-hidden="true" /> Novas mensagens
        </button>
      )}
    </div>
  );
}

/** "Visto" embaixo da sua última mensagem, quando os outros da conversa já leram até ela. */
function ReadReceipt({ channelId, last }: { channelId: string; last: Message | undefined }) {
  const conv = useApp((s) => s.conversations[channelId]);
  const me = useApp((s) => (s.me ? s.me.id : null));
  const users = useApp((s) => s.users);
  if (!conv || !last || last.authorId !== me || last.call) return null;
  const seen = conv.memberIds.filter((id) => id !== me && (conv.reads[id] ?? 0) >= last.id);
  if (seen.length === 0) return null;
  const text =
    conv.type === "dm"
      ? "Visto"
      : seen.length === conv.memberIds.length - 1
        ? "Visto por todos"
        : `Visto por ${seen.map((id) => displayNameOf(users, id)).join(", ")}`;
  return <p className="read-receipt">{text}</p>;
}

/**
 * A primeira mensagem dos outros depois de `read`. Se é a primeira carregada e há antigas por vir, a primeira
 * nova de verdade pode ser uma delas: null até rolar para cima.
 */
export function firstUnreadId(items: Message[], read: number, meId: string | null, hasMore: boolean): number | null {
  const first = items.find((m) => m.id > read && m.authorId !== meId);
  return first && !(first === items[0] && hasMore) ? first.id : null;
}

function isGrouped(prev: Message | undefined, m: Message): boolean {
  // resposta sempre mostra nome e avatar (a citação fica acima deles); depois de uma chamada também
  return !!prev && !m.replyTo && !prev.call && prev.authorId === m.authorId && m.createdAt - prev.createdAt < GROUP_WINDOW_MS;
}

/** Chamada da conversa no histórico, como no Discord: "ana iniciou uma chamada que durou 2 horas." */
function CallLogItem({ message }: { message: Message }) {
  const meId = useApp((s) => (s.me ? s.me.id : null));
  const name = useApp((s) => displayNameOf(s.users, message.authorId));
  const { missed, before, after } = callLine(message, meId);
  return (
    <div id={`msg-${message.id}`} className="call-log" data-missed={missed || undefined}>
      <Phone size={16} aria-hidden="true" />
      <p>
        {before}
        <strong>{name}</strong>
        {after}{" "}
        <time dateTime={new Date(message.createdAt).toISOString()} title={formatFull(message.createdAt)}>
          {formatTime(message.createdAt)}
        </time>
      </p>
    </div>
  );
}

/** Enquanto a primeira página chega: o desenho das mensagens no lugar de um "Carregando…". */
function MessagesSkeleton() {
  return (
    <div className="messages-skeleton" aria-label="Carregando mensagens" role="status">
      {[62, 38, 80, 46, 70].map((w, i) => (
        <div key={i} className="skeleton-row">
          <span className="skeleton-avatar" />
          <span className="skeleton-lines">
            <span className="skeleton-bar skeleton-name" />
            <span className="skeleton-bar" style={{ width: `${w}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
