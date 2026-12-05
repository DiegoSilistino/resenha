import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, listen, registerUser, TestSocket, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let bob: TestUser; // dono da roda
let carol: TestUser;
let dave: TestUser;
let rodaId: string;

const req = (user: TestUser, method: "POST" | "PATCH", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });
const voiceRooms = () => t.ctx.store.listChannels(rodaId).filter((c) => c.kind === "voice").map((c) => c.id);
const moderate = (by: TestUser, target: TestUser, body: object) => req(by, "POST", `/api/voice/members/${target.id}`, body);
const member = (channelId: string, userId: string) => t.ctx.voice.members(channelId).find((m) => m.userId === userId);

beforeEach(async () => {
  t = await createTestApp();
  bob = await registerUser(t, "member", "bob");
  carol = await registerUser(t, "member", "carol");
  dave = await registerUser(t, "member", "dave");
  rodaId = (await req(bob, "POST", "/api/rodas", { name: "Ranked", template: "jogos", privacy: "aberta" })).json().roda.id;
  for (const u of [carol, dave]) expect((await req(u, "POST", `/api/rodas/${rodaId}/join`)).statusCode).toBe(204);
});
afterEach(async () => {
  await t.close();
});

describe("moderação na chamada", () => {
  it("mutar trava o microfone no LiveKit e vale na roda toda até liberar; ensurdecer também trava", async () => {
    const [ranked, casual] = voiceRooms() as [string, string];
    t.ctx.voice.join(carol.id, "c1", ranked);
    t.ctx.voice.join(dave.id, "d1", ranked);

    expect((await moderate(dave, carol, { action: "mute" })).statusCode).toBe(403); // Membro não modera
    expect((await moderate(bob, bob, { action: "mute" })).statusCode).toBe(404); // bob nem está na chamada
    expect((await moderate(bob, carol, { action: "mute" })).statusCode).toBe(204);
    expect(member(ranked, carol.id)?.serverMuted).toBe(true);
    expect(t.gateway.rights.at(-1)).toEqual({ userId: carol.id, channelId: ranked, mic: false });

    // trocar de sala não livra: o token da outra sala já sai sem microfone
    expect((await req(carol, "POST", "/api/voice/token", { channelId: casual })).statusCode).toBe(200);
    expect(t.gateway.tokens.at(-1)).toMatchObject({ userId: carol.id, mic: false });

    await moderate(bob, carol, { action: "unmute" });
    expect(member(ranked, carol.id)?.serverMuted).toBeUndefined();
    expect(t.gateway.rights.at(-1)?.mic).toBe(true);

    await moderate(bob, carol, { action: "deafen" });
    expect(member(ranked, carol.id)).toMatchObject({ serverDeafened: true });
    expect(t.gateway.rights.at(-1)?.mic).toBe(false);
  });

  it("mover avisa o app da pessoa; desconectar tira do LiveKit", async () => {
    const [ranked, casual] = voiceRooms() as [string, string];
    t.ctx.voice.join(carol.id, "c1", ranked);
    const socket = await TestSocket.connect(await listen(t), carol.cookie);
    await socket.waitFor("hello");

    expect((await moderate(bob, carol, { action: "move", channelId: ranked })).statusCode).toBe(400);
    expect((await moderate(bob, carol, { action: "move", channelId: casual })).statusCode).toBe(204);
    expect(await socket.waitFor("voice.move")).toMatchObject({ channelId: casual });

    expect((await moderate(bob, carol, { action: "disconnect" })).statusCode).toBe(204);
    expect(t.gateway.kicked).toContainEqual({ userId: carol.id, channelId: ranked });
  });
});

describe("limite de pessoas", () => {
  it("sala cheia não deixa entrar (quem modera entra); só sala de voz tem limite", async () => {
    const [ranked] = voiceRooms() as [string];
    const text = t.ctx.store.listChannels(rodaId).find((c) => c.kind === "text")!.id;
    expect((await req(carol, "PATCH", `/api/channels/${ranked}`, { userLimit: 1 })).statusCode).toBe(403);
    expect((await req(bob, "PATCH", `/api/channels/${text}`, { userLimit: 1 })).statusCode).toBe(400);
    expect((await req(bob, "PATCH", `/api/channels/${ranked}`, { userLimit: 1 })).json().channel.userLimit).toBe(1);

    t.ctx.voice.join(carol.id, "c1", ranked);
    expect((await req(carol, "POST", "/api/voice/token", { channelId: ranked })).statusCode).toBe(200); // já está nela
    expect((await req(dave, "POST", "/api/voice/token", { channelId: ranked })).statusCode).toBe(403);
    expect((await req(bob, "POST", "/api/voice/token", { channelId: ranked })).statusCode).toBe(200);

    await req(bob, "PATCH", `/api/channels/${ranked}`, { userLimit: null });
    expect(t.ctx.store.channelById(ranked)!.userLimit).toBeUndefined();
    expect((await req(dave, "POST", "/api/voice/token", { channelId: ranked })).statusCode).toBe(200);
  });
});
