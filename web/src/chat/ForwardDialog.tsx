import { useState } from "react";
import { Hash, Users } from "lucide-react";
import type { Message } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { Modal } from "../components/Modal.tsx";
import { api } from "../lib/api.ts";
import { conversationTitle, otherMember, rodaPerms, useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

interface Target {
  id: string;
  name: string;
  /** Roda da sala; vazio nas conversas. */
  where: string;
  /** Na conversa a dois, a outra pessoa (para a foto). */
  userId?: string;
  group?: boolean;
}

/** Encaminhar: escolhe a conversa ou a sala (das rodas em que você pode mandar mensagem). */
export function ForwardDialog({ message, onClose }: { message: Message; onClose(): void }) {
  const conversations = useApp((s) => s.conversations);
  const channels = useApp((s) => s.channels);
  const rodas = useApp((s) => s.rodas);
  const users = useApp((s) => s.users);
  const me = useApp((s) => s.me);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const meId = me ? me.id : undefined;

  const targets: Target[] = [
    // conversas mais recentes primeiro, como na lista de conversas
    ...Object.values(conversations)
      .sort((a, b) => (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt))
      .map((c) => ({
        id: c.id,
        name: conversationTitle(c, users, meId),
        where: "",
        userId: c.type === "dm" ? otherMember(c, meId) : undefined,
        group: c.type === "group",
      })),
    ...channels
      .filter((c) => c.kind === "text" && c.rodaId && rodaPerms(rodas[c.rodaId], me).has("enviar"))
      .map((c) => ({ id: c.id, name: c.name, where: rodas[c.rodaId!]?.name ?? "" })),
  ].filter((t) => t.id !== message.channelId);
  const q = query.trim().toLocaleLowerCase("pt-BR");
  const shown = q ? targets.filter((t) => `${t.name} ${t.where}`.toLocaleLowerCase("pt-BR").includes(q)) : targets;

  async function send(target: Target) {
    setBusy(true);
    try {
      await api.forwardMessage(message.id, target.id);
      toast.info(`Encaminhada para ${target.where ? `#${target.name}` : target.name}.`);
      onClose();
    } catch (err) {
      toast.fromError(err);
      setBusy(false);
    }
  }

  return (
    <Modal title="Encaminhar mensagem" onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Para onde?</span>
          <input autoFocus value={query} placeholder="Procurar conversa ou sala" onChange={(e) => setQuery(e.target.value)} />
        </label>
        {shown.length === 0 ? (
          <p className="muted small-note">Nada encontrado.</p>
        ) : (
          <ul className="pick-list">
            {shown.map((t) => (
              <li key={t.id}>
                <button type="button" className="pick-row" disabled={busy} onClick={() => void send(t)}>
                  {t.userId ? (
                    <Avatar user={users[t.userId]} size={30} />
                  ) : (
                    <span className="forward-icon" aria-hidden="true">
                      {t.group ? <Users size={16} /> : <Hash size={16} />}
                    </span>
                  )}
                  <span className="forward-name">{t.name}</span>
                  {t.where && <span className="muted forward-where">{t.where}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
