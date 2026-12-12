import type { CSSProperties } from "react";
import { round, url } from "./kit.tsx";

// Formas desenhadas uma vez e usadas pelas auras, pelos nicks e pelos cartões do mesmo conjunto.

/** Pétala de cerejeira apontando para cima, com o chanfro na ponta; base em (0, 5), altura 10. */
export const PETAL = "M0 5C-3.8 2-4.6-2.6-1.8-5L0-3.4L1.8-5C4.6-2.6 3.8 2 0 5Z";

/** Floco de seis braços, cada um com dois galhinhos; centro em (0, 0), raio 5. Desenhe com stroke. */
export const FLAKE = [0, 60, 120, 180, 240, 300]
  .map((r) => {
    const t = (r * Math.PI) / 180;
    const p = (x: number, y: number) => `${round(x * Math.cos(t) - y * Math.sin(t))} ${round(x * Math.sin(t) + y * Math.cos(t))}`;
    return `M0 0L${p(0, -5)}M${p(0, -3)}L${p(1.6, -4.4)}M${p(0, -3)}L${p(-1.6, -4.4)}`;
  })
  .join("");

/** Brilho de quatro pontas centrado em (0, 0), raio 1. */
export const STAR4 = "M0-1L0.22-0.22L1 0L0.22 0.22L0 1L-0.22 0.22L-1 0L-0.22-0.22Z";

/** Flor de cerejeira (cinco pétalas e miolo) centrada em (0, 0), raio ~10. */
export function Blossom({ fill, className, style }: { fill: string; className?: string; style?: CSSProperties }) {
  return (
    <g className={className} style={style}>
      {[0, 72, 144, 216, 288].map((r) => (
        <path key={r} d={PETAL} fill={fill} transform={`rotate(${r}) translate(0 -5) scale(0.95)`} />
      ))}
      <circle r={1.9} fill="#ffe7a3" />
      {[0, 72, 144, 216, 288].map((r) => (
        <circle key={r} r={0.45} fill="#ffb000" transform={`rotate(${r + 36}) translate(0 -2.6)`} />
      ))}
    </g>
  );
}

/** Asa direita (corpo em x = 0): lobo de cima maior, de baixo menor. A esquerda é o espelho. */
const WING_UP = "M0 0C1.5-6.5 9.5-10.5 11-5C11.8-1.6 6.5 0.6 0 0Z";
const WING_DOWN = "M0 0C5.2 0.6 8.6 4 6.6 7.2C4.6 9.6 1 5.4 0 0Z";

/** Borboleta vista de cima, cabeça para cima, corpo em (0, 0); as asas batem (classe au-flap). */
export function Butterfly({ grad, flap = 0.18 }: { grad: string; flap?: number }) {
  const wings = (
    <g className="au-flap" style={{ animationDuration: `${flap}s` }}>
      <path d={WING_UP} fill={url(grad)} stroke="#1e1b4b" strokeWidth={0.4} />
      <path d={WING_DOWN} fill={url(grad)} stroke="#1e1b4b" strokeWidth={0.4} />
    </g>
  );
  return (
    <g>
      {wings}
      <g transform="scale(-1 1)">{wings}</g>
      <ellipse rx={0.8} ry={4} cy={1} fill="#1e1b4b" />
      <path d="M0-3L-1.6-6.4M0-3L1.6-6.4" stroke="#1e1b4b" strokeWidth={0.4} strokeLinecap="round" />
    </g>
  );
}

/** Degradê das asas das borboletas-azuis (objectBoundingBox). */
export function WingGradient({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="0.4">
      <stop offset="0" stopColor="#e0e7ff" />
      <stop offset="0.35" stopColor="#60a5fa" />
      <stop offset="0.8" stopColor="#4f46e5" />
      <stop offset="1" stopColor="#312e81" />
    </linearGradient>
  );
}

/** Moeda 8×8 de pixel: 0 vazio, 1 contorno, 2 ouro, 3 brilho. Canto de cima à esquerda em (0, 0). */
const COIN = ["00111100", "01222210", "12232221", "12322221", "12322221", "12222221", "01222210", "00111100"];
const COIN_FILL = ["", "#9a6b00", "#ffd23d", "#fff3b0"];

export function PixelCoin({ px }: { px: number }) {
  return (
    <g shapeRendering="crispEdges">
      {COIN.flatMap((row, r) =>
        [...row].map((v, c) => (v === "0" ? null : <rect key={`${r}-${c}`} x={c * px} y={r * px} width={px * 1.03} height={px * 1.03} fill={COIN_FILL[+v]} />)),
      )}
    </g>
  );
}
