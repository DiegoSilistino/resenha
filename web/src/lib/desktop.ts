/** O que o app de desktop (Electron, pasta desktop/) oferece ao site. No navegador não existe. */
export interface DesktopBridge {
  /** Tecla do push-to-talk (KeyboardEvent.code) para o atalho global; null desliga. */
  setPushToTalkKey(code: string | null): void;
  /** Tecla do push-to-talk apertada ou solta com outra janela em foco. Devolve como parar de ouvir. */
  onPushToTalk(cb: (down: boolean) => void): () => void;
  /** Traz a janela (minimizada ou na bandeja); `focus: false` mostra sem roubar o foco do jogo. */
  show(focus: boolean): void;
  /** Telas e janelas abertas, com miniatura. Opcional: só o app 1.1.0 em diante tem. */
  listScreenSources?(): Promise<ScreenSource[]>;
  /** Avisa o app o que transmitir no próximo pedido (aí ele não mostra o menu dele). */
  chooseScreenSource?(id: string): Promise<void>;
  /** Versão do app e a nova que já baixou (null: nenhuma). Opcional: só o app 1.2.0 em diante tem. */
  appUpdateStatus?(): Promise<{ version: string; ready: string | null } | null>;
  /** Avisa quando terminou de baixar uma versão nova. Devolve como parar de ouvir. */
  onAppUpdateReady?(cb: (version: string) => void): () => void;
  /** Fecha, instala a versão baixada por cima (as configurações ficam) e abre de novo. */
  installAppUpdate?(): void;
  /** O app abre junto com o Windows (escondido na bandeja)? Opcional: só o app 1.3.0 em diante tem. */
  getOpenAtLogin?(): Promise<boolean>;
  setOpenAtLogin?(on: boolean): Promise<void>;
  /** Bolinha com o número por cima do ícone na barra de tarefas (PNG em data URL; null tira). Opcional: só o app 1.4.0 em diante tem. */
  setBadge?(count: number, image: string | null): void;
}

export interface ScreenSource {
  id: string;
  name: string;
  /** Tela inteira (senão é a janela de um app). */
  screen: boolean;
  /** Miniatura (data URL); null quando o Windows não deu imagem. */
  thumbnail: string | null;
  icon: string | null;
}

export const desktop: DesktopBridge | undefined = (globalThis as { resenhaDesktop?: DesktopBridge }).resenhaDesktop;

/** Instalador gerado pelo GitHub Actions (.github/workflows/desktop.yml) a cada versão do app. */
export const DESKTOP_DOWNLOAD_URL = "https://github.com/DiegoSilistino/resenha/releases/latest/download/Resenha-Setup.exe";

/** Oferece o download no Windows, fora do próprio app. */
export const offerDesktopApp = !desktop && typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);

/** iPhone e iPad (o iPad se apresenta como Mac, mas tem toque). Lá só se instala pelo menu Compartilhar. */
export const isIos =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

/** Celular no navegador: oferece instalar o site como app (some quando já está aberto como app). */
export const offerPhoneApp =
  typeof navigator !== "undefined" &&
  (isIos || /Android/.test(navigator.userAgent)) &&
  !matchMedia("(display-mode: standalone)").matches &&
  !(navigator as { standalone?: boolean }).standalone;

/** O Chrome do Android entrega aqui o pedido de instalação; guardado para o botão do topo. */
let installPrompt: (Event & { prompt(): Promise<unknown> }) | null = null;
if (offerPhoneApp) {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // sem a faixa automática do Chrome: quem instala é o botão
    installPrompt = e as typeof installPrompt;
  });
}

/** Abre a instalação do navegador. false: ele não oferece (iPhone, Firefox...) e cabe mostrar o passo a passo. */
export async function installPhoneApp(): Promise<boolean> {
  if (!installPrompt) return false;
  const prompt = installPrompt;
  installPrompt = null; // cada pedido só abre uma vez
  await prompt.prompt();
  return true;
}

/** A bolinha vermelha com o número, desenhada aqui porque o processo do app não tem canvas. */
function badgeImage(count: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#e5484d";
  g.beginPath();
  g.arc(16, 16, 16, 0, Math.PI * 2);
  g.fill();
  const text = count > 9 ? "9+" : String(count);
  g.fillStyle = "#fff";
  g.font = `bold ${text.length > 1 ? 18 : 22}px "Segoe UI", system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 16, 17);
  return canvas.toDataURL("image/png");
}

/** Número no ícone da barra de tarefas: no app do Windows, a bolinha por cima do ícone; no site instalado, o selo do sistema. */
export function setTaskbarBadge(count: number): void {
  if (desktop?.setBadge) desktop.setBadge(count, count > 0 ? badgeImage(count) : null);
  else if (typeof navigator !== "undefined") navigator.setAppBadge?.(count).catch(() => undefined);
}

/** Clique numa notificação: no app, a janela pode estar escondida na bandeja. */
export function focusApp(): void {
  desktop?.show(true);
  window.focus();
}
