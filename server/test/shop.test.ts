import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bundlePrice, COINS, DEFAULT_LOOK, shopBundle, shopItem } from "@resenha/shared";
import { coinDay, payVoiceMinute } from "../src/routes/shop.ts";
import { createTestApp, listen, registerUser, TestSocket, textChannelId, voiceChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let admin: TestUser;
let ana: TestUser;
beforeEach(async () => {
  t = await createTestApp();
  admin = await registerUser(t, "admin", "chefe"); // primeira conta admin = criador do site
  ana = await registerUser(t, "member", "ana");
});
afterEach(async () => t.close());

const req = (u: TestUser, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: u.cookie }, ...(payload ? { payload } : {}) });
/** Dá moedas pelo bônus de dias passados (25 ou mais por dia). */
const giveCoins = (u: TestUser, days: number) => {
  for (let d = 1; d <= days; d++) t.ctx.store.claimDaily(u.id, `2000-01-${String(d).padStart(2, "0")}`);
};

describe("moedas", () => {
  it("bônus do dia só na primeira conexão do dia, avisando quanto veio", async () => {
    const port = await listen(t);
    const first = await TestSocket.connect(port, ana.cookie);
    expect((await first.waitFor("hello")).wallet).toEqual({ coins: 0, items: [] });
    expect(await first.waitFor("wallet")).toMatchObject({ wallet: { coins: COINS.daily }, note: expect.stringContaining(`+${COINS.daily} moedas`) });

    const second = await TestSocket.connect(port, ana.cookie);
    expect((await second.waitFor("hello")).wallet.coins).toBe(COINS.daily);
    await expect(second.waitFor("wallet", () => true, 300)).rejects.toThrow(/timeout/);
    first.close();
    second.close();
  });

  it("call com mais alguém paga por minuto até o teto do dia; sozinho não ganha", () => {
    const ch = voiceChannelId(t);
    t.ctx.voice.join(ana.id, "c1", ch);
    payVoiceMinute(t.ctx);
    expect(t.ctx.store.wallet(ana.id).coins).toBe(0);

    t.ctx.voice.join(admin.id, "c2", ch);
    for (let i = 0; i < COINS.voiceDailyMax + 10; i++) payVoiceMinute(t.ctx);
    expect(t.ctx.store.wallet(ana.id).coins).toBe(COINS.voiceDailyMax);
    // dia seguinte: o contador zera
    expect(t.ctx.store.addCappedCoin(ana.id, "2999-01-01", "voice")).toBe(true);
    expect(coinDay(new Date("2026-11-25T02:00:00Z"))).toBe("2026-11-24"); // 23h em Brasília ainda é dia 24
  });

  it("admin dá moedas de presente com aviso; membro não pode", async () => {
    expect((await req(ana, "POST", `/api/admin/users/${admin.id}/coins`, { amount: 50 })).statusCode).toBe(403);
    expect((await req(admin, "POST", `/api/admin/users/${ana.id}/coins`, { amount: 0 })).statusCode).toBe(400);
    expect((await req(admin, "POST", `/api/admin/users/${ana.id}/coins`, { amount: 150 })).statusCode).toBe(204);
    expect(t.ctx.store.wallet(ana.id).coins).toBe(150);
    expect(t.ctx.store.wallet(admin.id).coins).toBe(0);
    expect(t.ctx.store.listNotices(ana.id).at(-1)?.text).toContain("150 moedas de presente");
  });

  it("bônus cresce a cada dia seguido até o teto e volta ao começo se pular um dia", () => {
    const days = ["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05"];
    expect(days.map((d) => t.ctx.store.claimDaily(ana.id, d)?.coins)).toEqual([25, 30, 35, 40, 45, 50, 50]);
    expect(t.ctx.store.claimDaily(ana.id, "2026-03-05")).toBeNull();
    expect(t.ctx.store.claimDaily(ana.id, "2026-03-07")).toEqual({ coins: COINS.daily, streak: 1 });
    expect(t.ctx.store.wallet(ana.id).coins).toBe(275 + COINS.daily);
  });

  it("mensagem enviada paga até o teto do dia", async () => {
    const ch = textChannelId(t);
    for (let i = 0; i < COINS.messageDailyMax + 2; i++) {
      expect((await req(ana, "POST", `/api/channels/${ch}/messages`, { content: `oi ${i}` })).statusCode).toBe(201);
    }
    expect(t.ctx.store.wallet(ana.id).coins).toBe(COINS.messageDailyMax * COINS.perMessage);
  });

  it("quem convidou ganha quando a pessoa cria a conta, e fica sabendo", async () => {
    const port = await listen(t);
    const socket = await TestSocket.connect(port, ana.cookie);
    await socket.waitFor("wallet"); // bônus do dia
    t.ctx.store.createInvite({ code: "da-ana", role: "member", maxUses: 1, expiresAt: null, createdBy: ana.id });
    const payload = { code: "da-ana", username: "bia", displayName: "Bia", password: "senha-forte-123" };
    expect((await t.app.inject({ method: "POST", url: "/api/auth/register", payload })).statusCode).toBe(201);
    const { wallet, note } = await socket.waitFor("wallet", (e) => !!e.note?.includes("convite"));
    expect(wallet.coins).toBe(COINS.daily + COINS.invite);
    expect(note).toContain("Bia");
    socket.close();
  });
});

describe("loja", () => {
  const item = shopItem("neon")!;

  it("sem moedas não compra; comprando, desconta uma vez só", async () => {
    expect((await req(ana, "POST", `/api/shop/${item.id}/buy`)).json().error).toMatch(/insuficientes/);
    expect((await req(ana, "POST", "/api/shop/nao-existe/buy")).statusCode).toBe(404);
    giveCoins(ana, Math.ceil(item.price / COINS.daily));
    const before = t.ctx.store.wallet(ana.id).coins;
    const res = await req(ana, "POST", `/api/shop/${item.id}/buy`);
    expect(res.json().wallet).toEqual({ coins: before - item.price, items: [item.id] });
    expect((await req(ana, "POST", `/api/shop/${item.id}/buy`)).json().error).toMatch(/já tem/);
    expect(t.ctx.store.wallet(ana.id).coins).toBe(before - item.price);
  });

  it("só usa no perfil o que comprou, e no tipo certo", async () => {
    const equip = (look: object) => req(ana, "PATCH", "/api/me", { look: { ...DEFAULT_LOOK, ...look } });
    expect((await equip({ deco: item.id })).json().error).toMatch(/Loja/);
    expect((await equip({ nickFx: item.id })).statusCode).toBe(400); // decoração não vai no nick
    giveCoins(ana, Math.ceil(item.price / COINS.daily));
    await req(ana, "POST", `/api/shop/${item.id}/buy`);
    expect((await equip({ deco: item.id })).json().me.look.deco).toBe(item.id);
  });
});

describe("feedback implementado", () => {
  it("o criador marca, quem mandou recebe o aviso na hora e no próximo hello, e dispensa", async () => {
    const port = await listen(t);
    const anaSocket = await TestSocket.connect(port, ana.cookie);
    await anaSocket.waitFor("hello");
    await req(ana, "POST", "/api/client-errors", { kind: "feedback", message: "Sugestão: gif na foto de perfil" });
    const [fb] = (await req(admin, "GET", "/api/admin/feedback")).json().feedback;

    const outro = await registerUser(t, "admin", "outro-admin");
    expect((await req(outro, "POST", `/api/admin/feedback/${fb.id}/done`)).statusCode).toBe(403);
    const done = await req(admin, "POST", `/api/admin/feedback/${fb.id}/done`);
    expect(done.json().entry.doneAt).toBeTypeOf("number");
    expect((await req(admin, "POST", `/api/admin/feedback/${fb.id}/done`)).statusCode).toBe(404); // não avisa duas vezes

    const { notice } = await anaSocket.waitFor("user.notice");
    expect(notice.text).toContain("gif na foto de perfil");
    const again = await TestSocket.connect(port, ana.cookie);
    expect((await again.waitFor("hello")).notices).toEqual([notice]);

    expect((await req(admin, "DELETE", `/api/me/notices/${notice.id}`)).statusCode).toBe(404); // aviso de outra pessoa
    expect((await req(ana, "DELETE", `/api/me/notices/${notice.id}`)).statusCode).toBe(204);
    expect(t.ctx.store.listNotices(ana.id)).toEqual([]);
    anaSocket.close();
    again.close();
  });
});

describe("conjuntos", () => {
  const buyBundle = (u: TestUser, id: string) => req(u, "POST", `/api/shop/bundles/${id}/buy`);

  it("compra o conjunto inteiro com desconto e ganha todas as peças", async () => {
    t.ctx.store.addCoins(ana.id, 1000);
    const { price } = bundlePrice(shopBundle("conjunto-sakura")!, []);
    const res = await buyBundle(ana, "conjunto-sakura");
    expect(res.statusCode).toBe(200);
    expect(res.json().wallet.coins).toBe(1000 - price);
    expect(res.json().wallet.items).toEqual(expect.arrayContaining(["sakura", "nick-sakura", "cena-sakura"]));
  });

  it("quem já tem uma peça paga só o que falta, sem ganhar a peça repetida", async () => {
    t.ctx.store.addCoins(ana.id, 1000);
    expect((await req(ana, "POST", "/api/shop/sakura/buy")).statusCode).toBe(200);
    const before = t.ctx.store.wallet(ana.id).coins;
    const { price } = bundlePrice(shopBundle("conjunto-sakura")!, ["sakura"]);
    expect((await buyBundle(ana, "conjunto-sakura")).json().wallet.coins).toBe(before - price);
    expect(t.ctx.store.wallet(ana.id).items.filter((i) => i === "sakura")).toHaveLength(1);
  });

  it("sem moeda não compra nada; completo e inexistente são recusados", async () => {
    giveCoins(ana, 2);
    const poor = await buyBundle(ana, "conjunto-magma");
    expect(poor.statusCode).toBe(400);
    expect(poor.json().error).toMatch(/insuficientes/);
    expect(t.ctx.store.wallet(ana.id).items).toEqual([]);

    t.ctx.store.addCoins(ana.id, 5000);
    expect((await buyBundle(ana, "conjunto-magma")).statusCode).toBe(200);
    expect((await buyBundle(ana, "conjunto-magma")).json().error).toMatch(/completo/);
    expect((await buyBundle(ana, "nao-existe")).statusCode).toBe(404);
  });
});
