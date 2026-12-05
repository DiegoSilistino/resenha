import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Message } from "@resenha/shared";
import { createTestApp, listen, registerUser, TestSocket, textChannelId, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let alice: TestUser;
let bob: TestUser;
let channel: string;
const sockets: TestSocket[] = [];

beforeEach(async () => {
  t = await createTestApp();
  alice = await registerUser(t, "member", "alice");
  bob = await registerUser(t, "member", "bob");
  channel = textChannelId(t);
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await t.close();
});

const req = (user: TestUser, method: "GET" | "POST" | "PUT" | "PATCH", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });

const createPoll = (user: TestUser, poll: object, ch = channel) =>
  req(user, "POST", `/api/channels/${ch}/messages`, { content: "", attachmentIds: [], poll });

const vote = (user: TestUser, id: number, optionIds: number[]) => req(user, "PUT", `/api/messages/${id}/poll/votes`, { optionIds });

describe("enquetes", () => {
  it("cria com a pergunta como texto; votar, trocar e tirar o voto chegam a todos na hora", async () => {
    const before = Date.now();
    const res = await createPoll(alice, { question: " Que dia a gente joga? ", options: ["Sexta", "Sábado", "Domingo"], hours: 24 });
    expect(res.statusCode).toBe(201);
    const poll = res.json().message as Message;
    expect(poll.content).toBe("Que dia a gente joga?");
    expect(poll.poll!.options.map((o) => o.text)).toEqual(["Sexta", "Sábado", "Domingo"]);
    expect(poll.poll!.multiple).toBe(false);
    expect(poll.poll!.endsAt).toBeGreaterThanOrEqual(before + 24 * 3_600_000);
    const [sexta, sabado] = poll.poll!.options.map((o) => o.id);

    const port = await listen(t);
    const s = await TestSocket.connect(port, alice.cookie);
    sockets.push(s);
    await s.waitFor("hello");

    expect((await vote(bob, poll.id, [sexta!])).json().message.poll.options[0].voterIds).toEqual([bob.id]);
    expect((await s.waitFor("message.update", (e) => e.message.id === poll.id)).message.poll!.options[0]!.voterIds).toEqual([bob.id]);
    // só uma resposta vale: duas de uma vez não; trocar sim
    expect((await vote(bob, poll.id, [sexta!, sabado!])).statusCode).toBe(400);
    const changed = (await vote(bob, poll.id, [sabado!])).json().message as Message;
    expect(changed.poll!.options.map((o) => o.voterIds)).toEqual([[], [bob.id], []]);
    expect((await vote(bob, poll.id, [])).json().message.poll.options.every((o: { voterIds: string[] }) => o.voterIds.length === 0)).toBe(true);
    // pergunta de enquete não se edita
    expect((await req(alice, "PATCH", `/api/messages/${poll.id}`, { content: "outra" })).statusCode).toBe(400);
  });

  it("várias respostas quando permitido; resposta de outra enquete não vale", async () => {
    const a = (await createPoll(alice, { question: "Quais jogos?", options: ["CS2", "Valorant", "LoL"], multiple: true, hours: 4 })).json().message as Message;
    const b = (await createPoll(alice, { question: "Outra", options: ["Sim", "Não"], hours: 1 })).json().message as Message;
    const [cs, valorant] = a.poll!.options.map((o) => o.id);
    expect((await vote(bob, a.id, [cs!, valorant!])).json().message.poll.options.map((o: { voterIds: string[] }) => o.voterIds.length)).toEqual([1, 1, 0]);
    expect((await vote(bob, b.id, [cs!])).statusCode).toBe(400);
  });

  it("encerra no prazo ou antes, por quem criou; depois disso ninguém vota", async () => {
    const poll = (await createPoll(alice, { question: "Pizza?", options: ["Sim", "Não"], hours: 1 })).json().message as Message;
    const sim = poll.poll!.options[0]!.id;
    expect((await req(bob, "POST", `/api/messages/${poll.id}/poll/end`)).statusCode).toBe(403);
    const ended = (await req(alice, "POST", `/api/messages/${poll.id}/poll/end`)).json().message as Message;
    expect(ended.poll!.endsAt).toBeLessThanOrEqual(Date.now());
    expect((await vote(bob, poll.id, [sim])).statusCode).toBe(400);
  });

  it("recusa enquete malformada, com anexo ou sem permissão de ver", async () => {
    for (const bad of [
      { question: "Só uma?", options: ["Sim"], hours: 24 },
      { question: "Repetida", options: ["Sim", "sim"], hours: 24 },
      { question: "", options: ["A", "B"], hours: 24 },
      { question: "Prazo", options: ["A", "B"], hours: 5 },
      { question: "Muitas", options: Array.from({ length: 11 }, (_, i) => `op ${i}`), hours: 24 },
    ]) {
      expect((await createPoll(alice, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    const withFile = await req(alice, "POST", `/api/channels/${channel}/messages`, {
      content: "",
      attachmentIds: ["00000000-0000-4000-8000-000000000000"],
      poll: { question: "Com anexo", options: ["A", "B"], hours: 24 },
    });
    expect(withFile.statusCode).toBe(400);

    const carol = await registerUser(t, "member", "carol");
    const conv = t.ctx.store.createConversation("dm", "", [alice.id, carol.id]);
    const secret = (await createPoll(alice, { question: "Só nós", options: ["A", "B"], hours: 24 }, conv.id)).json().message as Message;
    expect((await vote(bob, secret.id, [secret.poll!.options[0]!.id])).statusCode).toBe(404);
  });
});
