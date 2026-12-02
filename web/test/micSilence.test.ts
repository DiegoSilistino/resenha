import { describe, expect, it } from "vitest";
import { MicSilenceWatch, SILENT_MS } from "../src/voice/micSilence.ts";

describe("aviso de microfone sem som", () => {
  it("avisa depois de alguns segundos só de zeros com o microfone aberto", () => {
    const w = new MicSilenceWatch();
    expect(w.step(-120, true, 1_000)).toBe(false);
    expect(w.step(-120, true, 1_000 + SILENT_MS - 1)).toBe(false);
    expect(w.step(-120, true, 1_000 + SILENT_MS)).toBe(true);
  });

  it("chiado de sala quieta conta como som: o microfone funciona e não avisa mais até trocar", () => {
    const w = new MicSilenceWatch();
    expect(w.step(-85, true, 1_000)).toBe(false);
    expect(w.step(-120, true, 2_000)).toBe(false);
    expect(w.step(-120, true, 2_000 + SILENT_MS)).toBe(false);
    w.arm(); // trocou de microfone
    expect(w.step(-120, true, 10_000)).toBe(false);
    expect(w.step(-120, true, 10_000 + SILENT_MS)).toBe(true);
  });

  it("mutado, sem leitura ou soltando o push-to-talk recomeça a contagem", () => {
    const w = new MicSilenceWatch();
    w.step(-120, true, 1_000);
    expect(w.step(-120, false, 1_000 + SILENT_MS)).toBe(false);
    expect(w.step(-120, true, 1_000 + SILENT_MS + 1)).toBe(false);
    expect(w.step(null, true, 1_000 + 2 * SILENT_MS)).toBe(false);
  });
});
