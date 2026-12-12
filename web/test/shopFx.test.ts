import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, SHOP_ITEMS, type ShopSlot } from "@resenha/shared";
import { Nick } from "../src/components/Nick.tsx";
import { AURAS } from "../src/components/aura/index.ts";
import { CARD_SCENES } from "../src/components/cards/index.ts";
import { NICK_FX, graphemes } from "../src/components/nicks/index.tsx";

const slotOf = (id: string) => SHOP_ITEMS.find((i) => i.id === id)?.slot;

describe("efeitos da loja", () => {
  it("cada item do catálogo tem um id só seu (o look guarda só o id)", () => {
    const ids = SHOP_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each<[string, Record<string, unknown>, ShopSlot]>([
    ["auras", AURAS, "deco"],
    ["nicks", NICK_FX, "nickFx"],
    ["cenas de cartão", CARD_SCENES, "cardFx"],
  ])("todo efeito desenhado (%s) está à venda no slot certo", (_, map, slot) => {
    for (const id of Object.keys(map)) expect(slotOf(id), id).toBe(slot);
  });

  it("nick letra a letra não quebra emoji nem acento combinado", () => {
    expect(graphemes("Zé 👍🏽")).toEqual(["Z", "é", " ", "👍🏽"]);
  });

  it("nick com efeito só quebra linha entre palavras, e o brilho tem a mesma montagem (quebra no mesmo lugar)", () => {
    const user = { displayName: "Zé  da Silva", avatarColor: "#000", look: { ...DEFAULT_LOOK, nickFx: "nick-sakura" } };
    const [, glow, txt] = renderToStaticMarkup(createElement(Nick, { user })).split(/class="nk-(?:glow|txt)" aria-hidden="true">/);
    const words = (html: string) => html.split('<span class="w">').length - 1;
    const text = (html: string) => html.replace(/<[^>]*(>|$)/g, "");
    expect(words(glow!)).toBe(3);
    expect(words(txt!)).toBe(3);
    expect(text(glow!)).toBe("Zé  da Silva");
    expect(text(txt!)).toBe("Zé  da Silva");
  });
});
