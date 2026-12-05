import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, registerUser, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let bob: TestUser; // dono da roda
let carol: TestUser;
let rodaId: string;

const req = (user: TestUser, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });

const sala = () => t.ctx.store.listChannels(rodaId).find((c) => c.kind === "text")!.id;
const post = (user: TestUser) => req(user, "POST", `/api/channels/${sala()}/messages`, { content: "oi", attachmentIds: [] });

beforeEach(async () => {
  t = await createTestApp();
  bob = await registerUser(t, "member", "bob");
  carol = await registerUser(t, "member", "carol");
  const res = await req(bob, "POST", "/api/rodas", { name: "Ranked", template: "jogos", privacy: "aberta" });
  rodaId = res.json().roda.id;
  expect((await req(carol, "POST", `/api/rodas/${rodaId}/join`)).statusCode).toBe(204);
});
afterEach(async () => {
  await t.close();
});

describe("banir", () => {
  it("tira da roda e não deixa voltar pela roda aberta nem por convite, até desbanir", async () => {
    expect((await req(carol, "PUT", `/api/rodas/${rodaId}/bans/${bob.id}`)).statusCode).toBe(403);
    expect((await req(bob, "PUT", `/api/rodas/${rodaId}/bans/${bob.id}`)).statusCode).toBe(400);
    expect((await req(bob, "PUT", `/api/rodas/${rodaId}/bans/${carol.id}`)).statusCode).toBe(204);

    expect(t.ctx.store.rodaById(rodaId)!.members).not.toHaveProperty(carol.id);
    expect((await post(carol)).statusCode).toBe(404);
    expect((await req(carol, "POST", `/api/rodas/${rodaId}/join`)).statusCode).toBe(403);
    expect(t.ctx.store.openRodasFor(carol.id).map((r) => r.id)).not.toContain(rodaId);
    const invite = (await req(bob, "POST", `/api/rodas/${rodaId}/invites`, {})).json().invite;
    expect((await req(carol, "POST", `/api/invites/${invite.code}/join`)).statusCode).toBe(403);
    expect((await req(bob, "GET", `/api/rodas/${rodaId}/bans`)).json().bans.map((b: { user: { id: string } }) => b.user.id)).toEqual([carol.id]);

    expect((await req(bob, "DELETE", `/api/rodas/${rodaId}/bans/${carol.id}`)).statusCode).toBe(204);
    expect((await req(carol, "POST", `/api/rodas/${rodaId}/join`)).statusCode).toBe(204);
  });
});

describe("sala só para alguns cargos", () => {
  it("quem não tem o cargo nem vê a sala (lista, mensagens, envio); o dono sempre vê; vazio volta a ser de todos", async () => {
    const roda = t.ctx.store.rodaById(rodaId)!;
    const carolRole = roda.members[carol.id]!;
    const other = roda.roles.find((r) => !r.owner && r.id !== carolRole)!;
    const sees = () => t.ctx.store.listChannelsFor(t.ctx.store.userById(carol.id)!).some((c) => c.id === sala());

    expect((await req(carol, "PATCH", `/api/channels/${sala()}`, { roleIds: [other.id] })).statusCode).toBe(403);
    expect((await req(bob, "PATCH", `/api/channels/${sala()}`, { roleIds: ["cargo-que-nao-existe"] })).statusCode).toBe(400);
    expect((await req(bob, "PATCH", `/api/channels/${sala()}`, { roleIds: [other.id] })).json().channel.roleIds).toEqual([other.id]);
    expect(sees()).toBe(false);
    expect((await post(carol)).statusCode).toBe(404);
    expect((await post(bob)).statusCode).toBe(201); // dono vê

    await req(bob, "PATCH", `/api/channels/${sala()}`, { roleIds: [other.id, carolRole] });
    expect(sees()).toBe(true);
    await req(bob, "PATCH", `/api/channels/${sala()}`, { roleIds: null });
    expect(t.ctx.store.channelById(sala())!.roleIds).toBeUndefined();
    expect((await post(carol)).statusCode).toBe(201);
  });
});

describe("castigo", () => {
  it("por um tempo só lê: não escreve; tirar o castigo devolve tudo", async () => {
    expect((await req(carol, "PUT", `/api/rodas/${rodaId}/members/${bob.id}/timeout`, { minutes: 5 })).statusCode).toBe(403);
    expect((await req(bob, "PUT", `/api/rodas/${rodaId}/members/${carol.id}/timeout`, { minutes: 7 })).statusCode).toBe(400);
    expect((await req(bob, "PUT", `/api/rodas/${rodaId}/members/${carol.id}/timeout`, { minutes: 5 })).statusCode).toBe(204);

    const until = t.ctx.store.rodaById(rodaId)!.timeouts[carol.id]!;
    expect(until).toBeGreaterThan(Date.now() + 4 * 60_000);
    expect((await post(carol)).statusCode).toBe(403);
    expect(t.ctx.store.permsOf(t.ctx.store.userById(carol.id)!, rodaId).has("ver")).toBe(true);

    expect((await req(bob, "PUT", `/api/rodas/${rodaId}/members/${carol.id}/timeout`, { minutes: 0 })).statusCode).toBe(204);
    expect(t.ctx.store.rodaById(rodaId)!.timeouts).toEqual({});
    expect((await post(carol)).statusCode).toBe(201);
  });
});
