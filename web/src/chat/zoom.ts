/** Zoom da foto ampliada: escala e deslocamento em pixels (a origem é o canto de cima à esquerda). */
export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export const NO_ZOOM: ZoomView = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 8;

/** A foto sempre cobre a moldura: nada abaixo de 100% e nenhuma borda vazia ao arrastar. */
function clamp(v: ZoomView, w: number, h: number): ZoomView {
  const scale = Math.min(MAX_SCALE, Math.max(1, v.scale));
  return {
    scale,
    x: Math.min(0, Math.max(w - w * scale, v.x)),
    y: Math.min(0, Math.max(h - h * scale, v.y)),
  };
}

/** Zoom em volta de um ponto da moldura (o cursor ou o meio dos dedos): esse ponto fica parado. */
export function zoomAt(v: ZoomView, factor: number, px: number, py: number, w: number, h: number): ZoomView {
  const scale = Math.min(MAX_SCALE, Math.max(1, v.scale * factor));
  const k = scale / v.scale;
  return clamp({ scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, w, h);
}

export function panBy(v: ZoomView, dx: number, dy: number, w: number, h: number): ZoomView {
  return clamp({ scale: v.scale, x: v.x + dx, y: v.y + dy }, w, h);
}
