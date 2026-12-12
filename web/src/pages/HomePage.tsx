import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { CalendarDays, MessageSquareHeart, PartyPopper, Search, Users } from "lucide-react";
import { APP_NAME, type Channel } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { Nick } from "../components/Nick.tsx";
import { api } from "../lib/api.ts";
import { eventWhen } from "../lib/format.ts";
import { gameLine } from "../lib/look.ts";
import { openConversationWith } from "../lib/social.ts";
import { FeedbackDialog } from "../modals/FeedbackDialog.tsx";
import sleeping from "../assets/mascote/dormindo.webp";
import { useApp } from "../state/app.ts";
import { useUi } from "../state/ui.ts";
import { preloadVoice } from "../voice/controller.ts";
import { AddFriend, FriendList, Requests } from "./FriendsPage.tsx";

const TABS = [
  { id: "online", label: "Online" },
  { id: "todos", label: "Todos" },
  { id: "pedidos", label: "Pedidos" },
] as const;
type Tab = (typeof TABS)[number]["id"] | "adicionar";

/** Eventos das suas rodas que aparecem na coluna "Rolando agora": os dos próximos 7 dias. */
const EVENTS_AHEAD = 7 * 86_400_000;

/**
 * Início: os seus amigos (online, todos, pedidos e adicionar) e, ao lado, o que está rolando:
 * calls abertas, quem está jogando e os eventos da semana. No celular, o "Rolando agora" vem depois dos amigos
 * (antes, quando tem call ou alguém jogando).
 */
export function HomePage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("aba") === "adicionar" ? "adicionar" : (TABS.find((t) => t.id === params.get("aba"))?.id ?? "online");
  const incoming = useApp((s) => Object.values(s.friends).filter((f) => f.status === "incoming").length);
  const [query, setQuery] = useState("");
  const pick = (id: Tab) => setParams(id === "online" ? {} : { aba: id }, { replace: true });

  useEffect(() => {
    useUi.getState().setPageTitle(APP_NAME);
  }, []);

  return (
    <div className="room-layout home-layout">
      <main className="main home-main">
        <header className="main-header home-header">
          <h1 className="home-title">
            <Users size={18} aria-hidden="true" />
            Amigos
          </h1>
          <nav className="home-tabs" aria-label="Amigos">
            {TABS.map((t) => (
              <button key={t.id} type="button" className="home-tab" aria-pressed={tab === t.id} onClick={() => pick(t.id)}>
                {t.label}
                {t.id === "pedidos" && incoming > 0 && (
                  <span className="tab-badge" aria-label={`${incoming} ${incoming === 1 ? "pedido" : "pedidos"}`}>
                    {incoming}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <button type="button" className="btn btn-small btn-primary" aria-pressed={tab === "adicionar"} onClick={() => pick("adicionar")}>
            Adicionar amigo
          </button>
        </header>
        <div className="home-body">
          <NoticesCard />
          {(tab === "online" || tab === "todos") && (
            <>
              <label className="home-search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Buscar amigos</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar amigos" />
              </label>
              <FriendList onlyOnline={tab === "online"} query={query} />
            </>
          )}
          {tab === "pedidos" && <Requests />}
          {tab === "adicionar" && <AddFriend />}
        </div>
      </main>
      <NowPanel />
    </div>
  );
}

/** Avisos guardados para você (ex.: sua sugestão foi implementada): ficam aqui até você dispensar. */
function NoticesCard() {
  const notices = useApp((s) => s.notices);
  if (notices.length === 0) return null;
  const dismiss = (id: number) => {
    useApp.getState().dismissNotice(id);
    void api.dismissNotice(id).catch(() => undefined); // se falhar, o aviso volta na próxima conexão
  };
  return (
    <section aria-label="Novidades para você">
      <ul className="notice-list">
        {notices.map((n) => (
          <li key={n.id} className="card notice-card">
            <PartyPopper size={22} aria-hidden="true" />
            <p>{n.text}</p>
            <button type="button" className="btn btn-small btn-primary" onClick={() => dismiss(n.id)}>
              Valeu!
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Coluna "Rolando agora": calls com gente, amigos jogando e os eventos da semana nas suas rodas. */
function NowPanel() {
  const channels = useApp((s) => s.channels);
  const voice = useApp((s) => s.voice);
  const users = useApp((s) => s.users);
  const online = useApp((s) => s.online);
  const games = useApp((s) => s.games);
  const friends = useApp((s) => s.friends);
  const rodas = useApp((s) => s.rodas);
  const meId = useApp((s) => (s.me ? s.me.id : undefined));
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState(false);

  const live = channels.filter((c) => c.kind === "voice" && (voice[c.id]?.length ?? 0) > 0);
  const inCall = new Set(Object.values(voice).flatMap((members) => members.map((m) => m.userId)));
  // jogando e fora de call (quem está em call já aparece no cartão da sala)
  const playing = Object.values(friends)
    .filter((f) => f.status === "friend" && online[f.userId] && games[f.userId] && !inCall.has(f.userId))
    .map((f) => users[f.userId])
    .filter((u) => !!u);
  const now = Date.now();
  const events = Object.values(rodas)
    .flatMap((r) => (r.events ?? []).map((e) => ({ ...e, roda: r })))
    .filter((e) => e.startsAt - now < EVENTS_AHEAD)
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, 4);
  const quiet = live.length === 0 && playing.length === 0 && events.length === 0;

  return (
    // no celular, sobe para antes dos amigos quando tem call ou gente jogando
    <aside className="now-panel" data-urgent={live.length + playing.length > 0 || undefined} aria-labelledby="now-title">
      <h2 id="now-title" className="now-title">
        Rolando agora
      </h2>
      {quiet && (
        <div className="now-quiet">
          <img src={sleeping} alt="" width={480} height={408} decoding="async" />
          <p>Tudo quieto por enquanto. Quando um amigo entrar numa call ou abrir um jogo, aparece aqui.</p>
        </div>
      )}
      {live.map((c) => (
        <LiveRoomCard key={c.id} channel={c} />
      ))}
      {playing.map((u) => (
        <div key={u.id} className="now-row">
          <Avatar user={u} size={36} online />
          <span className="person-names">
            <Nick user={u} className="person-name" />
            <span className="person-sub">{gameLine(games[u.id]!)}</span>
          </span>
          <button type="button" className="btn btn-small" onClick={() => void openConversationWith([u.id], navigate)}>
            Chamar
          </button>
        </div>
      ))}
      {events.length > 0 && (
        <section className="now-events" aria-labelledby="now-events-title">
          <h3 id="now-events-title" className="mono-label">
            esta semana
          </h3>
          {events.map((e) => (
            <Link key={e.id} to={`/r/${e.roda.id}`} className="now-event">
              <CalendarDays size={18} aria-hidden="true" />
              <span className="person-names">
                <span className="person-name">{e.title}</span>
                <span className="person-sub">
                  {e.roda.name} · {goingText(e.goingIds, meId)}
                </span>
              </span>
              <span className="mono-label">{eventWhen(e.startsAt, now)}</span>
            </Link>
          ))}
        </section>
      )}
      <div className="now-feedback">
        <p>Achou um problema ou tem uma ideia?</p>
        <button type="button" className="btn btn-small btn-outline" onClick={() => setFeedback(true)}>
          <MessageSquareHeart size={16} aria-hidden="true" />
          Mandar feedback
        </button>
      </div>
      {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
    </aside>
  );
}

/** "4 vão", "você vai" ou "você e mais 3". */
function goingText(going: string[], meId: string | undefined): string {
  const others = going.filter((id) => id !== meId).length;
  if (meId && going.includes(meId)) return others ? `você e mais ${others}` : "você vai";
  return others ? `${others} ${others === 1 ? "vai" : "vão"}` : "ninguém confirmou";
}

function LiveRoomCard({ channel }: { channel: Channel }) {
  const members = useApp((s) => s.voice[channel.id]) ?? [];
  const users = useApp((s) => s.users);
  const streamer = members.find((m) => m.streaming);
  const rodaName = useApp((s) => (channel.rodaId ? s.rodas[channel.rodaId]?.name : undefined)) ?? "";

  return (
    <Link to={`/c/${channel.id}`} className="live-card" onPointerEnter={preloadVoice}>
      <span className="live-thumb" data-live={streamer ? true : undefined}>
        {streamer ? (
          <>
            <span className="live-chip">ao vivo</span>
            <span className="live-thumb-label mono-label">tela de {users[streamer.userId]?.displayName ?? "alguém"}</span>
          </>
        ) : (
          <span className="live-faces">
            {members.slice(0, 4).map((m) => (
              <Avatar key={m.userId} user={users[m.userId]} size={40} />
            ))}
          </span>
        )}
      </span>
      <span className="live-card-foot">
        <span className="live-card-names">
          <span className="mono-label">{rodaName}</span>
          <span className="live-card-name">{channel.name}</span>
        </span>
        <span className="live-card-meta">{members.length} na call</span>
      </span>
    </Link>
  );
}
