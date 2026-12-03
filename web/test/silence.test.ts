import { beforeEach, describe, expect, it } from "vitest";
import type { Channel, Conversation, Me, Message } from "@resenha/shared";
import { pingTotal, toggleMuted, useApp } from "../src/state/app.ts";
import { useSettings } from "../src/state/settings.ts";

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
    message: { id: nextId++, channelId, authorId, content, createdAt: 0, editedAt: null, attachments: [], reactions: [], replyTo: null } as Message,
  });

describe("número no ícone e silenciar", () => {
  beforeEach(() => {
    useSettings.setState({ muted: [] });
    useApp.setState({
      me,
      unread: {},
      mentions: {},
      awayPings: 0,
      activeChannelId: null,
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

  it("sala, roda, conversa e pessoa silenciadas não contam", () => {
    useSettings.setState({ muted: ["jogos", "roda1", "grupo", "ana"] });
    send("geral", "bia", "@eu");
    send("jogos", "bia", "@eu");
    send("grupo", "bia");
    send("dm", "ana");
    expect(pingTotal(useApp.getState())).toBe(0);
    expect(useApp.getState().unread).toEqual({});
  });

  it("silenciar a pessoa cala a conversa a dois e as mensagens dela no grupo", () => {
    useSettings.setState({ muted: ["ana"] });
    send("grupo", "ana");
    send("grupo", "bia");
    expect(useApp.getState().unread).toEqual({ grupo: 1 });
  });

  it("silenciar depois tira da conta o que já tinha chegado; voltar a avisar não traz de volta", () => {
    send("dm", "ana");
    send("jogos", "bia", "@eu");
    toggleMuted("roda1");
    expect(pingTotal(useApp.getState())).toBe(1);
    toggleMuted("roda1");
    expect(useSettings.getState().muted).toEqual([]);
    expect(pingTotal(useApp.getState())).toBe(1);
  });
});
