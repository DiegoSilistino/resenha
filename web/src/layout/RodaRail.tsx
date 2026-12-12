import { useState, type DragEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { Compass, Download, Plus, Volume2 } from "lucide-react";
import type { Conversation, Roda } from "@resenha/shared";
import { prefetchMessages } from "../chat/prefetch.ts";
import { useMuteContextMenu } from "../components/MuteButton.tsx";
import { DESKTOP_DOWNLOAD_URL, offerDesktopApp } from "../lib/desktop.ts";
import { orderRodas, rodaActivity, rodaHref, rodaOfPath } from "../lib/rodaNav.ts";
import { reorderIds } from "../lib/rodas.ts";
import { ConversationAvatar, lastAt } from "../pages/ConversationsPage.tsx";
import { conversationTitle, isSilenced, useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";
import { RodaBadge } from "./Sidebar.tsx";

/** Conversas com mensagem nova que sobem para o trilho (as outras ficam na lista do Início). */
const RAIL_CONVERSATIONS = 5;

/**
 * Trilho à esquerda (só no computador): Início, conversas com mensagem nova e as suas rodas,
 * cada uma a um clique, de qualquer tela. A barrinha ao lado diz onde você está (alta) e onde tem
 * novidade (curta); o número é de menções, o alto-falante diz que tem gente em call.
 */
export function RodaRail() {
  const path = useLocation().pathname;
  const rodas = useApp((s) => s.rodas);
  const order = useSettings((s) => s.rodaOrder);
  const currentRoda = useApp((s) => rodaOfPath(path, s.channels));
  const requests = useApp((s) => Object.values(s.friends).filter((f) => f.status === "incoming").length);
  const pending = useApp(
    useShallow((s) =>
      Object.values(s.conversations)
        .filter((c) => (s.unread[c.id] ?? 0) > 0 && !isSilenced(s, c.id))
        .sort((a, b) => lastAt(b) - lastAt(a))
        .slice(0, RAIL_CONVERSATIONS),
    ),
  );
  const sorted = orderRodas(Object.values(rodas), order);
  const drag = useRailDrag(sorted.map((r) => r.id));
  const onHome = !currentRoda && !path.startsWith("/rodas");

  return (
    <nav className="rail" aria-label="Rodas e conversas">
      <ul className="rail-group">
        <RailSlot state={onHome ? "active" : undefined}>
          <Link
            to="/"
            className="rail-btn rail-home"
            aria-current={onHome ? "page" : undefined}
            aria-label={requestsLabel("Início", requests)}
            title="Início"
          >
            r<span className="rail-home-dot">.</span>
          </Link>
          {requests > 0 && <span className="rail-count">{requests}</span>}
        </RailSlot>
        {pending.map((c) => (
          <RailConversation key={c.id} conversation={c} active={path === `/conversas/${c.id}`} />
        ))}
      </ul>
      <span className="rail-sep" aria-hidden="true" />
      <ul className="rail-group rail-rodas">
        {sorted.map((r) => (
          <RailRoda key={r.id} roda={r} active={r.id === currentRoda} drag={drag(r.id)} />
        ))}
      </ul>
      <ul className="rail-group">
        <RailSlot>
          <button
            type="button"
            className="rail-btn rail-action"
            onClick={() => useUi.getState().setNewRodaOpen(true)}
            aria-label="Nova roda"
            title="Nova roda"
          >
            <Plus size={22} />
          </button>
        </RailSlot>
        <RailSlot state={path.startsWith("/rodas") ? "active" : undefined}>
          <Link
            to="/rodas"
            className="rail-btn rail-action"
            aria-current={path.startsWith("/rodas") ? "page" : undefined}
            aria-label="Suas rodas e as abertas para entrar"
            title="Suas rodas e as abertas para entrar"
          >
            <Compass size={22} />
          </Link>
        </RailSlot>
        {offerDesktopApp && (
          <RailSlot className="rail-bottom">
            <a
              className="rail-btn rail-action"
              href={DESKTOP_DOWNLOAD_URL}
              aria-label="Baixar o app para Windows"
              title="Baixar o app para Windows"
            >
              <Download size={20} />
            </a>
          </RailSlot>
        )}
      </ul>
    </nav>
  );
}

const requestsLabel = (label: string, n: number) => (n > 0 ? `${label} (${n} ${n === 1 ? "pedido" : "pedidos"} de amizade)` : label);

/** Um lugar do trilho: o botão e a barrinha à esquerda dele. */
function RailSlot({
  state,
  className = "",
  children,
  ...rest
}: { state?: "active" | "unread"; className?: string; children: ReactNode } & RailDragProps) {
  return (
    <li className={`rail-slot ${className}`} data-state={state} {...rest}>
      <span className="rail-pill" aria-hidden="true" />
      {children}
    </li>
  );
}

function RailConversation({ conversation: c, active }: { conversation: Conversation; active: boolean }) {
  const unread = useApp((s) => s.unread[c.id] ?? 0);
  const title = useApp((s) => conversationTitle(c, s.users, s.me ? s.me.id : undefined));
  return (
    <RailSlot state={active ? "active" : "unread"}>
      <Link
        to={`/conversas/${c.id}`}
        onPointerEnter={() => prefetchMessages(c.id)}
        className="rail-btn rail-conv"
        aria-current={active ? "page" : undefined}
        aria-label={`${title}: ${unread} ${unread === 1 ? "mensagem nova" : "mensagens novas"}`}
        title={title}
      >
        <ConversationAvatar conversation={c} size={48} />
      </Link>
      <span className="rail-count">{unread > 99 ? "99+" : unread}</span>
    </RailSlot>
  );
}

function RailRoda({ roda, active, drag }: { roda: Roda; active: boolean; drag: RailDragProps }) {
  const activity = useApp(useShallow((s) => rodaActivity(s, roda.id)));
  const lastRoom = useSettings((s) => s.lastRoomByRoda[roda.id]);
  const href = useApp((s) => rodaHref(roda.id, s.channels, lastRoom));
  const muteMenu = useMuteContextMenu(roda.id, roda.name);
  const parts = [
    roda.name,
    activity.mentions > 0
      ? `${activity.mentions} ${activity.mentions === 1 ? "menção" : "menções"}`
      : activity.unread
        ? "mensagens novas"
        : "",
    activity.inCall > 0 ? `${activity.inCall} em call` : "",
  ].filter(Boolean);

  return (
    <RailSlot state={active ? "active" : activity.unread || activity.mentions > 0 ? "unread" : undefined} {...drag}>
      <Link
        to={href}
        className="rail-btn rail-roda"
        aria-current={active ? "page" : undefined}
        aria-label={parts.join(", ")}
        title={roda.name}
        onContextMenu={muteMenu.onContextMenu}
        onPointerEnter={() => href.startsWith("/c/") && prefetchMessages(href.slice(3))}
        draggable={false}
      >
        <RodaBadge roda={roda} size={48} />
      </Link>
      {activity.inCall > 0 && (
        <span className="rail-live" aria-hidden="true">
          <Volume2 size={11} strokeWidth={3} />
        </span>
      )}
      {activity.mentions > 0 && <span className="rail-count">{activity.mentions > 99 ? "99+" : activity.mentions}</span>}
      {muteMenu.menu}
    </RailSlot>
  );
}

type RailDragProps = Partial<{
  draggable: boolean;
  "data-dragging": true;
  "data-drop": "before" | "after";
  onDragStart(e: DragEvent<HTMLLIElement>): void;
  onDragOver(e: DragEvent<HTMLLIElement>): void;
  onDrop(e: DragEvent<HTMLLIElement>): void;
  onDragEnd(): void;
}>;

/** Arrastar uma roda para outro lugar do trilho. A ordem fica neste aparelho. */
function useRailDrag(ids: string[]) {
  const [drag, setDrag] = useState<{ id: string; over?: string; after?: boolean } | null>(null);
  return (id: string): RailDragProps => ({
    draggable: true,
    "data-dragging": drag?.id === id || undefined,
    "data-drop": drag?.over === id && drag.id !== id ? (drag.after ? "after" : "before") : undefined,
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
      setDrag({ id });
    },
    onDragOver: (e) => {
      if (!drag) return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > box.top + box.height / 2;
      if (drag.over !== id || drag.after !== after) setDrag({ ...drag, over: id, after });
    },
    onDrop: (e) => {
      e.preventDefault();
      if (drag?.over) useSettings.getState().set({ rodaOrder: reorderIds(ids, drag.id, drag.over, !!drag.after) });
      setDrag(null);
    },
    onDragEnd: () => setDrag(null),
  });
}
