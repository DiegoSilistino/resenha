import { describe, expect, it } from "vitest";
import { levelOf, waveformOf } from "../src/chat/waveform.ts";

const tone = (amplitude: number, length = 480) => Float32Array.from({ length }, (_, i) => (i % 2 ? amplitude : -amplitude));

describe("barras de áudio do chat", () => {
  it("volume em dB: silêncio no chão, voz baixa ainda aparece, volume máximo no teto", () => {
    expect(levelOf(new Float32Array(480))).toBe(0);
    expect(levelOf(tone(0.001))).toBeCloseTo(0, 5); // -60 dB
    expect(levelOf(tone(0.1))).toBeCloseTo(40 / 60, 5); // -20 dB
    expect(levelOf(tone(1))).toBe(1);
  });

  it("desenho do áudio: uma barra por trecho, a mais alta vale 1", () => {
    const samples = new Float32Array(1000);
    samples.set(tone(0.5, 500), 500); // só a segunda metade tem som
    const bars = waveformOf(samples, 10);
    expect(bars).toHaveLength(10);
    expect(bars.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(bars.slice(5)).toEqual([1, 1, 1, 1, 1]);
    expect(waveformOf(new Float32Array(3), 10)).toEqual(new Array(10).fill(0)); // áudio mudo ou curtíssimo
  });
});
