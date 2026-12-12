import { NavLink, useLocation } from "react-router";
import { Coins, House, Plus, Users } from "lucide-react";
import { ConversationRow, lastAt } from "../pages/ConversationsPage.tsx";
import { useApp } from "../state/app.ts";
import { useShopNews } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";

/** Coluna lateral fora das rodas: o Início, os Amigos, a Loja e as suas conversas, sempre à mão. */
export function HomeSidebar() {
  const path = useLocation().pathname;
  const conversations = useApp((s) => s.conversations);
  const requests = useApp((s) => Object.values(s.friends).filter((f) => f.status === "incoming").length);
  const coins = useApp((s) => s.wallet.coins);
  const shopNews = useShopNews();
  const sorted = Object.values(conversations).sort((a, b) => lastAt(b) - lastAt(a));

  return (
    <div className="side-home">
      <nav className="side-nav" aria-label="Início">
        <NavLink to="/" end className="side-link">
          <House size={18} aria-hidden="true" />
          <span className="side-link-label">Início</span>
        </NavLink>
        <NavLink to="/amigos" className="side-link">
          <Users size={18} aria-hidden="true" />
          <span className="side-link-label">Amigos</span>
          {requests > 0 && (
            <span className="tab-badge" aria-label={`${requests} ${requests === 1 ? "pedido" : "pedidos"} de amizade`}>
              {requests}
            </span>
          )}
        </NavLink>
        <button type="button" className="side-link" onClick={() => useUi.getState().setSettingsOpen(true, "shop")}>
          <Coins size={18} aria-hidden="true" />
          <span className="side-link-label">Loja</span>
          <span className="mono-label">{coins} moedas</span>
          {shopNews && <span className="tab-badge">Novo</span>}
        </button>
      </nav>

      <div className="group-head">
        <h2 className="mono-label">conversas</h2>
        <button
          type="button"
          className="icon-btn icon-btn-round"
          onClick={() => useUi.getState().setNewGroupOpen(true)}
          aria-label="Novo grupo"
          title="Novo grupo"
        >
          <Plus size={16} />
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className="side-empty muted">Suas conversas aparecem aqui. Chame um amigo em Amigos.</p>
      ) : (
        <ul className="conv-items side-convs">
          {sorted.map((c) => (
            <ConversationRow key={c.id} conversation={c} active={path === `/conversas/${c.id}`} avatarSize={36} />
          ))}
        </ul>
      )}
    </div>
  );
}
