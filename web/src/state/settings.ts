import { create } from "zustand";
import { persist } from "zustand/middleware";
import { SHOP_ITEMS, type GifResult } from "@resenha/shared";
import { LATEST_RELEASE } from "../lib/changelog.ts";
import { DEFAULT_SCREEN_QUALITY, type ScreenQualityId } from "../voice/screenQuality.ts";

/** Preferências deste aparelho (ficam no navegador, não no servidor). */
export interface Settings {
  micDeviceId: string | null;
  speakerDeviceId: string | null;
  /**
   * Redução de ruído: "browser" (padrão) = a do navegador (só ruído constante, voz natural),
   * "ai" = GTCRN (tira teclado até durante a fala), "off" = som puro.
   */
  noiseMode: NoiseMode;
  echoCancellation: boolean;
  /** Ganho automático do navegador: no Chrome ele também mexe no volume do microfone do Windows. */
  autoGainControl: boolean;
  pttEnabled: boolean;
  /** KeyboardEvent.code da tecla do push-to-talk */
  pttKey: string;
  /** volume da voz por pessoa, 0 a 2 (200%) */
  userVolumes: Record<string, number>;
  /** volume do som da tela (jogo, vídeo) por pessoa, 0 a 2 (200%) */
  streamVolumes: Record<string, number>;
  captionsView: boolean;
  /** Consentimento explícito: a fala vai para o reconhecimento de voz do navegador. */
  transcribe: boolean;
  captionsLang: string;
  watchVolume: number;
  /** Legenda do Assistir juntos (só sua): código do idioma da faixa do YouTube; "" = desligada. */
  watchCaptions: string;
  /** Largura do mini player do Assistir juntos, em px (o canto de cima redimensiona). */
  watchMiniWidth: number;
  /** Último perfil de qualidade usado para transmitir a tela. */
  screenQuality: ScreenQualityId;
  /** Transmitir também o som do computador junto com a tela. */
  screenAudio: boolean;
  /** Só transmite o microfone quando o volume passa do limiar (corta teclado e ruído entre falas). */
  micGate: boolean;
  /** Limiar automático: acompanha o ruído de fundo do ambiente. */
  micGateAuto: boolean;
  /** Limiar manual, em dB (de -80 a -10). */
  micGateDb: number;
  /** Quando avisar no Windows: todas as mensagens, só menções ou nunca. */
  notifyMode: NotifyMode;
  notifySound: boolean;
  /** Sons de entrar, sair, mutar e ensurdecer na chamada. */
  callSounds: boolean;
  /** Volume dos sons do app, de 0 a 1. */
  soundVolume: number;
  /** A pessoa fechou o aviso "ativar notificações" sem ativar. */
  notifyPromptDismissed: boolean;
  /** Emojis usados por último nas reações (o mais recente primeiro). */
  recentEmojis: string[];
  /**
   * GIFs favoritos do seletor (o mais novo primeiro).
   * shortcut: ficam só neste aparelho; se precisar nos outros, guardar no servidor.
   */
  gifFavorites: GifResult[];
  /** Painel de chat aberto ao lado da chamada. */
  voiceChatOpen: boolean;
  /** Avisar quando alguém entrar num canal de voz (opcional; desligado por padrão). */
  notifyVoiceJoin: boolean;
  /** App do Windows: mostrar para os outros o jogo aberto ("🎮 Fortnite"), como no Discord. */
  showGame: boolean;
  /** Ouvir os sons da mesa de sons que os amigos tocam na chamada. */
  soundboardEnabled: boolean;
  /** Volume da mesa de sons, de 0 a 1. */
  soundboardVolume: number;
  /** Admins: último erro do painel já visto neste aparelho. */
  errorsSeenId: number;
  /** Criador do site: último feedback já visto neste aparelho. */
  feedbackSeenId: number;
  /** Última atualização cuja tela "O que mudou" já foi fechada neste aparelho. */
  changelogSeenId: number;
  /** Quantos itens a Loja tinha na última vez que foi aberta neste aparelho (veja useShopNews). */
  shopSeen: number;
  /** Aparência (só para você, neste aparelho): cor de destaque, fundo e fundo do chat. */
  themeAccent: ThemeAccent;
  themeBg: ThemeBg;
  chatWall: ChatWall;
  /** Última sala de texto aberta em cada roda: clicar na roda no trilho volta para ela. */
  lastRoomByRoda: Record<string, string>;
  /** Ordem das rodas no trilho, arrumada arrastando (só neste aparelho). */
  rodaOrder: string[];
  /** Lista de quem está na roda aberta ao lado das salas de texto (no computador). */
  membersOpen: boolean;
  set(patch: Partial<Omit<Settings, "set" | "setUserVolume" | "setStreamVolume">>): void;
  setUserVolume(userId: string, volume: number): void;
  setStreamVolume(userId: string, volume: number): void;
}

export type NotifyMode = "all" | "mentions" | "none";
export type ThemeAccent = "lima" | "coral" | "ceu" | "lilas" | "rosa";
export type ThemeBg = "carvao" | "grafite" | "noite";
export type ChatWall = "nenhum" | "listras" | "pontos";
export type NoiseMode = "ai" | "browser" | "off";

const RECENT_EMOJIS_MAX = 8;

/** Coloca o emoji na frente da lista de recentes (sem repetir). */
export function rememberEmoji(emoji: string) {
  const recent = useSettings.getState().recentEmojis.filter((e) => e !== emoji);
  useSettings.getState().set({ recentEmojis: [emoji, ...recent].slice(0, RECENT_EMOJIS_MAX) });
}

const GIF_FAVORITES_MAX = 60;

/** Estrela do seletor de GIFs: favorita (na frente da lista) ou tira dos favoritos. */
export function toggleGifFavorite(gif: GifResult) {
  const favs = useSettings.getState().gifFavorites;
  const without = favs.filter((g) => g.id !== gif.id);
  useSettings.getState().set({ gifFavorites: without.length < favs.length ? without : [gif, ...favs].slice(0, GIF_FAVORITES_MAX) });
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      micDeviceId: null,
      speakerDeviceId: null,
      noiseMode: "browser",
      echoCancellation: true,
      autoGainControl: false,
      pttEnabled: false,
      pttKey: "Backquote",
      userVolumes: {},
      streamVolumes: {},
      captionsView: false,
      transcribe: false,
      captionsLang: "pt-BR",
      watchVolume: 60,
      watchCaptions: "",
      watchMiniWidth: 360,
      screenQuality: DEFAULT_SCREEN_QUALITY,
      screenAudio: true,
      micGate: true,
      micGateAuto: true,
      micGateDb: -50,
      notifyMode: "all",
      notifySound: true,
      callSounds: true,
      soundVolume: 0.6,
      notifyPromptDismissed: false,
      recentEmojis: [],
      gifFavorites: [],
      voiceChatOpen: true,
      notifyVoiceJoin: false,
      showGame: true,
      soundboardEnabled: true,
      soundboardVolume: 0.7,
      errorsSeenId: 0,
      feedbackSeenId: 0,
      // aparelho sem registro (conta nova ou antes desta tela): vê só a última, não o histórico todo
      changelogSeenId: LATEST_RELEASE - 1,
      shopSeen: 0,
      themeAccent: "lima",
      themeBg: "carvao",
      chatWall: "nenhum",
      lastRoomByRoda: {},
      rodaOrder: [],
      membersOpen: true,
      set: (patch) => set(patch),
      setUserVolume: (userId, volume) =>
        set((s) => ({ userVolumes: { ...s.userVolumes, [userId]: Math.min(2, Math.max(0, volume)) } })),
      setStreamVolume: (userId, volume) =>
        set((s) => ({ streamVolumes: { ...s.streamVolumes, [userId]: Math.min(2, Math.max(0, volume)) } })),
    }),
    {
      name: "resenha-settings",
      version: 3,
      // v2: a redução de ruído padrão passou a ser a do navegador (voz igual à do Discord); quem tinha IA salva muda uma vez
      // v3 (2026-12): de novo, todo mundo volta para a do navegador (sinal ruim num celular com IA); dá para escolher a IA depois
      migrate: (old, version) => (version < 3 ? { ...(old as Settings), noiseMode: "browser" } : old) as Settings,
    },
  ),
);

/**
 * A Loja tem item que você ainda não viu neste aparelho: "Novo" nas moedas e na aba Loja, até abrir a Loja.
 * shortcut: compara o tamanho do catálogo; se um dia sair item da Loja junto com a entrada de outro, guardar os ids.
 */
export const useShopNews = () => useSettings((s) => s.shopSeen < SHOP_ITEMS.length);

/** Nome legível de uma tecla a partir do KeyboardEvent.code. */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const names: Record<string, string> = {
    Backquote: "` (crase)",
    Space: "Espaço",
    CapsLock: "Caps Lock",
    ShiftLeft: "Shift esquerdo",
    ShiftRight: "Shift direito",
    ControlLeft: "Ctrl esquerdo",
    ControlRight: "Ctrl direito",
    AltLeft: "Alt esquerdo",
    AltRight: "Alt direito",
    Tab: "Tab",
  };
  return names[code] ?? code;
}
