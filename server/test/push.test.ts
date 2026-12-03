import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MUTE_FOREVER } from "@resenha/shared";
import { createFcmSender, parseServiceAccount } from "../src/push/fcm.ts";
import { createTestApp, listen, registerUser, TestSocket, textChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let ana: TestUser;
let bob: TestUser;
let sent: { token: string; data: Record<string, string> }[];
beforeEach(async () => {
  sent = [];
  t = await createTestApp({
    pushSender: {
      send: async (token, data) => {
        sent.push({ token, data });
        return token === "sumiu" ? "gone" : "ok";
      },
    },
  });
  await registerUser(t, "admin", "chefe");
  ana = await registerUser(t, "member", "ana");
  bob = await registerUser(t, "member", "bob");
});
afterEach(async () => t.close());

const putToken = (u: TestUser, token: string, mode: string) =>
  t.app.inject({ method: "PUT", url: "/api/me/push", headers: { cookie: u.cookie }, payload: { token, mode } });
const say = (u: TestUser, channelId: string, content: string, replyTo?: number) =>
  t.app.inject({
    method: "POST",
    url: `/api/channels/${channelId}/messages`,
    headers: { cookie: u.cookie },
    payload: { content, attachmentIds: [], ...(replyTo ? { replyTo } : {}) },
  });
/** O envio é "dispara e esquece": deixa as promessas do push andarem. */
const settle = () => new Promise((r) => setTimeout(r, 20));

describe("push do app Android", () => {
  it("sala da roda no 'só menções': avisa @bob e resposta a ele; @todos sem a permissão e conversa solta não", async () => {
    expect((await putToken(bob, "tok-bob", "mentions")).statusCode).toBe(204);
    const sala = textChannelId(t);
    const name = t.ctx.store.channelById(sala)!.name;
    const mine = (await say(bob, sala, "alguém joga hoje?")).json().message.id as number;
    await say(ana, sala, "oi geral");
    await say(ana, sala, "@todos bora"); // cargo Membro não tem "todos": é só texto
    await say(ana, sala, "bora ||segredo|| @bob?");
    await say(ana, sala, "eu jogo", mine);
    await settle();
    expect(sent).toEqual([
      { token: "tok-bob", data: { kind: "message", title: `ANA em #${name}`, body: "bora ▒▒▒▒ @bob?", tag: `canal-${sala}`, path: `/c/${sala}` } },
      { token: "tok-bob", data: expect.objectContaining({ body: "eu jogo" }) },
    ]);
  });

  it("'todas' do aparelho avisa tudo; a sala em 'nada' ou silenciada manda mais que o aparelho", async () => {
    await putToken(bob, "tok-bob", "all");
    const sala = textChannelId(t);
    await say(ana, sala, "oi");
    await settle();
    expect(sent).toHaveLength(1);

    t.ctx.store.setNotifyPref(bob.id, { targetId: sala, mutedUntil: null, level: "none" });
    await say(ana, sala, "@bob ei");
    t.ctx.store.setNotifyPref(bob.id, { targetId: sala, mutedUntil: MUTE_FOREVER, level: "all" });
    await say(ana, sala, "@bob ei de novo");
    t.ctx.store.setNotifyPref(bob.id, { targetId: sala, mutedUntil: null, level: null });
    t.ctx.store.setNotifyPref(bob.id, { targetId: ana.id, mutedUntil: MUTE_FOREVER, level: null }); // silenciou a pessoa
    await say(ana, sala, "@bob ainda?");
    await settle();
    expect(sent).toHaveLength(1);
  });

  it("conversa privada sempre avisa; não com o Resenha na frente em algum aparelho, e quem você bloqueou nunca", async () => {
    await putToken(bob, "tok-bob", "mentions"); // no privado é com você: conta como menção
    const { id } = t.ctx.store.createConversation("dm", "", [ana.id, bob.id]);
    const port = await listen(t);
    const pc = await TestSocket.connect(port, bob.cookie);
    await pc.waitFor("hello");
    expect(pc.events.find((e) => e.type === "hello")).toMatchObject({ features: { push: true } });

    await say(ana, id, "tá aí?"); // o PC do bob está na frente dele
    pc.send({ type: "active", active: false });
    await settle();
    await say(ana, id, "e agora?");
    await settle();
    expect(sent).toEqual([{ token: "tok-bob", data: expect.objectContaining({ title: "ANA", body: "e agora?", path: `/conversas/${id}` }) }]);

    t.ctx.store.block(bob.id, ana.id);
    await say(ana, id, "ei");
    await settle();
    expect(sent).toHaveLength(1);
    pc.close();
  });

  it("chamada no privado avisa quem está sendo chamado", async () => {
    await putToken(bob, "tok-bob", "mentions");
    const { id } = t.ctx.store.createConversation("dm", "", [ana.id, bob.id]);
    const port = await listen(t);
    const a = await TestSocket.connect(port, ana.cookie);
    await a.waitFor("hello");
    a.send({ type: "voice.join", channelId: id });
    await a.waitFor("call.ring", (e) => !!e.ring);
    await settle();
    expect(sent).toEqual([{ token: "tok-bob", data: expect.objectContaining({ kind: "call", title: "ANA está te ligando", tag: `chamada-${id}` }) }]);
    a.close();
  });

  it("aparelho que sumiu é esquecido; sair da conta apaga o aparelho; recusa token inválido e quem não entrou", async () => {
    await putToken(bob, "sumiu", "all");
    await say(ana, textChannelId(t), "oi");
    await settle();
    expect(t.ctx.store.pushTokens(bob.id)).toEqual([]);

    await putToken(bob, "tok-bob", "all");
    expect(t.ctx.store.pushTokens(bob.id)).toEqual([{ token: "tok-bob", mode: "all" }]);
    await t.app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: bob.cookie } });
    expect(t.ctx.store.pushTokens(bob.id)).toEqual([]);

    expect((await putToken(ana, "", "all")).statusCode).toBe(400);
    expect((await putToken(ana, "x", "talvez")).statusCode).toBe(400);
    expect((await t.app.inject({ method: "PUT", url: "/api/me/push", payload: { token: "x", mode: "all" } })).statusCode).toBe(401);
  });
});

describe("Firebase (FCM)", () => {
  it("assina o JWT com a chave da conta, guarda o token de acesso e manda só data com prioridade alta", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const key = JSON.stringify({ project_id: "p1", client_email: "push@p1.iam", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
    const account = parseServiceAccount(Buffer.from(key).toString("base64"));
    expect(parseServiceAccount(key)).toEqual(account);
    expect(() => parseServiceAccount("{}")).toThrow(/project_id/);

    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes("oauth2")) return Response.json({ access_token: "acesso", expires_in: 3600 });
      return calls.length === 2 ? Response.json({}) : new Response('{"error":{"status":"NOT_FOUND"}}', { status: 404 });
    }) as unknown as typeof fetch;
    const sender = createFcmSender(account, fakeFetch);
    expect(await sender.send("tok", { kind: "message" })).toBe("ok");
    expect(await sender.send("tok2", { kind: "call" })).toBe("gone");
    expect(calls.map((c) => c.url)).toEqual([
      "https://oauth2.googleapis.com/token",
      "https://fcm.googleapis.com/v1/projects/p1/messages:send",
      "https://fcm.googleapis.com/v1/projects/p1/messages:send",
    ]);

    const assertion = new URLSearchParams(String(calls[0]!.init.body)).get("assertion")!;
    const [header, payload, signature] = assertion.split(".") as [string, string, string];
    expect(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(publicKey, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(payload, "base64url").toString())).toMatchObject({
      iss: "push@p1.iam",
      aud: "https://oauth2.googleapis.com/token",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
    });
    expect((calls[1]!.init.headers as Record<string, string>).authorization).toBe("Bearer acesso");
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({
      message: { token: "tok", data: { kind: "message" }, android: { priority: "HIGH", ttl: "86400s" } },
    });
    expect(JSON.parse(String(calls[2]!.init.body)).message.android.ttl).toBe("30s");
  });
});
