import { beforeEach, describe, expect, it } from "vitest";
import type { Channel, Me, Message } from "@resenha/shared";
import { useApp } from "../src/state/app.ts";

const me = { id: "eu", username: "eu" } as Me;
const msg = (id: number, patch: Partial<Message> = {}) =>
  ({ id, channelId: "geral", authorId: "bia", content: "oi", createdAt: id, editedAt: null, attachments: [], reactions: [], replyTo: null, pinnedAt: null, poll: null, forwarded: false, threadRoot: null, thread: null, ...patch }) as Message;

describe("tópicos no estado do site", () => {
  beforeEach(() => {
    useApp.setState({
      me,
      unread: {},
      mentions: {},
      activeChannelId: null,
      threads: {},
      channels: [{ id: "geral", name: "geral", kind: "text", position: 0, rodaId: "r1" } as Channel],
      messages: { geral: { items: [msg(1)], hasMore: false, loaded: true, loading: false } },
    });
  });

  it("resposta vai só para o tópico aberto, sem acender a sala; a de origem atualiza nos dois lugares", () => {
    useApp.getState().setThread(1, { root: msg(1), items: [] });
    useApp.getState().applyEvent({ type: "message.create", message: msg(2, { threadRoot: 1 }) });
    const s = useApp.getState();
    expect(s.messages.geral!.items.map((m) => m.id)).toEqual([1]);
    expect(s.threads[1]!.items.map((m) => m.id)).toEqual([2]);
    expect(s.unread).toEqual({});

    const summary = { count: 1, lastAt: 2, participantIds: ["bia"] };
    useApp.getState().applyEvent({ type: "message.update", message: msg(1, { thread: summary }) });
    expect(useApp.getState().messages.geral!.items[0]!.thread).toEqual(summary);
    expect(useApp.getState().threads[1]!.root.thread).toEqual(summary);
  });

  it("apagar a de origem fecha o tópico; apagar uma resposta tira só ela", () => {
    useApp.getState().setThread(1, { root: msg(1), items: [msg(2, { threadRoot: 1 }), msg(3, { threadRoot: 1 })] });
    useApp.getState().applyEvent({ type: "message.delete", channelId: "geral", messageId: 2 });
    expect(useApp.getState().threads[1]!.items.map((m) => m.id)).toEqual([3]);
    useApp.getState().applyEvent({ type: "message.delete", channelId: "geral", messageId: 1 });
    expect(useApp.getState().threads[1]).toBeUndefined();
  });
});
