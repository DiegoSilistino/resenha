/**
 * Contrato entre cliente e servidor.
 * - Schemas zod validam tudo que chega ao servidor (REST e WebSocket).
 * - `ServerEvent` descreve tudo que o servidor envia pelo WebSocket.
 */
import { z } from "zod";
import { AVATAR_COLORS, LIMITS, MUTE_FOREVER, POLL_HOURS, PROFILE_COLORS, shopItem, TIMEOUT_MINUTES, USERNAME_PATTERN, WATCH_RATES, type ShopSlot } from "./constants.ts";
import { PERMISSIONS } from "./types.ts";
import type {
  CallRing,
  Channel,
  ClientErrorEntry,
  Conversation,
  FriendEntry,
  Me,
  Roda,
  RodaEvent,
  RodaSummary,
  Message,
  NotifyPref,
  PublicUser,
  Reaction,
  SoundboardSound,
  UserNotice,
  Wallet,
  VoiceMember,
  WatchState,
} from "./types.ts";

const id = z.string().min(1).max(64);

// ---------- REST ----------

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(LIMITS.usernameMin, `Mínimo de ${LIMITS.usernameMin} caracteres`)
  .max(LIMITS.usernameMax, `Máximo de ${LIMITS.usernameMax} caracteres`)
  .regex(USERNAME_PATTERN, "Use só letras minúsculas, números, ponto, hífen e _")
  // @todos menciona todo mundo do grupo ou da roda
  .refine((u) => u !== "todos", "Esse nome é reservado");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Informe um nome")
  .max(LIMITS.displayNameMax, `Máximo de ${LIMITS.displayNameMax} caracteres`);

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `A senha precisa de pelo menos ${LIMITS.passwordMin} caracteres`)
  .max(LIMITS.passwordMax);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(LIMITS.emailMax)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "E-mail inválido");

export const loginBody = z.object({
  username: z.string().trim().toLowerCase().min(1).max(LIMITS.usernameMax),
  password: z.string().min(1).max(LIMITS.passwordMax),
});

export const registerBody = z.object({
  /** Convite (opcional): dá o cargo dele e já põe a pessoa na roda do convite. Sem convite, a conta nasce como membro. */
  code: id.optional(),
  username: usernameSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
  /** Opcional: para recuperar a senha. Chega um código para confirmar. */
  email: z.preprocess((v) => (v === "" ? undefined : v), emailSchema.optional()),
});

const sixDigits = z.string().trim().regex(/^\d{6}$/, "O código tem 6 números");

export const loginTwoFactorBody = z.object({
  ticket: z.string().min(1).max(100),
  /** Do app autenticador (6 números) ou um código de reserva. */
  code: z.string().trim().min(6).max(20),
});

export const setEmailBody = z.object({ email: emailSchema, password: z.string().min(1).max(LIMITS.passwordMax) });
export const confirmCodeBody = z.object({ code: sixDigits });
export const passwordOnlyBody = z.object({ password: z.string().min(1).max(LIMITS.passwordMax) });
export const forgotPasswordBody = z.object({ email: emailSchema });
export const resetPasswordBody = z.object({ email: emailSchema, code: sixDigits, password: passwordSchema });
export const disableTwoFactorBody = z.object({
  password: z.string().min(1).max(LIMITS.passwordMax),
  code: z.string().trim().min(6).max(20),
});

export const reportBody = z.object({
  userId: id,
  /** Sem mensagem: denúncia da pessoa (pelo perfil). */
  messageId: z.number().int().positive().optional(),
  reason: z.string().trim().max(LIMITS.reportReasonMax).default(""),
});

/** Silenciar (até quando) e o que avisar numa roda, sala, conversa ou pessoa; null nos dois volta ao padrão. */
export const notifyPrefBody = z.object({
  mutedUntil: z.number().int().positive().max(MUTE_FOREVER).nullable(),
  level: z.enum(["all", "mentions", "none"]).nullable(),
});

/**
 * Aparelho que recebe push (app Android): o endereço que o Firebase deu e o "Avisar sobre" das
 * Configurações dele, que vale onde a roda ou a sala não escolheu outro.
 */
export const pushTokenBody = z.object({
  token: z.string().min(1).max(4096),
  mode: z.enum(["all", "mentions", "none"]),
});

const shopSlot = (slot: ShopSlot) =>
  z.string().refine((id) => shopItem(id)?.slot === slot, "Item desconhecido").nullable().default(null);

const profileColor = z.string().refine((c) => PROFILE_COLORS.includes(c), "Cor fora da paleta");

export const lookSchema = z.object({
  a: profileColor.nullable(),
  b: profileColor.nullable(),
  twoTone: z.boolean(),
  banner: z.enum(["cor", "imagem"]),
  // com padrão: cliente antigo (ainda sem estes campos) continua conseguindo salvar o perfil
  bannerX: z.number().min(0).max(100).default(50),
  bannerY: z.number().min(0).max(100).default(50),
  bannerZoom: z.number().min(1).max(3).default(1),
  frame: z.enum(["nenhuma", "anel", "duplo", "tracejado", "halo"]),
  nickStyle: z.enum(["padrao", "cor", "gradiente"]),
  font: z.enum(["onest", "mono", "larga", "serif", "pixel"]),
  avatarX: z.number().min(0).max(100).default(50),
  avatarY: z.number().min(0).max(100).default(50),
  avatarZoom: z.number().min(1).max(3).default(1),
  // item da loja daquele tipo; se a pessoa comprou, quem confere é o servidor
  deco: shopSlot("deco"),
  nickFx: shopSlot("nickFx"),
  cardFx: shopSlot("cardFx"),
});

/** Posição da foto animada no círculo (query do envio do arquivo ou corpo do GIF escolhido). */
export const avatarPos = z.object({
  x: z.coerce.number().min(0).max(100).default(50),
  y: z.coerce.number().min(0).max(100).default(50),
  zoom: z.coerce.number().min(1).max(3).default(1),
});
export type AvatarPos = z.output<typeof avatarPos>;

export const userStatusSchema = z.enum(["online", "ausente", "ocupado", "invisivel"]);

/** Texto curto de uma linha (atividade, recado): sem quebras de linha. */
const oneLine = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

export const updateMeBody = z
  .object({
    displayName: displayNameSchema.optional(),
    avatarColor: z.enum(AVATAR_COLORS).optional(),
    status: userStatusSchema.optional(),
    activity: oneLine(LIMITS.activityMax).optional(),
    note: oneLine(LIMITS.noteMax).optional(),
    look: lookSchema.optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nada para alterar");

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(LIMITS.passwordMax),
  newPassword: passwordSchema,
});

export const createInviteBody = z.object({
  role: z.enum(["admin", "member"]).default("member"),
  maxUses: z.number().int().min(1).max(50).default(1),
  /** null = não expira */
  expiresInHours: z.number().int().min(1).max(24 * 90).nullable().default(72),
  /** Roda em que a pessoa entra (sem: a roda principal). */
  rodaId: id.optional(),
});

export const channelNameSchema = z
  .string()
  .trim()
  .min(1, "Informe um nome")
  .max(LIMITS.channelNameMax, `Máximo de ${LIMITS.channelNameMax} caracteres`);

export const createChannelBody = z.object({
  name: channelNameSchema,
  kind: z.enum(["text", "voice"]),
});

export const updateChannelBody = z
  .object({
    name: channelNameSchema.optional(),
    position: z.number().int().min(0).max(10_000).optional(),
    /** Quem vê a sala: cargos da roda; null ou vazio = todos. */
    roleIds: z.array(id).max(50).nullable().optional(),
    /** Categoria da sala (null tira da categoria). */
    categoryId: id.nullable().optional(),
    /** Sala de voz: limite de pessoas na chamada (null tira o limite). */
    userLimit: z.number().int().min(1).max(99).nullable().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nada para alterar");

/** Nome da categoria de salas. */
export const categoryBody = z.object({ name: z.string().trim().min(1, "Dê um nome à categoria").max(LIMITS.channelNameMax) });

/** Seu apelido nesta roda (vazio volta ao nome de sempre). */
export const nicknameBody = z.object({ nickname: z.string().trim().max(LIMITS.displayNameMax) });

/** Nova ordem das salas da roda: todas elas, na ordem desejada. */
export const reorderChannelsBody = z.object({
  ids: z.array(z.string()).min(1).max(1000),
});

export const pollInput = z.object({
  question: z.string().trim().min(1, "Escreva a pergunta").max(LIMITS.pollQuestionMax),
  options: z
    .array(z.string().trim().min(1, "Tem resposta vazia").max(LIMITS.pollOptionMax))
    .min(2, "Pelo menos 2 respostas")
    .max(LIMITS.pollOptionsMax)
    .refine((opts) => new Set(opts.map((o) => o.toLowerCase())).size === opts.length, "Tem resposta repetida"),
  multiple: z.boolean().default(false),
  hours: z.number().refine((h) => (POLL_HOURS as readonly number[]).includes(h), "Duração inválida"),
});
export type PollInput = z.input<typeof pollInput>;

export const createMessageBody = z
  .object({
    content: z.string().max(LIMITS.messageMax).default(""),
    attachmentIds: z.array(id).max(LIMITS.attachmentsPerMessage).default([]),
    replyTo: z.number().int().positive().optional(),
    /** Enquete: a pergunta vira o texto da mensagem. */
    poll: pollInput.optional(),
    /** Resposta num tópico: a mensagem que abriu o tópico. */
    threadRoot: z.number().int().positive().optional(),
  })
  .refine((b) => b.content.trim().length > 0 || b.attachmentIds.length > 0 || !!b.poll, "Mensagem vazia")
  .refine((b) => !b.poll || b.attachmentIds.length === 0, "Enquete não leva anexo")
  .refine((b) => !b.poll || !b.threadRoot, "Enquete não vai em tópico");

/** Encaminhar uma mensagem para outra sala ou conversa. */
export const forwardMessageBody = z.object({ channelId: id });

/** Castigo na roda: por quantos minutos (0 tira o castigo). */
export const timeoutBody = z.object({
  minutes: z.number().refine((m) => m === 0 || (TIMEOUT_MINUTES as readonly number[]).includes(m), "Duração inválida"),
});

/** Seu voto: as respostas escolhidas (vazio tira o voto). */
export const pollVoteBody = z.object({ optionIds: z.array(z.number().int().positive()).max(LIMITS.pollOptionsMax) });

export const editMessageBody = z.object({
  content: z.string().trim().min(1).max(LIMITS.messageMax),
});

/**
 * Um único emoji (inclui tons de pele, bandeiras e combinações com ZWJ), nunca texto livre.
 * RegExp criada em tempo de execução: o TypeScript recusa a flag "v" com target ES2023.
 */
const SINGLE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");

export function isSingleEmoji(value: string): boolean {
  return value.length <= 32 && SINGLE_EMOJI.test(value);
}

export const reactionEmojiSchema = z.string().max(32).refine(isSingleEmoji, "Emoji inválido");

export const listMessagesQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  /** Pular para uma mensagem antiga: traz tudo de `before` até esta (inclusive), mais um pouco de contexto. */
  since: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(LIMITS.messagesPageSize),
});

export const voiceTokenBody = z.object({ channelId: id });

/** Moderação na chamada de uma roda: microfone, som, mover para outra sala ou desconectar. */
export const voiceModerateBody = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["mute", "unmute", "deafen", "undeafen", "disconnect"]) }),
  z.object({ action: z.literal("move"), channelId: id }),
]);
export type VoiceModerateBody = z.infer<typeof voiceModerateBody>;

export interface VoiceTokenResponse {
  url: string;
  token: string;
  /** A moderação da roda travou o microfone ou o som (o app já entra assim). */
  serverMuted?: boolean;
  serverDeafened?: boolean;
}

// ---------- WebSocket: cliente -> servidor ----------

export const watchClientAction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), url: z.string().trim().min(1).max(500) }),
  z.object({ kind: z.literal("remove"), itemId: id }),
  z.object({ kind: z.literal("skip") }),
  z.object({ kind: z.literal("pause") }),
  z.object({ kind: z.literal("resume") }),
  z.object({ kind: z.literal("seek"), seconds: z.number().min(0).max(60 * 60 * 24) }),
  z.object({ kind: z.literal("rate"), rate: z.number().refine((r) => WATCH_RATES.includes(r)) }),
  z.object({ kind: z.literal("ended"), itemId: id }),
  z.object({ kind: z.literal("clear") }),
]);
export type WatchClientAction = z.infer<typeof watchClientAction>;

export const clientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping"), t0: z.number() }),
  z.object({ type: z.literal("typing"), channelId: id }),
  z.object({ type: z.literal("voice.join"), channelId: id }),
  z.object({ type: z.literal("voice.leave") }),
  z.object({
    type: z.literal("voice.flags"),
    muted: z.boolean(),
    deafened: z.boolean(),
    streaming: z.boolean(),
    video: z.boolean(),
  }),
  z.object({ type: z.literal("watch"), channelId: id, action: watchClientAction }),
  z.object({ type: z.literal("soundboard.play"), channelId: id, soundId: id }),
  /** Recusar a chamada que está tocando para você. */
  z.object({ type: z.literal("call.decline"), channelId: id }),
  /** A página está na sua frente (visível e em foco)? Sem nenhuma assim, o servidor manda push para o celular. */
  z.object({ type: z.literal("active"), active: z.boolean() }),
  /** Jogo aberto agora (o app do Windows detecta); null = nenhum. Some sozinho quando a conexão cai. */
  z.object({ type: z.literal("game"), game: oneLine(LIMITS.activityMax).nullable() }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

// ---------- WebSocket: servidor -> cliente ----------

export interface HelloEvent {
  type: "hello";
  me: Me;
  users: PublicUser[];
  channels: Channel[];
  online: string[];
  /** O que cada um (você incluído) está jogando agora, de quem está online. */
  games?: Record<string, string>;
  voice: Record<string, VoiceMember[]>;
  watch: Record<string, WatchState>;
  serverTime: number;
  /** Recursos que dependem de configuração no servidor. */
  /** push: o servidor manda notificação para o app Android (tem a chave do Firebase). */
  /** salaDeJogos: endereço da Sala de Jogos, para o "Jogar junto" da call (sem ele, o botão some). */
  features: { gifs: boolean; push?: boolean; salaDeJogos?: string };
  /** Mesa de sons da turma e a sua mesa pessoal. */
  sounds: SoundboardSound[];
  /** Suas figurinhas (criadas e favoritadas), das mais novas para as mais antigas. */
  stickers: string[];
  /** Só para admins: id do erro mais recente no painel (0 = nenhum). Acende o aviso na engrenagem. */
  latestErrorId?: number;
  /** Só para o criador do site: id do feedback mais recente (0 = nenhum). Sem o campo, a aba Feedback não aparece. */
  latestFeedbackId?: number;
  /** Quem você bloqueou. */
  blocked: string[];
  /** O que você silenciou e como quer ser avisado em cada roda, sala, conversa ou pessoa. */
  notifyPrefs?: NotifyPref[];
  /** Só para admins: denúncias ainda não resolvidas. */
  openReports?: number;
  /** Suas conversas privadas, com quantas mensagens você ainda não leu em cada uma. */
  conversations: Conversation[];
  conversationUnread: Record<string, number>;
  /** Salas das rodas: até onde você leu (id da mensagem), quantas chegaram depois e quantas te mencionam. */
  channelReads?: Record<string, number>;
  channelUnread?: Record<string, number>;
  channelMentions?: Record<string, number>;
  friends: FriendEntry[];
  /** Rodas de que você faz parte (os canais delas vêm em `channels`). */
  rodas: Roda[];
  /** Rodas abertas em que você ainda não está. */
  openRodas: RodaSummary[];
  /** Suas moedas e o que você já comprou na loja. */
  wallet: Wallet;
  /** Avisos guardados para você (ex.: sugestão implementada), do mais antigo ao mais novo. */
  notices: UserNotice[];
  /** Chamadas tocando agora nas suas conversas (canal -> quem ligou e para quem toca). */
  rings: Record<string, CallRing>;
  /** Versão do site no ar (só em produção). Mudou desde que a página abriu = saiu atualização. */
  build?: string;
}

export const friendRequestBody = z.object({
  /** Quem: "nick", "nick#1234" ou "@usuario". */
  who: z.string().trim().min(1, "Digite o nick ou o @usuário").max(LIMITS.displayNameMax + 6),
});

export const renameConversationBody = z.object({ name: z.string().trim().min(1, "Dê um nome ao grupo").max(LIMITS.channelNameMax) });

export const addConversationMembersBody = z.object({
  userIds: z.array(id).min(1, "Escolha alguém").max(LIMITS.groupMax - 1),
});

export const transferOwnerBody = z.object({ userId: id });

export const createConversationBody = z.object({
  /** Com quem (sem contar você): 1 pessoa = conversa a dois; mais = grupo. */
  userIds: z
    .array(id)
    .min(1, "Escolha alguém")
    .max(LIMITS.groupMax - 1, `Um grupo tem no máximo ${LIMITS.groupMax} pessoas, contando você`),
  name: z.string().trim().max(LIMITS.channelNameMax).optional(),
});

export const readConversationBody = z.object({ messageId: z.number().int().positive() });

// ---------- rodas ----------

const rodaName = z.string().trim().min(1, "Dê um nome à roda").max(LIMITS.rodaNameMax);
const rodaDescription = z.string().trim().max(LIMITS.noteMax);

export const RODA_TEMPLATES = ["amigos", "estudos", "jogos"] as const;

export const createRodaBody = z.object({
  name: rodaName,
  description: rodaDescription.default(""),
  privacy: z.enum(["privada", "aberta"]).default("privada"),
  template: z.enum(RODA_TEMPLATES).default("amigos"),
});

export const updateRodaBody = z
  .object({
    name: rodaName.optional(),
    description: rodaDescription.optional(),
    hue: z.number().int().min(0).max(359).optional(),
    privacy: z.enum(["privada", "aberta"]).optional(),
    bannerX: z.number().min(0).max(100).optional(),
    bannerY: z.number().min(0).max(100).optional(),
    bannerZoom: z.number().min(1).max(3).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nada para alterar");

export const roleBody = z.object({
  name: z.string().trim().min(1, "Dê um nome ao cargo").max(24),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida"),
  perms: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
});

export const memberRoleBody = z.object({ roleId: id });

export const rodaInviteBody = z.object({
  /** null = não expira */
  expiresInMinutes: z
    .number()
    .int()
    .min(5)
    .max(60 * 24 * 90)
    .nullable()
    .default(60 * 24 * 7),
  maxUses: z.number().int().min(1).max(100).default(25),
  approval: z.boolean().default(false),
});

/** O que a página de convite mostra antes de entrar. */
export interface InviteInfo {
  role: "admin" | "member";
  roda: { id: string; name: string; hue: number; iconUrl: string | null; memberCount: number; approval: boolean } | null;
}

export const clientErrorBody = z
  .object({
    kind: z.enum(["voz", "microfone", "tela", "ruido", "inesperado", "feedback"]),
    message: z.string().trim().min(1).max(1_020),
    detail: z.string().max(2_000).default(""),
    context: z
      .record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()]))
      .refine((c) => Object.keys(c).length <= 20, "Contexto grande demais")
      .default({}),
  })
  // feedback é escrito pela pessoa e pode ser mais longo; erro automático continua curto
  .refine((b) => b.kind === "feedback" || b.message.length <= 500, { message: "Máximo de 500 caracteres", path: ["message"] });

export const searchQuery = z.object({
  q: z.string().trim().min(2, "Digite pelo menos 2 letras").max(100),
  channelId: id.optional(),
  /** Paginação: só resultados mais antigos que esta mensagem. */
  before: z.coerce.number().int().positive().optional(),
});

export const soundMeta = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Dê um nome ao som")
    .max(LIMITS.soundNameMax, `Máximo de ${LIMITS.soundNameMax} caracteres`),
  emoji: z.string().max(32).refine(isSingleEmoji, "Escolha um emoji").default("🔊"),
});

export const linkPreviewQuery = z.object({ url: z.string().trim().min(1).max(2_000) });
/** Imagem da prévia pelo servidor: o endereço e a assinatura que o próprio servidor deu. */
export const linkImageQuery = z.object({ u: z.string().min(1).max(4_000), s: z.string().min(1).max(100) });

export const gifSearchQuery = z.object({
  q: z.string().trim().max(50).default(""),
  offset: z.coerce.number().int().min(0).max(4_999).default(0),
});

/** Capa do perfil escolhida no seletor de GIFs: a imagem do GIPHY (o servidor baixa e guarda). */
export const bannerGifBody = z.object({ url: z.string().max(1_000) });
/** Foto de perfil escolhida no seletor de GIFs, já com a posição no círculo. */
export const avatarGifBody = bannerGifBody.merge(avatarPos);

/** Nome do emoji da roda, como se digita entre dois-pontos (`:caramelo:`). */
export const rodaEmojiQuery = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{2,32}$/, "Use de 2 a 32 letras sem acento, números ou _"),
});

/** Evento marcado na roda ("sexta 21h, filme"): o servidor confere se o horário é no futuro. */
export const createEventBody = z.object({
  title: z.string().trim().min(1, "Dê um nome ao evento").max(LIMITS.eventTitleMax),
  description: z.string().trim().max(LIMITS.eventDescriptionMax).default(""),
  startsAt: z.number().int().positive(),
  channelId: id.nullable().default(null),
});

export type ServerEvent =
  | HelloEvent
  | { type: "pong"; t0: number; serverTime: number }
  | { type: "presence"; userId: string; online: boolean }
  /** Abriu ou fechou um jogo (null = nenhum). Sair do online também tira o jogo. */
  | { type: "game"; userId: string; game: string | null }
  | { type: "user.upsert"; user: PublicUser }
  | { type: "channel.upsert"; channel: Channel }
  | { type: "channel.remove"; channelId: string }
  | { type: "message.create"; message: Message }
  | { type: "message.update"; message: Message }
  | { type: "message.delete"; channelId: string; messageId: number }
  | { type: "message.reactions"; channelId: string; messageId: number; reactions: Reaction[] }
  | { type: "typing"; channelId: string; userId: string }
  | { type: "voice.channel"; channelId: string; members: VoiceMember[] }
  /** Só para a própria pessoa: a moderação da roda a moveu para outra sala de voz. */
  | { type: "voice.move"; channelId: string }
  | { type: "watch.state"; state: WatchState }
  | { type: "notice"; level: "info" | "error"; text: string }
  /** Só para a própria pessoa: moedas ou itens mudaram (`note`: frase de bônus do dia ou convite, para o app avisar). */
  | { type: "wallet"; wallet: Wallet; note?: string }
  /** Só para a própria pessoa: aviso guardado novo (fica até ela dispensar). */
  | { type: "user.notice"; notice: UserNotice }
  /** Só para os membros da conversa: a chamada começou a tocar, mudou para quem toca ou parou (null). */
  | { type: "call.ring"; channelId: string; ring: CallRing | null }
  /** Só para os membros da conversa: alguém recusou ou deixou tocar até o fim. */
  | { type: "call.declined"; channelId: string; userId: string; reason: "recusou" | "nao-atendeu" }
  /** Só para quem marcou "Vou": o evento da roda começou agora. */
  | { type: "event.start"; rodaId: string; event: RodaEvent }
  | { type: "sound.upsert"; sound: SoundboardSound }
  | { type: "sound.remove"; soundId: string }
  /** Só para quem está naquela chamada. Vai com o som: o da mesa pessoal de alguém não está na lista dos outros. */
  | { type: "soundboard.played"; channelId: string; soundId: string; userId: string; sound: SoundboardSound }
  /** Suas figurinhas mudaram (em outro aparelho também). */
  | { type: "stickers"; ids: string[] }
  /** Quem você bloqueou mudou (em outro aparelho também). */
  | { type: "blocks"; ids: string[] }
  /** Você silenciou ou mudou o aviso de algo (em outro aparelho também); null nos dois = voltou ao padrão. */
  | { type: "notify.pref"; pref: NotifyPref }
  /** Só para administradores: quantas denúncias estão em aberto. */
  | { type: "admin.reports"; open: number }
  /** Só para administradores: um navegador reportou uma falha. */
  | { type: "admin.error"; entry: ClientErrorEntry }
  | { type: "admin.feedback"; entry: ClientErrorEntry }
  /** Só para os membros da conversa. */
  | { type: "conversation.upsert"; conversation: Conversation }
  | { type: "conversation.remove"; conversationId: string }
  | { type: "conversation.read"; conversationId: string; userId: string; messageId: number }
  /** Só para você: leu a sala de roda até aqui (em qualquer aparelho). */
  | { type: "channel.read"; channelId: string; messageId: number }
  /** Só para as duas pessoas envolvidas. */
  | { type: "friend.upsert"; friend: FriendEntry }
  | { type: "friend.remove"; userId: string }
  /** Só para quem faz parte (quem entra ou sai recebe um "hello" novo). */
  | { type: "roda.upsert"; roda: Roda }
  /** Para todos: uma roda aberta apareceu ou mudou (quem já está nela ignora). */
  | { type: "roda.open"; roda: RodaSummary }
  /** Para todos: a roda deixou de ser aberta ou foi apagada. */
  | { type: "roda.closed"; rodaId: string };

export interface ApiErrorBody {
  error: string;
  /** Erros de validação por campo, quando houver. */
  fields?: Record<string, string>;
}
