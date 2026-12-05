import { describe, expect, it } from "vitest";
import { CHANGELOG, LATEST_RELEASE, unseenChanges } from "../src/lib/changelog.ts";

describe("novidades", () => {
  it("ids sobem de 1 em 1 com a mais nova no topo (senão alguém deixa de ver uma atualização)", () => {
    CHANGELOG.forEach((r, i) => expect(r.id).toBe(LATEST_RELEASE - i));
  });

  it("junta tudo o que saiu depois da última vista, e nada se já viu a última", () => {
    const all = unseenChanges(0);
    expect(all.novidades).toEqual(CHANGELOG.flatMap((r) => r.novidades ?? []));
    expect(all.correcoes).toEqual(CHANGELOG.flatMap((r) => r.correcoes ?? []));
    expect(unseenChanges(LATEST_RELEASE)).toEqual({ novidades: [], melhorias: [], correcoes: [] });
  });
});
