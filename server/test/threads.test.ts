import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, registerUser, textChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let dono: TestUser;
let bob: TestUser;
let channel: string;

beforeEach(async () => {
  t = await createTestApp();
  dono = await registerUser(t, "admin", "dono");
  bob = await registerUser(t, "member", "bob");
  channel = textChannelId(t);
});
afterEach(() => t.close());

const req = (user: TestUser, method: "GET" | "POST" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });
const post = (user: TestUser, content: string, extra: object = {}, ch = channel) =>
  req(user, "POST", `/api/channels/${ch}/messages`, { content, attachmentIds: [], ...extra });

describe("tópicos", () => {
  it("respostas ficam fora da conversa principal; a de origem mostra quantas e quem respondeu", async () => {
    const root = (await post(dono, "qual filme sexta?")).json().message;
    expect(root).toMatchObject({ threadRoot: null, thread: null });
    expect((await post(bob, "duna", { threadRoot: root.id })).statusCode).toBe(201);
    const last = (await post(dono, "fechado", { threadRoot: root.id })).json().message;
    expect(last.threadRoot).toBe(root.id);

    const main = (await req(bob, "GET", `/api/channels/${channel}/messages`)).json().messages;
    expect(main.map((m: { id: number }) => m.id)).toEqual([root.id]);
    expect(main[0].thread).toMatchObject({ count: 2, lastAt: last.createdAt, participantIds: [dono.id, bob.id] });

    const thread = (await req(bob, "GET", `/api/messages/${root.id}/thread`)).json();
    expect(thread.root.id).toBe(root.id);
    expect(thread.messages.map((m: { content: string }) => m.content)).toEqual(["duna", "fechado"]);

    // resposta não conta como não lida da sala (abrir a sala marca o que está na conversa principal)
    expect(t.ctx.store.channelReadState(t.ctx.store.userById(bob.id)!, [channel]).unread[channel]).toBe(1);
  });

  it("sem tópico dentro de tópico, nem em conversa privada; apagar a de origem leva as respostas", async () => {
    const root = (await post(dono, "regras")).json().message;
    const answer = (await post(bob, "ok", { threadRoot: root.id })).json().message;
    expect((await post(bob, "e aí", { threadRoot: answer.id })).statusCode).toBe(400);

    const dm = t.ctx.store.createConversation("dm", "", [dono.id, bob.id]);
    const dmRoot = (await post(dono, "oi", {}, dm.id)).json().message;
    expect((await post(bob, "oi", { threadRoot: dmRoot.id }, dm.id)).statusCode).toBe(400);

    await req(dono, "DELETE", `/api/messages/${root.id}`);
    expect(t.ctx.store.messageById(answer.id)).toBeNull();
  });
});
