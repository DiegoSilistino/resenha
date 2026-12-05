import type { WebSocket } from "ws";
import type { ServerEvent } from "@resenha/shared";

export interface Connection {
  id: string;
  userId: string;
  tokenHash: string;
  socket: WebSocket;
  alive: boolean;
  lastTypingAt: number;
  /** A página está na frente da pessoa (o cliente avisa); começa true para não mandar push por engano. */
  active: boolean;
  /** Jogo aberto no computador desta conexão (o app do Windows avisa); null = nenhum. */
  game: string | null;
}

/**
 * Registro das conexões WebSocket abertas e envio de eventos.
 * Um usuário pode ter várias conexões (abas, celular); ele está "online" se tiver pelo menos uma.
 */
export class Hub {
  private readonly conns = new Map<string, Connection>();
  private readonly onPresence: ((userId: string, online: boolean) => void)[] = [];
  /** Quem escolheu "Invisível": conectado, mas os outros não o veem online. */
  private readonly hidden = new Set<string>();
  /** Quem fica sabendo que a pessoa entrou ou saiu (rede privada: só quem a conhece). Sem isso, todos. */
  presenceAudience: ((userId: string) => Iterable<string>) | null = null;

  private announce(userId: string, online: boolean, exceptConnId?: string): void {
    const event: ServerEvent = { type: "presence", userId, online };
    if (this.presenceAudience) this.publish([...this.presenceAudience(userId)], event, exceptConnId);
    else this.broadcast(event, exceptConnId);
  }

  onPresenceChange(fn: (userId: string, online: boolean) => void) {
    this.onPresence.push(fn);
  }

  add(conn: Connection): void {
    const wasOnline = this.isOnline(conn.userId);
    this.conns.set(conn.id, conn);
    if (!wasOnline) {
      if (!this.hidden.has(conn.userId)) this.announce(conn.userId, true, conn.id);
      for (const fn of this.onPresence) fn(conn.userId, true);
    }
  }

  remove(connId: string): Connection | undefined {
    const conn = this.conns.get(connId);
    if (!conn) return undefined;
    const game = this.gameOf(conn.userId);
    this.conns.delete(connId);
    if (!this.isOnline(conn.userId)) {
      if (!this.hidden.has(conn.userId)) this.announce(conn.userId, false);
      for (const fn of this.onPresence) fn(conn.userId, false);
    } else {
      this.announceGame(conn.userId, game); // fechou o app do PC, mas continua no celular
    }
    return conn;
  }

  /** Liga/desliga o "Invisível"; se a pessoa está conectada, os outros a veem sair ou voltar. */
  setHidden(userId: string, hidden: boolean): void {
    if (this.hidden.has(userId) === hidden) return;
    if (hidden) this.hidden.add(userId);
    else this.hidden.delete(userId);
    if (!this.isOnline(userId)) return;
    this.announce(userId, !hidden);
    // ao ficar invisível o "saiu" já tira o jogo da tela dos outros; ao voltar, ele reaparece
    if (!hidden && this.gameOf(userId)) this.announceGame(userId, null);
  }

  /** O que a pessoa está jogando: o de qualquer conexão dela (normalmente só o PC sabe). */
  gameOf(userId: string): string | null {
    for (const c of this.conns.values()) if (c.userId === userId && c.game) return c.game;
    return null;
  }

  /** Jogos de quem está nessa lista e jogando agora. */
  gamesOf(userIds: Iterable<string>): Record<string, string> {
    const games: Record<string, string> = {};
    for (const id of userIds) {
      const game = this.gameOf(id);
      if (game) games[id] = game;
    }
    return games;
  }

  setGame(conn: Connection, game: string | null): void {
    const before = this.gameOf(conn.userId);
    conn.game = game;
    this.announceGame(conn.userId, before);
  }

  private announceGame(userId: string, before: string | null): void {
    const game = this.gameOf(userId);
    if (game === before) return;
    const event: ServerEvent = { type: "game", userId, game };
    // invisível: só os aparelhos da própria pessoa ficam sabendo
    if (this.hidden.has(userId)) this.sendToUser(userId, event);
    else if (this.presenceAudience) this.publish([...this.presenceAudience(userId), userId], event);
    else this.broadcast(event);
  }

  get(connId: string): Connection | undefined {
    return this.conns.get(connId);
  }

  isOnline(userId: string): boolean {
    for (const c of this.conns.values()) if (c.userId === userId) return true;
    return false;
  }

  /** Alguma página da pessoa está na frente dela agora? Aí o celular não precisa de push. */
  isActive(userId: string): boolean {
    for (const c of this.conns.values()) if (c.userId === userId && c.active) return true;
    return false;
  }

  /** Quem aparece online para os outros (invisíveis ficam de fora). */
  onlineUserIds(): string[] {
    return [...new Set([...this.conns.values()].map((c) => c.userId))].filter((id) => !this.hidden.has(id));
  }

  send(conn: Connection, event: ServerEvent): void {
    if (conn.socket.readyState === conn.socket.OPEN) conn.socket.send(JSON.stringify(event));
  }

  broadcast(event: ServerEvent, exceptConnId?: string): void {
    const data = JSON.stringify(event);
    for (const c of this.conns.values()) {
      if (c.id !== exceptConnId && c.socket.readyState === c.socket.OPEN) c.socket.send(data);
    }
  }

  sendToUsers(userIds: Iterable<string>, event: ServerEvent): void {
    this.publish([...userIds], event);
  }

  /** Evento de um canal: para todos (sala da roda, audience null) ou só para os membros da conversa. */
  publish(audience: string[] | null, event: ServerEvent, exceptConnId?: string): void {
    if (audience === null) return this.broadcast(event, exceptConnId);
    const ids = new Set(audience);
    const data = JSON.stringify(event);
    for (const c of this.conns.values()) {
      if (c.id !== exceptConnId && ids.has(c.userId) && c.socket.readyState === c.socket.OPEN) c.socket.send(data);
    }
  }

  sendToUser(userId: string, event: ServerEvent): void {
    for (const c of this.conns.values()) if (c.userId === userId) this.send(c, event);
  }

  sendToConnection(connId: string, event: ServerEvent): void {
    const c = this.conns.get(connId);
    if (c) this.send(c, event);
  }

  /** Só para quem passar no filtro (ex.: administradores). */
  sendWhere(predicate: (userId: string) => boolean, event: ServerEvent): void {
    const data = JSON.stringify(event);
    for (const c of this.conns.values()) {
      if (predicate(c.userId) && c.socket.readyState === c.socket.OPEN) c.socket.send(data);
    }
  }

  /** Fecha conexões que satisfazem o filtro (ex.: sessão revogada, conta desativada). */
  closeWhere(predicate: (c: Connection) => boolean, code: number, reason: string): void {
    for (const c of [...this.conns.values()]) {
      if (predicate(c)) c.socket.close(code, reason);
    }
  }

  /** Marca e varre conexões mortas (sem resposta ao ping), para a presença não ficar presa. */
  sweep(): void {
    for (const c of this.conns.values()) {
      if (!c.alive) {
        c.socket.terminate();
        continue;
      }
      c.alive = false;
      c.socket.ping();
    }
  }

  closeAll(code: number, reason: string): void {
    for (const c of this.conns.values()) c.socket.close(code, reason);
  }
}
