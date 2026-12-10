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

describe("apelido e categorias", () => {
  it("cada um escolhe o próprio apelido na roda; vazio volta ao nome de sempre", async () => {
    expect((await req(carol, "PUT", `/api/rodas/${rodaId}/members/me/nickname`, { nickname: " Carolzinha " })).statusCode).toBe(204);
    expect(t.ctx.store.rodaById(rodaId)!.nicknames).toEqual({ [carol.id]: "Carolzinha" });
    await req(carol, "PUT", `/api/rodas/${rodaId}/members/me/nickname`, { nickname: "" });
    expect(t.ctx.store.rodaById(rodaId)!.nicknames).toEqual({});
  });

  it("quem cuida das salas cria a categoria, põe sala nela e renomeia; apagar solta as salas", async () => {
    expect((await req(carol, "POST", `/api/rodas/${rodaId}/categories`, { name: "Jogos" })).statusCode).toBe(403);
    const cat = (await req(bob, "POST", `/api/rodas/${rodaId}/categories`, { name: "Jogos" })).json().roda.categories[0];
    expect(cat.name).toBe("Jogos");
    expect((await req(bob, "PATCH", `/api/channels/${sala()}`, { categoryId: cat.id })).json().channel.categoryId).toBe(cat.id);
    expect((await req(bob, "PATCH", `/api/channels/${sala()}`, { categoryId: "nao-existe" })).statusCode).toBe(400);
    expect((await req(bob, "PATCH", `/api/rodas/${rodaId}/categories/${cat.id}`, { name: "Ranked" })).json().roda.categories[0].name).toBe("Ranked");

    expect((await req(bob, "DELETE", `/api/rodas/${rodaId}/categories/${cat.id}`)).statusCode).toBe(204);
    expect(t.ctx.store.rodaById(rodaId)!.categories).toEqual([]);
    expect(t.ctx.store.channelById(sala())!.categoryId).toBeUndefined();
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

describe("hierarquia de cargos", () => {
  it("cada um só mexe em quem e no que está abaixo do seu cargo; só liga os poderes que tem", async () => {
    const dave = await registerUser(t, "member", "dave");
    const erin = await registerUser(t, "member", "erin");
    for (const u of [dave, erin]) expect((await req(u, "POST", `/api/rodas/${rodaId}/join`)).statusCode).toBe(204);
    const roles = () => t.ctx.store.rodaById(rodaId)!.roles;
    const named = (name: string) => roles().find((r) => r.name === name)!;
    const setRole = (by: TestUser, who: TestUser, roleId: string) => req(by, "PATCH", `/api/rodas/${rodaId}/members/${who.id}`, { roleId });

    // Dono > Moderação > Gerente > Membro
    const gerente = (await req(bob, "POST", `/api/rodas/${rodaId}/roles`, { name: "Gerente", color: "#888888", perms: ["ver", "enviar", "expulsar", "cargos"] })).json().role;
    expect(roles().map((r) => r.name)).toEqual(["Dono", "Moderação", "Gerente", "Membro"]);
    expect((await setRole(bob, carol, gerente.id)).statusCode).toBe(200);
    expect((await setRole(bob, dave, named("Moderação").id)).statusCode).toBe(200);

    // para cima e no mesmo nível, não
    expect((await req(carol, "DELETE", `/api/rodas/${rodaId}/members/${dave.id}`)).statusCode).toBe(403);
    expect((await req(carol, "PUT", `/api/rodas/${rodaId}/members/${dave.id}/timeout`, { minutes: 5 })).statusCode).toBe(403);
    expect((await setRole(carol, dave, gerente.id)).statusCode).toBe(403);
    expect((await req(carol, "PATCH", `/api/rodas/${rodaId}/roles/${gerente.id}`, { name: "Chefe", color: "#888888", perms: [] })).statusCode).toBe(403);
    // quem modera mas não tem "cargos" não troca cargo de ninguém
    expect((await setRole(dave, erin, gerente.id)).statusCode).toBe(403);
    expect((await req(dave, "PUT", `/api/rodas/${rodaId}/members/${carol.id}/timeout`, { minutes: 5 })).statusCode).toBe(204);
    expect((await req(dave, "PUT", `/api/rodas/${rodaId}/members/${carol.id}/timeout`, { minutes: 0 })).statusCode).toBe(204);

    // para baixo, sim; o cargo novo só leva os poderes que ela tem (sem "salas")
    const novato = (await req(carol, "POST", `/api/rodas/${rodaId}/roles`, { name: "Novato", color: "#888888", perms: ["ver", "enviar", "salas"] })).json().role;
    expect(novato.perms).toEqual(["ver", "enviar"]);
    expect((await setRole(carol, erin, novato.id)).statusCode).toBe(200);
    expect((await setRole(carol, erin, named("Moderação").id)).statusCode).toBe(403);

    // ordem: ela não sobe um cargo acima do dela; o dono sobe, e aí ela não alcança mais
    const order = (by: TestUser, names: string[]) => req(by, "PUT", `/api/rodas/${rodaId}/roles/order`, { ids: names.map((n) => named(n).id) });
    expect((await order(carol, ["Moderação", "Novato", "Gerente"])).statusCode).toBe(403);
    expect((await order(bob, ["Moderação", "Gerente"])).statusCode).toBe(400);
    expect((await order(bob, ["Moderação", "Novato", "Gerente"])).statusCode).toBe(200);
    expect(roles().map((r) => r.name)).toEqual(["Dono", "Moderação", "Novato", "Gerente", "Membro"]);
    expect((await req(carol, "DELETE", `/api/rodas/${rodaId}/members/${erin.id}`)).statusCode).toBe(403);
    expect((await req(bob, "DELETE", `/api/rodas/${rodaId}/members/${erin.id}`)).statusCode).toBe(204);
  });
});
