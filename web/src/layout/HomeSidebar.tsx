import { Link, useLocation } from "react-router";
import { AtSign, Coins, Plus, Search, Users } from "lucide-react";
import { ConversationRow, lastAt } from "../pages/ConversationsPage.tsx";
import { useApp } from "../state/app.ts";
import { useShopNews } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";

/** Coluna lateral fora das rodas: os Amigos (o Início), a Loja e as suas conversas, sempre à mão. */
export function HomeSidebar() {
  const path = useLocation().pathname;
  const conversations = useApp((s) => s.conversations);
  const requests = useApp((s) => Object.values(s.friends).filter((f) => f.status === "incoming").length);
  const coins = useApp((s) => s.wallet.coins);
  const mentions = useApp((s) => Object.values(s.mentions).reduce((a, b) => a + b, 0));
  const shopNews = useShopNews();
  const onHome = path === "/" || path.startsWith("/amigos");
  const sorted = Object.values(conversations).sort((a, b) => lastAt(b) - lastAt(a));

  return (
    <div className="side-home">
      <button type="button" className="side-search" onClick={() => useUi.getState().setQuickOpen(true)}>
        <Search size={16} aria-hidden="true" />
        <span className="side-link-label">Ir para…</span>
        <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <nav className="side-nav" aria-label="Início">
        <Link to="/" className={`side-link${onHome ? " active" : ""}`} aria-current={onHome ? "page" : undefined}>
          <Users size={18} aria-hidden="true" />
          <span className="side-link-label">Amigos</span>
          {requests > 0 && (
            <span className="tab-badge" aria-label={`${requests} ${requests === 1 ? "pedido" : "pedidos"} de amizade`}>
              {requests}
            </span>
          )}
        </Link>
        <Link
          to="/mencoes"
          className={`side-link${path === "/mencoes" ? " active" : ""}`}
          aria-current={path === "/mencoes" ? "page" : undefined}
        >
          <AtSign size={18} aria-hidden="true" />
          <span className="side-link-label">Menções</span>
          {mentions > 0 && (
            <span className="tab-badge" aria-label={`${mentions} ${mentions === 1 ? "menção" : "menções"} a você`}>
              {mentions > 99 ? "99+" : mentions}
            </span>
          )}
        </Link>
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
