import { describe, expect, it } from "vitest";
import { isNewerVersion } from "../src/lib/desktop.ts";

describe("versão do app", () => {
  it("compara número a número (1.10 vem depois de 1.9), e igual não é mais nova", () => {
    expect(isNewerVersion("1.6.0", "1.5.0")).toBe(true);
    expect(isNewerVersion("1.10.0", "1.9.2")).toBe(true);
    expect(isNewerVersion("2.0", "1.99.99")).toBe(true);
    expect(isNewerVersion("1.5.0", "1.5.0")).toBe(false);
    expect(isNewerVersion("1.5", "1.5.0")).toBe(false);
    expect(isNewerVersion("1.4.9", "1.5.0")).toBe(false);
  });
});
