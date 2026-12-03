import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MUTE_FOREVER } from "@resenha/shared";
import { createTestApp, listen, registerUser, TestSocket, type TestApp, type TestUser } from "./helpers.ts";

let t: TestApp;
let ana: TestUser;
beforeEach(async () => {
  t = await createTestApp();
  ana = await registerUser(t, "member", "ana");
});
afterEach(async () => t.close());

const put = (u: TestUser | null, target: string, payload: object) =>
  t.app.inject({ method: "PUT", url: `/api/me/notify/${target}`, ...(u ? { headers: { cookie: u.cookie } } : {}), payload });

describe("silenciar e avisos no servidor", () => {
  it("grava, avisa os outros aparelhos e volta no hello; vencido some; null nos dois apaga", async () => {
    const port = await listen(t);
    const socket = await TestSocket.connect(port, ana.cookie);
    await socket.waitFor("hello");
    expect((await put(ana, "roda-1", { mutedUntil: MUTE_FOREVER, level: "mentions" })).statusCode).toBe(204);
    const pref = { targetId: "roda-1", mutedUntil: MUTE_FOREVER, level: "mentions" };
    expect((await socket.waitFor("notify.pref")).pref).toEqual(pref);
    socket.close();

    await put(ana, "sala-1", { mutedUntil: Date.now() - 1000, level: null }); // já venceu
    const again = await TestSocket.connect(port, ana.cookie);
    expect((await again.waitFor("hello")).notifyPrefs).toEqual([pref]);
    again.close();

    await put(ana, "roda-1", { mutedUntil: null, level: null });
    expect(t.ctx.store.notifyPrefs(ana.id)).toEqual([]);
  });

  it("recusa valores inválidos e quem não entrou", async () => {
    expect((await put(ana, "x", { mutedUntil: -5, level: null })).statusCode).toBe(400);
    expect((await put(ana, "x", { mutedUntil: null, level: "talvez" })).statusCode).toBe(400);
    expect((await put(ana, "x".repeat(65), { mutedUntil: null, level: null })).statusCode).toBe(400);
    expect((await put(null, "x", { mutedUntil: null, level: null })).statusCode).toBe(401);
  });
});
