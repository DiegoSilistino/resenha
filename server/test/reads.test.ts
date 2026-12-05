import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS } from "../src/db.ts";
import { createTestApp, listen, registerUser, TestSocket, textChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let port: number;
let alice: TestUser;
let bob: TestUser;
let channel: string;
const sockets: TestSocket[] = [];

beforeEach(async () => {
  t = await createTestApp();
  alice = await registerUser(t, "member", "alice");
  bob = await registerUser(t, "member", "bob");
  channel = textChannelId(t);
  port = await listen(t);
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await t.close();
});

async function hello(user: TestUser) {
  const s = await TestSocket.connect(port, user.cookie);
  sockets.push(s);
  return { socket: s, hello: await s.waitFor("hello") };
}

async function post(user: TestUser, content: string, replyTo?: number): Promise<number> {
  const res = await t.app.inject({
    method: "POST",
    url: `/api/channels/${channel}/messages`,
    headers: { cookie: user.cookie },
    payload: { content, attachmentIds: [], ...(replyTo ? { replyTo } : {}) },
  });
  return res.json().message.id;
}

const read = (user: TestUser, messageId: number, ch = channel) =>
  t.app.inject({ method: "POST", url: `/api/channels/${ch}/read`, headers: { cookie: user.cookie }, payload: { messageId } });

describe("não lidas das salas das rodas", () => {
  it("ficam no servidor: contam as dos outros, com as menções, e somem nos outros aparelhos ao ler", async () => {
    const mine = await post(alice, "oi gente");
    await post(bob, "bom dia");
    await post(bob, "@alice bora jogar?");
    await post(bob, "respondendo", mine);
    const last = await post(bob, "@todos reunião"); // membro comum não tem o @todos: não conta como menção

    const first = await hello(alice);
    expect(first.hello.channelUnread).toEqual({ [channel]: 4 });
    expect(first.hello.channelMentions).toEqual({ [channel]: 2 });

    // leu no celular: o PC fica sabendo na hora, e uma conexão nova já vem sem nada
    expect((await read(alice, last)).statusCode).toBe(204);
    expect(await first.socket.waitFor("channel.read")).toEqual({ type: "channel.read", channelId: channel, messageId: last });
    const again = await hello(alice);
    expect(again.hello.channelUnread).toEqual({});
    expect(again.hello.channelMentions).toEqual({});
    expect(again.hello.channelReads?.[channel]).toBe(last);

    // nunca volta atrás
    first.socket.clear();
    expect((await read(alice, mine)).statusCode).toBe(204);
    expect((await hello(alice)).hello.channelReads?.[channel]).toBe(last);
    expect(first.socket.events.some((e) => e.type === "channel.read")).toBe(false);
  });

  it("quem entra depois não herda o que foi dito antes; mensagem inexistente e conversa privada não passam", async () => {
    const old = await post(bob, "antes da carol");
    const carol = await registerUser(t, "member", "carol");
    expect((await hello(carol)).hello.channelUnread).toEqual({});
    await post(bob, "oi carol");
    expect((await hello(carol)).hello.channelUnread).toEqual({ [channel]: 1 });

    expect((await read(alice, old + 999)).statusCode).toBe(204);
    expect((await hello(alice)).hello.channelReads?.[channel]).toBeUndefined();

    const conv = t.ctx.store.createConversation("dm", "", [alice.id, bob.id]);
    expect((await read(alice, old, conv.id)).statusCode).toBe(404);
    expect((await read(alice, old, "nao-existe")).statusCode).toBe(404);
  });

  it("no deploy, quem já estava nas rodas começa com tudo lido (antes as não lidas eram só do navegador)", async () => {
    const last = await post(bob, "mensagem antiga");
    const db = t.ctx.store.db;
    db.exec("DROP TABLE channel_reads");
    db.exec(MIGRATIONS[18]!);
    const { hello: h } = await hello(alice);
    expect(h.channelUnread).toEqual({});
    expect(h.channelReads?.[channel]).toBe(last);
  });
});
