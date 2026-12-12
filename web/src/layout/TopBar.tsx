import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Coins, Download } from "lucide-react";
import { ANDROID_DOWNLOAD_URL, DESKTOP_DOWNLOAD_URL, offerAndroidApp, offerDesktopApp, offerIosApp } from "../lib/desktop.ts";
import { APP_NAME } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { Modal } from "../components/Modal.tsx";
import { unreadConversations, useApp } from "../state/app.ts";
import { useShopNews } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";
import { CallPill } from "./CallPill.tsx";
import { DrawerButton } from "./MobileDrawer.tsx";

/** Menções a você ainda não lidas em todos os canais (o número que aparece na aba Menções). */
function useMentionTotal() {
  return useApp((s) => Object.values(s.mentions).reduce((a, b) => a + b, 0));
}

/**
 * As abas do menu de baixo do celular: Início (amigos), Conversas, Menções e Você. As rodas ficam na gaveta
 * (botão do topo ou arrastando da borda). No computador, o trilho e a coluna lateral fazem esse papel.
 */
function Tabs({ className }: { className: string }) {
  const me = useApp((s) => s.me);
  const mentions = useMentionTotal();
  const conversations = useApp(unreadConversations);
  const requests = useApp((s) => Object.values(s.friends).filter((f) => f.status === "incoming").length);
  const path = useLocation().pathname;
  const onHome = path === "/" || path.startsWith("/amigos");
  return (
    <nav className={className} aria-label="Seções">
      <Link to="/" className={`tab-pill${onHome ? " active" : ""}`} aria-current={onHome ? "page" : undefined}>
        Início
        {requests > 0 && (
          <span className="tab-badge" aria-label={`${requests} ${requests === 1 ? "pedido" : "pedidos"} de amizade`}>
            {requests}
          </span>
        )}
      </Link>
      <NavLink to="/conversas" className="tab-pill">
        Conversas
        {conversations > 0 && (
          <span className="tab-badge" aria-label={`${conversations} com mensagem nova`}>
            {conversations}
          </span>
        )}
      </NavLink>
      <NavLink to="/mencoes" className="tab-pill">
        Menções
        {mentions > 0 && (
          <span className="tab-badge" aria-label={`${mentions} ${mentions === 1 ? "menção" : "menções"} a você`}>
            {mentions > 99 ? "99+" : mentions}
          </span>
        )}
      </NavLink>
      <button type="button" className="tab-pill tab-me" onClick={() => me && useUi.getState().openProfile(me.id)} aria-label="Seu perfil e status">
        {me && <Avatar user={me} size={22} online />}
        Você
      </button>
    </nav>
  );
}

/** Topo do celular: a gaveta das rodas, a marca, o app e as moedas. No computador some (o trilho fica no lugar). */
export function TopBar() {
  const coins = useApp((s) => s.wallet.coins);
  const shopNews = useShopNews();
  const [installHelp, setInstallHelp] = useState(false);
  return (
    <header className="topbar">
      <DrawerButton />
      <Link to="/" className="wordmark topbar-wordmark" aria-label={`${APP_NAME}: início`}>
        {APP_NAME}
      </Link>
      <div className="topbar-spacer" />
      {offerDesktopApp && (
        <a className="topbar-coins" href={DESKTOP_DOWNLOAD_URL} title="Baixar o app do Resenha para Windows">
          <Download size={16} aria-hidden="true" /> Baixar app
        </a>
      )}
      {(offerAndroidApp || offerIosApp) && (
        <button
          type="button"
          className="topbar-coins"
          onClick={() => setInstallHelp(true)}
          aria-label="Instalar o app do Resenha"
          title="Instalar o app do Resenha"
        >
          {/* "App" curto: no topo do celular não cabe mais que isso ao lado das moedas */}
          <Download size={16} aria-hidden="true" /> App
        </button>
      )}
      {installHelp && (
        <Modal title="Instalar o Resenha" onClose={() => setInstallHelp(false)}>
          <div className="form">
            {offerAndroidApp ? (
              <>
                <p>O app do Android avisa das mensagens mesmo fechado e segura a chamada com a tela bloqueada.</p>
                <ol>
                  <li>Toque em <strong>Baixar o app</strong> e abra o arquivo baixado (Resenha.apk).</li>
                  <li>
                    Se o Android pedir, permita <strong>instalar apps desta fonte</strong> e toque em{" "}
                    <strong>Instalar</strong>. O aviso de "app desconhecido" é normal: ele não vem da Play Store.
                  </li>
                </ol>
                <a className="btn btn-primary" href={ANDROID_DOWNLOAD_URL} onClick={() => setInstallHelp(false)}>
                  Baixar o app
                </a>
              </>
            ) : (
              <>
                <p>
                  Toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima) e depois em{" "}
                  <strong>Adicionar à Tela de Início</strong>.
                </p>
                <p>O Resenha ganha um ícone na tela inicial e abre como app, em tela cheia, sem a barra do navegador.</p>
                <button type="button" className="btn btn-primary" onClick={() => setInstallHelp(false)}>
                  Entendi
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
      <button
        type="button"
        className="topbar-coins"
        onClick={() => useUi.getState().setSettingsOpen(true, "shop")}
        aria-label={`${coins} moedas: abrir a Loja${shopNews ? " (tem novidade)" : ""}`}
        title={shopNews ? "Tem novidade na Loja!" : "Suas moedas: abrir a Loja"}
      >
        <Coins size={16} aria-hidden="true" /> {coins}
        {shopNews && (
          <span className="tab-badge topbar-coins-new" aria-hidden="true">
            Novo
          </span>
        )}
      </button>
    </header>
  );
}

/** Menu de baixo do celular, com a chamada em andamento logo acima. */
export function Dock() {
  return (
    <div className="dock-area">
      <CallPill />
      <Tabs className="dock" />
    </div>
  );
}
