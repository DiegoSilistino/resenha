import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, hash, round, timing, url, useAuraIds, vars } from "../aura/kit.tsx";
import { Blossom, PETAL, STAR4 } from "../aura/shapes.tsx";

// Cartão Sakura (conjunto com a aura e o nick Sakura): um galho de cerejeira florido entra pelo canto de cima
// e para antes da foto, balançando por cima da capa; pétalas atravessam o cartão com o vento e uma névoa rosada respira embaixo.

const BRANCH = "M318-8C282 26 244 46 206 58C176 68 150 74 128 90";
const TWIGS = ["M246 44C238 70 246 92 262 112", "M190 62C178 44 158 34 136 32"];
const FLOWERS: [number, number, number][] = [
  [292, 14, 1.3], [266, 32, 1.1], [240, 46, 1.4], [214, 56, 1], [186, 64, 1.3], [160, 72, 1.1], [132, 88, 1.2],
  [254, 92, 1.1], [262, 114, 0.9], [164, 38, 1], [138, 32, 1.2],
];
const BUDS: [number, number][] = [[228, 50], [176, 60], [250, 70], [150, 36], [146, 80]];

const FALL = Array.from({ length: 16 }, (_, i) => ({
  x: round(40 + hash(i, 1) * 270),
  y: round(-20 + hash(i, 2) * 150),
  s: round(0.9 + hash(i, 3) * 0.7),
  dx: -90 - hash(i, 4) * 70,
  dy: 430 + hash(i, 5) * 40,
  dur: 7 + hash(i, 6) * 5,
  delay: hash(i, 7) * 12,
}));
const BOKEH = Array.from({ length: 7 }, (_, i) => ({ x: round(30 + hash(i, 8) * 240), y: round(160 + hash(i, 9) * 200), r: round(6 + hash(i, 10) * 11), d: 5 + hash(i, 11) * 4 }));
const SPARKS = Array.from({ length: 6 }, (_, i) => ({ x: round(40 + hash(i, 12) * 230), y: round(30 + hash(i, 13) * 330) }));

export default function CardSakura() {
  const id = useAuraIds("csk");
  const petal = id("petal");
  return (
    <SceneRoot name="sakura">
      <Defs>
        <Blur id={id("haze")} s={34} box={SCENE_BOX} />
        <Blur id={id("glow")} s={6} box={SCENE_BOX} />
        <Blur id={id("bokeh")} s={3} box={SCENE_BOX} />
        <radialGradient id={petal} cx="0.5" cy="0.95" r="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#ffd9e8" />
          <stop offset="1" stopColor="#ff6fa8" />
        </radialGradient>
      </Defs>
      <SceneLayer className="au-breathe" style={{ animationDuration: "5s" }}>
        <ellipse cx={150} cy={430} rx={230} ry={150} fill="#ff5c9d" fillOpacity={0.45} filter={url(id("haze"))} />
        <ellipse cx={250} cy={40} rx={120} ry={70} fill="#ffb3d1" fillOpacity={0.3} filter={url(id("haze"))} />
      </SceneLayer>
      <SceneLayer>
        <g filter={url(id("bokeh"))}>
          {BOKEH.map((b, i) => (
            <circle key={i} className="cfx-float" cx={b.x} cy={b.y} r={b.r} fill="#ff9cc5" fillOpacity={0.3} style={timing(b.d, i)} />
          ))}
        </g>
      </SceneLayer>
      <SceneLayer>
        <g className="cfx-branch">
          <g filter={url(id("glow"))}>
            {FLOWERS.map(([x, y, s], i) => (
              <circle key={i} cx={x} cy={y} r={11 * s} fill="#ff8fbf" fillOpacity={0.45} />
            ))}
          </g>
          <path d={BRANCH} fill="none" stroke="#3a1f27" strokeWidth={6.5} strokeLinecap="round" />
          {TWIGS.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="#3a1f27" strokeWidth={3.4} strokeLinecap="round" />
          ))}
          <path d={BRANCH} fill="none" stroke="#6b3a4a" strokeWidth={1.4} strokeLinecap="round" transform="translate(0 -1.6)" />
          {BUDS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={2.6} fill="#ff7fb0" />
          ))}
          {FLOWERS.map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${s}) rotate(${round(hash(i, 20) * 72)})`}>
              <Blossom fill={url(petal)} className="au-pulse" style={timing(3 + hash(i, 21) * 2, hash(i, 22) * 3)} />
            </g>
          ))}
        </g>
      </SceneLayer>
      <SceneLayer>
        {FALL.map((p, i) => (
          <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`}>
            <path className="cfx-drift" d={PETAL} fill={url(petal)} style={vars({ dx: p.dx, dy: p.dy }, p.dur, p.delay)} />
          </g>
        ))}
      </SceneLayer>
      <SceneLayer>
        {SPARKS.map((s, i) => (
          <g key={i} transform={`translate(${s.x} ${s.y}) scale(3)`}>
            <path className="au-tw" d={STAR4} fill="#fff" style={timing(2.2 + i * 0.4, i * 0.7)} />
          </g>
        ))}
      </SceneLayer>
    </SceneRoot>
  );
}
