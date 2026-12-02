import { describe, expect, it } from "vitest";
import { NO_ZOOM, panBy, zoomAt } from "../src/chat/zoom.ts";

describe("zoom da foto ampliada", () => {
  it("o ponto do cursor fica parado ao dar zoom", () => {
    const v = zoomAt(NO_ZOOM, 2, 100, 50, 400, 300);
    expect(v).toEqual({ scale: 2, x: -100, y: -50 });
    // o pixel que estava em (100, 50) continua em (100, 50)
    expect(v.x + 100 * v.scale).toBe(100);
  });

  it("não deixa diminuir abaixo de 100% nem passar de 8x", () => {
    expect(zoomAt(NO_ZOOM, 0.5, 200, 150, 400, 300)).toEqual(NO_ZOOM);
    expect(zoomAt(NO_ZOOM, 100, 0, 0, 400, 300).scale).toBe(8);
  });

  it("arrastar para nas bordas da foto", () => {
    const v = zoomAt(NO_ZOOM, 2, 0, 0, 400, 300);
    expect(panBy(v, 50, 50, 400, 300)).toEqual({ scale: 2, x: 0, y: 0 });
    expect(panBy(v, -9999, -9999, 400, 300)).toEqual({ scale: 2, x: -400, y: -300 });
    expect(panBy(NO_ZOOM, 30, 30, 400, 300)).toEqual(NO_ZOOM);
  });
});
