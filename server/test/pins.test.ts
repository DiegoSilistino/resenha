import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LIMITS } from "@resenha/shared";
import { createTestApp, listen, registerUser, TestSocket, textChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let dono: TestUser;
let bob: TestUser;
let channel: string;
const sockets: TestSocket[] = [];

beforeEach(async () => {
  t = await createTestApp();
  dono = await registerUser(t, "admin", "dono"); // o primeiro admin é o dono da roda principal
  bob = await registerUser(t, "member", "bob");
  channel = textChannelId(t);
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await t.close();
});

const req = (user: TestUser, method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });

async function post(user: TestUser, content: string, ch = channel): Promise<number> {
  return (await req(user, "POST", `/api/channels/${ch}/messages`, { content, attachmentIds: [] })).json().message.id;
}

describe("mensagens fixadas", () => {
  it("na roda, quem modera fixa e desafixa; todos veem na hora e na lista; membro comum não mexe", async () => {
    const id = await post(bob, "regras: sem spoiler");
    const port = await listen(t);
    const s = await TestSocket.connect(port, bob.cookie);
    sockets.push(s);
    await s.waitFor("hello");

    expect((await req(bob, "PUT", `/api/messages/${id}/pin`)).statusCode).toBe(403);
    const pinned = await req(dono, "PUT", `/api/messages/${id}/pin`);
    expect(pinned.statusCode).toBe(200);
    const pinnedAt = pinned.json().message.pinnedAt;
    expect(pinnedAt).toBeTypeOf("number");
    expect((await s.waitFor("message.update", (e) => e.message.id === id)).message.pinnedAt).toBe(pinnedAt);

    // fixar de novo não muda a data; a lista é para todo mundo que vê a sala
    expect((await req(dono, "PUT", `/api/messages/${id}/pin`)).json().message.pinnedAt).toBe(pinnedAt);
    expect((await req(bob, "GET", `/api/channels/${channel}/pins`)).json().messages.map((m: { id: number }) => m.id)).toEqual([id]);

    expect((await req(bob, "DELETE", `/api/messages/${id}/pin`)).statusCode).toBe(403);
    s.clear();
    expect((await req(dono, "DELETE", `/api/messages/${id}/pin`)).json().message.pinnedAt).toBeNull();
    expect((await s.waitFor("message.update", (e) => e.message.id === id)).message.pinnedAt).toBeNull();
    expect((await req(bob, "GET", `/api/channels/${channel}/pins`)).json().messages).toEqual([]);
  });

  it("na conversa, quem participa fixa; quem está fora nem enxerga", async () => {
    const carol = await registerUser(t, "member", "carol");
    const conv = t.ctx.store.createConversation("dm", "", [bob.id, carol.id]);
    const id = await post(bob, "endereço da festa", conv.id);
    expect((await req(carol, "PUT", `/api/messages/${id}/pin`)).statusCode).toBe(200);
    expect((await req(dono, "PUT", `/api/messages/${id}/pin`)).statusCode).toBe(404);
    expect((await req(dono, "GET", `/api/channels/${conv.id}/pins`)).statusCode).toBe(404);
    expect((await req(bob, "GET", `/api/channels/${conv.id}/pins`)).json().messages).toHaveLength(1);
  });

  it(`no máximo ${LIMITS.pinsPerChannel} por sala`, async () => {
    for (let i = 0; i < LIMITS.pinsPerChannel; i++) t.ctx.store.setPinned(await post(dono, `fixa ${i}`), true);
    const extra = await post(dono, "uma a mais");
    expect((await req(dono, "PUT", `/api/messages/${extra}/pin`)).statusCode).toBe(400);
  });
});
