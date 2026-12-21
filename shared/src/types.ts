export type Role = "admin" | "member";
export type ChannelKind = "text" | "voice";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  role: Role;
  /** Contas desativadas continuam na lista para exibir o autor de mensagens antigas. */
  disabled: boolean;
  /** Conta removida pelo admin: só aparece como autor "Ex-membro" de mensagens antigas. */
  removed: boolean;
  /** Foto de perfil (URL relativa); null = iniciais sobre a cor do avatar. */
  avatarUrl: string | null;
  /** 4 números que separam nicks iguais ("bia#0912"). */
  tag: string;
  /**
   * Status escolhido. "invisivel" vem só para a própria pessoa e quem lê o protocolo cru:
   * para os outros ela simplesmente não aparece online (o servidor esconde a presença).
   */
  status: UserStatus;
  /** "Jogando CS2", "maratonando série"… (vazio = nada). */
  activity: string;
  /** Recado no cartão do perfil. */
  note: string;
  look: ProfileLook;
  /** Imagem ou GIF da capa do perfil (URL relativa); null = capa na cor do perfil. */
  bannerUrl: string | null;
}

export type UserStatus = "online" | "ausente" | "ocupado" | "invisivel";

/** Personalização do perfil: aparece no cartão, nos balões e nas listas. */
export interface ProfileLook {
  /** Cor do perfil (uma de PROFILE_COLORS); null = a cor do avatar. */
  a: string | null;
  /** Segunda cor, usada no degradê do nick e quando twoTone está ligado. */
  b: string | null;
  /** Cartão e molduras em duas cores. */
  twoTone: boolean;
  banner: "cor" | "imagem";
  /** Ponto da capa que fica à vista, em % (50/50 = centro), e o zoom (1 a 3). */
  bannerX: number;
  bannerY: number;
  bannerZoom: number;
  frame: "nenhuma" | "anel" | "duplo" | "tracejado" | "halo";
  nickStyle: "padrao" | "cor" | "gradiente";
  font: "onest" | "mono" | "larga" | "serif" | "pixel";
  /** Foto animada (GIF): ponto que fica à vista e zoom, como na capa. Foto parada já vem recortada (50/50/1). */
  avatarX: number;
  avatarY: number;
  avatarZoom: number;
  /** Itens da loja em uso (id de SHOP_ITEMS daquele tipo; null = nenhum). Só vale o que a pessoa comprou. */
  deco: string | null;
  nickFx: string | null;
  cardFx: string | null;
}

/** Chamada tocando numa conversa privada: quem ligou e para quem ainda está tocando. */
export interface CallRing {
  callerId: string;
  pending: string[];
}

/** Moedas e itens comprados: só a própria pessoa vê. */
export interface Wallet {
  coins: number;
  items: string[];
}

/** Aviso guardado para a pessoa (ex.: "sua sugestão foi implementada"); some quando ela dispensa. */
export interface UserNotice {
  id: number;
  text: string;
  createdAt: number;
}

export type Me = PublicUser;

/** Avisar de todas as mensagens, só das menções a você ou de nada. */
export type NotifyLevel = "all" | "mentions" | "none";

/** Como avisar de uma roda, sala, conversa ou pessoa. Fica no servidor: vale em todos os seus aparelhos. */
export interface NotifyPref {
  targetId: string;
  /** Silenciado até este horário (ms); MUTE_FOREVER = até você reativar; null = não silenciado. */
  mutedUntil: number | null;
  /** Rodas e salas: o que avisa ali; null = o padrão (o da roda, senão o das Configurações). */
  level: NotifyLevel | null;
}

export interface Channel {
  id: string;
  name: string;
  kind: ChannelKind;
  position: number;
  /** Conversa privada (só no app, para o chat saber como se apresentar); salas da roda não têm. */
  conversation?: Conversation["type"];
  /** Roda da sala (conversas privadas não têm). */
  rodaId?: string;
  /** Sala só para estes cargos (o dono e quem cuida das salas sempre veem); sem o campo, todos da roda. */
  roleIds?: string[];
  /** Categoria da sala na roda (sem o campo, fica solta). */
  categoryId?: string;
  /** Sala de voz: no máximo tantas pessoas na chamada (sem o campo, sem limite). */
  userLimit?: number;
}

/** O que cada cargo pode fazer numa roda. */
/** "todos": o @todos dessa pessoa menciona todo mundo da roda (sem ela, é só texto). */
/** "cargos": cria, edita e dá cargos, só os abaixo do seu (como o "Gerenciar cargos" do Discord). */
export const PERMISSIONS = ["ver", "enviar", "anexar", "voz", "tela", "todos", "convidar", "salas", "expulsar", "cargos"] as const;
export type Permission = (typeof PERMISSIONS)[number];
/** De castigo: continua vendo a roda, mas não escreve, não manda arquivo nem entra na chamada. */
export const TIMEOUT_BLOCKS: readonly Permission[] = ["enviar", "anexar", "voz", "tela", "todos"];

export interface RodaRole {
  id: string;
  name: string;
  color: string;
  perms: Permission[];
  position: number;
  /** Dono: pode tudo, não se edita nem se atribui. */
  owner: boolean;
  /** Cargo de quem entra. */
  isDefault: boolean;
}

/** Grupo de salas com nome, como as categorias do Discord. */
export interface RodaCategory {
  id: string;
  name: string;
  position: number;
}

export interface RodaEmoji {
  id: string;
  /** Sem os dois-pontos: "caramelo". */
  name: string;
  url: string;
}

/** Evento marcado na roda ("sexta 21h, filme"): na hora, quem marcou "Vou" recebe o aviso. */
export interface RodaEvent {
  id: string;
  title: string;
  description: string;
  startsAt: number;
  /** Sala onde acontece (opcional). */
  channelId: string | null;
  createdBy: string | null;
  /** Quem marcou "Vou", na ordem. */
  goingIds: string[];
}

/** Um grupo de amigos com as salas dele, cargos e quem faz parte. */
export interface Roda {
  id: string;
  name: string;
  description: string;
  /** Matiz da cor da roda (faixa, ícone). */
  hue: number;
  privacy: "privada" | "aberta";
  /** Foto da roda; sem ela, o ícone mostra as iniciais na cor da roda. */
  iconUrl: string | null;
  /** Capa (imagem ou GIF); sem ela, a faixa usa a cor da roda. */
  bannerUrl: string | null;
  /** Ponto da capa que fica à vista (0–100%) e zoom, como na capa do perfil. */
  bannerX: number;
  bannerY: number;
  bannerZoom: number;
  /** Emojis próprios da roda, usados como `:nome:` nas mensagens das salas dela. */
  emojis: RodaEmoji[];
  /** Eventos marcados: os que vão acontecer e os que começaram há pouco (até 3 h), do mais próximo. */
  events: RodaEvent[];
  roles: RodaRole[];
  /** Quem faz parte: pessoa -> cargo. */
  members: Record<string, string>;
  /** Quem está de castigo agora: pessoa -> até quando (ms). Vê a roda, mas não escreve nem entra na chamada. */
  timeouts: Record<string, number>;
  /** Apelido de cada um nesta roda (quem não escolheu aparece com o nome de sempre). */
  nicknames: Record<string, string>;
  /** Categorias das salas, na ordem (salas sem categoria ficam nos grupos de texto e voz). */
  categories: RodaCategory[];
  /** Pedidos de entrada esperando aprovação (convite com aprovação). */
  requests: string[];
  createdAt: number;
}

/**
 * Hierarquia dos cargos, como no Discord: o dono no topo, o cargo de quem entra embaixo
 * e os outros na ordem escolhida (posição menor = mais alto).
 */
export const roleRank = (r: Pick<RodaRole, "owner" | "isDefault" | "position">): number =>
  r.owner ? -Infinity : r.isDefault ? Infinity : r.position;

/**
 * O cargo está abaixo do seu (você pode editá-lo, dá-lo e tirá-lo)? O dono da roda e o
 * admin do site estão acima de todos; o cargo de dono ninguém mexe.
 */
export function roleBelow(roda: Pick<Roda, "roles" | "members">, meId: string, role: RodaRole, siteAdmin = false): boolean {
  if (role.owner) return false;
  const mine = roda.roles.find((r) => r.id === roda.members[meId]);
  if (!mine) return false;
  return mine.owner || siteAdmin || roleRank(mine) < roleRank(role);
}

/** Você está acima dessa pessoa na roda (pode moderá-la ou trocar o cargo dela)? Quem não está na roda não tem cargo. */
export function outranks(roda: Pick<Roda, "roles" | "members">, meId: string, targetId: string, siteAdmin = false): boolean {
  if (meId === targetId) return false;
  const role = roda.roles.find((r) => r.id === roda.members[targetId]);
  return !role || roleBelow(roda, meId, role, siteAdmin);
}

/** Roda aberta em que você ainda não está (para encontrar e entrar). */
export interface RodaSummary
  extends Pick<Roda, "id" | "name" | "description" | "hue" | "iconUrl" | "bannerUrl" | "bannerX" | "bannerY" | "bannerZoom"> {
  memberCount: number;
}

/**
 * Conversa privada: entre dois amigos ("dm") ou um grupo de até 10 pessoas.
 * Por baixo é um canal de texto com membros; mensagens, anexos e chamada funcionam igual.
 */
export interface Conversation {
  id: string;
  type: "dm" | "group";
  /** Nome do grupo (vazio na conversa a dois: o app mostra o nome da outra pessoa). */
  name: string;
  /** Inclui você. */
  memberIds: string[];
  /** Última mensagem (prévia na lista e ordem das conversas). */
  lastMessage: Message | null;
  /** Até qual mensagem cada membro já leu (o "Visto"). */
  reads: Record<string, number>;
  createdAt: number;
}

/** Amizade do seu ponto de vista: amigo, pedido que chegou ou pedido que você mandou. */
export interface FriendEntry {
  userId: string;
  status: "friend" | "incoming" | "outgoing";
  since: number;
}

export interface Attachment {
  id: string;
  filename: string;
  mime: string;
  size: number;
  /** URL relativa para baixar ou exibir o arquivo. */
  url: string;
  /** true quando o arquivo é imagem ou vídeo verificado e pode ser exibido inline. */
  inline: boolean;
}

export interface Message {
  id: number;
  channelId: string;
  authorId: string;
  content: string;
  createdAt: number;
  editedAt: number | null;
  attachments: Attachment[];
  /** Em ordem de chegada do primeiro de cada emoji. */
  reactions: Reaction[];
  /** Mensagem que esta responde (com um resumo para a citação). */
  replyTo: MessageReference | null;
  /** Quando foi fixada na sala ou conversa; null = não está fixada. */
  pinnedAt: number | null;
  /** Enquete (a pergunta é o texto da mensagem); null = mensagem comum. */
  poll: Poll | null;
  /** Cópia encaminhada de outra sala ou conversa (não menciona ninguém). */
  forwarded: boolean;
  /** Resposta de tópico: a mensagem que abriu o tópico (não aparece na conversa principal). */
  threadRoot: number | null;
  /** Na mensagem que abriu um tópico: quantas respostas, a última e quem respondeu. */
  thread: ThreadSummary | null;
  /** Chamada da conversa, como no Discord (o autor é quem ligou; sem texto); null = mensagem comum. */
  call: CallLog | null;
}

export interface CallLog {
  /** Quando a última pessoa saiu; null = ainda em andamento. */
  endedAt: number | null;
  /** Quem entrou na chamada (quem ligou vem primeiro): quem não está aqui perdeu a chamada. */
  participantIds: string[];
}

export interface ThreadSummary {
  count: number;
  lastAt: number;
  /** Quem respondeu, do mais recente (até 3). */
  participantIds: string[];
}

export interface Poll {
  options: PollOption[];
  /** Dá para escolher mais de uma resposta. */
  multiple: boolean;
  /** Quando termina (ms, relógio do servidor); depois disso não se vota mais. */
  endsAt: number;
}

export interface PollOption {
  id: number;
  text: string;
  /** Quem escolheu esta resposta, na ordem dos votos. */
  voterIds: string[];
}

export interface MessageReference {
  id: number;
  /** true se a original foi apagada (aí não há autor nem texto). */
  deleted: boolean;
  authorId: string | null;
  /** Começo do texto original (até 200 caracteres). */
  content: string;
  attachmentCount: number;
}

/** Prévia de um link no chat, como no Discord: nome do site, título, resumo e imagem. */
export interface LinkPreview {
  url: string;
  siteName: string | null;
  title: string | null;
  description: string | null;
  /** Imagem (a do YouTube vem direto; as outras passam pelo servidor). null = sem imagem. */
  image: string | null;
  /** Vídeo do YouTube: toca dentro da conversa. */
  youtubeId: string | null;
}

/** Um GIF para escolher e mandar. */
export interface GifResult {
  id: string;
  title: string;
  /** Prévia para a grade do seletor: MP4 de 200 px de largura, com todos os quadros (fluido). */
  previewUrl: string;
  /** Vídeo MP4 em loop, que é o que vai na mensagem (bem menor que o .gif). */
  mp4Url: string;
  /** WebP animado de 200 px de altura: é o que vira capa do perfil. */
  imageUrl: string;
  width: number;
  height: number;
}

/** Tela inicial do seletor de GIFs: "em alta" e atalhos de busca, cada um com um GIF de fundo. */
export interface GifCategories {
  trending: GifResult | null;
  categories: { term: string; gif: GifResult | null }[];
}

export interface Reaction {
  emoji: string;
  /** Quem reagiu, na ordem em que reagiu. */
  userIds: string[];
}

export interface VoiceMember {
  userId: string;
  muted: boolean;
  deafened: boolean;
  streaming: boolean;
  video: boolean;
  joinedAt: number;
  /** A moderação da roda desligou o microfone (a pessoa não consegue religar até liberarem). */
  serverMuted?: boolean;
  /** A moderação da roda tirou o som (não ouve nem fala até liberarem). */
  serverDeafened?: boolean;
}

export interface WatchItem {
  id: string;
  videoId: string;
  title: string;
  addedBy: string;
  addedAt: number;
}

/**
 * Estado sincronizado do "Assistir juntos" de um canal de voz.
 *
 * A posição nunca é transmitida como "tempo atual": ela é derivada do relógio
 * do servidor. Tocando: posição = (agora - startedAt) / 1000 × rate. Pausado: pausedPosition.
 * Assim, qualquer cliente que entre no meio calcula exatamente onde o vídeo está.
 */
export interface WatchState {
  channelId: string;
  /**
   * Identifica a "sessão" atual: nasce quando o primeiro vídeo começa e some quando
   * a fila acaba ou alguém encerra. Quem escondeu o player para si esconde ESTA sessão;
   * a próxima reaparece para todo mundo.
   */
  sessionId: string | null;
  current: WatchItem | null;
  queue: WatchItem[];
  playing: boolean;
  /** Epoch (ms, relógio do servidor) em que a posição 0 teria ocorrido, na velocidade atual. */
  startedAt: number;
  /** Posição em segundos enquanto pausado. */
  pausedPosition: number;
  /** Velocidade, igual para todos (senão cada um ficaria num ponto do vídeo). Um de WATCH_RATES. */
  rate: number;
  version: number;
}

export interface Invite {
  code: string;
  /** Roda em que quem usar o convite entra. */
  rodaId: string | null;
  /** Entrar depende de alguém da roda aprovar. */
  approval: boolean;
  role: Role;
  maxUses: number;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
  createdBy: string;
  revoked: boolean;
}

export interface BackupSnapshot {
  name: string;
  size: number;
  createdAt: number;
}

export interface BackupInfo {
  /** Última vez que um administrador baixou o backup completo. */
  lastDownloadAt: number | null;
  /** Cópias diárias do banco guardadas no próprio servidor. */
  snapshots: BackupSnapshot[];
  /** Tamanho aproximado do backup completo, em bytes. */
  totalBytes: number;
  disk: { free: number; total: number } | null;
}

/** Tipo de falha que o navegador reporta para o painel de erros do admin. */
/** Tipos do painel do admin: erros reportados pelo navegador e o feedback escrito pela pessoa. */
export type ClientErrorKind = "voz" | "microfone" | "tela" | "ruido" | "inesperado" | "feedback";

export interface ClientErrorEntry {
  id: number;
  userId: string;
  kind: ClientErrorKind;
  message: string;
  /** Detalhe técnico (nome e mensagem do erro original, motivo da desconexão…). */
  detail: string;
  userAgent: string;
  /** Situação no momento (página aberta, estado da voz, redução de ruído…). */
  context: Record<string, string | number | boolean>;
  createdAt: number;
  /** Feedback que o criador do site marcou como implementado (quem mandou recebe um aviso). */
  doneAt: number | null;
}

export interface SearchResult {
  message: Message;
  /**
   * Trecho com as palavras encontradas entre \u0001 e \u0002 (o cliente transforma em
   * destaque; nunca é HTML).
   */
  snippet: string;
}

/** Denúncia de uma mensagem ou de uma pessoa, para os administradores. */
export interface Report {
  id: number;
  reporterId: string;
  targetUserId: string;
  /** A mensagem denunciada; null = a pessoa em geral (pelo perfil). */
  messageId: number | null;
  channelId: string | null;
  /** Texto da mensagem quando foi denunciada (depois ela pode ser editada ou apagada). */
  content: string;
  reason: string;
  createdAt: number;
  doneAt: number | null;
}

/** Segurança da conta, só para a própria pessoa (nunca vai no perfil público). */
export interface AccountSecurity {
  email: string | null;
  /** E-mail esperando o código de confirmação. */
  pendingEmail: string | null;
  twoFactor: boolean;
  /** O servidor sabe mandar e-mail (sem isso, recuperar a senha por e-mail fica desligado). */
  mailEnabled: boolean;
}

/** Na lista de membros do admin: dá para desligar a verificação em duas etapas de quem perdeu o celular. */
export type AdminUser = PublicUser & { twoFactor: boolean };

export interface SoundboardSound {
  id: string;
  name: string;
  emoji: string;
  uploaderId: string;
  /** Da mesa pessoal de quem enviou: só ela vê e toca (todo mundo da chamada ouve). */
  personal: boolean;
  /** URL relativa do áudio. */
  url: string;
  createdAt: number;
}
