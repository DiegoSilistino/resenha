import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, hash, round, timing, url, useAuraIds, vars } from "../aura/kit.tsx";
import { Butterfly, WingGradient } from "../aura/shapes.tsx";

// Cartão Borboletas (conjunto com a aura Borboletas): um campo com capim e flores balançando no pé do
// cartão, borboletas-azuis atravessando em voos sinuosos, pó dourado subindo e uma luz violeta ao fundo.

function blades(n: number, seed: number, h0: number, h1: number) {
  return Array.from({ length: n }, (_, i) => {
    const x = round(-6 + (i * 312) / n + (hash(i, seed) - 0.5) * 6);
    const h = h0 + hash(i, seed + 1) * (h1 - h0);
    const bend = (hash(i, seed + 2) - 0.5) * 22;
    const tip = round(410 - h);
    const mid = round(410 - h / 2);
    return `M${round(x - 1.8)} 410Q${round(x + bend * 0.5)} ${mid} ${round(x + bend)} ${tip}Q${round(x + bend * 0.5 + 0.8)} ${mid} ${round(x + 1.8)} 410Z`;
  }).join("");
}
const BACK = blades(40, 1, 40, 78);
const FRONT = blades(46, 7, 26, 58);
const FLOWERS = Array.from({ length: 7 }, (_, i) => ({
  x: round(24 + i * 42 + (hash(i, 20) - 0.5) * 16),
  h: round(40 + hash(i, 21) * 30),
  c: ["#f9a8d4", "#fde68a", "#ffffff", "#c4b5fd"][i % 4],
}));
const FLIERS = [
  { y: 0, dur: 16, delay: 0, s: 1.7, route: "cfx-fly-a" },
  { y: 70, dur: 19, delay: 7, s: 1.35, route: "cfx-fly-b" },
  { y: -60, dur: 22, delay: 13, s: 1.15, route: "cfx-fly-a" },
  { y: 130, dur: 18, delay: 4, s: 1.5, route: "cfx-fly-b" },
];
const MOTES = Array.from({ length: 16 }, (_, i) => ({
  x: round(10 + hash(i, 30) * 280),
  y: round(250 + hash(i, 31) * 140),
  r: round(0.8 + hash(i, 32) * 1.2),
  dx: (hash(i, 33) - 0.5) * 40,
  dur: 6 + hash(i, 34) * 5,
  delay: hash(i, 35) * 10,
}));

export default function CardBorboletas() {
  const id = useAuraIds("cbb");
  const grad = id("wing");
  return (
    <SceneRoot name="borboletas">
      <Defs>
        <Blur id={id("haze")} s={30} box={SCENE_BOX} />
        <Blur id={id("glow")} s={1.5} box={SCENE_BOX} />
        <WingGradient id={grad} />
        <linearGradient id={id("grassBack")} x1={0} y1={330} x2={0} y2={410} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2f6b4f" />
          <stop offset="1" stopColor="#0f2a1e" />
        </linearGradient>
        <linearGradient id={id("grassFront")} x1={0} y1={350} x2={0} y2={410} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5fbf7f" />
          <stop offset="1" stopColor="#14532d" />
        </linearGradient>
      </Defs>
      <SceneLayer className="au-breathe" style={{ animationDuration: "5s" }}>
        <ellipse cx={90} cy={420} rx={190} ry={140} fill="#7c3aed" fillOpacity={0.45} filter={url(id("haze"))} />
        <ellipse cx={240} cy={400} rx={150} ry={120} fill="#38bdf8" fillOpacity={0.3} filter={url(id("haze"))} />
      </SceneLayer>
      <SceneLayer>
        {MOTES.map((m, i) => (
          <circle key={i} className="cfx-mote" cx={m.x} cy={m.y} r={m.r} fill="#fde68a" style={vars({ dx: m.dx }, m.dur, m.delay)} />
        ))}
      </SceneLayer>
      <SceneLayer>
        <g className="cfx-grass" style={{ animationDuration: "5s" }}>
          <path d={BACK} fill={url(id("grassBack"))} />
        </g>
      </SceneLayer>
      <SceneLayer>
        {FLIERS.map((f, i) => (
          <g key={i} transform={`translate(0 ${f.y})`}>
            <g className={f.route} style={timing(f.dur, f.delay)}>
              <g transform={`scale(${f.s})`}>
                <Butterfly grad={grad} flap={0.16 + i * 0.02} />
              </g>
            </g>
          </g>
        ))}
      </SceneLayer>
      <SceneLayer>
        <g className="cfx-grass" style={{ animationDuration: "4s", animationDelay: "-1.5s" }}>
          <path d={FRONT} fill={url(id("grassFront"))} />
          {FLOWERS.map((f, i) => (
            <g key={i}>
              <path d={`M${f.x} 410Q${f.x + 4} ${410 - f.h / 2} ${f.x + 2} ${410 - f.h}`} fill="none" stroke="#2f7d4f" strokeWidth={1.4} />
              <g transform={`translate(${f.x + 2} ${410 - f.h})`} filter={url(id("glow"))}>
                {[0, 72, 144, 216, 288].map((r) => (
                  <circle key={r} r={2.6} cy={-3} fill={f.c} transform={`rotate(${r})`} />
                ))}
                <circle r={1.8} fill="#f59e0b" />
              </g>
            </g>
          ))}
        </g>
      </SceneLayer>
    </SceneRoot>
  );
}
