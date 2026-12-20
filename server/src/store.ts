/**
 * Acesso a dados. Todo SQL do app mora aqui, com parâmetros posicionais (sem concatenação).
 */
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  bundlePrice,
  COINS,
  dailyCoins,
  DEFAULT_LOOK,
  EVERYONE,
  LIMITS,
  mentionsUser,
  lookSchema,
  PERMISSIONS,
  RODA_TEMPLATES,
  TIMEOUT_BLOCKS,
  userStatusSchema,
  type Permission,
  type Roda,
  type RodaEmoji,
  type RodaEvent,
  type RodaCategory,
  type RodaRole,
  type RodaSummary,
  type Attachment,
  type Channel,
  type ChannelKind,
  type ClientErrorEntry,
  type ClientErrorKind,
  type Conversation,
  type FriendEntry,
  type Invite,
  type Message,
  type MessageReference,
  type NotifyLevel,
  type NotifyPref,
  type Poll,
  type ProfileLook,
  type ShopBundle,
  type ThreadSummary,
  type PublicUser,
  type Reaction,
  type Report,
  type Role,
  type SearchResult,
  type SoundboardSound,
  type UserNotice,
  type UserStatus,
  type Wallet,
} from "@resenha/shared";
import { transaction, type Db } from "./db.ts";
import { ftsQuery, makeSnippet, MARK_END, MARK_START } from "./search.ts";

/** Erros guardados para o painel do admin (os mais antigos saem). */
const CLIENT_ERRORS_KEEP = 500;

interface SoundRow {
  id: string;
  name: string;
  emoji: string;
  uploader_id: string;
  mime: string;
  size: number;
  created_at: number;
  personal: number;
}

const toSound = (r: SoundRow): SoundboardSound => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji,
  uploaderId: r.uploader_id,
  personal: r.personal === 1,
  url: `/api/sounds/${r.id}`,
  createdAt: r.created_at,
});

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: Role;
  avatar_color: string;
  created_at: number;
  disabled_at: number | null;
  removed_at: number | null;
  avatar_id: string | null;
  avatar_mime: string | null;
  status: string;
  activity: string;
  note: string;
  look: string;
  banner_id: string | null;
  banner_mime: string | null;
  tag: string;
}

export interface UserRecord extends PublicUser {
  passwordHash: string;
  createdAt: number;
  avatarId: string | null;
  avatarMime: string | null;
  bannerId: string | null;
}

/** JSON do banco que não bate com o schema (versão antiga, edição manual) volta ao padrão. */
function parseLook(json: string): ProfileLook {
  try {
    return lookSchema.parse({ ...DEFAULT_LOOK, ...JSON.parse(json) });
  } catch {
    return DEFAULT_LOOK;
  }
}

export type ReactionResult = "added" | "exists" | "limit";

/** Código por e-mail: confirmar o endereço ou trocar a senha esquecida. */
export type AuthCodePurpose = "email" | "reset";

interface ReportRow {
  id: number;
  reporter_id: string;
  target_user_id: string;
  message_id: number | null;
  channel_id: string | null;
  content: string;
  reason: string;
  created_at: number;
  done_at: number | null;
}

const toReport = (r: ReportRow): Report => ({
  id: r.id,
  reporterId: r.reporter_id,
  targetUserId: r.target_user_id,
  messageId: r.message_id,
  channelId: r.channel_id,
  content: r.content,
  reason: r.reason,
  createdAt: r.created_at,
  doneAt: r.done_at,
});

interface ChannelRow {
  id: string;
  name: string;
  kind: ChannelKind;
  position: number;
  conversation: "dm" | "group" | null;
  roda_id: string | null;
  /** Sala só para alguns cargos: JSON com os ids; null = todos que veem a roda. */
  role_ids?: string | null;
  category_id?: string | null;
  user_limit?: number | null;
}

/**
 * Vê a sala restrita a alguns cargos? Admin do site, o dono e quem cuida das salas sempre veem (senão
 * quem restringe some com a sala da própria tela). Cargo apagado não libera ninguém: a sala fica com o dono.
 */
const seesRoom = (userRole: Role, role: RodaRole | null | undefined, roleIds: string[] | null | undefined) =>
  !roleIds || userRole === "admin" || (!!role && (role.owner || role.perms.includes("salas") || roleIds.includes(role.id)));

interface RoleRow {
  id: string;
  roda_id: string;
  name: string;
  color: string;
  perms: string;
  position: number;
  is_owner: number;
  is_default: number;
}

const ALL_PERMS: Permission[] = [...PERMISSIONS];

const toRole = (r: RoleRow): RodaRole => {
  let perms: Permission[] = [];
  try {
    perms = (JSON.parse(r.perms) as string[]).filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p));
  } catch {
    // perms inválidas no banco: o cargo fica sem poderes (nunca com todos)
  }
  return {
    id: r.id,
    name: r.name,
    color: r.color,
    perms: r.is_owner ? ALL_PERMS : perms,
    position: r.position,
    owner: !!r.is_owner,
    isDefault: !!r.is_default,
  };
};

/** Salas e cargos que cada modelo de roda já traz. */
const RODA_TEMPLATE_CHANNELS: Record<(typeof RODA_TEMPLATES)[number], { text: string[]; voice: string[] }> = {
  amigos: { text: ["geral", "clipes"], voice: ["Resenha"] },
  estudos: { text: ["avisos", "dúvidas"], voice: ["Estudo junto", "Sala 2"] },
  jogos: { text: ["geral", "clipes"], voice: ["Ranked", "Casual"] },
};
const DEFAULT_ROLES: { name: string; color: string; perms: Permission[]; owner?: boolean; isDefault?: boolean }[] = [
  { name: "Dono", color: "#ffb27a", perms: ALL_PERMS, owner: true },
  { name: "Moderação", color: "#7cc4ff", perms: ALL_PERMS.filter((p) => p !== "salas" && p !== "cargos") },
  { name: "Membro", color: "#b4b4bc", perms: ["ver", "enviar", "anexar", "voz", "tela"], isDefault: true },
];

interface MessageRow {
  id: number;
  channel_id: string;
  author_id: string;
  content: string;
  created_at: number;
  edited_at: number | null;
  reply_to: number | null;
  pinned_at: number | null;
  forwarded: number;
  thread_root: number | null;
  call_participants: string | null;
  call_ended_at: number | null;
}

/** Tamanho do trecho da mensagem original mostrado na citação. */
const REPLY_PREVIEW_CHARS = 200;

interface EventRow {
  id: string;
  roda_id: string;
  channel_id: string | null;
  title: string;
  description: string;
  starts_at: number;
  created_by: string | null;
}

/** Evento que já começou continua na lista ("acontecendo agora") por este tempo. */
const EVENT_SHOWN_AFTER_START_MS = 3 * 60 * 60 * 1000;

interface AttachmentRow {
  id: string;
  uploader_id: string;
  message_id: number | null;
  filename: string;
  mime: string;
  size: number;
  inline: number;
  created_at: number;
}

export interface AttachmentRecord extends Attachment {
  uploaderId: string;
  messageId: number | null;
  createdAt: number;
}

interface InviteRow {
  code: string;
  roda_id: string | null;
  approval: number;
  role: Role;
  max_uses: number;
  uses: number;
  expires_at: number | null;
  created_at: number;
  created_by: string | null;
  revoked_at: number | null;
}

const toUser = (r: UserRow): UserRecord => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  avatarColor: r.avatar_color,
  role: r.role,
  disabled: r.disabled_at !== null,
  removed: r.removed_at !== null,
  avatarUrl: r.avatar_id ? avatarUrl(r.avatar_id) : null,
  tag: r.tag,
  status: userStatusSchema.catch("online").parse(r.status),
  activity: r.activity,
  note: r.note,
  look: parseLook(r.look),
  bannerUrl: r.banner_id ? bannerUrl(r.banner_id) : null,
  passwordHash: r.password_hash,
  createdAt: r.created_at,
  avatarId: r.avatar_id,
  avatarMime: r.avatar_mime,
  bannerId: r.banner_id,
});

export const bannerUrl = (id: string) => `/api/banners/${id}`;

/** O id muda a cada foto nova, então a URL pode ficar em cache para sempre. */
export const avatarUrl = (id: string) => `/api/avatars/${id}`;

/** O que quem está de fora vê de uma roda aberta (lista "Abertas para entrar"). */
export const toRodaSummary = (r: Roda): RodaSummary => ({
  id: r.id,
  name: r.name,
  description: r.description,
  hue: r.hue,
  iconUrl: r.iconUrl,
  bannerUrl: r.bannerUrl,
  bannerX: r.bannerX,
  bannerY: r.bannerY,
  bannerZoom: r.bannerZoom,
  memberCount: Object.keys(r.members).length,
});

export const toPublicUser = (u: UserRecord): PublicUser => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  avatarColor: u.avatarColor,
  role: u.role,
  disabled: u.disabled,
  removed: u.removed,
  avatarUrl: u.avatarUrl,
  tag: u.tag,
  status: u.status,
  activity: u.activity,
  note: u.note,
  look: u.look,
  bannerUrl: u.bannerUrl,
});

/** Nome e cor de quem teve a conta removida, nas mensagens que ficaram. */
export const REMOVED_DISPLAY_NAME = "Ex-membro";
const REMOVED_AVATAR_COLOR = "#6f8792";

const toChannel = (r: ChannelRow): Channel => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  position: r.position,
  ...(r.conversation ? { conversation: r.conversation } : {}),
  ...(r.roda_id ? { rodaId: r.roda_id } : {}),
  ...(r.role_ids ? { roleIds: JSON.parse(r.role_ids) as string[] } : {}),
  ...(r.category_id ? { categoryId: r.category_id } : {}),
  ...(r.user_limit ? { userLimit: r.user_limit } : {}),
});

export const attachmentUrl = (id: string, filename: string) =>
  `/api/files/${id}/${encodeURIComponent(filename)}`;

const toAttachment = (r: AttachmentRow): AttachmentRecord => ({
  id: r.id,
  filename: r.filename,
  mime: r.mime,
  size: r.size,
  inline: r.inline === 1,
  url: attachmentUrl(r.id, r.filename),
  uploaderId: r.uploader_id,
  messageId: r.message_id,
  createdAt: r.created_at,
});

const publicAttachment = (a: AttachmentRecord): Attachment => ({
  id: a.id,
  filename: a.filename,
  mime: a.mime,
  size: a.size,
  url: a.url,
  inline: a.inline,
});

const toInvite = (r: InviteRow): Invite => ({
  code: r.code,
  rodaId: r.roda_id,
  approval: !!r.approval,
  role: r.role,
  maxUses: r.max_uses,
  uses: r.uses,
  expiresAt: r.expires_at,
  createdAt: r.created_at,
  createdBy: r.created_by ?? "",
  revoked: r.revoked_at !== null,
});

export class Store {
  constructor(readonly db: Db) {}

  // ---------- usuários ----------

  countUsers(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  }

  userById(id: string): UserRecord | null {
    const r = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
    return r ? toUser(r) : null;
  }

  userByUsername(username: string): UserRecord | null {
    const r = this.db.prepare("SELECT * FROM users WHERE username = ?").get(username) as
      | UserRow
      | undefined;
    return r ? toUser(r) : null;
  }

  listUsers(): UserRecord[] {
    return (this.db.prepare("SELECT * FROM users ORDER BY display_name COLLATE NOCASE").all() as unknown as UserRow[]).map(toUser);
  }

  /**
   * Rede privada: com quem a pessoa tem relação. Ela mesma, amizades e pedidos, quem divide uma
   * roda (ou pediu para entrar numa roda dela) e quem divide uma conversa. É simétrico: se A
   * conhece B, B conhece A. Estranhos não aparecem um para o outro.
   */
  relatedUserIds(userId: string): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT ? AS id
         UNION SELECT friend_id FROM friendships WHERE user_id = ?
         UNION SELECT user_id FROM friendships WHERE friend_id = ?
         UNION SELECT b.user_id FROM roda_members a JOIN roda_members b ON b.roda_id = a.roda_id WHERE a.user_id = ?
         UNION SELECT r.user_id FROM roda_members a JOIN roda_requests r ON r.roda_id = a.roda_id WHERE a.user_id = ?
         UNION SELECT a.user_id FROM roda_requests r JOIN roda_members a ON a.roda_id = r.roda_id WHERE r.user_id = ?
         UNION SELECT b.user_id FROM channel_members a JOIN channel_members b ON b.channel_id = a.channel_id WHERE a.user_id = ?`,
      )
      .all(userId, userId, userId, userId, userId, userId, userId) as { id: string }[];
    return new Set(rows.map((r) => r.id));
  }

  /** Quem escreveu nas salas das rodas da pessoa: o nome continua nas mensagens antigas de quem já saiu. */
  rodaAuthorIds(userId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT m.author_id AS id FROM roda_members rm
         JOIN channels c ON c.roda_id = rm.roda_id JOIN messages m ON m.channel_id = c.id
         WHERE rm.user_id = ?`,
      )
      .all(userId) as { id: string }[];
    return rows.map((r) => r.id);
  }

  createUser(u: {
    username: string;
    displayName: string;
    passwordHash: string;
    role: Role;
    avatarColor: string;
  }): UserRecord {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO users (id, username, display_name, password_hash, role, avatar_color, created_at, tag)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, u.username, u.displayName, u.passwordHash, u.role, u.avatarColor, Date.now(), String(randomInt(10_000)).padStart(4, "0"));
    return this.userById(id)!;
  }

  updateUserProfile(
    id: string,
    p: { displayName?: string; avatarColor?: string; status?: UserStatus; activity?: string; note?: string; look?: ProfileLook },
  ): UserRecord {
    this.db
      .prepare(
        `UPDATE users SET display_name = COALESCE(?, display_name), avatar_color = COALESCE(?, avatar_color),
           status = COALESCE(?, status), activity = COALESCE(?, activity), note = COALESCE(?, note),
           look = COALESCE(?, look)
         WHERE id = ?`,
      )
      .run(
        p.displayName ?? null,
        p.avatarColor ?? null,
        p.status ?? null,
        p.activity ?? null,
        p.note ?? null,
        p.look ? JSON.stringify(p.look) : null,
        id,
      );
    return this.userById(id)!;
  }

  /** Troca a capa (ou remove, com null) e devolve o id da anterior, para apagar o arquivo. */
  setBanner(userId: string, banner: { id: string; mime: string } | null): string | null {
    return transaction(this.db, () => {
      const prev = this.db.prepare("SELECT banner_id FROM users WHERE id = ?").get(userId) as
        | { banner_id: string | null }
        | undefined;
      this.db
        .prepare("UPDATE users SET banner_id = ?, banner_mime = ? WHERE id = ?")
        .run(banner?.id ?? null, banner?.mime ?? null, userId);
      return prev?.banner_id ?? null;
    });
  }

  /** Capa de perfil ou de roda (as duas são servidas por /api/banners/:id). */
  bannerById(id: string): { mime: string } | null {
    const r = this.db
      .prepare("SELECT banner_mime FROM users WHERE banner_id = ? UNION ALL SELECT banner_mime FROM rodas WHERE banner_id = ?")
      .get(id, id) as { banner_mime: string | null } | undefined;
    return r?.banner_mime ? { mime: r.banner_mime } : null;
  }

  /** Quem está invisível (o hub esconde a presença dessas pessoas). */
  invisibleUserIds(): string[] {
    return (this.db.prepare("SELECT id FROM users WHERE status = 'invisivel'").all() as { id: string }[]).map((r) => r.id);
  }

  /** Troca a foto (ou remove, com null) e devolve o id da anterior, para apagar o arquivo. */
  setAvatar(userId: string, avatar: { id: string; mime: string } | null): string | null {
    return transaction(this.db, () => {
      const prev = this.db.prepare("SELECT avatar_id FROM users WHERE id = ?").get(userId) as
        | { avatar_id: string | null }
        | undefined;
      this.db
        .prepare("UPDATE users SET avatar_id = ?, avatar_mime = ? WHERE id = ?")
        .run(avatar?.id ?? null, avatar?.mime ?? null, userId);
      return prev?.avatar_id ?? null;
    });
  }

  /** Foto de perfil ou de roda (as duas são servidas por /api/avatars/:id). */
  avatarById(id: string): { mime: string } | null {
    const r = this.db
      .prepare(
        `SELECT avatar_mime FROM users WHERE avatar_id = ? UNION ALL SELECT icon_mime FROM rodas WHERE icon_id = ?
         UNION ALL SELECT mime FROM stickers WHERE id = ? UNION ALL SELECT mime FROM roda_emojis WHERE id = ?`,
      )
      .get(id, id, id, id) as { avatar_mime: string | null } | undefined;
    return r?.avatar_mime ? { mime: r.avatar_mime } : null;
  }

  /** Fotos e capas em uso (os dois moram na pasta de avatares; o resto é apagado na limpeza). */
  allAvatarIds(): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT avatar_id AS id FROM users WHERE avatar_id IS NOT NULL
         UNION SELECT banner_id FROM users WHERE banner_id IS NOT NULL
         UNION SELECT banner_id FROM rodas WHERE banner_id IS NOT NULL
         UNION SELECT icon_id FROM rodas WHERE icon_id IS NOT NULL
         UNION SELECT id FROM stickers
         UNION SELECT id FROM roda_emojis`,
      )
      .all() as { id: string }[];
    return new Set(rows.map((r) => r.id));
  }

  setPasswordHash(id: string, hash: string): void {
    this.db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, id);
  }

  setUserDisabled(id: string, disabled: boolean): UserRecord | null {
    this.db
      .prepare("UPDATE users SET disabled_at = ? WHERE id = ?")
      .run(disabled ? Date.now() : null, id);
    return this.userById(id);
  }

  /**
   * Remove a conta de vez: sem senha, sem foto e com o nome de usuário liberado para
   * outra pessoa. A linha continua só para as mensagens antigas aparecerem como "Ex-membro".
   * Devolve a foto e os anexos soltos que tinha (para apagar os arquivos), ou null se o usuário
   * não existe ou já foi removido.
   */
  removeUser(
    id: string,
  ): { user: UserRecord; avatarId: string | null; bannerId: string | null; orphanAttachmentIds: string[] } | null {
    return transaction(this.db, () => {
      const before = this.userById(id);
      if (!before || before.removed) return null;
      const now = Date.now();
      this.db
        .prepare(
          `UPDATE users SET username = ?, display_name = ?, password_hash = '!', role = 'member',
             avatar_color = ?, avatar_id = NULL, avatar_mime = NULL, banner_id = NULL, banner_mime = NULL,
             status = 'online', activity = '', note = '', look = '{}',
             email = NULL, totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL,
             disabled_at = COALESCE(disabled_at, ?), removed_at = ?
           WHERE id = ?`,
        )
        .run(`removido-${id.slice(0, 8)}`, REMOVED_DISPLAY_NAME, REMOVED_AVATAR_COLOR, now, now, id);
      // Anexos que ela enviou mas nunca foram para uma mensagem não servem a ninguém.
      const orphans = (
        this.db.prepare("SELECT id FROM attachments WHERE uploader_id = ? AND message_id IS NULL").all(id) as { id: string }[]
      ).map((r) => r.id);
      this.db.prepare("DELETE FROM attachments WHERE uploader_id = ? AND message_id IS NULL").run(id);
      this.db.prepare("DELETE FROM friendships WHERE user_id = ? OR friend_id = ?").run(id, id);
      this.db.prepare("DELETE FROM roda_members WHERE user_id = ?").run(id);
      this.db.prepare("DELETE FROM roda_requests WHERE user_id = ?").run(id);
      this.db.prepare("DELETE FROM auth_codes WHERE user_id = ?").run(id);
      this.db.prepare("DELETE FROM recovery_codes WHERE user_id = ?").run(id);
      this.db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(id, id);
      this.db.prepare("DELETE FROM notify_prefs WHERE user_id = ?").run(id);
      return { user: this.userById(id)!, avatarId: before.avatarId, bannerId: before.bannerId, orphanAttachmentIds: orphans };
    });
  }

  setUserRole(id: string, role: Role): UserRecord | null {
    this.db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
    return this.userById(id);
  }

  countActiveAdmins(): number {
    return (
      this.db
        .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled_at IS NULL")
        .get() as { n: number }
    ).n;
  }

  // ---------- sessões ----------

  insertSession(s: { tokenHash: string; userId: string; expiresAt: number; userAgent: string | null }) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(s.tokenHash, s.userId, now, s.expiresAt, now, s.userAgent);
  }

  sessionByHash(tokenHash: string): { userId: string; expiresAt: number; lastSeenAt: number } | null {
    const r = this.db
      .prepare("SELECT user_id, expires_at, last_seen_at FROM sessions WHERE token_hash = ?")
      .get(tokenHash) as { user_id: string; expires_at: number; last_seen_at: number } | undefined;
    return r ? { userId: r.user_id, expiresAt: r.expires_at, lastSeenAt: r.last_seen_at } : null;
  }

  touchSession(tokenHash: string, expiresAt: number): void {
    this.db
      .prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?")
      .run(Date.now(), expiresAt, tokenHash);
  }

  deleteSession(tokenHash: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  }

  /** Remove as sessões do usuário (menos `keepHash`) e devolve os hashes removidos. */
  deleteUserSessions(userId: string, keepHash: string | null = null): string[] {
    const rows = this.db
      .prepare("SELECT token_hash FROM sessions WHERE user_id = ? AND token_hash IS NOT ?")
      .all(userId, keepHash) as { token_hash: string }[];
    this.db
      .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?")
      .run(userId, keepHash);
    return rows.map((r) => r.token_hash);
  }

  deleteExpiredSessions(): number {
    return Number(this.db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now()).changes);
  }

  // ---------- convites ----------

  /** Sem roda: entra na roda principal (a mais antiga). */
  createInvite(i: {
    code: string;
    role: Role;
    maxUses: number;
    expiresAt: number | null;
    createdBy: string | null;
    rodaId?: string | null;
    approval?: boolean;
  }): Invite {
    this.db
      .prepare(
        `INSERT INTO invites (code, role, max_uses, expires_at, created_at, created_by, roda_id, approval)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        i.code,
        i.role,
        i.maxUses,
        i.expiresAt,
        Date.now(),
        i.createdBy,
        i.rodaId ?? this.defaultRodaId(),
        i.approval ? 1 : 0,
      );
    return this.inviteByCode(i.code)!;
  }

  /** Convites ainda válidos de uma roda. */
  listRodaInvites(rodaId: string): Invite[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM invites WHERE roda_id = ? AND revoked_at IS NULL AND uses < max_uses
           AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC`,
        )
        .all(rodaId, Date.now()) as unknown as InviteRow[]
    ).map(toInvite);
  }

  inviteByCode(code: string): Invite | null {
    const r = this.db.prepare("SELECT * FROM invites WHERE code = ?").get(code) as InviteRow | undefined;
    return r ? toInvite(r) : null;
  }

  listInvites(): Invite[] {
    return (this.db.prepare("SELECT * FROM invites ORDER BY created_at DESC").all() as unknown as InviteRow[]).map(
      toInvite,
    );
  }

  /** Convite de admin gerado na primeira execução e ainda não usado (para não criar outro a cada boot). */
  pendingBootstrapInvite(): Invite | null {
    const r = this.db
      .prepare(
        `SELECT * FROM invites WHERE created_by IS NULL AND role = 'admin' AND revoked_at IS NULL
         AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 1`,
      )
      .get(Date.now()) as InviteRow | undefined;
    return r ? toInvite(r) : null;
  }

  revokeInvite(code: string): boolean {
    const res = this.db
      .prepare("UPDATE invites SET revoked_at = ? WHERE code = ? AND revoked_at IS NULL")
      .run(Date.now(), code);
    return Number(res.changes) > 0;
  }

  /**
   * Consome um uso do convite de forma atômica: só incrementa se ainda for válido.
   * Duas pessoas usando o último uso ao mesmo tempo nunca passam as duas.
   */
  consumeInvite(code: string): boolean {
    const res = this.db
      .prepare(
        `UPDATE invites SET uses = uses + 1
         WHERE code = ? AND revoked_at IS NULL AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .run(code, Date.now());
    return Number(res.changes) === 1;
  }

  // ---------- canais ----------

  /** Salas das rodas (as conversas privadas ficam de fora); com `rodaId`, só as daquela roda. */
  listChannels(rodaId?: string): Channel[] {
    const cols = "id, name, kind, position, conversation, roda_id, role_ids, category_id, user_limit";
    const rows = rodaId
      ? this.db
          .prepare(`SELECT ${cols} FROM channels WHERE roda_id = ? ORDER BY position, created_at`)
          .all(rodaId)
      : this.db
          .prepare(`SELECT ${cols} FROM channels WHERE conversation IS NULL ORDER BY position, created_at`)
          .all();
    return (rows as unknown as ChannelRow[]).map(toChannel);
  }

  /** As salas que a pessoa vê: das rodas em que ela está, com permissão de ver. */
  listChannelsFor(user: UserRecord): Channel[] {
    return this.listRodaIdsFor(user.id)
      .filter((rodaId) => this.permsOf(user, rodaId).has("ver"))
      .flatMap((rodaId) => {
        const role = this.memberRole(rodaId, user.id);
        return this.listChannels(rodaId).filter((c) => seesRoom(user.role, role, c.roleIds));
      });
  }

  /** Sala de roda ou conversa privada (confira o acesso com canAccess antes de mostrar). */
  channelById(id: string): Channel | null {
    const r = this.db
      .prepare("SELECT id, name, kind, position, conversation, roda_id, role_ids, category_id, user_limit FROM channels WHERE id = ?")
      .get(id) as ChannelRow | undefined;
    return r ? toChannel(r) : null;
  }

  /**
   * Quem pode ver o canal: os membros da roda com permissão de ver (sala) ou da conversa.
   * Canal sem dono conhecido não aparece para ninguém (na dúvida, nunca para todos).
   */
  channelAudience(channelId: string): string[] | null {
    const r = this.db.prepare("SELECT conversation, roda_id, role_ids FROM channels WHERE id = ?").get(channelId) as
      | { conversation: string | null; roda_id: string | null; role_ids: string | null }
      | undefined;
    if (!r) return [];
    if (r.conversation) return this.memberIds(channelId);
    if (r.roda_id) return this.rodaViewers(r.roda_id, r.role_ids ? (JSON.parse(r.role_ids) as string[]) : null);
    return [];
  }

  canAccess(userId: string, channelId: string): boolean {
    const audience = this.channelAudience(channelId);
    return audience === null || audience.includes(userId);
  }

  /**
   * O que a pessoa pode fazer neste canal: na conversa privada, o básico (sem moderar os outros);
   * na sala de roda, o que o cargo dela permite. Sem acesso: nada.
   */
  channelPerms(user: Pick<UserRecord, "id" | "role">, channelId: string): Set<Permission> {
    const c = this.channelById(channelId);
    if (!c || !this.canAccess(user.id, channelId)) return new Set();
    if (c.conversation) {
      // conversa a dois com bloqueio (de qualquer lado): o histórico fica, mas não dá para mandar nem ligar
      if (c.conversation === "dm") {
        const other = this.memberIds(channelId).find((id) => id !== user.id);
        if (other && this.isBlockedEitherWay(user.id, other)) return new Set<Permission>(["ver"]);
      }
      return new Set<Permission>(["ver", "enviar", "anexar", "voz", "tela"]);
    }
    return c.rodaId ? this.permsOf(user, c.rodaId) : new Set();
  }

  /** Dá para ligar aqui: sala de voz (com permissão de voz) ou conversa privada de que a pessoa participa. */
  canCall(userId: string, channelId: string): boolean {
    const c = this.channelById(channelId);
    const user = this.userById(userId);
    if (!c || !user || (c.kind !== "voice" && !c.conversation)) return false;
    return this.channelPerms(user, channelId).has("voz");
  }

  private memberIds(channelId: string): string[] {
    return (
      this.db.prepare("SELECT user_id FROM channel_members WHERE channel_id = ? ORDER BY joined_at").all(channelId) as {
        user_id: string;
      }[]
    ).map((r) => r.user_id);
  }

  // ---------- rodas ----------

  /** A roda principal (a mais antiga): para onde vão convites e salas sem roda indicada. */
  defaultRodaId(): string | null {
    const r = this.db.prepare("SELECT id FROM rodas ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    return r?.id ?? null;
  }

  /** Na ordem da hierarquia (roleRank): dono, os outros pela posição, o cargo de quem entra por último. */
  private rolesOf(rodaId: string): RodaRole[] {
    return (
      this.db
        .prepare("SELECT * FROM roda_roles WHERE roda_id = ? ORDER BY is_owner DESC, is_default, position, id")
        .all(rodaId) as unknown as RoleRow[]
    ).map(toRole);
  }

  /** Grava a ordem dos cargos do meio (sem o dono e o de quem entra), do mais alto ao mais baixo. */
  reorderRoles(ids: string[]): void {
    transaction(this.db, () => {
      const update = this.db.prepare("UPDATE roda_roles SET position = ? WHERE id = ?");
      ids.forEach((id, i) => update.run(i + 1, id));
    });
  }

  roleById(roleId: string): (RodaRole & { rodaId: string }) | null {
    const r = this.db.prepare("SELECT * FROM roda_roles WHERE id = ?").get(roleId) as RoleRow | undefined;
    return r ? { ...toRole(r), rodaId: r.roda_id } : null;
  }

  rodaById(id: string): Roda | null {
    const r = this.db.prepare("SELECT * FROM rodas WHERE id = ?").get(id) as
      | {
          id: string;
          name: string;
          description: string;
          hue: number;
          privacy: Roda["privacy"];
          icon_id: string | null;
          banner_id: string | null;
          banner_x: number;
          banner_y: number;
          banner_zoom: number;
          created_at: number;
        }
      | undefined;
    if (!r) return null;
    const members = this.db
      .prepare("SELECT user_id, role_id, timeout_until, nickname FROM roda_members WHERE roda_id = ? ORDER BY joined_at")
      .all(id) as { user_id: string; role_id: string; timeout_until: number | null; nickname: string | null }[];
    const now = Date.now();
    const requests = this.db
      .prepare("SELECT user_id FROM roda_requests WHERE roda_id = ? ORDER BY created_at")
      .all(id) as { user_id: string }[];
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      hue: Number(r.hue),
      privacy: r.privacy,
      iconUrl: r.icon_id ? avatarUrl(r.icon_id) : null,
      bannerUrl: r.banner_id ? bannerUrl(r.banner_id) : null,
      bannerX: Number(r.banner_x),
      bannerY: Number(r.banner_y),
      bannerZoom: Number(r.banner_zoom),
      emojis: this.rodaEmojis(id),
      events: this.rodaEvents(id),
      roles: this.rolesOf(id),
      members: Object.fromEntries(members.map((m) => [m.user_id, m.role_id])),
      timeouts: Object.fromEntries(
        members.filter((m) => (m.timeout_until ?? 0) > now).map((m) => [m.user_id, Number(m.timeout_until)]),
      ),
      nicknames: Object.fromEntries(members.filter((m) => m.nickname).map((m) => [m.user_id, m.nickname!])),
      categories: this.db
        .prepare("SELECT id, name, position FROM channel_categories WHERE roda_id = ? ORDER BY position, name")
        .all(id) as unknown as RodaCategory[],
      requests: requests.map((x) => x.user_id),
      createdAt: r.created_at,
    };
  }

  // ---------- apelido e categorias de salas ----------

  /** Apelido nesta roda (null volta a mostrar o nome de sempre). */
  setNickname(rodaId: string, userId: string, nickname: string | null): void {
    this.db.prepare("UPDATE roda_members SET nickname = ? WHERE roda_id = ? AND user_id = ?").run(nickname, rodaId, userId);
  }

  createCategory(rodaId: string, name: string): string {
    const id = randomUUID();
    const r = this.db.prepare("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM channel_categories WHERE roda_id = ?").get(rodaId) as {
      p: number;
    };
    this.db.prepare("INSERT INTO channel_categories (id, roda_id, name, position) VALUES (?, ?, ?, ?)").run(id, rodaId, name, Number(r.p));
    return id;
  }

  renameCategory(rodaId: string, id: string, name: string): boolean {
    return Number(this.db.prepare("UPDATE channel_categories SET name = ? WHERE id = ? AND roda_id = ?").run(name, id, rodaId).changes) > 0;
  }

  /** Apaga a categoria; as salas dela ficam soltas (não somem). */
  deleteCategory(rodaId: string, id: string): boolean {
    return transaction(this.db, () => {
      this.db.prepare("UPDATE channels SET category_id = NULL WHERE category_id = ? AND roda_id = ?").run(id, rodaId);
      return Number(this.db.prepare("DELETE FROM channel_categories WHERE id = ? AND roda_id = ?").run(id, rodaId).changes) > 0;
    });
  }

  /** Para o terminal: a roda pelo id ou pelo nome (sem diferenciar maiúsculas). */
  rodaByNameOrId(nameOrId: string): Roda | null {
    const byId = this.rodaById(nameOrId);
    if (byId) return byId;
    const all = this.db.prepare("SELECT id, name FROM rodas ORDER BY created_at").all() as { id: string; name: string }[];
    const hit = all.find((r) => r.name.localeCompare(nameOrId, "pt-BR", { sensitivity: "accent" }) === 0);
    return hit ? this.rodaById(hit.id) : null;
  }

  listRodaIdsFor(userId: string): string[] {
    return (
      this.db.prepare("SELECT roda_id FROM roda_members WHERE user_id = ? ORDER BY joined_at").all(userId) as {
        roda_id: string;
      }[]
    ).map((r) => r.roda_id);
  }

  listRodasFor(userId: string): Roda[] {
    return this.listRodaIdsFor(userId)
      .map((id) => this.rodaById(id))
      .filter((r): r is Roda => !!r);
  }

  /** Rodas abertas de que a pessoa ainda não faz parte. */
  openRodasFor(userId: string): RodaSummary[] {
    const rows = this.db
      .prepare(
        `SELECT r.id, (SELECT COUNT(*) FROM roda_members m WHERE m.roda_id = r.id) AS n
         FROM rodas r WHERE r.privacy = 'aberta'
           AND r.id NOT IN (SELECT roda_id FROM roda_members WHERE user_id = ?)
           AND r.id NOT IN (SELECT roda_id FROM roda_bans WHERE user_id = ?)
         ORDER BY n DESC, r.created_at`,
      )
      .all(userId, userId) as { id: string }[];
    return rows.map((r) => toRodaSummary(this.rodaById(r.id)!));
  }

  rodaMemberIds(rodaId: string): string[] {
    return (
      this.db.prepare("SELECT user_id FROM roda_members WHERE roda_id = ?").all(rodaId) as { user_id: string }[]
    ).map((r) => r.user_id);
  }

  memberRole(rodaId: string, userId: string): RodaRole | null {
    const r = this.db
      .prepare(
        `SELECT r.* FROM roda_members m JOIN roda_roles r ON r.id = m.role_id WHERE m.roda_id = ? AND m.user_id = ?`,
      )
      .get(rodaId, userId) as RoleRow | undefined;
    return r ? toRole(r) : null;
  }

  /** O que a pessoa pode fazer na roda (nada, se não faz parte). Admin do servidor pode tudo onde está. */
  permsOf(user: Pick<UserRecord, "id" | "role">, rodaId: string): Set<Permission> {
    const role = this.memberRole(rodaId, user.id);
    if (!role) return new Set();
    if (user.role === "admin") return new Set(ALL_PERMS);
    const perms = new Set(role.perms);
    if (!role.owner && this.timeoutUntil(rodaId, user.id) > Date.now()) for (const p of TIMEOUT_BLOCKS) perms.delete(p);
    return perms;
  }

  // ---------- castigo e banimento ----------

  /** Até quando a pessoa está de castigo na roda (0 = não está). */
  timeoutUntil(rodaId: string, userId: string): number {
    const r = this.db.prepare("SELECT timeout_until FROM roda_members WHERE roda_id = ? AND user_id = ?").get(rodaId, userId) as
      | { timeout_until: number | null }
      | undefined;
    return Number(r?.timeout_until ?? 0);
  }

  /** Põe de castigo até `until` (null tira). Devolve se a pessoa está na roda. */
  setTimeoutUntil(rodaId: string, userId: string, until: number | null): boolean {
    const res = this.db.prepare("UPDATE roda_members SET timeout_until = ? WHERE roda_id = ? AND user_id = ?").run(until, rodaId, userId);
    return Number(res.changes) > 0;
  }

  isBanned(rodaId: string, userId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM roda_bans WHERE roda_id = ? AND user_id = ?").get(rodaId, userId);
  }

  /** Bane (também tira o pedido de entrada, se houver). Tirar da roda fica com quem chama. */
  ban(rodaId: string, userId: string, bannedBy: string): void {
    transaction(this.db, () => {
      this.db
        .prepare("INSERT OR REPLACE INTO roda_bans (roda_id, user_id, banned_by, created_at) VALUES (?, ?, ?, ?)")
        .run(rodaId, userId, bannedBy, Date.now());
      this.db.prepare("DELETE FROM roda_requests WHERE roda_id = ? AND user_id = ?").run(rodaId, userId);
    });
  }

  unban(rodaId: string, userId: string): boolean {
    return Number(this.db.prepare("DELETE FROM roda_bans WHERE roda_id = ? AND user_id = ?").run(rodaId, userId).changes) > 0;
  }

  /** Banidos da roda, do mais recente para o mais antigo. */
  bansOf(rodaId: string): { user: PublicUser; bannedBy: string | null; createdAt: number }[] {
    const rows = this.db
      .prepare("SELECT user_id, banned_by, created_at FROM roda_bans WHERE roda_id = ? ORDER BY created_at DESC")
      .all(rodaId) as { user_id: string; banned_by: string | null; created_at: number }[];
    return rows.flatMap((r) => {
      const user = this.userById(r.user_id);
      return user ? [{ user: toPublicUser(user), bannedBy: r.banned_by, createdAt: Number(r.created_at) }] : [];
    });
  }

  /** Quem vê as salas da roda: membros com permissão de ver (e admins do servidor que fazem parte). */
  private rodaViewers(rodaId: string, roleIds: string[] | null = null): string[] {
    const rows = this.db
      .prepare(
        `SELECT m.user_id, r.*, u.role AS user_role FROM roda_members m
         JOIN roda_roles r ON r.id = m.role_id JOIN users u ON u.id = m.user_id WHERE m.roda_id = ?`,
      )
      .all(rodaId) as unknown as (RoleRow & { user_id: string; user_role: Role })[];
    return rows
      .filter((r) => r.user_role === "admin" || (toRole(r).perms.includes("ver") && seesRoom(r.user_role, toRole(r), roleIds)))
      .map((r) => r.user_id);
  }

  createRoda(
    input: { name: string; description: string; privacy: Roda["privacy"]; hue: number },
    ownerId: string,
    template: (typeof RODA_TEMPLATES)[number],
  ): Roda {
    return transaction(this.db, () => {
      const id = randomUUID();
      const now = Date.now();
      this.db
        .prepare("INSERT INTO rodas (id, name, description, hue, privacy, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, input.name, input.description, input.hue, input.privacy, now);
      const insertRole = this.db.prepare(
        `INSERT INTO roda_roles (id, roda_id, name, color, perms, position, is_owner, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      let ownerRole = "";
      DEFAULT_ROLES.forEach((r, i) => {
        const roleId = randomUUID();
        if (r.owner) ownerRole = roleId;
        insertRole.run(roleId, id, r.name, r.color, JSON.stringify(r.perms), i, r.owner ? 1 : 0, r.isDefault ? 1 : 0);
      });
      this.db
        .prepare("INSERT INTO roda_members (roda_id, user_id, role_id, joined_at) VALUES (?, ?, ?, ?)")
        .run(id, ownerId, ownerRole, now);
      const t = RODA_TEMPLATE_CHANNELS[template];
      for (const name of t.text) this.createChannel(name, "text", id);
      for (const name of t.voice) this.createChannel(name, "voice", id);
      return this.rodaById(id)!;
    });
  }

  updateRoda(
    id: string,
    p: Partial<Pick<Roda, "name" | "description" | "hue" | "privacy" | "bannerX" | "bannerY" | "bannerZoom">>,
  ): Roda | null {
    this.db
      .prepare(
        `UPDATE rodas SET name = COALESCE(?, name), description = COALESCE(?, description),
           hue = COALESCE(?, hue), privacy = COALESCE(?, privacy), banner_x = COALESCE(?, banner_x),
           banner_y = COALESCE(?, banner_y), banner_zoom = COALESCE(?, banner_zoom) WHERE id = ?`,
      )
      .run(
        p.name ?? null,
        p.description ?? null,
        p.hue ?? null,
        p.privacy ?? null,
        p.bannerX ?? null,
        p.bannerY ?? null,
        p.bannerZoom ?? null,
        id,
      );
    return this.rodaById(id);
  }

  /** Troca a capa ou a foto da roda (null tira); devolve a anterior, para apagar do disco. */
  setRodaImage(rodaId: string, kind: "banner" | "icon", image: { id: string; mime: string } | null): string | null {
    // `kind` é um dos dois nomes fixos acima, nunca texto vindo de fora
    return transaction(this.db, () => {
      const prev = this.db.prepare(`SELECT ${kind}_id AS id FROM rodas WHERE id = ?`).get(rodaId) as
        | { id: string | null }
        | undefined;
      this.db
        .prepare(`UPDATE rodas SET ${kind}_id = ?, ${kind}_mime = ? WHERE id = ?`)
        .run(image?.id ?? null, image?.mime ?? null, rodaId);
      return prev?.id ?? null;
    });
  }

  /** Apaga a roda com as salas e mensagens; devolve as salas (para derrubar chamadas), os anexos e as imagens. */
  deleteRoda(id: string): { channelIds: string[]; attachmentIds: string[]; imageIds: string[] } {
    return transaction(this.db, () => {
      const channelIds = this.listChannels(id).map((c) => c.id);
      const attachmentIds = channelIds.flatMap((c) => this.deleteChannel(c));
      const imageIds = [
        this.setRodaImage(id, "banner", null),
        this.setRodaImage(id, "icon", null),
        ...this.rodaEmojis(id).map((e) => e.id),
      ].filter((x): x is string => !!x);
      this.db.prepare("DELETE FROM rodas WHERE id = ?").run(id);
      return { channelIds, attachmentIds, imageIds };
    });
  }

  /**
   * Coloca a pessoa na roda com o cargo padrão. Roda sem dono (instalação nova) passa a ter
   * como dono o primeiro admin do servidor que entrar.
   */
  addMember(rodaId: string, userId: string, isServerAdmin = false): void {
    transaction(this.db, () => {
      if (this.memberRole(rodaId, userId)) return;
      const roles = this.rolesOf(rodaId);
      const owner = roles.find((r) => r.owner);
      const hasOwner =
        !!owner && !!this.db.prepare("SELECT 1 FROM roda_members WHERE roda_id = ? AND role_id = ?").get(rodaId, owner.id);
      const role = !hasOwner && isServerAdmin && owner ? owner : (roles.find((r) => r.isDefault) ?? roles.at(-1));
      if (!role) throw new Error("roda sem cargos");
      this.db
        .prepare("INSERT INTO roda_members (roda_id, user_id, role_id, joined_at) VALUES (?, ?, ?, ?)")
        .run(rodaId, userId, role.id, Date.now());
      this.db.prepare("DELETE FROM roda_requests WHERE roda_id = ? AND user_id = ?").run(rodaId, userId);
    });
  }

  removeMember(rodaId: string, userId: string): boolean {
    const res = this.db.prepare("DELETE FROM roda_members WHERE roda_id = ? AND user_id = ?").run(rodaId, userId);
    return Number(res.changes) > 0;
  }

  /** Troca o cargo (nunca para Dono: a posse não se passa por aqui). */
  setMemberRole(rodaId: string, userId: string, roleId: string): boolean {
    const role = this.roleById(roleId);
    if (!role || role.rodaId !== rodaId || role.owner) return false;
    const res = this.db
      .prepare("UPDATE roda_members SET role_id = ? WHERE roda_id = ? AND user_id = ?")
      .run(roleId, rodaId, userId);
    return Number(res.changes) > 0;
  }

  /**
   * Passa a posse: a pessoa nova vira Dono e quem era dono fica com o cargo que ela tinha.
   * Devolve quem era dono (para mandar o estado novo), ou null se a pessoa não está na roda.
   */
  transferOwnership(rodaId: string, toUserId: string): string | null {
    return transaction(this.db, () => {
      const owner = this.rolesOf(rodaId).find((r) => r.owner);
      const target = this.memberRole(rodaId, toUserId);
      if (!owner || !target || target.owner) return null;
      const previous = this.db
        .prepare("SELECT user_id FROM roda_members WHERE roda_id = ? AND role_id = ?")
        .get(rodaId, owner.id) as { user_id: string } | undefined;
      if (previous) {
        this.db
          .prepare("UPDATE roda_members SET role_id = ? WHERE roda_id = ? AND user_id = ?")
          .run(target.id, rodaId, previous.user_id);
      }
      this.db.prepare("UPDATE roda_members SET role_id = ? WHERE roda_id = ? AND user_id = ?").run(owner.id, rodaId, toUserId);
      return previous?.user_id ?? "";
    });
  }

  createRole(rodaId: string, r: { name: string; color: string; perms: Permission[] }): RodaRole {
    const id = randomUUID();
    const { next } = this.db
      .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS next FROM roda_roles WHERE roda_id = ?")
      .get(rodaId) as { next: number };
    this.db
      .prepare(
        "INSERT INTO roda_roles (id, roda_id, name, color, perms, position, is_owner, is_default) VALUES (?, ?, ?, ?, ?, ?, 0, 0)",
      )
      .run(id, rodaId, r.name, r.color, JSON.stringify([...new Set(r.perms)]), next);
    return this.roleById(id)!;
  }

  /** Dono: só nome e cor mudam (os poderes são todos, sempre). */
  updateRole(roleId: string, r: { name: string; color: string; perms: Permission[] }): void {
    this.db
      .prepare("UPDATE roda_roles SET name = ?, color = ?, perms = CASE WHEN is_owner = 1 THEN perms ELSE ? END WHERE id = ?")
      .run(r.name, r.color, JSON.stringify([...new Set(r.perms)]), roleId);
  }

  /** Apaga o cargo (não o de Dono nem o padrão); quem tinha volta para o cargo padrão. */
  deleteRole(roleId: string): boolean {
    return transaction(this.db, () => {
      const role = this.roleById(roleId);
      if (!role || role.owner || role.isDefault) return false;
      const fallback = this.rolesOf(role.rodaId).find((r) => r.isDefault);
      if (!fallback) return false;
      this.db.prepare("UPDATE roda_members SET role_id = ? WHERE role_id = ?").run(fallback.id, roleId);
      this.db.prepare("DELETE FROM roda_roles WHERE id = ?").run(roleId);
      return true;
    });
  }

  addRequest(rodaId: string, userId: string): void {
    this.db
      .prepare("INSERT OR IGNORE INTO roda_requests (roda_id, user_id, created_at) VALUES (?, ?, ?)")
      .run(rodaId, userId, Date.now());
  }

  removeRequest(rodaId: string, userId: string): boolean {
    const res = this.db.prepare("DELETE FROM roda_requests WHERE roda_id = ? AND user_id = ?").run(rodaId, userId);
    return Number(res.changes) > 0;
  }

  // ---------- conversas privadas ----------

  conversationById(id: string): Conversation | null {
    const c = this.db
      .prepare("SELECT id, name, conversation, created_at FROM channels WHERE id = ? AND conversation IS NOT NULL")
      .get(id) as { id: string; name: string; conversation: "dm" | "group"; created_at: number } | undefined;
    if (!c) return null;
    const members = this.db
      .prepare("SELECT user_id, last_read FROM channel_members WHERE channel_id = ? ORDER BY joined_at")
      .all(id) as { user_id: string; last_read: number }[];
    const last = this.db.prepare("SELECT * FROM messages WHERE channel_id = ? ORDER BY id DESC LIMIT 1").get(id) as
      | MessageRow
      | undefined;
    return {
      id: c.id,
      type: c.conversation,
      name: c.name,
      memberIds: members.map((m) => m.user_id),
      lastMessage: last ? this.hydrate([last])[0]! : null,
      reads: Object.fromEntries(members.map((m) => [m.user_id, Number(m.last_read)])),
      createdAt: c.created_at,
    };
  }

  listConversations(userId: string): Conversation[] {
    const ids = this.db.prepare("SELECT channel_id FROM channel_members WHERE user_id = ?").all(userId) as {
      channel_id: string;
    }[];
    return ids.map((r) => this.conversationById(r.channel_id)).filter((c): c is Conversation => !!c);
  }

  /** Mensagens dos outros que você ainda não leu, por conversa (só as que têm alguma). */
  conversationUnread(userId: string): Record<string, number> {
    const rows = this.db
      .prepare(
        `SELECT cm.channel_id AS id, COUNT(m.id) AS n FROM channel_members cm
         JOIN messages m ON m.channel_id = cm.channel_id AND m.id > cm.last_read AND m.author_id <> cm.user_id
         WHERE cm.user_id = ? GROUP BY cm.channel_id`,
      )
      .all(userId) as { id: string; n: number }[];
    return Object.fromEntries(rows.map((r) => [r.id, Number(r.n)]));
  }

  /** A conversa a dois entre essas pessoas, se já existe (só existe uma por par). */
  findDm(a: string, b: string): string | null {
    const r = this.db
      .prepare(
        `SELECT c.id FROM channels c
         JOIN channel_members x ON x.channel_id = c.id AND x.user_id = ?
         JOIN channel_members y ON y.channel_id = c.id AND y.user_id = ?
         WHERE c.conversation = 'dm' LIMIT 1`,
      )
      .get(a, b) as { id: string } | undefined;
    return r?.id ?? null;
  }

  createConversation(type: "dm" | "group", name: string, memberIds: string[]): Conversation {
    return transaction(this.db, () => {
      const id = randomUUID();
      const now = Date.now();
      this.db
        .prepare("INSERT INTO channels (id, name, kind, position, created_at, conversation) VALUES (?, ?, 'text', 0, ?, ?)")
        .run(id, name, now, type);
      const add = this.db.prepare("INSERT INTO channel_members (channel_id, user_id, joined_at) VALUES (?, ?, ?)");
      memberIds.forEach((userId, i) => add.run(id, userId, now + i));
      return this.conversationById(id)!;
    });
  }

  renameConversation(id: string, name: string): void {
    this.db.prepare("UPDATE channels SET name = ? WHERE id = ? AND conversation = 'group'").run(name, id);
  }

  addConversationMembers(id: string, userIds: string[]): void {
    const add = this.db.prepare("INSERT OR IGNORE INTO channel_members (channel_id, user_id, joined_at) VALUES (?, ?, ?)");
    transaction(this.db, () => userIds.forEach((u, i) => add.run(id, u, Date.now() + i)));
  }

  /** Marca como lido até a mensagem (nunca volta atrás). Devolve se mudou algo. */
  markRead(channelId: string, userId: string, messageId: number): boolean {
    const res = this.db
      .prepare(
        `UPDATE channel_members SET last_read = ?
         WHERE channel_id = ? AND user_id = ? AND last_read < ?
           AND ? <= (SELECT COALESCE(MAX(id), 0) FROM messages WHERE channel_id = ?)`,
      )
      .run(messageId, channelId, userId, messageId, messageId, channelId);
    return Number(res.changes) > 0;
  }

  /** Sala de roda: marca como lido até a mensagem (nunca volta atrás). Devolve se mudou algo. */
  markChannelRead(channelId: string, userId: string, messageId: number): boolean {
    const res = this.db
      .prepare(
        `INSERT INTO channel_reads (channel_id, user_id, last_read)
         SELECT ?, ?, ? WHERE ? <= (SELECT COALESCE(MAX(id), 0) FROM messages WHERE channel_id = ?)
         ON CONFLICT (channel_id, user_id) DO UPDATE SET last_read = excluded.last_read
           WHERE excluded.last_read > channel_reads.last_read`,
      )
      .run(channelId, userId, messageId, messageId, channelId);
    return Number(res.changes) > 0;
  }

  /**
   * Salas das rodas (só as de `channelIds`, que a pessoa vê): até onde ela leu, quantas mensagens dos
   * outros chegaram depois (desde que ela entrou na roda) e quantas dessas a mencionam.
   */
  channelReadState(
    user: Pick<UserRecord, "id" | "username">,
    channelIds: string[],
  ): { reads: Record<string, number>; unread: Record<string, number>; mentions: Record<string, number> } {
    const visible = new Set(channelIds);
    const rows = this.db
      .prepare(
        `SELECT c.id, COALESCE(cr.last_read, 0) AS last_read, rm.joined_at FROM roda_members rm
         JOIN channels c ON c.roda_id = rm.roda_id AND c.conversation IS NULL
         LEFT JOIN channel_reads cr ON cr.channel_id = c.id AND cr.user_id = rm.user_id
         WHERE rm.user_id = ?`,
      )
      .all(user.id) as { id: string; last_read: number; joined_at: number }[];
    // resposta de tópico não conta: quem abre a sala marca como lido o que está na conversa principal
    const after = "channel_id = ? AND m.id > ? AND m.created_at > ? AND m.author_id <> ? AND m.thread_root IS NULL";
    const count = this.db.prepare(`SELECT COUNT(*) AS n FROM messages m WHERE m.${after}`);
    // shortcut: menções só entre as 500 não lidas mais recentes; acima disso o número de não lidas já chama atenção
    // (encaminhada não menciona: o @ era para quem estava na conversa original)
    const recent = this.db.prepare(
      `SELECT m.author_id, m.content, r.author_id AS reply_author FROM messages m
       LEFT JOIN messages r ON r.id = m.reply_to WHERE m.${after} AND m.forwarded = 0 ORDER BY m.id DESC LIMIT 500`,
    );
    const canMentionAll = new Map<string, boolean>();
    const mentionsAll = (authorId: string, channelId: string) => {
      const key = `${channelId}:${authorId}`;
      if (!canMentionAll.has(key)) {
        const author = this.userById(authorId);
        canMentionAll.set(key, !!author && this.channelPerms(author, channelId).has("todos"));
      }
      return canMentionAll.get(key)!;
    };

    const reads: Record<string, number> = {};
    const unread: Record<string, number> = {};
    const mentions: Record<string, number> = {};
    for (const r of rows) {
      if (!visible.has(r.id)) continue;
      const lastRead = Number(r.last_read);
      if (lastRead) reads[r.id] = lastRead;
      const args = [r.id, lastRead, Number(r.joined_at), user.id] as const;
      const n = Number((count.get(...args) as { n: number }).n);
      if (!n) continue;
      unread[r.id] = n;
      const pings = (recent.all(...args) as { author_id: string; content: string; reply_author: string | null }[]).filter(
        (m) =>
          mentionsUser(m.content, user.username) ||
          m.reply_author === user.id ||
          (mentionsUser(m.content, EVERYONE) && mentionsAll(m.author_id, r.id)),
      ).length;
      if (pings) mentions[r.id] = pings;
    }
    return { reads, unread, mentions };
  }

  /**
   * Sai do grupo. Se não sobrar ninguém, o grupo é apagado e os anexos voltam para serem
   * removidos do disco.
   */
  leaveConversation(channelId: string, userId: string): { remaining: string[]; attachmentIds: string[] } {
    return transaction(this.db, () => {
      this.db.prepare("DELETE FROM channel_members WHERE channel_id = ? AND user_id = ?").run(channelId, userId);
      const remaining = this.memberIds(channelId);
      return { remaining, attachmentIds: remaining.length ? [] : this.deleteChannel(channelId) };
    });
  }

  // ---------- amizades ----------

  /**
   * Quem a pessoa quis dizer: "nick#1234", "@usuario" ou só o nick (se for único).
   * Só contas ativas; mais de um resultado = nick repetido, falta o #tag.
   */
  findPeople(query: string): UserRecord[] {
    const q = query.trim();
    const active = this.listUsers().filter((u) => !u.removed && !u.disabled);
    const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "accent" }) === 0;
    const tagged = /^(.+)#(\d{4})$/.exec(q);
    if (tagged) return active.filter((u) => u.tag === tagged[2] && same(u.displayName, tagged[1]!.trim()));
    const handle = q.replace(/^@/, "").toLowerCase();
    const byUsername = active.find((u) => u.username === handle);
    if (byUsername) return [byUsername];
    return q.startsWith("@") ? [] : active.filter((u) => same(u.displayName, q));
  }

  private friendshipRow(a: string, b: string) {
    return this.db
      .prepare(
        "SELECT user_id, friend_id, status, created_at FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)",
      )
      .get(a, b, b, a) as { user_id: string; friend_id: string; status: "pending" | "accepted"; created_at: number } | undefined;
  }

  /** A amizade vista por `viewer` (null = nenhuma relação). */
  friendEntry(viewer: string, other: string): FriendEntry | null {
    const r = this.friendshipRow(viewer, other);
    if (!r) return null;
    const status = r.status === "accepted" ? "friend" : r.user_id === viewer ? "outgoing" : "incoming";
    return { userId: other, status, since: r.created_at };
  }

  listFriends(userId: string): FriendEntry[] {
    const rows = this.db
      .prepare("SELECT user_id, friend_id FROM friendships WHERE user_id = ? OR friend_id = ?")
      .all(userId, userId) as { user_id: string; friend_id: string }[];
    return rows.map((r) => this.friendEntry(userId, r.user_id === userId ? r.friend_id : r.user_id)!);
  }

  areFriends(a: string, b: string): boolean {
    return this.friendshipRow(a, b)?.status === "accepted";
  }

  /** Pede amizade; se o outro já tinha pedido, vira amizade na hora. */
  requestFriend(from: string, to: string): "requested" | "accepted" | "already" {
    return transaction(this.db, () => {
      const r = this.friendshipRow(from, to);
      if (r?.status === "accepted" || (r && r.user_id === from)) return "already";
      if (r) {
        this.db
          .prepare("UPDATE friendships SET status = 'accepted', created_at = ? WHERE user_id = ? AND friend_id = ?")
          .run(Date.now(), to, from);
        return "accepted";
      }
      this.db
        .prepare("INSERT INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'pending', ?)")
        .run(from, to, Date.now());
      return "requested";
    });
  }

  /** Aceita o pedido que `other` mandou para `me`. */
  acceptFriend(me: string, other: string): boolean {
    const res = this.db
      .prepare(
        "UPDATE friendships SET status = 'accepted', created_at = ? WHERE user_id = ? AND friend_id = ? AND status = 'pending'",
      )
      .run(Date.now(), other, me);
    return Number(res.changes) > 0;
  }

  /** Recusa, cancela ou desfaz (o que houver entre os dois). */
  removeFriendship(a: string, b: string): boolean {
    const res = this.db
      .prepare("DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)")
      .run(a, b, b, a);
    return Number(res.changes) > 0;
  }

  /** Código do link de amizade (criado na primeira vez que a pessoa pede). */
  friendCode(userId: string): string {
    const r = this.db.prepare("SELECT friend_code FROM users WHERE id = ?").get(userId) as
      | { friend_code: string | null }
      | undefined;
    if (r?.friend_code) return r.friend_code;
    const code = randomBytes(9).toString("base64url");
    this.db.prepare("UPDATE users SET friend_code = ? WHERE id = ?").run(code, userId);
    return code;
  }

  userByFriendCode(code: string): UserRecord | null {
    const r = this.db.prepare("SELECT * FROM users WHERE friend_code = ?").get(code) as UserRow | undefined;
    return r ? toUser(r) : null;
  }

  /** Sala nova no fim da roda (sem roda: na roda principal). */
  createChannel(name: string, kind: ChannelKind, rodaId?: string): Channel {
    const id = randomUUID();
    const roda = rodaId ?? this.defaultRodaId();
    const { next } = this.db
      .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS next FROM channels WHERE roda_id IS ?")
      .get(roda) as { next: number };
    this.db
      .prepare("INSERT INTO channels (id, name, kind, position, created_at, roda_id) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, name, kind, next, Date.now(), roda);
    return this.channelById(id)!;
  }

  updateChannel(
    id: string,
    p: { name?: string; position?: number; roleIds?: string[] | null; categoryId?: string | null; userLimit?: number | null },
  ): Channel | null {
    if (p.categoryId !== undefined) this.db.prepare("UPDATE channels SET category_id = ? WHERE id = ?").run(p.categoryId, id);
    if (p.userLimit !== undefined) this.db.prepare("UPDATE channels SET user_limit = ? WHERE id = ?").run(p.userLimit, id);
    this.db
      .prepare("UPDATE channels SET name = COALESCE(?, name), position = COALESCE(?, position) WHERE id = ?")
      .run(p.name ?? null, p.position ?? null, id);
    if (p.roleIds !== undefined) {
      this.db.prepare("UPDATE channels SET role_ids = ? WHERE id = ?").run(p.roleIds?.length ? JSON.stringify(p.roleIds) : null, id);
    }
    return this.channelById(id);
  }

  /** Grava as posições na ordem dada (quem chama confere que são todas as salas da roda). */
  reorderChannels(ids: string[]): Channel[] {
    transaction(this.db, () => {
      const update = this.db.prepare("UPDATE channels SET position = ? WHERE id = ?");
      ids.forEach((id, position) => update.run(position, id));
    });
    return ids.map((id) => this.channelById(id)!);
  }

  /** Apaga o canal e devolve os IDs dos anexos que precisam sair do disco. */
  deleteChannel(id: string): string[] {
    return transaction(this.db, () => {
      const ids = (
        this.db
          .prepare(
            `SELECT a.id FROM attachments a JOIN messages m ON m.id = a.message_id WHERE m.channel_id = ?`,
          )
          .all(id) as { id: string }[]
      ).map((r) => r.id);
      this.db.prepare("DELETE FROM channels WHERE id = ?").run(id);
      return ids;
    });
  }

  // ---------- mensagens ----------

  listMessages(channelId: string, before: number | undefined, limit: number): Message[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM messages WHERE channel_id = ? AND id < ? AND thread_root IS NULL ORDER BY id DESC LIMIT ?`,
      )
      .all(channelId, before ?? Number.MAX_SAFE_INTEGER, limit) as unknown as MessageRow[];
    rows.reverse();
    return this.hydrate(rows);
  }

  /**
   * Faixa contínua para pular até uma mensagem antiga: tudo de `before` (exclusive) até `since`
   * (inclusive), mais `context` mensagens anteriores. Se a faixa passar de `max`, devolve só as
   * `max` mais novas (a mensagem procurada não vem; quem chamou avisa).
   */
  listMessagesSince(
    channelId: string,
    before: number | undefined,
    since: number,
    max: number = LIMITS.jumpMaxMessages,
    context: number = 20,
  ): { messages: Message[]; hasMore: boolean } {
    const top = before ?? Number.MAX_SAFE_INTEGER;
    const range = this.db
      .prepare(`SELECT * FROM messages WHERE channel_id = ? AND id < ? AND id >= ? AND thread_root IS NULL ORDER BY id DESC LIMIT ?`)
      .all(channelId, top, since, max) as unknown as MessageRow[];
    if (range.length === max) {
      range.reverse();
      return { messages: this.hydrate(range), hasMore: true };
    }
    const floor = range.at(-1)?.id ?? top;
    const older = this.db
      .prepare(`SELECT * FROM messages WHERE channel_id = ? AND id < ? AND thread_root IS NULL ORDER BY id DESC LIMIT ?`)
      .all(channelId, floor, context) as unknown as MessageRow[];
    const rows = [...range, ...older].reverse();
    return { messages: this.hydrate(rows), hasMore: older.length === context };
  }

  messageById(id: number): Message | null {
    const r = this.db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as MessageRow | undefined;
    return r ? this.hydrate([r])[0]! : null;
  }

  /**
   * Cria a mensagem e vincula os anexos numa transação.
   * Só vincula anexos enviados pelo próprio autor e ainda livres; devolve null se algum não puder.
   */
  createMessage(m: {
    channelId: string;
    authorId: string;
    content: string;
    attachmentIds: string[];
    replyTo?: number | null;
    /** Enquete: as respostas, se vale mais de uma e quando termina (a pergunta é o `content`). */
    poll?: { options: string[]; multiple: boolean; endsAt: number } | null;
    /** Cópia de uma mensagem de outra sala ou conversa: aparece "Encaminhada" e não menciona ninguém. */
    forwarded?: boolean;
    /** Resposta num tópico (fica fora da conversa principal). */
    threadRoot?: number | null;
  }): Message | null {
    return transaction(this.db, () => {
      const res = this.db
        .prepare(
          "INSERT INTO messages (channel_id, author_id, content, created_at, reply_to, forwarded, thread_root) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(m.channelId, m.authorId, m.content, Date.now(), m.replyTo ?? null, m.forwarded ? 1 : 0, m.threadRoot ?? null);
      const messageId = Number(res.lastInsertRowid);
      if (m.poll) {
        this.db.prepare("INSERT INTO polls (message_id, multiple, ends_at) VALUES (?, ?, ?)").run(messageId, m.poll.multiple ? 1 : 0, m.poll.endsAt);
        const option = this.db.prepare("INSERT INTO poll_options (message_id, position, text) VALUES (?, ?, ?)");
        m.poll.options.forEach((text, i) => option.run(messageId, i, text));
      }
      const link = this.db.prepare(
        "UPDATE attachments SET message_id = ? WHERE id = ? AND uploader_id = ? AND message_id IS NULL",
      );
      for (const attachmentId of new Set(m.attachmentIds)) {
        if (Number(link.run(messageId, attachmentId, m.authorId).changes) !== 1) {
          throw new AttachmentLinkError(attachmentId);
        }
      }
      return this.messageById(messageId);
    });
  }

  editMessage(id: number, content: string): Message | null {
    this.db.prepare("UPDATE messages SET content = ?, edited_at = ? WHERE id = ?").run(content, Date.now(), id);
    return this.messageById(id);
  }

  /** Fixa (agora) ou desafixa a mensagem; quem já estava fixada mantém a data de quando foi. */
  setPinned(id: number, pinned: boolean): Message | null {
    this.db
      .prepare(pinned ? "UPDATE messages SET pinned_at = COALESCE(pinned_at, ?) WHERE id = ?" : "UPDATE messages SET pinned_at = NULL WHERE id = ?")
      .run(...(pinned ? [Date.now(), id] : [id]));
    return this.messageById(id);
  }

  // ---------- chamadas da conversa no histórico ----------

  /** Alguém ligou na conversa: vira uma linha no histórico, aberta até a última pessoa sair. */
  startCall(channelId: string, callerId: string): Message {
    const res = this.db
      .prepare("INSERT INTO messages (channel_id, author_id, content, created_at, call_participants) VALUES (?, ?, '', ?, ?)")
      .run(channelId, callerId, Date.now(), JSON.stringify([callerId]));
    return this.messageById(Number(res.lastInsertRowid))!;
  }

  /** Entrou na chamada aberta da conversa. Devolve a linha atualizada (null: sem chamada aberta ou já estava). */
  joinCall(channelId: string, userId: string): Message | null {
    const open = this.openCall(channelId);
    if (!open) return null;
    const ids = JSON.parse(open.call_participants) as string[];
    if (ids.includes(userId)) return null;
    this.db.prepare("UPDATE messages SET call_participants = ? WHERE id = ?").run(JSON.stringify([...ids, userId]), open.id);
    return this.messageById(open.id);
  }

  /** A chamada ficou vazia: termina agora. Devolve a linha atualizada (null: não era chamada de conversa). */
  endCall(channelId: string): Message | null {
    const open = this.openCall(channelId);
    if (!open) return null;
    this.db.prepare("UPDATE messages SET call_ended_at = ? WHERE id = ?").run(Date.now(), open.id);
    return this.messageById(open.id);
  }

  /**
   * Ao subir: quem estava na chamada caiu junto com o servidor, então as abertas terminam agora.
   * shortcut: reiniciar no meio da chamada parte o histórico em duas linhas (quem volta liga de novo); se
   * incomodar, continuar a chamada aberta quando a primeira pessoa voltar logo depois do início.
   */
  endOpenCalls(): void {
    this.db.prepare("UPDATE messages SET call_ended_at = ? WHERE call_participants IS NOT NULL AND call_ended_at IS NULL").run(Date.now());
  }

  private openCall(channelId: string): { id: number; call_participants: string } | undefined {
    return this.db
      .prepare("SELECT id, call_participants FROM messages WHERE channel_id = ? AND call_participants IS NOT NULL AND call_ended_at IS NULL ORDER BY id DESC LIMIT 1")
      .get(channelId) as { id: number; call_participants: string } | undefined;
  }

  /** As respostas do tópico, em ordem. shortcut: no máximo as 500 primeiras; se um tópico passar disso, paginar. */
  threadMessages(rootId: number): Message[] {
    const rows = this.db.prepare("SELECT * FROM messages WHERE thread_root = ? ORDER BY id LIMIT 500").all(rootId) as unknown as MessageRow[];
    return this.hydrate(rows);
  }

  /** Para as mensagens da página que abriram tópico: quantas respostas, a última e quem respondeu por último. */
  private threadSummaries(ids: number[]): Map<number, ThreadSummary> {
    const result = new Map<number, ThreadSummary>();
    const marks = ids.map(() => "?").join(",");
    const rows = this.db
      .prepare(
        `SELECT thread_root AS root, COUNT(*) AS n, MAX(created_at) AS last FROM messages
         WHERE thread_root IN (${marks}) GROUP BY thread_root`,
      )
      .all(...ids) as { root: number; n: number; last: number }[];
    const authors = this.db.prepare(
      "SELECT author_id FROM messages WHERE thread_root = ? GROUP BY author_id ORDER BY MAX(id) DESC LIMIT 3",
    );
    for (const r of rows) {
      const participantIds = (authors.all(r.root) as { author_id: string }[]).map((a) => a.author_id);
      result.set(r.root, { count: Number(r.n), lastAt: Number(r.last), participantIds });
    }
    return result;
  }

  /** As fixadas da sala ou conversa, da fixada por último para a primeira. */
  pinnedMessages(channelId: string): Message[] {
    const rows = this.db
      .prepare("SELECT * FROM messages WHERE channel_id = ? AND pinned_at IS NOT NULL ORDER BY pinned_at DESC, id DESC")
      .all(channelId) as unknown as MessageRow[];
    return this.hydrate(rows);
  }

  pinnedCount(channelId: string): number {
    return Number(
      (this.db.prepare("SELECT COUNT(*) AS n FROM messages WHERE channel_id = ? AND pinned_at IS NOT NULL").get(channelId) as { n: number }).n,
    );
  }

  /** Apaga a mensagem e devolve os IDs dos anexos a remover do disco. */
  deleteMessage(id: number): string[] {
    return transaction(this.db, () => {
      const ids = (
        this.db.prepare("SELECT id FROM attachments WHERE message_id = ?").all(id) as { id: string }[]
      ).map((r) => r.id);
      this.db.prepare("DELETE FROM messages WHERE id = ?").run(id);
      return ids;
    });
  }

  // ---------- reações ----------

  /** Idempotente: reagir de novo com o mesmo emoji não duplica. */
  addReaction(messageId: number, userId: string, emoji: string): ReactionResult {
    return transaction(this.db, () => {
      const exists = this.db
        .prepare("SELECT 1 FROM reactions WHERE message_id = ? AND emoji = ? AND user_id = ?")
        .get(messageId, emoji, userId);
      if (exists) return "exists";
      const emojiInUse = this.db
        .prepare("SELECT 1 FROM reactions WHERE message_id = ? AND emoji = ? LIMIT 1")
        .get(messageId, emoji);
      if (!emojiInUse) {
        const { n } = this.db
          .prepare("SELECT COUNT(DISTINCT emoji) AS n FROM reactions WHERE message_id = ?")
          .get(messageId) as { n: number };
        if (n >= LIMITS.reactionsPerMessage) return "limit";
      }
      this.db
        .prepare("INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)")
        .run(messageId, userId, emoji, Date.now());
      return "added";
    });
  }

  /** Devolve true se havia a reação. */
  removeReaction(messageId: number, userId: string, emoji: string): boolean {
    const res = this.db
      .prepare("DELETE FROM reactions WHERE message_id = ? AND emoji = ? AND user_id = ?")
      .run(messageId, emoji, userId);
    return Number(res.changes) > 0;
  }

  reactionsFor(messageId: number): Reaction[] {
    return this.reactionsByMessage([messageId]).get(messageId) ?? [];
  }

  private reactionsByMessage(ids: number[]): Map<number, Reaction[]> {
    const out = new Map<number, Reaction[]>();
    if (ids.length === 0) return out;
    const rows = this.db
      .prepare(
        `SELECT message_id, emoji, user_id FROM reactions WHERE message_id IN (${ids.map(() => "?").join(",")})
         ORDER BY created_at, rowid`,
      )
      .all(...ids) as { message_id: number; emoji: string; user_id: string }[];
    // Map preserva a ordem de inserção: cada emoji fica na posição de quem reagiu primeiro.
    const grouped = new Map<number, Map<string, string[]>>();
    for (const r of rows) {
      const byEmoji = grouped.get(r.message_id) ?? new Map<string, string[]>();
      const users = byEmoji.get(r.emoji) ?? [];
      users.push(r.user_id);
      byEmoji.set(r.emoji, users);
      grouped.set(r.message_id, byEmoji);
    }
    for (const [messageId, byEmoji] of grouped) {
      out.set(messageId, [...byEmoji].map(([emoji, userIds]) => ({ emoji, userIds })));
    }
    return out;
  }

  // ---------- busca ----------

  private ftsAvailable: boolean | null = null;

  /** Mensagens que contêm todas as palavras (mais novas primeiro). GIFs ficam de fora. */
  search(opts: { terms: string[]; userId: string; channelId?: string; before?: number; limit: number }): SearchResult[] {
    const { terms, userId, channelId, before, limit } = opts;
    this.ftsAvailable ??= !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'messages_fts'").get();
    // só salas que a pessoa vê e conversas de que participa
    const visible = this.listChannelsFor(this.userById(userId)!).map((c) => c.id);
    const filters = [
      "m.content NOT LIKE 'https://%giphy.com/%'",
      `(m.channel_id IN (SELECT value FROM json_each(?))
        OR m.channel_id IN (SELECT channel_id FROM channel_members WHERE user_id = ?))`,
    ];
    const params: (string | number)[] = [JSON.stringify(visible), userId];
    if (channelId) {
      filters.push("m.channel_id = ?");
      params.push(channelId);
    }
    if (before) {
      filters.push("m.id < ?");
      params.push(before);
    }

    let rows: (MessageRow & { snip: string })[];
    if (this.ftsAvailable) {
      const match = ftsQuery(terms);
      if (!match) return [];
      rows = this.db
        .prepare(
          `SELECT m.*, snippet(messages_fts, 0, ?, ?, '…', 14) AS snip
           FROM messages_fts JOIN messages m ON m.id = messages_fts.rowid
           WHERE messages_fts MATCH ? AND ${filters.join(" AND ")}
           ORDER BY m.id DESC LIMIT ?`,
        )
        .all(MARK_START, MARK_END, match, ...params, limit) as unknown as (MessageRow & { snip: string })[];
    } else {
      const likes = terms.map(() => "m.content LIKE ? ESCAPE '\\'");
      const likeParams = terms.map((t) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      rows = (
        this.db
          .prepare(
            `SELECT m.* FROM messages m WHERE ${[...likes, ...filters].join(" AND ")} ORDER BY m.id DESC LIMIT ?`,
          )
          .all(...likeParams, ...params, limit) as unknown as MessageRow[]
      ).map((r) => ({ ...r, snip: makeSnippet(r.content, terms) }));
    }
    const messages = this.hydrate(rows);
    return messages.map((message, i) => ({ message, snippet: rows[i]!.snip }));
  }

  // ---------- erros reportados pelos navegadores (e o feedback, que mora na mesma tabela) ----------

  /** Criador do site: a primeira conta admin. O feedback da tela inicial é só dele. */
  siteOwnerId(): string | null {
    const row = this.db
      .prepare("SELECT id FROM users WHERE role = 'admin' AND removed_at IS NULL ORDER BY created_at, id LIMIT 1")
      .get() as { id: string } | undefined;
    return row?.id ?? null;
  }

  /** Erros automáticos e feedback são listas separadas: cada uma guarda as suas últimas 500 entradas. */
  insertClientError(e: {
    userId: string;
    kind: ClientErrorKind;
    message: string;
    detail: string;
    userAgent: string;
    context: Record<string, string | number | boolean>;
  }): ClientErrorEntry {
    return transaction(this.db, () => {
      const res = this.db
        .prepare(
          `INSERT INTO client_errors (user_id, kind, message, detail, user_agent, context, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(e.userId, e.kind, e.message, e.detail, e.userAgent, JSON.stringify(e.context), Date.now());
      // uma enxurrada de erros não pode apagar feedback (nem o contrário)
      const fb = e.kind === "feedback" ? 1 : 0;
      this.db
        .prepare(
          `DELETE FROM client_errors WHERE (kind = 'feedback') = ? AND id NOT IN
             (SELECT id FROM client_errors WHERE (kind = 'feedback') = ? ORDER BY id DESC LIMIT ?)`,
        )
        .run(fb, fb, CLIENT_ERRORS_KEEP);
      return this.listClientErrors(1, fb === 1).find((x) => x.id === Number(res.lastInsertRowid))!;
    });
  }

  latestClientErrorId(feedback = false): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(id), 0) AS id FROM client_errors WHERE (kind = 'feedback') = ?")
      .get(feedback ? 1 : 0) as { id: number };
    return Number(row.id);
  }

  listClientErrors(limit = 200, feedback = false): ClientErrorEntry[] {
    const rows = this.db
      .prepare("SELECT * FROM client_errors WHERE (kind = 'feedback') = ? ORDER BY id DESC LIMIT ?")
      .all(feedback ? 1 : 0, limit) as {
      id: number;
      user_id: string;
      kind: ClientErrorKind;
      message: string;
      detail: string;
      user_agent: string;
      context: string;
      created_at: number;
      done_at: number | null;
    }[];
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      kind: r.kind,
      message: r.message,
      detail: r.detail,
      userAgent: r.user_agent,
      context: safeJson(r.context),
      createdAt: r.created_at,
      doneAt: r.done_at,
    }));
  }

  clearClientErrors(feedback = false): void {
    this.db.prepare("DELETE FROM client_errors WHERE (kind = 'feedback') = ?").run(feedback ? 1 : 0);
  }

  /** Marca o feedback como implementado. null = não existe ou já estava marcado (não avisa duas vezes). */
  markFeedbackDone(id: number): ClientErrorEntry | null {
    const res = this.db
      .prepare("UPDATE client_errors SET done_at = ? WHERE id = ? AND kind = 'feedback' AND done_at IS NULL")
      .run(Date.now(), id);
    if (!res.changes) return null;
    return this.listClientErrors(CLIENT_ERRORS_KEEP, true).find((e) => e.id === id) ?? null;
  }

  // ---------- avisos guardados para a pessoa ----------

  addNotice(userId: string, text: string): UserNotice {
    const createdAt = Date.now();
    const res = this.db.prepare("INSERT INTO notices (user_id, text, created_at) VALUES (?, ?, ?)").run(userId, text, createdAt);
    return { id: Number(res.lastInsertRowid), text, createdAt };
  }

  listNotices(userId: string): UserNotice[] {
    return this.db
      .prepare("SELECT id, text, created_at AS createdAt FROM notices WHERE user_id = ? ORDER BY id")
      .all(userId) as unknown as UserNotice[];
  }

  deleteNotice(userId: string, id: number): boolean {
    return this.db.prepare("DELETE FROM notices WHERE id = ? AND user_id = ?").run(id, userId).changes > 0;
  }

  // ---------- moedas e loja ----------

  wallet(userId: string): Wallet {
    const row = this.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId) as { coins: number } | undefined;
    const items = this.db.prepare("SELECT item FROM user_items WHERE user_id = ? ORDER BY bought_at").all(userId) as { item: string }[];
    return { coins: Number(row?.coins ?? 0), items: items.map((i) => i.item) };
  }

  /**
   * Bônus do dia (`day` = "2026-11-24"): só o primeiro pedido do dia ganha, e ganha mais se ontem também pegou.
   * Devolve quanto veio e há quantos dias seguidos (null = já pegou hoje).
   */
  claimDaily(userId: string, day: string): { coins: number; streak: number } | null {
    return transaction(this.db, () => {
      const row = this.db.prepare("SELECT daily_on, streak FROM users WHERE id = ?").get(userId) as
        | { daily_on: string | null; streak: number }
        | undefined;
      if (!row || row.daily_on === day) return null;
      const yesterday = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
      const streak = row.daily_on === yesterday ? Number(row.streak) + 1 : 1;
      const coins = dailyCoins(streak);
      this.db.prepare("UPDATE users SET coins = coins + ?, daily_on = ?, streak = ? WHERE id = ?").run(coins, day, streak, userId);
      return { coins, streak };
    });
  }

  /** Um minuto de call ou uma mensagem: soma a moeda até o teto do dia (o contador zera quando o dia muda). */
  addCappedCoin(userId: string, day: string, kind: "voice" | "message"): boolean {
    const [on, count, amount, max] =
      kind === "voice"
        ? ["voice_on", "voice_coins", COINS.perVoiceMinute, COINS.voiceDailyMax]
        : ["message_on", "message_coins", COINS.perMessage, COINS.messageDailyMax];
    // só aqui o SQL leva nome de coluna no texto: vem da lista fixa acima, nunca da pessoa
    return (
      this.db
        .prepare(
          `UPDATE users SET
             coins = coins + ?,
             ${count} = CASE WHEN ${on} = ? THEN ${count} + ? ELSE ? END,
             ${on} = ?
           WHERE id = ? AND (${on} IS NOT ? OR ${count} < ?)`,
        )
        .run(amount, day, amount, amount, day, userId, day, max).changes > 0
    );
  }

  addCoins(userId: string, amount: number): void {
    this.db.prepare("UPDATE users SET coins = coins + ? WHERE id = ?").run(amount, userId);
  }

  /** Compra: desconta e guarda o item juntos, ou nada acontece. */
  buyItem(userId: string, item: string, price: number): "ok" | "owned" | "poor" {
    return transaction(this.db, () => {
      if (this.db.prepare("SELECT 1 FROM user_items WHERE user_id = ? AND item = ?").get(userId, item)) return "owned";
      const paid = this.db.prepare("UPDATE users SET coins = coins - ? WHERE id = ? AND coins >= ?").run(price, userId, price);
      if (!paid.changes) return "poor";
      this.db.prepare("INSERT INTO user_items (user_id, item, bought_at) VALUES (?, ?, ?)").run(userId, item, Date.now());
      return "ok";
    });
  }

  /**
   * Compra o que falta do conjunto, com desconto, de uma vez: o preço é calculado dentro da transação,
   * sobre o que a pessoa tem agora (uma compra avulsa em outra aba não faz cobrar peça repetida).
   */
  buyBundle(userId: string, bundle: ShopBundle): { result: "ok" | "owned" | "poor"; price: number } {
    return transaction(this.db, () => {
      const owned = (this.db.prepare("SELECT item FROM user_items WHERE user_id = ?").all(userId) as { item: string }[]).map((r) => r.item);
      const { missing, price } = bundlePrice(bundle, owned);
      if (!missing.length) return { result: "owned", price: 0 };
      const paid = this.db.prepare("UPDATE users SET coins = coins - ? WHERE id = ? AND coins >= ?").run(price, userId, price);
      if (!paid.changes) return { result: "poor", price };
      const add = this.db.prepare("INSERT INTO user_items (user_id, item, bought_at) VALUES (?, ?, ?)");
      const now = Date.now();
      missing.forEach((item, i) => add.run(userId, item.id, now + i));
      return { result: "ok", price };
    });
  }

  // ---------- soundboard ----------

  /** Mesa da turma mais a mesa pessoal de `userId` (a dos outros não aparece). */
  listSounds(userId: string | null = null): SoundboardSound[] {
    return (
      this.db.prepare("SELECT * FROM sounds WHERE personal = 0 OR uploader_id = ? ORDER BY created_at").all(userId ?? "") as unknown as SoundRow[]
    ).map(toSound);
  }

  soundById(id: string): (SoundboardSound & { mime: string }) | null {
    const r = this.db.prepare("SELECT * FROM sounds WHERE id = ?").get(id) as SoundRow | undefined;
    return r ? { ...toSound(r), mime: r.mime } : null;
  }

  /** Sons da mesa da turma, ou da mesa pessoal de `personalOf`. */
  countSounds(personalOf?: string): number {
    const r = personalOf
      ? this.db.prepare("SELECT COUNT(*) AS n FROM sounds WHERE personal = 1 AND uploader_id = ?").get(personalOf)
      : this.db.prepare("SELECT COUNT(*) AS n FROM sounds WHERE personal = 0").get();
    return (r as { n: number }).n;
  }

  insertSound(s: { id: string; name: string; emoji: string; uploaderId: string; mime: string; size: number; personal: boolean }): SoundboardSound {
    this.db
      .prepare("INSERT INTO sounds (id, name, emoji, uploader_id, mime, size, created_at, personal) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(s.id, s.name, s.emoji, s.uploaderId, s.mime, s.size, Date.now(), s.personal ? 1 : 0);
    return this.soundById(s.id)!;
  }

  deleteSound(id: string): boolean {
    return Number(this.db.prepare("DELETE FROM sounds WHERE id = ?").run(id).changes) > 0;
  }

  allSoundIds(): Set<string> {
    return new Set((this.db.prepare("SELECT id FROM sounds").all() as { id: string }[]).map((r) => r.id));
  }

  // ---------- figurinhas ----------
  // A imagem mora na pasta das fotos e sai por /api/avatars/:id.
  // shortcut: a figurinha nunca é apagada (mensagens antigas a usam), mesmo sem ninguém com ela salva; limpar se o disco apertar.

  /** As que a pessoa criou ou favoritou, das mais novas para as mais antigas. */
  myStickerIds(userId: string): string[] {
    const rows = this.db.prepare("SELECT sticker_id FROM user_stickers WHERE user_id = ? ORDER BY added_at DESC").all(userId);
    return (rows as { sticker_id: string }[]).map((r) => r.sticker_id);
  }

  stickerExists(id: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM stickers WHERE id = ?").get(id);
  }

  // ---------- emojis da roda (a imagem mora na pasta das fotos, com o mesmo id) ----------

  rodaEmojis(rodaId: string): RodaEmoji[] {
    const rows = this.db.prepare("SELECT id, name FROM roda_emojis WHERE roda_id = ? ORDER BY name").all(rodaId) as {
      id: string;
      name: string;
    }[];
    return rows.map((r) => ({ id: r.id, name: r.name, url: avatarUrl(r.id) }));
  }

  /** false se a roda já tem um emoji com esse nome. */
  insertRodaEmoji(e: { id: string; rodaId: string; name: string; mime: string; createdBy: string }): boolean {
    const res = this.db
      .prepare("INSERT OR IGNORE INTO roda_emojis (id, roda_id, name, mime, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(e.id, e.rodaId, e.name, e.mime, e.createdBy, Date.now());
    return Number(res.changes) === 1;
  }

  /** Apaga o emoji da roda; devolve se existia (a imagem fica com quem chama). */
  deleteRodaEmoji(rodaId: string, id: string): boolean {
    return Number(this.db.prepare("DELETE FROM roda_emojis WHERE roda_id = ? AND id = ?").run(rodaId, id).changes) === 1;
  }

  // ---------- eventos marcados na roda ----------

  /** Os que vão acontecer e os que começaram há até 3 h ("acontecendo agora"), do mais próximo. */
  rodaEvents(rodaId: string, now = Date.now()): RodaEvent[] {
    const rows = this.db
      .prepare("SELECT * FROM roda_events WHERE roda_id = ? AND starts_at > ? ORDER BY starts_at, created_at")
      .all(rodaId, now - EVENT_SHOWN_AFTER_START_MS) as unknown as EventRow[];
    return this.hydrateEvents(rows);
  }

  rodaEventById(id: string): (RodaEvent & { rodaId: string }) | null {
    const r = this.db.prepare("SELECT * FROM roda_events WHERE id = ?").get(id) as EventRow | undefined;
    return r ? { ...this.hydrateEvents([r])[0]!, rodaId: r.roda_id } : null;
  }

  /** Cria o evento com quem marcou já dizendo "Vou". */
  insertRodaEvent(e: { rodaId: string; title: string; description: string; startsAt: number; channelId: string | null; createdBy: string }): string {
    const id = randomUUID();
    transaction(this.db, () => {
      this.db
        .prepare(
          "INSERT INTO roda_events (id, roda_id, channel_id, title, description, starts_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(id, e.rodaId, e.channelId, e.title, e.description, e.startsAt, e.createdBy, Date.now());
      this.setGoing(id, e.createdBy, true);
    });
    return id;
  }

  deleteRodaEvent(id: string): void {
    this.db.prepare("DELETE FROM roda_events WHERE id = ?").run(id);
  }

  setGoing(eventId: string, userId: string, going: boolean): void {
    this.db
      .prepare(
        going
          ? "INSERT OR IGNORE INTO roda_event_going (event_id, user_id, created_at) VALUES (?, ?, ?)"
          : "DELETE FROM roda_event_going WHERE event_id = ? AND user_id = ?",
      )
      .run(...(going ? [eventId, userId, Date.now()] : [eventId, userId]));
  }

  /**
   * Os que chegaram na hora e ainda não avisaram: ficam marcados como avisados. Se o servidor ficou fora
   * do ar e o evento começou há mais de 15 min, só marca (aviso atrasado confunde mais do que ajuda).
   */
  takeDueEvents(now = Date.now()): (RodaEvent & { rodaId: string })[] {
    return transaction(this.db, () => {
      const rows = this.db.prepare("SELECT * FROM roda_events WHERE notified = 0 AND starts_at <= ?").all(now) as unknown as EventRow[];
      if (rows.length === 0) return [];
      this.db.prepare("UPDATE roda_events SET notified = 1 WHERE notified = 0 AND starts_at <= ?").run(now);
      const fresh = rows.filter((r) => r.starts_at > now - 15 * 60_000);
      const events = this.hydrateEvents(fresh);
      return events.map((e, i) => ({ ...e, rodaId: fresh[i]!.roda_id }));
    });
  }

  private hydrateEvents(rows: EventRow[]): RodaEvent[] {
    const going = this.db.prepare("SELECT user_id FROM roda_event_going WHERE event_id = ? ORDER BY created_at");
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      startsAt: r.starts_at,
      channelId: r.channel_id,
      createdBy: r.created_by,
      goingIds: (going.all(r.id) as { user_id: string }[]).map((g) => g.user_id),
    }));
  }

  /** Cria e já põe nas figurinhas de quem criou. */
  insertSticker(id: string, creatorId: string, mime: string): void {
    const now = Date.now();
    this.db.prepare("INSERT INTO stickers (id, creator_id, mime, created_at) VALUES (?, ?, ?, ?)").run(id, creatorId, mime, now);
    this.addSticker(creatorId, id, now);
  }

  addSticker(userId: string, stickerId: string, at = Date.now()): void {
    this.db.prepare("INSERT OR IGNORE INTO user_stickers (user_id, sticker_id, added_at) VALUES (?, ?, ?)").run(userId, stickerId, at);
  }

  removeSticker(userId: string, stickerId: string): void {
    this.db.prepare("DELETE FROM user_stickers WHERE user_id = ? AND sticker_id = ?").run(userId, stickerId);
  }

  // ---------- segurança da conta (nada disso vai no perfil público) ----------

  accountSecrets(userId: string): { email: string | null; totpSecret: string | null; totpPending: string | null; totpLastStep: number | null } {
    const r = this.db.prepare("SELECT email, totp_secret, totp_pending, totp_last_step FROM users WHERE id = ?").get(userId) as
      | { email: string | null; totp_secret: string | null; totp_pending: string | null; totp_last_step: number | null }
      | undefined;
    return { email: r?.email ?? null, totpSecret: r?.totp_secret ?? null, totpPending: r?.totp_pending ?? null, totpLastStep: r?.totp_last_step ?? null };
  }

  userByEmail(email: string): UserRecord | null {
    const r = this.db.prepare("SELECT * FROM users WHERE email = ? AND removed_at IS NULL").get(email) as UserRow | undefined;
    return r ? toUser(r) : null;
  }

  setEmail(userId: string, email: string | null): void {
    this.db.prepare("UPDATE users SET email = ? WHERE id = ?").run(email, userId);
  }

  /** Um código por finalidade: pedir outro substitui o anterior (e zera as tentativas). */
  saveAuthCode(userId: string, purpose: AuthCodePurpose, email: string, codeHash: string, expiresAt: number): void {
    this.db
      .prepare("INSERT OR REPLACE INTO auth_codes (user_id, purpose, email, code_hash, expires_at, attempts) VALUES (?, ?, ?, ?, ?, 0)")
      .run(userId, purpose, email, codeHash, expiresAt);
  }

  authCode(userId: string, purpose: AuthCodePurpose): { email: string; codeHash: string; expiresAt: number; attempts: number } | null {
    const r = this.db.prepare("SELECT email, code_hash, expires_at, attempts FROM auth_codes WHERE user_id = ? AND purpose = ?").get(userId, purpose) as
      | { email: string; code_hash: string; expires_at: number; attempts: number }
      | undefined;
    return r ? { email: r.email, codeHash: r.code_hash, expiresAt: r.expires_at, attempts: r.attempts } : null;
  }

  countAuthCodeAttempt(userId: string, purpose: AuthCodePurpose): void {
    this.db.prepare("UPDATE auth_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?").run(userId, purpose);
  }

  deleteAuthCode(userId: string, purpose: AuthCodePurpose): void {
    this.db.prepare("DELETE FROM auth_codes WHERE user_id = ? AND purpose = ?").run(userId, purpose);
  }

  /** Segredo gerado mas ainda não confirmado com um código do app. */
  setTotpPending(userId: string, secret: string | null): void {
    this.db.prepare("UPDATE users SET totp_pending = ? WHERE id = ?").run(secret, userId);
  }

  enableTotp(userId: string, secret: string, recoveryHashes: string[]): void {
    transaction(this.db, () => {
      this.db.prepare("UPDATE users SET totp_secret = ?, totp_pending = NULL, totp_last_step = NULL WHERE id = ?").run(secret, userId);
      this.db.prepare("DELETE FROM recovery_codes WHERE user_id = ?").run(userId);
      const insert = this.db.prepare("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)");
      for (const hash of recoveryHashes) insert.run(userId, hash);
    });
  }

  disableTotp(userId: string): void {
    transaction(this.db, () => {
      this.db.prepare("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL WHERE id = ?").run(userId);
      this.db.prepare("DELETE FROM recovery_codes WHERE user_id = ?").run(userId);
    });
  }

  /** Último código do app aceito: o mesmo não serve de novo (quem viu por cima do ombro não reaproveita). */
  setTotpLastStep(userId: string, step: number): void {
    this.db.prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").run(step, userId);
  }

  useRecoveryCode(userId: string, codeHash: string): boolean {
    return Number(this.db.prepare("DELETE FROM recovery_codes WHERE user_id = ? AND code_hash = ?").run(userId, codeHash).changes) > 0;
  }

  // ---------- bloqueios ----------

  blockedIds(userId: string): string[] {
    const rows = this.db.prepare("SELECT blocked_id FROM blocks WHERE blocker_id = ? ORDER BY created_at").all(userId);
    return (rows as { blocked_id: string }[]).map((r) => r.blocked_id);
  }

  block(blockerId: string, blockedId: string): void {
    this.db.prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(blockerId, blockedId, Date.now());
  }

  unblock(blockerId: string, blockedId: string): void {
    this.db.prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(blockerId, blockedId);
  }

  // ---------- silenciar e avisos ----------

  /** O que a pessoa silenciou (ainda valendo) e o aviso que escolheu por roda, sala, conversa ou pessoa. */
  notifyPrefs(userId: string): NotifyPref[] {
    const rows = this.db
      .prepare("SELECT target_id, muted_until, level FROM notify_prefs WHERE user_id = ? AND (level IS NOT NULL OR muted_until > ?)")
      .all(userId, Date.now()) as { target_id: string; muted_until: number | null; level: NotifyLevel | null }[];
    return rows.map((r) => ({ targetId: r.target_id, mutedUntil: r.muted_until, level: r.level }));
  }

  /** null nos dois apaga (volta ao padrão). */
  setNotifyPref(userId: string, pref: NotifyPref): void {
    if (pref.mutedUntil === null && pref.level === null) {
      this.db.prepare("DELETE FROM notify_prefs WHERE user_id = ? AND target_id = ?").run(userId, pref.targetId);
      return;
    }
    this.db
      .prepare("INSERT OR REPLACE INTO notify_prefs (user_id, target_id, muted_until, level) VALUES (?, ?, ?, ?)")
      .run(userId, pref.targetId, pref.mutedUntil, pref.level);
  }

  // ---------- push (app Android) ----------

  /** Guarda o aparelho na sessão atual; o mesmo token vindo de outra sessão (trocou de conta) muda de dono. */
  savePushToken(token: string, sessionHash: string, userId: string, mode: NotifyLevel): void {
    this.db
      .prepare("INSERT OR REPLACE INTO push_tokens (token, session_hash, user_id, mode, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(token, sessionHash, userId, mode, Date.now());
  }

  pushTokens(userId: string): { token: string; mode: NotifyLevel }[] {
    return this.db.prepare("SELECT token, mode FROM push_tokens WHERE user_id = ?").all(userId) as { token: string; mode: NotifyLevel }[];
  }

  deletePushToken(token: string): void {
    this.db.prepare("DELETE FROM push_tokens WHERE token = ?").run(token);
  }

  isBlockedEitherWay(a: string, b: string): boolean {
    return !!this.db
      .prepare("SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)")
      .get(a, b, b, a);
  }

  // ---------- denúncias ----------

  insertReport(r: Omit<Report, "id" | "createdAt" | "doneAt">): Report {
    const res = this.db
      .prepare(
        "INSERT INTO reports (reporter_id, target_user_id, message_id, channel_id, content, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(r.reporterId, r.targetUserId, r.messageId, r.channelId, r.content, r.reason, Date.now());
    return this.reportById(Number(res.lastInsertRowid))!;
  }

  reportById(id: number): Report | null {
    const r = this.db.prepare("SELECT * FROM reports WHERE id = ?").get(id) as ReportRow | undefined;
    return r ? toReport(r) : null;
  }

  /** As em aberto primeiro, depois as resolvidas; das mais novas para as mais antigas. */
  listReports(limit = 200): Report[] {
    const rows = this.db.prepare("SELECT * FROM reports ORDER BY done_at IS NOT NULL, id DESC LIMIT ?").all(limit);
    return (rows as unknown as ReportRow[]).map(toReport);
  }

  markReportDone(id: number): Report | null {
    const res = this.db.prepare("UPDATE reports SET done_at = ? WHERE id = ? AND done_at IS NULL").run(Date.now(), id);
    return Number(res.changes) > 0 ? this.reportById(id) : null;
  }

  openReportCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM reports WHERE done_at IS NULL").get() as { n: number }).n;
  }

  // ---------- valores do sistema ----------

  getMeta(key: string): string | null {
    const r = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return r?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  private hydrate(rows: MessageRow[]): Message[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => "?").join(",");
    const atts = this.db
      .prepare(`SELECT * FROM attachments WHERE message_id IN (${placeholders}) ORDER BY created_at`)
      .all(...ids) as unknown as AttachmentRow[];
    const byMessage = new Map<number, Attachment[]>();
    for (const a of atts) {
      const list = byMessage.get(a.message_id!) ?? [];
      list.push(publicAttachment(toAttachment(a)));
      byMessage.set(a.message_id!, list);
    }
    const reactions = this.reactionsByMessage(ids);
    const polls = this.pollsByMessage(ids);
    const threads = this.threadSummaries(ids);
    const replies = this.references(rows.map((r) => r.reply_to).filter((id): id is number => id !== null));
    return rows.map((r) => ({
      id: r.id,
      channelId: r.channel_id,
      authorId: r.author_id,
      content: r.content,
      createdAt: r.created_at,
      editedAt: r.edited_at,
      attachments: byMessage.get(r.id) ?? [],
      reactions: reactions.get(r.id) ?? [],
      replyTo: r.reply_to === null ? null : (replies.get(r.reply_to) ?? deletedReference(r.reply_to)),
      pinnedAt: r.pinned_at ?? null,
      poll: polls.get(r.id) ?? null,
      forwarded: r.forwarded === 1,
      threadRoot: r.thread_root ?? null,
      thread: threads.get(r.id) ?? null,
      call: r.call_participants === null ? null : { endedAt: r.call_ended_at ?? null, participantIds: JSON.parse(r.call_participants) as string[] },
    }));
  }

  /** Enquetes da página, com as respostas e quem votou em cada (três consultas para a página inteira). */
  private pollsByMessage(ids: number[]): Map<number, Poll> {
    const result = new Map<number, Poll>();
    const rows = this.db
      .prepare(`SELECT message_id, multiple, ends_at FROM polls WHERE message_id IN (${ids.map(() => "?").join(",")})`)
      .all(...ids) as { message_id: number; multiple: number; ends_at: number }[];
    if (rows.length === 0) return result;
    const pollIds = rows.map((r) => r.message_id);
    const marks = pollIds.map(() => "?").join(",");
    const votes = this.db
      .prepare(
        `SELECT v.option_id, v.user_id FROM poll_votes v JOIN poll_options o ON o.id = v.option_id
         WHERE o.message_id IN (${marks}) ORDER BY v.created_at`,
      )
      .all(...pollIds) as { option_id: number; user_id: string }[];
    const voters = new Map<number, string[]>();
    for (const v of votes) voters.set(v.option_id, [...(voters.get(v.option_id) ?? []), v.user_id]);
    for (const r of rows) result.set(r.message_id, { options: [], multiple: r.multiple === 1, endsAt: Number(r.ends_at) });
    const options = this.db
      .prepare(`SELECT id, message_id, text FROM poll_options WHERE message_id IN (${marks}) ORDER BY position`)
      .all(...pollIds) as { id: number; message_id: number; text: string }[];
    for (const o of options) result.get(o.message_id)!.options.push({ id: o.id, text: o.text, voterIds: voters.get(o.id) ?? [] });
    return result;
  }

  /**
   * Troca o voto da pessoa pelas respostas escolhidas (vazio tira o voto). "closed": a enquete já
   * terminou; "invalid": resposta de outra enquete ou mais de uma onde só vale uma.
   */
  votePoll(messageId: number, userId: string, optionIds: number[]): "ok" | "closed" | "invalid" {
    const poll = this.db.prepare("SELECT multiple, ends_at FROM polls WHERE message_id = ?").get(messageId) as
      | { multiple: number; ends_at: number }
      | undefined;
    if (!poll) return "invalid";
    if (Number(poll.ends_at) <= Date.now()) return "closed";
    const chosen = [...new Set(optionIds)];
    const valid = new Set(
      (this.db.prepare("SELECT id FROM poll_options WHERE message_id = ?").all(messageId) as { id: number }[]).map((r) => r.id),
    );
    if ((poll.multiple !== 1 && chosen.length > 1) || chosen.some((id) => !valid.has(id))) return "invalid";
    transaction(this.db, () => {
      this.db
        .prepare("DELETE FROM poll_votes WHERE user_id = ? AND option_id IN (SELECT id FROM poll_options WHERE message_id = ?)")
        .run(userId, messageId);
      const vote = this.db.prepare("INSERT INTO poll_votes (option_id, user_id, created_at) VALUES (?, ?, ?)");
      for (const id of chosen) vote.run(id, userId, Date.now());
    });
    return "ok";
  }

  /** Encerra a enquete agora (se já terminou, nada muda). */
  endPoll(messageId: number): void {
    this.db.prepare("UPDATE polls SET ends_at = MIN(ends_at, ?) WHERE message_id = ?").run(Date.now(), messageId);
  }

  /** Resumos das mensagens citadas em respostas (uma consulta para a página inteira). */
  private references(ids: number[]): Map<number, MessageReference> {
    const out = new Map<number, MessageReference>();
    const unique = [...new Set(ids)];
    if (unique.length === 0) return out;
    const placeholders = unique.map(() => "?").join(",");
    const rows = this.db
      .prepare(
        `SELECT m.id, m.author_id, substr(m.content, 1, ${REPLY_PREVIEW_CHARS}) AS content,
                (SELECT COUNT(*) FROM attachments a WHERE a.message_id = m.id) AS attachments
         FROM messages m WHERE m.id IN (${placeholders})`,
      )
      .all(...unique) as { id: number; author_id: string; content: string; attachments: number }[];
    for (const r of rows) {
      out.set(r.id, { id: r.id, deleted: false, authorId: r.author_id, content: r.content, attachmentCount: r.attachments });
    }
    return out;
  }

  // ---------- anexos ----------

  insertAttachment(a: {
    id: string;
    uploaderId: string;
    filename: string;
    mime: string;
    size: number;
    inline: boolean;
  }): Attachment {
    this.db
      .prepare(
        `INSERT INTO attachments (id, uploader_id, filename, mime, size, inline, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(a.id, a.uploaderId, a.filename, a.mime, a.size, a.inline ? 1 : 0, Date.now());
    return publicAttachment(this.attachmentById(a.id)!);
  }

  attachmentById(id: string): AttachmentRecord | null {
    const r = this.db.prepare("SELECT * FROM attachments WHERE id = ?").get(id) as AttachmentRow | undefined;
    return r ? toAttachment(r) : null;
  }

  /** Remove anexos enviados mas nunca usados numa mensagem, mais antigos que `olderThanMs`. */
  deleteOrphanAttachments(olderThanMs: number): string[] {
    return transaction(this.db, () => {
      const cutoff = Date.now() - olderThanMs;
      const ids = (
        this.db
          .prepare("SELECT id FROM attachments WHERE message_id IS NULL AND created_at < ?")
          .all(cutoff) as { id: string }[]
      ).map((r) => r.id);
      this.db.prepare("DELETE FROM attachments WHERE message_id IS NULL AND created_at < ?").run(cutoff);
      return ids;
    });
  }

  allAttachmentIds(): Set<string> {
    return new Set((this.db.prepare("SELECT id FROM attachments").all() as { id: string }[]).map((r) => r.id));
  }
}

function safeJson(text: string): Record<string, string | number | boolean> {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" ? (v as Record<string, string | number | boolean>) : {};
  } catch {
    return {};
  }
}

const deletedReference = (id: number): MessageReference => ({
  id,
  deleted: true,
  authorId: null,
  content: "",
  attachmentCount: 0,
});

export class AttachmentLinkError extends Error {
  constructor(readonly attachmentId: string) {
    super(`Anexo inválido: ${attachmentId}`);
  }
}
