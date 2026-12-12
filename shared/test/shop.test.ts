import { describe, expect, it } from "vitest";
import { BUNDLE_DISCOUNT, bundlePrice, SHOP_BUNDLES, SHOP_ITEMS, shopBundle, shopItem } from "../src/index.ts";

describe("conjuntos da loja", () => {
  const sakura = shopBundle("conjunto-sakura")!;

  it("cada conjunto só tem peças que existem, de slots diferentes, e ids que não batem com itens", () => {
    const itemIds = new Set(SHOP_ITEMS.map((i) => i.id));
    const bundleIds = SHOP_BUNDLES.map((b) => b.id);
    expect(new Set(bundleIds).size).toBe(bundleIds.length);
    for (const b of SHOP_BUNDLES) {
      expect(itemIds.has(b.id), b.id).toBe(false);
      const slots = b.items.map((id) => shopItem(id)?.slot);
      expect(slots.every(Boolean), b.id).toBe(true);
      expect(new Set(slots).size, b.id).toBe(b.items.length);
    }
  });

  it("sai com desconto sobre a soma, arredondado para múltiplo de 5", () => {
    const { missing, full, price } = bundlePrice(sakura, []);
    expect(missing.map((i) => i.id)).toEqual(["sakura", "nick-sakura", "cena-sakura"]);
    expect(full).toBe(300 + 250 + 400);
    expect(price).toBe(Math.round((950 * (1 - BUNDLE_DISCOUNT)) / 5) * 5);
    expect(price % 5).toBe(0);
    expect(price).toBeLessThan(full);
  });

  it("quem já tem parte paga só o que falta, com o mesmo desconto; completo não custa nada", () => {
    expect(bundlePrice(sakura, ["sakura"])).toMatchObject({ full: 650, price: 520 });
    expect(bundlePrice(sakura, ["sakura", "nick-sakura", "cena-sakura"])).toEqual({ missing: [], full: 0, price: 0 });
  });
});
