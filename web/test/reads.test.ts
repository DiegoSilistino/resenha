import { beforeEach, describe, expect, it } from "vitest";
import type { Channel, HelloEvent, Me } from "@resenha/shared";
import { useApp } from "../src/state/app.ts";

const me = { id: "eu", username: "eu" } as Me;
const room = (id: string): Channel => ({ id, name: id, kind: "text", position: 0, rodaId: "r1" }) as Channel;

const hello = (patch: Partial<HelloEvent>): HelloEvent =>
  ({
    type: "hello",
    me,
    users: [],
    channels: [room("geral"), room("memes"), room("aberta")],
    online: [],
    voice: {},
    watch: {},
    serverTime: 0,
    features: { gifs: false },
    sounds: [],
    stickers: [],
    blocked: [],
    conversations: [],
    conversationUnread: {},
    friends: [],
    rodas: [],
    openRodas: [],
    wallet: { coins: 0, items: [] },
    notices: [],
    rings: {},
    ...patch,
  }) as HelloEvent;

describe("não lidas guardadas no servidor", () => {
  beforeEach(() => useApp.setState({ ready: false, me, unread: { velha: 9 }, mentions: {}, reads: {}, activeChannelId: "aberta" }));

  it("a conexão troca as contas daqui pelas do servidor, menos a sala aberta e as silenciadas", () => {
    useApp.getState().applyEvent(
      hello({
        channelUnread: { geral: 3, memes: 2, aberta: 5 },
        channelMentions: { geral: 1 },
        channelReads: { geral: 10, memes: 4 },
        notifyPrefs: [{ targetId: "memes", mutedUntil: Date.now() + 60_000, level: null }],
      }),
    );
    const s = useApp.getState();
    expect(s.unread).toEqual({ geral: 3 });
    expect(s.mentions).toEqual({ geral: 1 });
    expect(s.reads).toEqual({ geral: 10, memes: 4 });
  });

  it("leu em outro aparelho: para de contar aqui e guarda até onde leu (sem voltar atrás)", () => {
    useApp.setState({ unread: { geral: 3 }, mentions: { geral: 1 }, reads: { geral: 10 } });
    const { applyEvent } = useApp.getState();
    applyEvent({ type: "channel.read", channelId: "geral", messageId: 20 });
    expect(useApp.getState()).toMatchObject({ unread: {}, mentions: {}, reads: { geral: 20 } });
    applyEvent({ type: "channel.read", channelId: "geral", messageId: 15 });
    expect(useApp.getState().reads.geral).toBe(20);
  });

  it("conversa lida por você em outro aparelho também para de contar; lida por outra pessoa, não", () => {
    const conv = { id: "c1", type: "dm", name: "", memberIds: ["eu", "ana"], reads: {}, lastMessage: null };
    useApp.setState({ conversations: { c1: conv } as never, unread: { c1: 2 } });
    const { applyEvent } = useApp.getState();
    applyEvent({ type: "conversation.read", conversationId: "c1", userId: "ana", messageId: 5 });
    expect(useApp.getState().unread).toEqual({ c1: 2 });
    applyEvent({ type: "conversation.read", conversationId: "c1", userId: "eu", messageId: 5 });
    expect(useApp.getState().unread).toEqual({});
  });
});
