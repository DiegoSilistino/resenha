import { useEffect, useState } from "react";
import { Pin } from "lucide-react";
import type { Channel, Message } from "@resenha/shared";
import { Modal } from "../components/Modal.tsx";
import { Nick } from "../components/Nick.tsx";
import { api } from "../lib/api.ts";
import { formatFull } from "../lib/format.ts";
import { useApp, useCanPin } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { plainText } from "./plain.ts";

/** Alfinete do cabeçalho: abre as mensagens fixadas da sala ou conversa, como no Discord. */
export function PinsButton({ channel }: { channel: Channel }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-btn header-action"
        aria-label="Mensagens fixadas"
        title="Mensagens fixadas"
        onClick={() => setOpen(true)}
      >
        <Pin size={20} />
      </button>
      {open && <PinnedList channel={channel} onClose={() => setOpen(false)} />}
    </>
  );
}

function PinnedList({ channel, onClose }: { channel: Channel; onClose(): void }) {
  const [items, setItems] = useState<Message[] | null>(null);
  const canPin = useCanPin(channel.id);
  const users = useApp((s) => s.users);
  // alguém fixou ou desafixou com a lista aberta (chega pelas mensagens carregadas da sala): busca de novo
  const pinnedNow = useApp(
    (s) =>
      s.messages[channel.id]?.items
        .filter((m) => m.pinnedAt)
        .map((m) => m.id)
        .join() ?? "",
  );

  useEffect(() => {
    let live = true;
    api
      .listPins(channel.id)
      .then((r) => live && setItems(r.messages))
      .catch((err) => {
        toast.fromError(err);
        if (live) setItems([]);
      });
    return () => {
      live = false;
    };
  }, [channel.id, pinnedNow]);

  async function unpin(m: Message) {
    try {
      await api.unpinMessage(m.id);
      setItems((cur) => cur && cur.filter((x) => x.id !== m.id));
    } catch (err) {
      toast.fromError(err);
    }
  }

  const where = channel.conversation ? "" : ` em #${channel.name}`;
  return (
    <Modal title={`Mensagens fixadas${where}`} onClose={onClose}>
      {items === null ? (
        <p className="muted">Carregando…</p>
      ) : items.length === 0 ? (
        <p className="muted">
          Nenhuma mensagem fixada ainda.
          {canPin && " Passe o mouse numa mensagem (no celular, toque nela) e use o alfinete para fixar."}
        </p>
      ) : (
        <ul className="pinned-list">
          {items.map((m) => (
            <li key={m.id} className="pinned-item">
              <div className="pinned-head">
                <Nick user={users[m.authorId]} fallback="Conta removida" />
                <time dateTime={new Date(m.createdAt).toISOString()}>{formatFull(m.createdAt)}</time>
              </div>
              <p className="pinned-text">{plainText(m.content) || (m.attachments.length > 0 ? "(anexo)" : "")}</p>
              <div className="pinned-actions">
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => {
                    onClose();
                    useUi.getState().jumpTo(channel.id, m.id);
                  }}
                >
                  Ir até a mensagem
                </button>
                {canPin && (
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => void unpin(m)}>
                    Desafixar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
