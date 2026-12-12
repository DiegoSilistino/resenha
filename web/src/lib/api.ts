import type {
  AccountSecurity,
  AdminUser,
  Report,
  ApiErrorBody,
  Attachment,
  BackupInfo,
  Channel,
  ClientErrorEntry,
  ChannelKind,
  GifCategories,
  GifResult,
  Invite,
  InviteInfo,
  LinkPreview,
  PollInput,
  Me,
  Message,
  NotifyLevel,
  NotifyPref,
  Conversation,
  FriendEntry,
  Permission,
  Roda,
  RodaRole,
  PublicUser,
  Role,
  SearchResult,
  SoundboardSound,
  VoiceModerateBody,
  VoiceTokenResponse,
  AvatarPos,
  Wallet,
} from "@resenha/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  const isForm = body instanceof FormData;
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Sem conexão com o servidor. Verifique sua internet.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `Erro ${res.status}`, data?.fields ?? {});
  }
  return data as T;
}

export type InviteWithUrl = Invite & { url: string };

export const api = {
  session: () => request<{ me: Me | null }>("GET", "/api/auth/session"),
  /** Com verificação em duas etapas, a senha certa devolve um ticket e o login termina em loginTwoFactor. */
  login: (username: string, password: string) =>
    request<{ me: Me; twoFactor?: undefined } | { twoFactor: true; ticket: string; me?: undefined }>("POST", "/api/auth/login", {
      username,
      password,
    }),
  loginTwoFactor: (ticket: string, code: string) => request<{ me: Me }>("POST", "/api/auth/login/2fa", { ticket, code }),
  forgotPassword: (email: string) => request<void>("POST", "/api/auth/forgot", { email }),
  resetPassword: (email: string, code: string, password: string) =>
    request<void>("POST", "/api/auth/reset", { email, code, password }),
  security: () => request<AccountSecurity>("GET", "/api/me/security"),
  setEmail: (email: string, password: string) => request<AccountSecurity>("POST", "/api/me/email", { email, password }),
  confirmEmail: (code: string) => request<AccountSecurity>("POST", "/api/me/email/confirm", { code }),
  removeEmail: (password: string) => request<AccountSecurity>("POST", "/api/me/email/remove", { password }),
  setupTwoFactor: (password: string) => request<{ secret: string; url: string }>("POST", "/api/me/2fa/setup", { password }),
  enableTwoFactor: (code: string) => request<{ recoveryCodes: string[] }>("POST", "/api/me/2fa/enable", { code }),
  disableTwoFactor: (password: string, code: string) =>
    request<AccountSecurity>("POST", "/api/me/2fa/disable", { password, code }),
  block: (userId: string) => request<void>("PUT", `/api/blocks/${encodeURIComponent(userId)}`),
  unblock: (userId: string) => request<void>("DELETE", `/api/blocks/${encodeURIComponent(userId)}`),
  setNotifyPref: (p: NotifyPref) =>
    request<void>("PUT", `/api/me/notify/${encodeURIComponent(p.targetId)}`, { mutedUntil: p.mutedUntil, level: p.level }),
  setPushToken: (token: string, mode: NotifyLevel) => request<void>("PUT", "/api/me/push", { token, mode }),
  report: (b: { userId: string; messageId?: number; reason: string }) => request<void>("POST", "/api/reports", b),
  adminReports: () => request<{ reports: Report[] }>("GET", "/api/admin/reports"),
  resolveReport: (id: number) => request<{ report: Report }>("POST", `/api/admin/reports/${id}/done`),
  deleteReportedMessage: (id: number) => request<void>("DELETE", `/api/admin/reports/${id}/message`),
  adminDisableTwoFactor: (userId: string) => request<void>("POST", `/api/admin/users/${encodeURIComponent(userId)}/2fa/disable`),
  logout: () => request<void>("POST", "/api/auth/logout"),
  /** Feedback da tela inicial: vai para o painel do admin, junto com os erros (com navegador e página). */
  sendFeedback: (message: string) =>
    request<void>("POST", "/api/client-errors", { kind: "feedback", message, context: { pagina: location.pathname.slice(0, 80) } }),
  inviteInfo: (code: string) => request<InviteInfo>("GET", `/api/invites/${encodeURIComponent(code)}`),
  linkPreview: (url: string) =>
    request<{ preview: LinkPreview | null }>("GET", `/api/link-preview?url=${encodeURIComponent(url)}`),
  /** `emailPending`: chegou um código no e-mail informado (o próximo passo é confirmar, ou pular). */
  register: (b: { code?: string; username: string; displayName: string; password: string; email?: string }) =>
    request<{ me: Me; emailPending: boolean }>("POST", "/api/auth/register", b),

  updateMe: (b: Partial<Pick<Me, "displayName" | "avatarColor" | "status" | "activity" | "note" | "look">>) =>
    request<{ me: Me }>("PATCH", "/api/me", b),
  uploadBanner: (image: File) => {
    const form = new FormData();
    form.append("file", image, image.name);
    return request<{ me: Me }>("POST", "/api/me/banner", form);
  },
  removeBanner: () => request<{ me: Me }>("DELETE", "/api/me/banner"),
  bannerGif: (url: string) => request<{ me: Me }>("POST", "/api/me/banner/gif", { url }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>("POST", "/api/me/password", { currentPassword, newPassword }),
  /** Foto do perfil: parada (já recortada) ou GIF inteiro, com a posição dele no círculo. */
  uploadAvatar: (image: Blob, pos: AvatarPos = { x: 50, y: 50, zoom: 1 }) => {
    const form = new FormData();
    form.append("file", image, image.type === "image/webp" ? "avatar.webp" : image.type === "image/gif" ? "avatar.gif" : "avatar.png");
    const qs = new URLSearchParams({ x: String(pos.x), y: String(pos.y), zoom: String(pos.zoom) });
    return request<{ me: Me }>("POST", `/api/me/avatar?${qs}`, form);
  },
  avatarGif: (url: string, pos: AvatarPos) => request<{ me: Me }>("POST", "/api/me/avatar/gif", { url, ...pos }),
  removeAvatar: () => request<{ me: Me }>("DELETE", "/api/me/avatar"),
  buyItem: (id: string) => request<{ wallet: Wallet }>("POST", `/api/shop/${encodeURIComponent(id)}/buy`),
  buyBundle: (id: string) => request<{ wallet: Wallet }>("POST", `/api/shop/bundles/${encodeURIComponent(id)}/buy`),
  dismissNotice: (id: number) => request<void>("DELETE", `/api/me/notices/${id}`),

  /** `since`: pular para uma mensagem antiga (traz tudo de `before` até ela, de uma vez). */
  messages: (channelId: string, before?: number, since?: number) => {
    const params = new URLSearchParams();
    if (before) params.set("before", String(before));
    if (since) params.set("since", String(since));
    const qs = params.size ? `?${params}` : "";
    return request<{ messages: Message[]; hasMore: boolean }>("GET", `/api/channels/${channelId}/messages${qs}`);
  },
  sendMessage: (channelId: string, content: string, attachmentIds: string[], replyTo?: number, threadRoot?: number) =>
    request<{ message: Message }>("POST", `/api/channels/${channelId}/messages`, {
      content,
      attachmentIds,
      ...(replyTo ? { replyTo } : {}),
      ...(threadRoot ? { threadRoot } : {}),
    }),
  getThread: (rootId: number) => request<{ root: Message; messages: Message[] }>("GET", `/api/messages/${rootId}/thread`),
  editMessage: (id: number, content: string) => request<{ message: Message }>("PATCH", `/api/messages/${id}`, { content }),
  deleteMessage: (id: number) => request<void>("DELETE", `/api/messages/${id}`),
  createPoll: (channelId: string, poll: PollInput) =>
    request<{ message: Message }>("POST", `/api/channels/${channelId}/messages`, { content: "", attachmentIds: [], poll }),
  votePoll: (id: number, optionIds: number[]) => request<{ message: Message }>("PUT", `/api/messages/${id}/poll/votes`, { optionIds }),
  endPoll: (id: number) => request<{ message: Message }>("POST", `/api/messages/${id}/poll/end`),
  pinMessage: (id: number) => request<{ message: Message }>("PUT", `/api/messages/${id}/pin`),
  forwardMessage: (id: number, channelId: string) => request<{ message: Message }>("POST", `/api/messages/${id}/forward`, { channelId }),
  unpinMessage: (id: number) => request<{ message: Message }>("DELETE", `/api/messages/${id}/pin`),
  listPins: (channelId: string) => request<{ messages: Message[] }>("GET", `/api/channels/${channelId}/pins`),
  react: (id: number, emoji: string, on: boolean) =>
    request<void>(on ? "PUT" : "DELETE", `/api/messages/${id}/reactions/${encodeURIComponent(emoji)}`),

  voiceToken: (channelId: string) => request<VoiceTokenResponse>("POST", "/api/voice/token", { channelId }),
  /** Moderação na chamada da roda: microfone, som, mover de sala ou desconectar. */
  moderateVoice: (userId: string, body: VoiceModerateBody) => request<void>("POST", `/api/voice/members/${userId}`, body),

  // amigos
  /** "nick", "nick#1234" ou "@usuario". */
  addFriend: (who: string) => request<{ friend: FriendEntry }>("POST", "/api/friends", { who }),
  acceptFriend: (userId: string) => request<{ friend: FriendEntry }>("POST", `/api/friends/${userId}/accept`),
  removeFriend: (userId: string) => request<void>("DELETE", `/api/friends/${userId}`),
  friendLink: () => request<{ code: string }>("GET", "/api/friends/link"),
  useFriendLink: (code: string) =>
    request<{ friend: FriendEntry }>("POST", `/api/friends/link/${encodeURIComponent(code)}`),

  // conversas privadas
  openConversation: (userIds: string[], name?: string) =>
    request<{ conversation: Conversation }>("POST", "/api/conversations", name ? { userIds, name } : { userIds }),
  markConversationRead: (id: string, messageId: number) =>
    request<void>("POST", `/api/conversations/${id}/read`, { messageId }),
  /** Sala de roda: até onde você leu (as não lidas acompanham você nos outros aparelhos). */
  markChannelRead: (id: string, messageId: number) => request<void>("POST", `/api/channels/${id}/read`, { messageId }),
  renameConversation: (id: string, name: string) =>
    request<{ conversation: Conversation }>("PATCH", `/api/conversations/${id}`, { name }),
  addConversationMembers: (id: string, userIds: string[]) =>
    request<{ conversation: Conversation }>("POST", `/api/conversations/${id}/members`, { userIds }),
  leaveConversation: (id: string) => request<void>("DELETE", `/api/conversations/${id}/members/me`),

  // rodas
  createRoda: (b: { name: string; description: string; privacy: Roda["privacy"]; template: string }) =>
    request<{ roda: Roda }>("POST", "/api/rodas", b),
  updateRoda: (id: string, b: Partial<Pick<Roda, "name" | "description" | "hue" | "privacy" | "bannerX" | "bannerY" | "bannerZoom">>) =>
    request<{ roda: Roda }>("PATCH", `/api/rodas/${id}`, b),
  uploadRodaBanner: (id: string, image: File) => {
    const form = new FormData();
    form.append("file", image, image.name);
    return request<{ roda: Roda }>("POST", `/api/rodas/${id}/banner`, form);
  },
  rodaBannerGif: (id: string, url: string) => request<{ roda: Roda }>("POST", `/api/rodas/${id}/banner/gif`, { url }),
  removeRodaBanner: (id: string) => request<{ roda: Roda }>("DELETE", `/api/rodas/${id}/banner`),
  uploadRodaIcon: (id: string, image: Blob) => {
    const form = new FormData();
    form.append("file", image, image.type === "image/webp" ? "foto.webp" : "foto.png");
    return request<{ roda: Roda }>("POST", `/api/rodas/${id}/icon`, form);
  },
  removeRodaIcon: (id: string) => request<{ roda: Roda }>("DELETE", `/api/rodas/${id}/icon`),
  addRodaEmoji: (id: string, name: string, image: File) => {
    const form = new FormData();
    form.append("file", image, image.name);
    return request<{ roda: Roda }>("POST", `/api/rodas/${id}/emojis?name=${encodeURIComponent(name)}`, form);
  },
  removeRodaEmoji: (id: string, emojiId: string) => request<{ roda: Roda }>("DELETE", `/api/rodas/${id}/emojis/${emojiId}`),
  createEvent: (id: string, b: { title: string; description: string; startsAt: number; channelId: string | null }) =>
    request<{ roda: Roda }>("POST", `/api/rodas/${id}/events`, b),
  deleteEvent: (id: string, eventId: string) => request<{ roda: Roda }>("DELETE", `/api/rodas/${id}/events/${eventId}`),
  setEventGoing: (id: string, eventId: string, going: boolean) =>
    request<{ roda: Roda }>(going ? "PUT" : "DELETE", `/api/rodas/${id}/events/${eventId}/going`),
  deleteRoda: (id: string) => request<void>("DELETE", `/api/rodas/${id}`),
  joinRoda: (id: string) => request<void>("POST", `/api/rodas/${id}/join`),
  leaveRoda: (id: string) => request<void>("DELETE", `/api/rodas/${id}/members/me`),
  transferOwner: (id: string, userId: string) => request<{ roda: Roda }>("POST", `/api/rodas/${id}/owner`, { userId }),
  kickMember: (id: string, userId: string) => request<void>("DELETE", `/api/rodas/${id}/members/${userId}`),
  banMember: (id: string, userId: string) => request<void>("PUT", `/api/rodas/${id}/bans/${userId}`),
  unbanMember: (id: string, userId: string) => request<void>("DELETE", `/api/rodas/${id}/bans/${userId}`),
  rodaBans: (id: string) =>
    request<{ bans: { user: PublicUser; bannedBy: string | null; createdAt: number }[] }>("GET", `/api/rodas/${id}/bans`),
  /** Castigo na roda por `minutes` (0 tira). */
  timeoutMember: (id: string, userId: string, minutes: number) =>
    request<void>("PUT", `/api/rodas/${id}/members/${userId}/timeout`, { minutes }),
  setMemberRole: (id: string, userId: string, roleId: string) =>
    request<{ roda: Roda }>("PATCH", `/api/rodas/${id}/members/${userId}`, { roleId }),
  createRole: (id: string, b: { name: string; color: string; perms: Permission[] }) =>
    request<{ role: RodaRole }>("POST", `/api/rodas/${id}/roles`, b),
  updateRole: (id: string, roleId: string, b: { name: string; color: string; perms: Permission[] }) =>
    request<{ roda: Roda }>("PATCH", `/api/rodas/${id}/roles/${roleId}`, b),
  deleteRole: (id: string, roleId: string) => request<void>("DELETE", `/api/rodas/${id}/roles/${roleId}`),
  /** Cargos do meio (sem o dono e o de quem entra), do mais alto ao mais baixo. */
  reorderRoles: (id: string, ids: string[]) => request<{ roda: Roda }>("PUT", `/api/rodas/${id}/roles/order`, { ids }),
  rodaInvites: (id: string) => request<{ invites: (Invite & { url: string })[] }>("GET", `/api/rodas/${id}/invites`),
  createRodaInvite: (id: string, b: { expiresInMinutes: number | null; maxUses: number; approval: boolean }) =>
    request<{ invite: Invite & { url: string } }>("POST", `/api/rodas/${id}/invites`, b),
  revokeRodaInvite: (id: string, code: string) => request<void>("DELETE", `/api/rodas/${id}/invites/${code}`),
  approveRequest: (id: string, userId: string) => request<void>("POST", `/api/rodas/${id}/requests/${userId}/approve`),
  denyRequest: (id: string, userId: string) => request<void>("DELETE", `/api/rodas/${id}/requests/${userId}`),
  createRoom: (id: string, name: string, kind: ChannelKind) =>
    request<{ channel: Channel }>("POST", `/api/rodas/${id}/channels`, { name, kind }),
  reorderRooms: (id: string, ids: string[]) => request<{ channels: Channel[] }>("PUT", `/api/rodas/${id}/channels/order`, { ids }),
  joinInvite: (code: string) =>
    request<{ status: "joined" | "requested" | "already"; rodaId: string }>("POST", `/api/invites/${encodeURIComponent(code)}/join`),

  createChannel: (name: string, kind: ChannelKind) => request<{ channel: Channel }>("POST", "/api/channels", { name, kind }),
  setNickname: (rodaId: string, nickname: string) => request<void>("PUT", `/api/rodas/${rodaId}/members/me/nickname`, { nickname }),
  createCategory: (rodaId: string, name: string) => request<{ roda: Roda }>("POST", `/api/rodas/${rodaId}/categories`, { name }),
  renameCategory: (rodaId: string, categoryId: string, name: string) =>
    request<{ roda: Roda }>("PATCH", `/api/rodas/${rodaId}/categories/${categoryId}`, { name }),
  deleteCategory: (rodaId: string, categoryId: string) => request<void>("DELETE", `/api/rodas/${rodaId}/categories/${categoryId}`),
  updateChannel: (
    id: string,
    b: { name?: string; position?: number; roleIds?: string[] | null; categoryId?: string | null; userLimit?: number | null },
  ) =>
    request<{ channel: Channel }>("PATCH", `/api/channels/${id}`, b),
  deleteChannel: (id: string) => request<void>("DELETE", `/api/channels/${id}`),

  invites: () => request<{ invites: InviteWithUrl[] }>("GET", "/api/admin/invites"),
  createInvite: (b: { role: Role; maxUses: number; expiresInHours: number | null; rodaId?: string }) =>
    request<{ invite: InviteWithUrl }>("POST", "/api/admin/invites", b),
  revokeInvite: (code: string) => request<void>("DELETE", `/api/admin/invites/${encodeURIComponent(code)}`),
  setUserDisabled: (id: string, disabled: boolean) =>
    request<{ user: PublicUser }>("POST", `/api/admin/users/${id}/${disabled ? "disable" : "enable"}`),
  /** Remove a conta de vez (as mensagens ficam como "Ex-membro"). */
  removeUser: (id: string) => request<void>("DELETE", `/api/admin/users/${id}`),
  adminUsers: () => request<{ users: AdminUser[] }>("GET", "/api/admin/users"),
  setUserRole: (id: string, role: Role) => request<{ user: PublicUser }>("PATCH", `/api/admin/users/${id}/role`, { role }),
  adminGiveCoins: (id: string, amount: number) => request<void>("POST", `/api/admin/users/${id}/coins`, { amount }),
  backupInfo: () => request<BackupInfo>("GET", "/api/admin/backup/info"),
  adminErrors: () => request<{ errors: ClientErrorEntry[] }>("GET", "/api/admin/errors"),
  clearAdminErrors: () => request<void>("DELETE", "/api/admin/errors"),
  adminFeedback: () => request<{ feedback: ClientErrorEntry[] }>("GET", "/api/admin/feedback"),
  /** Marca como implementado: quem mandou recebe o aviso. */
  feedbackDone: (id: number) => request<{ entry: ClientErrorEntry }>("POST", `/api/admin/feedback/${id}/done`),
  clearAdminFeedback: () => request<void>("DELETE", "/api/admin/feedback"),

  search: (q: string, opts: { channelId?: string; before?: number } = {}) => {
    const params = new URLSearchParams({ q });
    if (opts.channelId) params.set("channelId", opts.channelId);
    if (opts.before) params.set("before", String(opts.before));
    return request<{ results: SearchResult[]; hasMore: boolean }>("GET", `/api/search?${params}`);
  },

  uploadSound: (file: Blob, name: string, emoji: string, personal = false) => {
    const form = new FormData();
    form.append("file", file, "som");
    const query = new URLSearchParams({ name, emoji, ...(personal ? { personal: "1" } : {}) });
    return request<{ sound: SoundboardSound }>("POST", `/api/sounds?${query}`, form);
  },
  createSticker: (image: Blob) => {
    const form = new FormData();
    form.append("file", image, image.type === "image/webp" ? "figurinha.webp" : "figurinha.png");
    return request<{ id: string }>("POST", "/api/stickers", form);
  },
  favoriteSticker: (id: string) => request<void>("PUT", `/api/stickers/${encodeURIComponent(id)}`),
  unfavoriteSticker: (id: string) => request<void>("DELETE", `/api/stickers/${encodeURIComponent(id)}`),
  deleteSound: (id: string) => request<void>("DELETE", `/api/sounds/${encodeURIComponent(id)}`),
  gifCategories: () => request<GifCategories>("GET", "/api/gifs/categories"),
  gifs: (q: string, offset = 0) =>
    request<{ gifs: GifResult[] }>("GET", `/api/gifs?${new URLSearchParams({ q, offset: String(offset) })}`),
};

/** O download do backup é uma navegação normal (o navegador mostra o progresso). */
export const BACKUP_DOWNLOAD_URL = "/api/admin/backup";

/**
 * Envio de arquivo com progresso (fetch ainda não informa progresso de upload).
 */
export function uploadFile(
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      const body = xhr.response as { attachment?: Attachment; error?: string } | null;
      if (xhr.status >= 200 && xhr.status < 300 && body?.attachment) resolve(body.attachment);
      else reject(new ApiError(xhr.status, body?.error ?? "Não foi possível enviar o arquivo"));
    };
    xhr.onerror = () => reject(new ApiError(0, "Falha de rede ao enviar o arquivo"));
    xhr.onabort = () => reject(new ApiError(0, "Envio cancelado"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
