import { useId, type CSSProperties, type ReactNode } from "react";

/*
 * Peças comuns das auras da loja.
 * Cada aura é um punhado de camadas <span class="aura-ly">, quadradas, com 2× o tamanho da foto e centradas nela.
 * Dentro, um SVG de viewBox 0..200: a foto é o círculo de raio 50 no centro (100, 100).
 * O que tem filtro (desfoque, ruído) é desenhado uma vez e fica parado; quem se mexe é a camada (transform/opacity,
 * na placa de vídeo). A máscara de furo (r = 42) deixa a aura encostar na borda da foto sem cobrir o rosto.
 */

/** Prefixo único por instância para ids de filtros, máscaras e degradês (duas auras iguais na tela não se misturam). */
export function useAuraIds(prefix: string) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (name: string) => `${prefix}-${name}-${raw}`;
}

export const url = (id: string) => `url(#${id})`;

/** Raiz da aura, por cima da foto e sem pegar clique. */
export function AuraRoot({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span className="aura" data-aura={name} aria-hidden="true">
      {children}
    </span>
  );
}

/** Definições (filtros, máscaras, degradês) num SVG de tamanho zero, usadas pelas camadas. */
export function Defs({ children }: { children: ReactNode }) {
  return (
    <svg className="aura-defs" width="0" height="0" focusable="false">
      <defs>{children}</defs>
    </svg>
  );
}

/** Uma camada da aura. `className` escolhe a animação (giro, respiração…); `style` ajusta tempo e atraso. */
export function Layer({ className = "", style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <span className={`aura-ly ${className}`} style={style}>
      <svg viewBox="0 0 200 200" focusable="false">
        {children}
      </svg>
    </span>
  );
}

/** Área dos filtros, em unidades do SVG: a aura (0..200) com folga; as cenas de cartão (0..300 × 0..400) usam SCENE_BOX. */
const BOX = { x: -50, y: -50, width: 300, height: 300 };
export const SCENE_BOX = { x: -60, y: -60, width: 420, height: 520 };
type Box = typeof BOX;

export const Blur = ({ id, s, box = BOX }: { id: string; s: number; box?: Box }) => (
  <filter id={id} filterUnits="userSpaceOnUse" {...box}>
    <feGaussianBlur stdDeviation={s} />
  </filter>
);

/** Distorce o desenho com ruído: vira chama, lava, gelo ou cortina de luz conforme a frequência. */
export const Warp = ({ id, freq, scale, seed, box = BOX }: { id: string; freq: string; scale: number; seed: number; box?: Box }) => (
  <filter id={id} filterUnits="userSpaceOnUse" {...box}>
    <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={2} seed={seed} result="n" />
    <feDisplacementMap in="SourceGraphic" in2="n" scale={scale} xChannelSelector="R" yChannelSelector="G" />
  </filter>
);

/** Furo no meio: o que estiver dentro do raio `r` some (o rosto fica livre). */
export const Hole = ({ id, r = 42 }: { id: string; r?: number }) => (
  <mask id={id} maskUnits="userSpaceOnUse" x={-50} y={-50} width={300} height={300}>
    <rect x={-50} y={-50} width={300} height={300} fill="#fff" />
    <circle cx={100} cy={100} r={r} fill="#000" />
  </mask>
);

/** Número pseudoaleatório estável em [0, 1): o desenho sai igual em toda renderização. */
export const hash = (i: number, k: number) => Math.abs(Math.sin((i * 7.13 + k) * 12.9898) * 43758.5453) % 1;

/** Ponto a `r` do centro, no ângulo `deg` (0 = topo, sentido horário). */
export function polar(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [round(100 + r * Math.sin(a)), round(100 - r * Math.cos(a))];
}

export const round = (n: number) => Math.round(n * 100) / 100;

/** Atraso e duração por elemento, para partículas não andarem juntas. */
export const timing = (dur: number, delay: number): CSSProperties => ({
  animationDuration: `${round(dur)}s`,
  animationDelay: `${round(-delay)}s`,
});

/*
 * Cenas de cartão: mesma ideia das auras, numa área de 300 × 400 que cobre o cartão inteiro
 * (corta as sobras e fica presa embaixo, onde a capa não esconde). Passam por cima da capa e por baixo do texto.
 */
export function SceneRoot({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span className="card-fx" data-scene={name} aria-hidden="true">
      {children}
    </span>
  );
}

export function SceneLayer({ className = "", style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <span className={`cfx-ly ${className}`} style={style}>
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMax slice" focusable="false">
        {children}
      </svg>
    </span>
  );
}

/** Variáveis CSS por partícula (destino, duração, atraso), para uma animação servir a várias. */
export const vars = (v: Record<string, string | number>, dur: number, delay: number): CSSProperties =>
  ({ ...Object.fromEntries(Object.entries(v).map(([k, x]) => [`--${k}`, typeof x === "number" ? `${round(x)}px` : x])), ...timing(dur, delay) }) as CSSProperties;
