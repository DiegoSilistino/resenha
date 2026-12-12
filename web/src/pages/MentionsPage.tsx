import { useEffect } from "react";
import { Link } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { prefetchMessages } from "../chat/prefetch.ts";
import { RodaBadge } from "../layout/Sidebar.tsx";
import { useApp } from "../state/app.ts";
import { useUi } from "../state/ui.ts";
import celebrating from "../assets/mascote/comemorando.webp";

/**
 * Menções: as salas onde te chamaram com @ (ou @todos) e você ainda não viu, da que tem mais para a que tem menos.
 * Abrir a sala leva até a linha "Novas", onde você parou de ler.
 */
export function MentionsPage() {
  const rooms = useApp(
    useShallow((s) =>
      s.channels.filter((c) => (s.mentions[c.id] ?? 0) > 0).sort((a, b) => (s.mentions[b.id] ?? 0) - (s.mentions[a.id] ?? 0)),
    ),
  );
  const mentions = useApp((s) => s.mentions);
  const rodas = useApp((s) => s.rodas);

  useEffect(() => {
    useUi.getState().setPageTitle("Menções");
  }, []);

  return (
    <main className="page">
      <div className="page-inner page-inner-tight">
        <header className="hero">
          <h1 className="hero-title friends-title">Menções</h1>
          <p className="hero-sub">Onde te chamaram e você ainda não viu.</p>
        </header>
        {rooms.length === 0 ? (
          <div className="empty-mascot">
            <img src={celebrating} alt="" width={480} height={437} decoding="async" />
            <p>Nenhuma menção esperando. Tudo em dia!</p>
          </div>
        ) : (
          <ul className="room-list card mention-list">
            {rooms.map((c) => {
              const roda = c.rodaId ? rodas[c.rodaId] : undefined;
              const n = mentions[c.id] ?? 0;
              return (
                <li key={c.id}>
                  <Link to={`/c/${c.id}`} className="mention-row" onPointerEnter={() => prefetchMessages(c.id)}>
                    {roda && <RodaBadge roda={roda} size={40} />}
                    <span className="person-names">
                      <span className="person-name">{c.kind === "voice" ? `Chat de ${c.name}` : `#${c.name}`}</span>
                      <span className="person-sub">{roda?.name}</span>
                    </span>
                    <span className="mention-badge" aria-label={`${n} ${n === 1 ? "menção" : "menções"}`}>
                      {n > 99 ? "99+" : n}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
