import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, registerUser, textChannelId, type TestApp, type TestUser } from "./helpers.ts";
import { multipart } from "./images.ts";

let t: TestApp;
let dono: TestUser;
let bob: TestUser;
let carol: TestUser;
let channel: string;

beforeEach(async () => {
  t = await createTestApp();
  dono = await registerUser(t, "admin", "dono");
  bob = await registerUser(t, "member", "bob");
  carol = await registerUser(t, "member", "carol");
  channel = textChannelId(t);
});
afterEach(() => t.close());

const req = (user: TestUser, method: "POST" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });
const post = async (user: TestUser, content: string, ch: string, attachmentIds: string[] = []) =>
  (await req(user, "POST", `/api/channels/${ch}/messages`, { content, attachmentIds })).json().message;
const forward = (user: TestUser, id: number, channelId: string) => req(user, "POST", `/api/messages/${id}/forward`, { channelId });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

describe("encaminhar", () => {
  it("copia texto e anexo para a conversa, cada um com o seu arquivo", async () => {
    const up = multipart("meme.png", PNG);
    const att = (await t.app.inject({ method: "POST", url: "/api/uploads", headers: { ...up.headers, cookie: bob.cookie }, payload: up.payload })).json().attachment;
    const original = await post(bob, "olha isso", channel, [att.id]);
    const dm = t.ctx.store.createConversation("dm", "", [bob.id, carol.id]);

    const res = await forward(bob, original.id, dm.id);
    expect(res.statusCode).toBe(201);
    const copy = res.json().message;
    expect(copy).toMatchObject({ channelId: dm.id, authorId: bob.id, content: "olha isso", forwarded: true, replyTo: null });
    expect(copy.attachments).toHaveLength(1);
    expect(copy.attachments[0].id).not.toBe(att.id);

    // apagar a original não leva o arquivo da cópia
    await req(bob, "DELETE", `/api/messages/${original.id}`);
    expect(existsSync(t.ctx.uploads.pathFor(copy.attachments[0].id))).toBe(true);
  });

  it("não encaminha o que não vê nem para onde não entra", async () => {
    const dm = t.ctx.store.createConversation("dm", "", [bob.id, carol.id]);
    const secret = await post(bob, "segredo", dm.id);
    expect((await forward(dono, secret.id, channel)).statusCode).toBe(404);
    const open = await post(dono, "aviso", channel);
    expect((await forward(dono, open.id, dm.id)).statusCode).toBe(404);
  });

  it("encaminhada não menciona ninguém", async () => {
    const dm = t.ctx.store.createConversation("dm", "", [dono.id, carol.id]);
    const withMention = await post(dono, "@bob vem jogar", dm.id);
    expect((await forward(dono, withMention.id, channel)).statusCode).toBe(201);
    const state = t.ctx.store.channelReadState(t.ctx.store.userById(bob.id)!, [channel]);
    expect(state.unread[channel]).toBe(1);
    expect(state.mentions[channel]).toBeUndefined();
  });
});
