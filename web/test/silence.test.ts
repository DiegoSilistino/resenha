import { beforeEach, describe, expect, it } from "vitest";
import {
  MUTE_FOREVER,
  type Channel,
  type Conversation,
  type Me,
  type Message,
  type NotifyLevel,
  type Permission,
  type PublicUser,
  type Roda,
} from "@resenha/shared";
import { mutedUntilText } from "../src/components/MuteButton.tsx";
import { notifyLevel, pingTotal, useApp } from "../src/state/app.ts";

const me = { id: "eu", username: "eu" } as Me;
const conv = (id: string, type: Conversation["type"], memberIds: string[]): Conversation => ({
  id,
  type,
  name: "",
  memberIds,
  lastMessage: null,
  reads: {},
  createdAt: 0,
});
const room = (id: string, rodaId: string): Channel => ({ id, name: id, kind: "text", position: 0, rodaId });
let nextId = 1;
const send = (channelId: string, authorId: string, content = "oi") =>
  useApp.getState().applyEvent({
    type: "message.create",
    message: { id: nextId++, channelId, authorId, content, createdAt: 0, editedAt: null, attachments: [], reactions: [], replyTo: null, pinnedAt: null, poll: null, forwarded: false, threadRoot: null, thread: null, call: null } as Message,
  });
const pref = (targetId: string, mutedUntil: number | null, level: NotifyLevel | null = null) =>
  useApp.getState().applyEvent({ type: "notify.pref", pref: { targetId, mutedUntil, level } });

describe("número no ícone e silenciar", () => {
  beforeEach(() => {
    useApp.setState({
      me,
      unread: {},
      mentions: {},
      awayPings: 0,
      activeChannelId: null,
      notifyPrefs: {},
      conversations: { dm: conv("dm", "dm", ["eu", "ana"]), grupo: conv("grupo", "group", ["eu", "ana", "bia"]) },
      channels: [room("geral", "roda1"), room("jogos", "roda1")],
    });
  });

  it("conta conversas (toda mensagem) e salas (só menções)", () => {
    send("dm", "ana");
    send("grupo", "bia");
    send("geral", "bia"); // sem menção: acende a sala, mas não o ícone
    send("jogos", "bia", "@eu bora?");
    expect(pingTotal(useApp.getState())).toBe(3);
  });

  it("@todos menciona só se o cargo de quem escreveu tem a permissão; em grupo, de qualquer um", () => {
    const user = (id: string) => ({ id, username: id, displayName: id, role: "member" }) as PublicUser;
    const role = (id: string, perms: Permission[]) => ({ id, name: id, color: "#ffffff", perms, position: 0, owner: false, isDefault: false });
    useApp.setState({
      users: { bia: user("bia"), ana: user("ana") },
      rodas: { roda1: { id: "roda1", roles: [role("mod", ["ver", "todos"]), role("membro", ["ver"])], members: { eu: "membro", bia: "mod", ana: "membro" } } as unknown as Roda },
    });
    send("geral", "ana", "@todos bora"); // cargo sem a permissão: só texto
    expect(useApp.getState().mentions).toEqual({});
    send("geral", "bia", "@todos bora");
    expect(useApp.getState().mentions).toEqual({ geral: 1 });
    send("grupo", "ana", "@todos");
    expect(useApp.getState().mentions).toEqual({ geral: 1, grupo: 1 });
  });

  it("sala, roda, conversa e pessoa silenciadas não contam", () => {
    for (const id of ["jogos", "roda1", "grupo", "ana"]) pref(id, MUTE_FOREVER);
    send("geral", "bia", "@eu");
    send("jogos", "bia", "@eu");
    send("grupo", "bia");
    send("dm", "ana");
    expect(pingTotal(useApp.getState())).toBe(0);
    expect(useApp.getState().unread).toEqual({});
  });

  it("silenciar a pessoa cala a conversa a dois e as mensagens dela no grupo", () => {
    pref("ana", MUTE_FOREVER);
    send("grupo", "ana");
    send("grupo", "bia");
    expect(useApp.getState().unread).toEqual({ grupo: 1 });
  });

  it("silenciar tira da conta o que já tinha chegado; dessilenciar não traz de volta; o prazo vencido não cala", () => {
    send("dm", "ana");
    send("jogos", "bia", "@eu");
    pref("roda1", Date.now() + 60_000);
    expect(pingTotal(useApp.getState())).toBe(1);
    pref("roda1", null);
    expect(useApp.getState().notifyPrefs).toEqual({});
    expect(pingTotal(useApp.getState())).toBe(1);
    pref("roda1", Date.now() - 1);
    send("jogos", "bia", "@eu");
    expect(pingTotal(useApp.getState())).toBe(2);
  });

  it("o aviso da sala vale; sem ele, o da roda; sem os dois, o das Configurações", () => {
    expect(notifyLevel(useApp.getState(), "geral")).toBeNull();
    pref("roda1", null, "mentions");
    expect(notifyLevel(useApp.getState(), "geral")).toBe("mentions");
    pref("geral", null, "all");
    expect(notifyLevel(useApp.getState(), "geral")).toBe("all");
  });

  it("texto do prazo", () => {
    const now = new Date(2026, 11, 3, 10, 0).getTime();
    expect(mutedUntilText(MUTE_FOREVER, now)).toBe("até você reativar");
    expect(mutedUntilText(now + 15 * 60_000, now)).toMatch(/^até 10:15$/);
    expect(mutedUntilText(now + 24 * 3_600_000, now)).toMatch(/^até amanhã, 10:00$/);
  });
});
