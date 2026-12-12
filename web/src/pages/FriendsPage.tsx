import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { EllipsisVertical, MessageCircle, Phone } from "lucide-react";
import type { FriendEntry, PublicUser } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { InVoice } from "../components/InVoice.tsx";
import { Nick } from "../components/Nick.tsx";
import { useUserMenu } from "../components/UserMenu.tsx";
import { fold } from "../chat/mentions.ts";
import { api, ApiError } from "../lib/api.ts";
import { shownStatus, statusLine } from "../lib/look.ts";
import { callFriend, openConversationWith } from "../lib/social.ts";
import { useApp } from "../state/app.ts";
import desconfiado from "../assets/mascote/desconfiado.webp";
import dormindo from "../assets/mascote/dormindo.webp";
import piscando from "../assets/mascote/piscando.webp";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";

/** Amigos online, em linhas: foto e status; Mensagem, Ligar e o menu aparecem ao passar o mouse (no toque, sempre). */
export function FriendList({ onlyOnline, query }: { onlyOnline: boolean; query: string }) {
  const friends = useApp((s) => s.friends);
  const users = useApp((s) => s.users);
  const online = useApp((s) => s.online);
  const games = useApp((s) => s.games);
  const navigate = useNavigate();
  const userMenu = useUserMenu();
  const q = fold(query.trim());
  const all = Object.values(friends)
    .filter((f) => f.status === "friend" && users[f.userId])
    .map((f) => users[f.userId]!)
    .filter((u) => !onlyOnline || online[u.id]);
  const list = all
    .filter((u) => !q || fold(u.displayName).includes(q) || fold(u.username).includes(q))
    .sort((a, b) => Number(!!online[b.id]) - Number(!!online[a.id]) || a.displayName.localeCompare(b.displayName, "pt-BR"));

  if (all.length === 0) {
    return onlyOnline ? (
      <div className="empty-mascot">
        <img src={dormindo} alt="" width={480} height={408} decoding="async" />
        <p>Nenhum amigo online agora. Quando alguém abrir o Resenha, aparece aqui.</p>
      </div>
    ) : (
      <p className="empty-card">Você ainda não tem amigos por aqui. Chame alguém em Adicionar amigo.</p>
    );
  }
  return (
    <section className="friend-section" aria-label={onlyOnline ? "Amigos online" : "Todos os amigos"}>
      <h2 className="mono-label friend-count">
        {q ? `${list.length} de ${all.length}` : onlyOnline ? `online · ${list.length}` : `todos · ${list.length}`}
      </h2>
      {list.length === 0 ? (
        <p className="muted friend-none">Ninguém com “{query.trim()}”.</p>
      ) : (
        <ul className="friend-rows">
          {list.map((u) => (
            <li key={u.id} className="friend-row" onContextMenu={(e) => userMenu.open(e, u.id)}>
              <button type="button" className="friend-open" onClick={() => useUi.getState().openProfile(u.id)}>
                <Avatar user={u} size={40} online={!!online[u.id]} />
                <span className="person-names">
                  <Nick user={u} className="person-name" />
                  <span className="person-sub">
                    <InVoice userId={u.id} fallback={statusLine(u, shownStatus(u, !!online[u.id], false), games[u.id])} />
                  </span>
                </span>
              </button>
              <span className="friend-actions">
                <button
                  type="button"
                  className="icon-btn icon-btn-round friend-action"
                  onClick={() => void openConversationWith([u.id], navigate)}
                  aria-label={`Mensagem para ${u.displayName}`}
                  title="Mensagem"
                >
                  <MessageCircle size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-round friend-action"
                  onClick={() => void callFriend(u.id, navigate)}
                  aria-label={`Ligar para ${u.displayName}`}
                  title="Ligar"
                >
                  <Phone size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-round friend-action"
                  onClick={(e) => userMenu.open(e, u.id)}
                  aria-label={`Mais opções para ${u.displayName}`}
                  title="Mais"
                >
                  <EllipsisVertical size={18} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {userMenu.menu}
    </section>
  );
}

/** Pedidos de amizade: os que chegaram e os que você mandou. */
export function Requests() {
  const friends = useApp((s) => s.friends);
  const users = useApp((s) => s.users);
  const incoming = Object.values(friends).filter((f) => f.status === "incoming");
  const outgoing = Object.values(friends).filter((f) => f.status === "outgoing");
  if (incoming.length + outgoing.length === 0) {
    return (
      <div className="empty-mascot">
        <img src={desconfiado} alt="" width={401} height={480} decoding="async" />
        <p>Nenhum pedido por aqui.</p>
      </div>
    );
  }
  return (
    <>
      {incoming.length > 0 && (
        <RequestGroup title="querem ser seus amigos" items={incoming} users={users} />
      )}
      {outgoing.length > 0 && <RequestGroup title="você chamou" items={outgoing} users={users} />}
    </>
  );
}

function RequestGroup({ title, items, users }: { title: string; items: FriendEntry[]; users: Record<string, PublicUser> }) {
  return (
    <section className="page-section">
      <span className="mono-label">{title}</span>
      <ul className="room-list card">
        {items.map((f) => (
          <li key={f.userId} className="request-row">
            <button type="button" className="person-open" onClick={() => useUi.getState().openProfile(f.userId)}>
              <Avatar user={users[f.userId]} size={40} />
              <span className="person-names">
                <Nick user={users[f.userId]} className="person-name" />
                <span className="person-sub">
                  {users[f.userId]?.displayName}#{users[f.userId]?.tag}
                </span>
              </span>
            </button>
            <FriendRequestActions entry={f} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Aceitar/recusar (pedido que chegou) ou cancelar (pedido que você mandou). */
export function FriendRequestActions({ entry }: { entry: FriendEntry }) {
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }
  if (entry.status === "incoming") {
    return (
      <span className="person-actions">
        <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => void run(() => api.removeFriend(entry.userId))}>
          Recusar
        </button>
        <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={() => void run(() => api.acceptFriend(entry.userId))}>
          Aceitar
        </button>
      </span>
    );
  }
  return (
    <span className="person-actions">
      <span className="mono-label">esperando resposta</span>
      <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => void run(() => api.removeFriend(entry.userId))}>
        Cancelar
      </button>
    </span>
  );
}

/** Chamar alguém pelo nick ou mandar o seu link de amizade. */
export function AddFriend() {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    api
      .friendLink()
      .then(({ code }) => setLink(`${location.origin}/amigo/${code}`))
      .catch(() => setLink(null));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { friend } = await api.addFriend(name.trim());
      setResult({ ok: true, text: friend.status === "friend" ? "Vocês agora são amigos!" : "Pedido enviado." });
      setName("");
    } catch (err) {
      setResult({ ok: false, text: err instanceof ApiError ? err.message : "Não deu para enviar o pedido." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="add-friend">
      <img className="add-friend-mascot" src={piscando} alt="" width={418} height={480} decoding="async" />
      <form className="card add-friend-card" onSubmit={submit}>
        <h2 className="card-title">Chamar alguém</h2>
        <p className="muted small-note">Digite o nick ou nick#tag (o #tag aparece no perfil). Se o nick for único, o #tag é opcional; o @usuário também serve.</p>
        <div className="add-friend-row">
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setResult(null);
            }}
            placeholder="gui ou gui#3121"
            aria-label="Nick da pessoa"
            autoCapitalize="none"
            autoComplete="off"
          />
          <button className="btn btn-primary" disabled={busy || !name.trim()}>
            Enviar pedido
          </button>
        </div>
        {result && (
          <p className="add-friend-result" data-ok={result.ok || undefined} role="status">
            {result.text}
          </p>
        )}
      </form>
      <div className="card add-friend-card">
        <h2 className="card-title">Ou mande seu link de amizade</h2>
        <p className="muted small-note">Quem abrir já cai no pedido, sem digitar nada.</p>
        <div className="add-friend-row">
          <input value={link ?? "…"} readOnly aria-label="Seu link de amizade" onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="btn btn-outline"
            disabled={!link}
            onClick={() => {
              if (!link) return;
              void navigator.clipboard.writeText(link).then(
                () => toast.info("Link copiado."),
                () => toast.error("Não deu para copiar; selecione o link e copie."),
              );
            }}
          >
            Copiar
          </button>
        </div>
      </div>
    </div>
  );
}
