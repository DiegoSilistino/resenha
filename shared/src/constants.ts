import type { ProfileLook } from "./types.ts";

/** Nome exibido no app. Troque aqui para renomear o produto inteiro. */
export const APP_NAME = "Resenha";

/** Durações do castigo na roda, em minutos (5 min a 1 semana). */
export const TIMEOUT_MINUTES = [5, 10, 60, 1440, 10080] as const;

/** Durações da enquete, em horas (1 hora a 1 semana). */
export const POLL_HOURS = [1, 4, 8, 24, 72, 168] as const;

/** Velocidades do Assistir juntos: as mesmas que o player do YouTube aceita. */
export const WATCH_RATES: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const LIMITS = {
  usernameMin: 3,
  usernameMax: 24,
  displayNameMax: 32,
  passwordMin: 8,
  passwordMax: 200,
  channelNameMax: 32,
  messageMax: 4000,
  attachmentsPerMessage: 10,
  uploadMaxBytes: 25 * 1024 * 1024,
  messagesPageSize: 50,
  watchQueueMax: 100,
  /** A foto parada é recortada e reduzida no navegador (256 px); a animada (GIF) vai inteira, daí a folga. */
  avatarMaxBytes: 4 * 1024 * 1024,
  avatarMaxSide: 1024,
  avatarMinSide: 32,
  /** Emojis diferentes numa mesma mensagem. */
  reactionsPerMessage: 20,
  /** Mensagens fixadas por sala ou conversa (como no Discord). */
  pinsPerChannel: 50,
  /** Enquete, como no Discord: tamanho da pergunta, de cada resposta e quantas respostas. */
  pollQuestionMax: 300,
  pollOptionMax: 55,
  pollOptionsMax: 10,
  /** Soundboard: sons curtos, poucos e leves. */
  soundMaxBytes: 1024 * 1024,
  soundMaxSeconds: 5,
  soundNameMax: 24,
  soundsMax: 60,
  /** Mesa pessoal: sons só seus, que você toca em qualquer chamada. */
  personalSoundsMax: 20,
  /** Figurinhas guardadas por pessoa (as que criou e as que favoritou). */
  stickersMax: 120,
  /** Emojis próprios da roda (`:caramelo:`), como no Discord: quantos e o peso de cada imagem. */
  rodaEmojisMax: 50,
  rodaEmojiMaxBytes: 512 * 1024,
  /** Eventos marcados na roda: quantos por vir ao mesmo tempo, nome e descrição. */
  rodaEventsMax: 30,
  eventTitleMax: 100,
  eventDescriptionMax: 500,
  /** Denúncia: o que aconteceu, em poucas palavras. */
  reportReasonMax: 500,
  emailMax: 254,
  /** Busca: resultados por página. */
  searchPageSize: 25,
  /** Ao pular para uma mensagem antiga (busca, citação), carrega de uma vez até este tanto. */
  jumpMaxMessages: 1_500,
  /** Intervalo mínimo entre dois sons da mesma pessoa na mesa de sons. */
  soundboardCooldownMs: 1_500,
  /** Perfil: "Jogando CS2" e o recado do cartão. */
  activityMax: 60,
  noteMax: 140,
  /** Capa do perfil: imagem ou GIF, sem recorte no navegador. */
  bannerMaxBytes: 8 * 1024 * 1024,
  bannerMaxSide: 4096,
  /** Grupo privado: pessoas, contando quem criou. */
  groupMax: 10,
  rodaNameMax: 40,
} as const;

/** Cores do perfil (cartão, molduras, nick colorido): mesmo brilho, matizes diferentes. */
export const PROFILE_COLORS = [40, 85, 125, 160, 215, 260, 305, 350].map((h) => `oklch(0.8 0.13 ${h})`);

export const DEFAULT_LOOK: ProfileLook = {
  a: null,
  b: null,
  twoTone: false,
  banner: "cor",
  bannerX: 50,
  bannerY: 50,
  bannerZoom: 1,
  frame: "nenhuma",
  nickStyle: "padrao",
  font: "onest",
  avatarX: 50,
  avatarY: 50,
  avatarZoom: 1,
  deco: null,
  nickFx: null,
  cardFx: null,
};

/** Loja: extras do perfil comprados com moedas. O que já existia (molduras, degradê, fontes, capa) segue grátis. */
export const SHOP_SLOTS = ["deco", "nickFx", "cardFx"] as const;
export type ShopSlot = (typeof SHOP_SLOTS)[number];

export interface ShopItem {
  id: string;
  slot: ShopSlot;
  name: string;
  price: number;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: "brilho", slot: "deco", name: "Brilhinhos", price: 150 },
  { id: "neon", slot: "deco", name: "Neon pulsante", price: 200 },
  { id: "arco-iris", slot: "deco", name: "Anel arco-íris", price: 300 },
  { id: "orbita", slot: "deco", name: "Órbita", price: 200 },
  { id: "fogo", slot: "deco", name: "Anel de fogo", price: 250 },
  { id: "ouro", slot: "deco", name: "Anel de ouro", price: 350 },
  { id: "nick-neon", slot: "nickFx", name: "Nick neon", price: 150 },
  { id: "nick-brilho", slot: "nickFx", name: "Nick com brilho", price: 200 },
  { id: "nick-arco-iris", slot: "nickFx", name: "Nick arco-íris", price: 250 },
  { id: "nick-glitch", slot: "nickFx", name: "Nick glitch", price: 200 },
  { id: "nick-fogo", slot: "nickFx", name: "Nick em chamas", price: 250 },
  { id: "nick-ouro", slot: "nickFx", name: "Nick dourado", price: 300 },
  { id: "estrelas", slot: "cardFx", name: "Céu estrelado", price: 250 },
  { id: "aurora", slot: "cardFx", name: "Aurora", price: 300 },
  { id: "confete", slot: "cardFx", name: "Confete", price: 200 },
  { id: "chuva", slot: "cardFx", name: "Chuva", price: 250 },
  // leva de dezembro/2026, em conjuntos que combinam: auras (components/aura), nicks (components/nicks) e cenas de cartão (components/cards)
  { id: "sakura", slot: "deco", name: "Sakura", price: 300 },
  { id: "geada", slot: "deco", name: "Geada", price: 300 },
  { id: "magma", slot: "deco", name: "Magma", price: 400 },
  { id: "aurora-boreal", slot: "deco", name: "Aurora boreal", price: 400 },
  { id: "onda", slot: "deco", name: "Onda sonora", price: 250 },
  { id: "holograma", slot: "deco", name: "Holograma", price: 350 },
  { id: "borboletas", slot: "deco", name: "Borboletas", price: 350 },
  { id: "fliperama", slot: "deco", name: "Fliperama", price: 250 },
  { id: "nick-sakura", slot: "nickFx", name: "Nick Sakura", price: 250 },
  { id: "nick-magma", slot: "nickFx", name: "Nick Magma", price: 300 },
  { id: "nick-geada", slot: "nickFx", name: "Nick Geada", price: 250 },
  { id: "nick-holograma", slot: "nickFx", name: "Nick Holograma", price: 300 },
  { id: "nick-ao-vivo", slot: "nickFx", name: "Nick ao vivo", price: 250 },
  { id: "nick-fliperama", slot: "nickFx", name: "Nick Fliperama", price: 250 },
  { id: "cena-sakura", slot: "cardFx", name: "Galho de sakura", price: 400 },
  { id: "cena-magma", slot: "cardFx", name: "Lago de magma", price: 450 },
  { id: "cena-geada", slot: "cardFx", name: "Inverno", price: 400 },
  { id: "cena-holograma", slot: "cardFx", name: "Sala holográfica", price: 400 },
  { id: "cena-aurora", slot: "cardFx", name: "Noite de aurora", price: 450 },
  { id: "cena-borboletas", slot: "cardFx", name: "Campo de borboletas", price: 400 },
];

export const shopItem = (id: string): ShopItem | undefined => SHOP_ITEMS.find((i) => i.id === id);

/** Conjunto: peças do mesmo tema (aura, nick e cartão) que saem mais baratas compradas juntas. */
export interface ShopBundle {
  id: string;
  name: string;
  items: readonly string[];
}

/** Desconto do conjunto sobre o que falta comprar (20%). */
export const BUNDLE_DISCOUNT = 0.2;

export const SHOP_BUNDLES: readonly ShopBundle[] = [
  { id: "conjunto-sakura", name: "Conjunto Sakura", items: ["sakura", "nick-sakura", "cena-sakura"] },
  { id: "conjunto-magma", name: "Conjunto Magma", items: ["magma", "nick-magma", "cena-magma"] },
  { id: "conjunto-geada", name: "Conjunto Geada", items: ["geada", "nick-geada", "cena-geada"] },
  { id: "conjunto-holograma", name: "Conjunto Holograma", items: ["holograma", "nick-holograma", "cena-holograma"] },
  { id: "conjunto-aurora", name: "Conjunto Aurora boreal", items: ["aurora-boreal", "cena-aurora"] },
  { id: "conjunto-borboletas", name: "Conjunto Borboletas", items: ["borboletas", "cena-borboletas"] },
  { id: "conjunto-onda", name: "Conjunto Ao vivo", items: ["onda", "nick-ao-vivo"] },
  { id: "conjunto-fliperama", name: "Conjunto Fliperama", items: ["fliperama", "nick-fliperama"] },
];

export const shopBundle = (id: string): ShopBundle | undefined => SHOP_BUNDLES.find((b) => b.id === id);

/**
 * Quanto custa o conjunto para quem já tem `owned`: só o que falta, com o desconto, arredondado para múltiplo de 5.
 * Quem já tem parte do conjunto completa com desconto também. `missing` vazio = conjunto completo.
 */
export function bundlePrice(bundle: ShopBundle, owned: readonly string[]): { missing: ShopItem[]; full: number; price: number } {
  const missing = bundle.items.map((id) => shopItem(id)).filter((i): i is ShopItem => !!i && !owned.includes(i.id));
  const full = missing.reduce((sum, i) => sum + i.price, 0);
  return { missing, full, price: Math.round((full * (1 - BUNDLE_DISCOUNT)) / 5) * 5 };
}

/**
 * Como se ganha moeda: uma vez por dia ao entrar (mais a cada dia seguido), por minuto em call com mais alguém
 * e por mensagem enviada (os dois com teto diário), e quando alguém cria conta pelo seu convite.
 */
export const COINS = {
  daily: 25,
  perStreakDay: 5,
  streakMaxDays: 6,
  perVoiceMinute: 1,
  voiceDailyMax: 60,
  perMessage: 1,
  messageDailyMax: 20,
  invite: 100,
} as const;

/** Bônus do dia no `streak`-ésimo dia seguido: 25, 30, 35... e para de crescer no 6º (50). */
export const dailyCoins = (streak: number) => COINS.daily + (Math.min(streak, COINS.streakMaxDays) - 1) * COINS.perStreakDay;

/** Usuário: letras minúsculas, números, ponto, hífen e underline. */
export const USERNAME_PATTERN = /^[a-z0-9._-]+$/;

/** Paleta de cores para avatares (sem foto no MVP). */
export const AVATAR_COLORS = [
  "#e8590c",
  "#f08c00",
  "#2f9e44",
  "#0c8599",
  "#1971c2",
  "#6741d9",
  "#c2255c",
  "#868e96",
] as const;

export type AvatarColor = (typeof AVATAR_COLORS)[number];

/** Código de fechamento do WebSocket quando a sessão deixa de valer. */
export const WS_CLOSE_SESSION_REVOKED = 4001;
/** Código de fechamento quando não há sessão no handshake. */
export const WS_CLOSE_UNAUTHORIZED = 4401;

/** Tópico usado no data channel do LiveKit para legendas ao vivo. */
export const CAPTIONS_TOPIC = "captions";

/** "Silenciar até eu reativar": o maior horário que uma data do JavaScript aceita. */
export const MUTE_FOREVER = 8_640_000_000_000_000;

/** Prefixo das salas LiveKit; a sala é `${prefix}${channelId}`. */
export const LIVEKIT_ROOM_PREFIX = "ch_";
