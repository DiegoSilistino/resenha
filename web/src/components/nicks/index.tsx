import type { CSSProperties, ReactNode } from "react";
import { FLAKE, PETAL, PixelCoin, STAR4, Blossom } from "../aura/shapes.tsx";

/*
 * Efeitos de nick no estilo das auras: o nome vira letras soltas (cada uma se mexe), ganha uma cópia
 * desfocada atrás que respira (o brilho) e uma camada de partículas desenhadas em SVG em volta.
 * Tudo em `em`: o mesmo efeito serve no chat (13 px) e no perfil (28 px). O visual de cada um fica no CSS
 * (`.nick[data-fx="…"]`); aqui só o que precisa existir no HTML.
 */

export interface NickFxDef {
  /** Duas cópias coloridas (magenta e ciano) no lugar do brilho, para o efeito de falha RGB. */
  rgb?: boolean;
  particles?: () => ReactNode;
}

/** Partícula posicionada em % da área em volta do nome, com tamanho em em. */
function P({ x, y, s, className, style, children }: { x: number; y: number; s: number; className: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <i className={className} style={{ "--x": `${x}%`, "--y": `${y}%`, "--s": `${s}em`, ...style } as CSSProperties}>
      {children}
    </i>
  );
}

const t = (dur: number, delay: number): CSSProperties => ({ animationDuration: `${dur}s`, animationDelay: `${-delay}s` });

const svg = (box: string, children: ReactNode, extra?: { crisp?: boolean }) => (
  <svg viewBox={box} focusable="false" shapeRendering={extra?.crisp ? "crispEdges" : undefined}>
    {children}
  </svg>
);

const SAKURA_PETALS = [
  { x: 12, y: 4, d: 4.2, o: 0 },
  { x: 34, y: 0, d: 5.1, o: 1.6 },
  { x: 58, y: 6, d: 3.8, o: 3.1 },
  { x: 80, y: 2, d: 4.6, o: 0.8 },
  { x: 96, y: 10, d: 5.4, o: 2.4 },
];

const EMBERS = [
  { x: 14, d: 1.9, o: 0 },
  { x: 30, d: 2.4, o: 1.1 },
  { x: 46, d: 1.7, o: 0.5 },
  { x: 60, d: 2.2, o: 1.6 },
  { x: 74, d: 2.6, o: 0.3 },
  { x: 88, d: 2, o: 1.3 },
  { x: 52, d: 2.8, o: 2.1 },
];

export const NICK_FX: Record<string, NickFxDef> = {
  /* Sakura: letras em degradê rosa balançando como ao vento, pétalas caindo por cima e uma flor no canto. */
  "nick-sakura": {
    particles: () => (
      <>
        {SAKURA_PETALS.map((p, i) => (
          <P key={i} x={p.x} y={p.y} s={0.5} className="nk-petal" style={t(p.d, p.o)}>
            {svg("-6 -6 12 12", <path d={PETAL} fill={i % 2 ? "#ffc2da" : "#ffe1ee"} />)}
          </P>
        ))}
        <P x={99} y={20} s={0.75} className="nk-bloom">
          {svg("-11 -11 22 22", <Blossom fill="#ffc2da" />)}
        </P>
      </>
    ),
  },
  /* Magma: lava escorrendo para cima dentro de cada letra, brilho laranja tremulando e brasas subindo. */
  "nick-magma": {
    particles: () => EMBERS.map((e, i) => <P key={i} x={e.x} y={74} s={0.28} className="nk-ember" style={t(e.d, e.o)} />),
  },
  /* Geada: letras de gelo com um reflexo que corre de letra em letra, flocos girando e brilhos frios. */
  "nick-geada": {
    particles: () => (
      <>
        {[
          { x: 1, y: 24, s: 0.7, d: 7 },
          { x: 101, y: 36, s: 0.6, d: 9 },
          { x: 106, y: 78, s: 0.45, d: 6 },
        ].map((f, i) => (
          <P key={i} x={f.x} y={f.y} s={f.s} className="nk-flake" style={{ animationDuration: `${f.d}s, ${2.6 + i * 0.7}s` }}>
            {svg("-6 -6 12 12", <path d={FLAKE} fill="none" stroke="#f0fbff" strokeWidth={0.9} strokeLinecap="round" />)}
          </P>
        ))}
        {[
          { x: 30, y: 8 },
          { x: 84, y: 14 },
          { x: 14, y: 88 },
        ].map((s, i) => (
          <P key={i} x={s.x} y={s.y} s={0.35} className="nk-tw" style={t(1.8 + i * 0.5, i * 0.6)}>
            {svg("-1 -1 2 2", <path d={STAR4} fill="#ffffff" />)}
          </P>
        ))}
      </>
    ),
  },
  /* Holograma: cópias magenta e ciano que dão tranco, fatias do nome escorregando e uma linha de varredura. */
  "nick-holograma": {
    rgb: true,
    particles: () => (
      <>
        <i className="nk-scan" />
        <P x={100} y={30} s={0.16} className="nk-blip" style={t(0.9, 0)} />
        <P x={103} y={46} s={0.16} className="nk-blip" style={t(1.3, 0.4)} />
      </>
    ),
  },
  /* Ao vivo (combina com a Onda sonora, na cor do perfil): letras pulsando como voz, onda correndo embaixo. */
  "nick-ao-vivo": {
    particles: () => (
      <>
        <i className="nk-wave">
          <svg viewBox="0 0 120 10" preserveAspectRatio="none" focusable="false">
            <path className="nk-wave-a" d={WAVE} fill="none" vectorEffect="non-scaling-stroke" />
            <path className="nk-wave-b" d={WAVE} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
        </i>
        <P x={104} y={50} s={0.9} className="nk-cast">
          {svg(
            "0 -10 10 20",
            [3, 6, 9].map((r, i) => (
              <path key={r} className="nk-arc" d={`M${r * 0.35} ${-r * 0.8}A${r} ${r} 0 0 1 ${r * 0.35} ${r * 0.8}`} fill="none" style={{ animationDelay: `${i * 0.2}s` }} />
            )),
          )}
        </P>
      </>
    ),
  },
  /* Fliperama: fonte de pixel, letras trocando de cor e pulando em fila, moedinha saltando e estrelas de 8 bits. */
  "nick-fliperama": {
    particles: () => (
      <>
        <P x={52} y={22} s={0.62} className="nk-coin">
          {svg("0 0 14 14", <g className="au-coin"><PixelCoin px={1.75} /></g>, { crisp: true })}
        </P>
        {[
          { x: 4, y: 16, c: "#ff5f9e" },
          { x: 98, y: 84, c: "#5ec8ff" },
        ].map((s, i) => (
          <P key={i} x={s.x} y={s.y} s={0.42} className="nk-pix" style={t(0.9 + i * 0.4, i * 0.5)}>
            {svg(
              "0 0 5 5",
              <g fill={s.c}>
                <rect x={2} y={0} width={1} height={5} />
                <rect x={0} y={2} width={5} height={1} />
              </g>,
              { crisp: true },
            )}
          </P>
        ))}
      </>
    ),
  },
};

/** Onda com duas voltas (0..240): a camada anda 120 e o desenho emenda sem pulo. */
const WAVE = (() => {
  const pts: string[] = [];
  for (let x = 0; x <= 240; x += 2) pts.push(`${x} ${(5 + 3.2 * Math.sin((x / 120) * Math.PI * 4)).toFixed(2)}`);
  return `M${pts.join("L")}`;
})();

/** Separa por letra visível (emoji e acentos combinados ficam inteiros). */
export function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  }
  return Array.from(text);
}
