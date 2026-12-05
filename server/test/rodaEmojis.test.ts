import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, registerUser, textChannelId, type TestApp, type TestUser } from "./helpers.ts";
import { multipart, png } from "./images.ts";

let t: TestApp;
let dono: TestUser;
let bob: TestUser;
let rodaId: string;

beforeEach(async () => {
  t = await createTestApp();
  dono = await registerUser(t, "admin", "dono"); // dono da roda principal
  bob = await registerUser(t, "member", "bob");
  rodaId = t.ctx.store.channelById(textChannelId(t))!.rodaId!;
});
afterEach(() => t.close());

const upload = (user: TestUser, name: string, image = png(64, 64)) => {
  const { payload, headers } = multipart("emoji.png", image);
  return t.app.inject({ method: "POST", url: `/api/rodas/${rodaId}/emojis?name=${encodeURIComponent(name)}`, headers: { ...headers, cookie: user.cookie }, payload });
};

describe("emojis da roda", () => {
  it("quem cuida das salas põe e tira; a imagem é servida e sai do disco ao tirar", async () => {
    const res = await upload(dono, " Caramelo ");
    expect(res.statusCode).toBe(201);
    const [emoji] = res.json().roda.emojis;
    expect(emoji).toMatchObject({ name: "caramelo", url: `/api/avatars/${emoji.id}` });
    const img = await t.app.inject({ method: "GET", url: emoji.url, headers: { cookie: bob.cookie } });
    expect(img.statusCode).toBe(200);

    expect((await upload(dono, "caramelo")).statusCode).toBe(400); // nome repetido
    expect((await upload(dono, "com espaço")).statusCode).toBe(400);
    expect((await upload(bob, "bob")).statusCode).toBe(403); // Membro não tem "salas"

    const del = await t.app.inject({ method: "DELETE", url: `/api/rodas/${rodaId}/emojis/${emoji.id}`, headers: { cookie: dono.cookie } });
    expect(del.json().roda.emojis).toEqual([]);
    expect(existsSync(t.ctx.avatars.pathFor(emoji.id))).toBe(false);
  });

  it("a limpeza de fotos sem dono não apaga os emojis", async () => {
    const id = (await upload(dono, "kkk")).json().roda.emojis[0].id;
    expect(t.ctx.store.allAvatarIds().has(id)).toBe(true);
  });
});
