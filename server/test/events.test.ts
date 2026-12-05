import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { announceDueEvents } from "../src/routes/events.ts";
import { createTestApp, listen, registerUser, textChannelId, TestSocket, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let dono: TestUser;
let bob: TestUser;
let rodaId: string;
const sockets: TestSocket[] = [];

beforeEach(async () => {
  t = await createTestApp();
  dono = await registerUser(t, "admin", "dono");
  bob = await registerUser(t, "member", "bob");
  rodaId = t.ctx.store.channelById(textChannelId(t))!.rodaId!;
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await t.close();
});

const req = (user: TestUser, method: "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie: user.cookie }, ...(payload ? { payload } : {}) });
const HOUR = 60 * 60 * 1000;

describe("eventos da roda", () => {
  it("quem escreve marca (já dizendo Vou); os outros dizem Vou; só quem marcou ou cuida das salas desmarca", async () => {
    const res = await req(bob, "POST", `/api/rodas/${rodaId}/events`, { title: "Filme", startsAt: Date.now() + HOUR, channelId: textChannelId(t) });
    expect(res.statusCode).toBe(201);
    const [event] = res.json().roda.events;
    expect(event).toMatchObject({ title: "Filme", description: "", createdBy: bob.id, goingIds: [bob.id] });

    const going = await req(dono, "PUT", `/api/rodas/${rodaId}/events/${event.id}/going`);
    expect(going.json().roda.events[0].goingIds).toEqual([bob.id, dono.id]);
    const notGoing = await req(dono, "DELETE", `/api/rodas/${rodaId}/events/${event.id}/going`);
    expect(notGoing.json().roda.events[0].goingIds).toEqual([bob.id]);

    expect((await req(bob, "POST", `/api/rodas/${rodaId}/events`, { title: "Ontem", startsAt: Date.now() - HOUR })).statusCode).toBe(400);

    const other = (await req(dono, "POST", `/api/rodas/${rodaId}/events`, { title: "Do dono", startsAt: Date.now() + 2 * HOUR })).json().roda.events[1];
    expect((await req(bob, "DELETE", `/api/rodas/${rodaId}/events/${other.id}`)).statusCode).toBe(403);
    const left = (await req(dono, "DELETE", `/api/rodas/${rodaId}/events/${event.id}`)).json().roda.events;
    expect(left.map((e: { id: string }) => e.id)).toEqual([other.id]);
  });

  it("na hora, avisa uma vez quem disse Vou; atrasado demais (servidor fora do ar), só marca como avisado", async () => {
    const now = Date.now();
    const id = t.ctx.store.insertRodaEvent({ rodaId, title: "Ranked", description: "", startsAt: now + 1_000, channelId: null, createdBy: bob.id });
    t.ctx.store.insertRodaEvent({ rodaId, title: "Velho", description: "", startsAt: now - 20 * 60_000, channelId: null, createdBy: bob.id });
    const s = await TestSocket.connect(await listen(t), bob.cookie);
    sockets.push(s);
    await s.waitFor("hello");

    expect(t.ctx.store.takeDueEvents(now)).toEqual([]); // "Velho" sai da fila sem avisar
    announceDueEvents(t.ctx, now + 2_000);
    expect(await s.waitFor("event.start")).toMatchObject({ rodaId, event: { id, title: "Ranked", goingIds: [bob.id] } });
    expect(t.ctx.store.takeDueEvents(now + 3_000)).toEqual([]);
  });
});
