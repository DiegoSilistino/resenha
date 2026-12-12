import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { BellRing, RefreshCw, X } from "lucide-react";
import { hasUnsentDraft } from "../chat/Composer.tsx";
import { useVoice } from "../voice/state.ts";
import { lazyChunk } from "../lib/chunks.ts";
import { deployedAppVersion, desktop, isNewerVersion, setTaskbarBadge } from "../lib/desktop.ts";
import { notifyPermission, requestNotifyPermission, setNotifyNavigator } from "../lib/notify.ts";
import { pingTotal, unreadTotal, useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { ChatView } from "../chat/ChatView.tsx";
import { ProfileCard } from "../modals/ProfileCard.tsx";
import { WhatsNew } from "../modals/WhatsNew.tsx";
import { ConversationsPage } from "../pages/ConversationsPage.tsx";
import { FriendLinkPage } from "../pages/FriendLinkPage.tsx";
import { HomePage } from "../pages/HomePage.tsx";
import { RodaPage } from "../pages/RodaPage.tsx";
import { RodasPage } from "../pages/RodasPage.tsx";
import { preloadVoice } from "../voice/controller.ts";
import { WatchDock } from "../watch/WatchDock.tsx";
import { MentionsPage } from "../pages/MentionsPage.tsx";
import { AloneInCall, IncomingCall } from "./IncomingCall.tsx";
import { MobileDrawer, useEdgeSwipe } from "./MobileDrawer.tsx";
import { ShortcutsHelp, useShortcuts } from "./Shortcuts.tsx";
import { RodaRail } from "./RodaRail.tsx";
import { SideColumn } from "./SideColumn.tsx";
import { Dock, TopBar } from "./TopBar.tsx";

// Partes que nem todo mundo abre ficam fora do pacote inicial (a tela de voz traz o LiveKit).
const loadVoiceView = () => import("../voice/VoiceView.tsx");
const loadSettings = () => import("../modals/SettingsModal.tsx");
const loadAdmin = () => import("../modals/AdminModal.tsx");
const VoiceView = lazyChunk(() => loadVoiceView().then((m) => m.VoiceView));
const SettingsModal = lazyChunk(() => loadSettings().then((m) => m.SettingsModal));
const AdminModal = lazyChunk(() => loadAdmin().then((m) => m.AdminModal));
const RodaSettingsModal = lazyChunk(() => import("../modals/RodaSettingsModal.tsx").then((m) => m.RodaSettingsModal));
const InviteFriendsDialog = lazyChunk(() => import("../modals/InviteFriendsDialog.tsx").then((m) => m.InviteFriendsDialog));
const NewRodaModal = lazyChunk(() => import("../modals/RodaModals.tsx").then((m) => m.NewRodaModal));
const NewRoomModal = lazyChunk(() => import("../modals/RodaModals.tsx").then((m) => m.NewRoomModal));
const NicknameModal = lazyChunk(() => import("../modals/RodaModals.tsx").then((m) => m.NicknameModal));
const NewGroupModal = lazyChunk(() => import("../modals/NewGroupModal.tsx").then((m) => m.NewGroupModal));
const ShareDialog = lazyChunk(() => import("../modals/ShareDialog.tsx").then((m) => m.ShareDialog));
const loadSearch = () => import("../search/SearchPanel.tsx");
const SearchPanel = lazyChunk(() => loadSearch().then((m) => m.SearchPanel));
const QuickSwitcher = lazyChunk(() => import("./QuickSwitcher.tsx").then((m) => m.QuickSwitcher));

/** Depois que a página abriu e ficou ociosa, baixa a voz em segundo plano: entrar na chamada fica instantâneo. */
function useIdlePreload(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      preloadVoice();
      for (const load of [loadVoiceView, loadSettings, loadAdmin, loadSearch]) void load().catch(() => undefined);
    };
    const timer = setTimeout(() => {
      if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 5_000 });
      else run();
    }, 2_000);
    return () => clearTimeout(timer);
  }, [ready]);
}

export function Shell() {
  const ready = useApp((s) => s.ready);
  const connection = useApp((s) => s.connection);
  const settingsOpen = useUi((s) => s.settingsOpen);
  const adminOpen = useUi((s) => s.adminOpen);
  const shareDialogOpen = useUi((s) => s.shareDialogOpen);
  const searchOpen = useUi((s) => s.searchOpen);
  const newGroupOpen = useUi((s) => s.newGroupOpen);
  const rodaSettings = useUi((s) => s.rodaSettings);
  const newRodaOpen = useUi((s) => s.newRodaOpen);
  const newRoom = useUi((s) => s.newRoom);
  const inviteRodaId = useUi((s) => s.inviteRodaId);
  const nicknameRodaId = useUi((s) => s.nicknameRodaId);
  const quickOpen = useUi((s) => s.quickOpen);
  const shortcutsOpen = useUi((s) => s.shortcutsOpen);
  const navigate = useNavigate();
  useShortcuts();
  useEdgeSwipe();
  useDocumentTitle();
  useTaskbarBadge();
  useIdlePreload(ready);

  // Clique numa notificação do Windows abre o canal da mensagem.
  useEffect(() => {
    setNotifyNavigator((path) => void navigate(path));
    return () => setNotifyNavigator(null);
  }, [navigate]);

  if (!ready) {
    return (
      <div className="splash" aria-busy="true">
        <span className="splash-text">Conectando…</span>
      </div>
    );
  }

  return (
    <div className="shell">
      <TopBar />
      <div className="shell-body">
        <RodaRail />
        <SideColumn />
        <div className="shell-main">
          {/* um aviso por vez, o mais importante: sem conexão, depois atualização, depois notificações */}
          <div className="banners">
            {connection !== "online" ? (
              <div className="connection-banner" role="status">
                Sem conexão com o servidor. Tentando reconectar…
              </div>
            ) : (
              <UpdateBanner fallback={<NotifyPrompt />} />
            )}
          </div>
          <div className="content">
            <Routes>
              <Route index element={<HomePage />} />
              <Route path="/rodas" element={<RodasPage />} />
              <Route path="/r/:rodaId" element={<RodaPage />} />
              <Route path="/roda" element={<Navigate to="/rodas" replace />} />
              <Route path="/conversas/:id?" element={<ConversationsPage />} />
              <Route path="/amigos" element={<HomePage />} />
              <Route path="/amigo/:code" element={<FriendLinkPage />} />
              <Route path="/mencoes" element={<MentionsPage />} />
              <Route path="/c/:channelId" element={<ChannelRoute />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </div>
      </div>
      <Dock />
      <MobileDrawer />
      <WatchDock />
      <IncomingCall />
      <AloneInCall />
      <ProfileCard />
      <WhatsNew />
      <Suspense fallback={null}>
        {settingsOpen && <SettingsModal />}
        {adminOpen && <AdminModal />}
        {shareDialogOpen && <ShareDialog />}
        {searchOpen && <SearchPanel />}
        {newGroupOpen && <NewGroupModal />}
        {rodaSettings && <RodaSettingsModal key={rodaSettings.rodaId + rodaSettings.tab} />}
        {newRodaOpen && <NewRodaModal />}
        {newRoom && <NewRoomModal key={newRoom.rodaId + newRoom.kind} />}
        {inviteRodaId && <InviteFriendsDialog key={inviteRodaId} />}
        {nicknameRodaId && <NicknameModal key={nicknameRodaId} />}
        {quickOpen && <QuickSwitcher />}
        {shortcutsOpen && <ShortcutsHelp />}
      </Suspense>
    </div>
  );
}

/**
 * Saiu atualização (deploy): vale para o site e para o app, que abre o mesmo site. Botão para atualizar
 * na hora; e, se a janela estiver escondida (bandeja, outra aba), sem chamada e sem texto por enviar,
 * recarrega sozinho para ninguém ficar na versão velha. Se o deploy trouxe app novo, o app baixa antes
 * e um clique só atualiza os dois.
 */
function UpdateBanner({ fallback }: { fallback: ReactNode }) {
  const update = useApp((s) => s.updateAvailable);
  const inCall = useVoice((s) => s.status !== "idle");
  const [installing, setInstalling] = useState(false);
  useEffect(() => {
    if (!update) return;
    const reloadIfAway = () => {
      if (document.visibilityState === "hidden" && useVoice.getState().status === "idle" && !hasUnsentDraft()) location.reload();
    };
    reloadIfAway();
    document.addEventListener("visibilitychange", reloadIfAway);
    const stopWatchingCall = useVoice.subscribe(reloadIfAway); // saiu da chamada com a janela escondida
    return () => {
      document.removeEventListener("visibilitychange", reloadIfAway);
      stopWatchingCall();
    };
  }, [update]);

  const appUpdate = useAppUpdateReady();
  const appComing = useAppUpdateComing(update && !appUpdate);
  const label = inCall ? "Atualizar (sai da chamada)" : "Atualizar";

  if (installing) {
    return (
      <div className="update-screen" role="alert">
        <RefreshCw size={40} className="update-spin" aria-hidden="true" />
        <strong>Atualizando o Resenha…</strong>
        <span>O app fecha, instala a versão {appUpdate} e abre sozinho. Leva alguns segundos.</span>
      </div>
    );
  }
  // O app novo reabre já com o site novo: um aviso e um clique para os dois.
  if (appUpdate) {
    const install = () => {
      setInstalling(true);
      setTimeout(() => desktop?.installAppUpdate?.(), 800); // dá tempo de ler a tela antes de o app fechar
    };
    return (
      <div className="notify-prompt" role="status">
        <RefreshCw size={18} aria-hidden="true" />
        <span>{update ? "Saiu uma atualização do Resenha." : `Saiu a versão ${appUpdate} do app do Resenha.`}</span>
        <button type="button" className="btn btn-small btn-primary" onClick={install}>
          {label}
        </button>
      </div>
    );
  }
  if (!update) return fallback;
  if (appComing) {
    return (
      <div className="notify-prompt" role="status">
        <RefreshCw size={18} className="update-spin" aria-hidden="true" />
        <span>Saiu uma atualização do Resenha. Baixando{appComing.percent === null ? "…" : ` (${appComing.percent}%)`}</span>
      </div>
    );
  }
  return (
    <div className="notify-prompt" role="status">
      <RefreshCw size={18} aria-hidden="true" />
      <span>Saiu uma atualização do Resenha.</span>
      <button type="button" className="btn btn-small btn-primary" onClick={() => location.reload()}>
        {label}
      </button>
    </div>
  );
}

/**
 * No app: o site novo pede uma versão do app mais nova que a instalada? Então procura e baixa na hora, e o
 * aviso espera o download (com a porcentagem) para um clique só atualizar app e site. Se em 20 minutos o
 * app novo não aparecer (o instalador ainda não saiu no GitHub), desiste e oferece só o site.
 */
function useAppUpdateComing(active: boolean): { percent: number | null } | null {
  const [coming, setComing] = useState<{ percent: number | null } | null>(null);
  useEffect(() => {
    const bridge = desktop;
    if (!active || !bridge?.checkAppUpdate) return; // navegador, ou app antes do 1.6.0: só o site
    const check = () => bridge.checkAppUpdate?.();
    let poll: ReturnType<typeof setInterval> | undefined;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    void Promise.all([deployedAppVersion(), bridge.appUpdateStatus?.()])
      .then(([wanted, status]) => {
        if (stopped || !wanted || !status || !isNewerVersion(wanted, status.version)) return;
        setComing({ percent: null });
        check();
        poll = setInterval(check, 60_000);
        giveUp = setTimeout(() => {
          clearInterval(poll);
          setComing(null);
        }, 20 * 60_000);
      })
      .catch(() => undefined);
    const stopProgress = bridge.onAppUpdateProgress?.((percent) => setComing({ percent }));
    return () => {
      stopped = true;
      clearInterval(poll);
      clearTimeout(giveUp);
      stopProgress?.();
      setComing(null);
    };
  }, [active]);
  return coming;
}

/** Versão nova do app de desktop já baixada, esperando o clique (null: nenhuma, ou no navegador). */
function useAppUpdateReady(): string | null {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    if (!desktop?.onAppUpdateReady) return;
    void desktop.appUpdateStatus?.().then((s) => s?.ready && setReady(s.ready));
    return desktop.onAppUpdateReady(setReady);
  }, []);
  return ready;
}

/** Sala aberta: a conversa ou a chamada (a lista de salas da roda fica na coluna lateral). */
function ChannelRoute() {
  const { channelId = "" } = useParams();
  const channel = useApp((s) => s.channels.find((c) => c.id === channelId));
  const isConversation = useApp((s) => !!s.conversations[channelId]);
  // a roda guarda a última sala de texto aberta: clicar nela no trilho volta para cá
  useEffect(() => {
    if (!channel?.rodaId || channel.kind !== "text") return;
    const { lastRoomByRoda, set } = useSettings.getState();
    if (lastRoomByRoda[channel.rodaId] !== channel.id) set({ lastRoomByRoda: { ...lastRoomByRoda, [channel.rodaId]: channel.id } });
  }, [channel?.id, channel?.rodaId, channel?.kind]);
  // Conversa privada (link de notificação ou busca) tem tela própria.
  if (!channel && isConversation) return <Navigate to={`/conversas/${channelId}`} replace />;
  // Sala apagada (ou link velho): volta para a roda.
  if (!channel) return <Navigate to="/rodas" replace />;
  return (
    <div className="room-layout">
      {channel.kind === "voice" ? (
        <Suspense fallback={<main className="main empty-state">Carregando…</main>}>
          <VoiceView key={channel.id} channel={channel} />
        </Suspense>
      ) : (
        <ChatView key={channel.id} channel={channel} />
      )}
    </div>
  );
}

/** "(3) #geral": soma das mensagens novas na frente do título, visível na barra de tarefas. */
function useDocumentTitle() {
  const pageTitle = useUi((s) => s.pageTitle);
  const total = useApp(unreadTotal);
  useEffect(() => {
    document.title = total > 0 ? `(${total > 99 ? "99+" : total}) ${pageTitle}` : pageTitle;
  }, [pageTitle, total]);
}

/** O número no ícone da barra de tarefas (conversas e menções); some ao sair da conta. */
function useTaskbarBadge() {
  const count = useApp(pingTotal);
  useEffect(() => setTaskbarBadge(count), [count]);
  useEffect(() => () => setTaskbarBadge(0), []);
}

/** Convite discreto para ativar as notificações do Windows (aparece até a pessoa decidir). */
function NotifyPrompt() {
  const dismissed = useSettings((s) => s.notifyPromptDismissed);
  const mode = useSettings((s) => s.notifyMode);
  const [permission, setPermission] = useState(notifyPermission);
  if (dismissed || mode === "none" || permission !== "default") return null;

  const dismiss = () => useSettings.getState().set({ notifyPromptDismissed: true });
  async function enable() {
    const result = await requestNotifyPermission();
    setPermission(result);
    if (result === "granted") toast.info("Pronto! Você será avisado de mensagens novas com o Resenha minimizado.");
    else if (result === "denied") {
      toast.error("O navegador bloqueou as notificações. Dá para liberar no cadeado ao lado do endereço do site.");
    }
  }

  return (
    <div className="notify-prompt" role="region" aria-label="Notificações">
      <BellRing size={18} aria-hidden="true" />
      <span>Quer ser avisado de mensagens novas quando o Resenha estiver minimizado?</span>
      <button type="button" className="btn btn-small btn-primary" onClick={() => void enable()}>
        Ativar notificações
      </button>
      <button type="button" className="icon-btn" onClick={dismiss} aria-label="Agora não" title="Agora não">
        <X size={16} />
      </button>
    </div>
  );
}
