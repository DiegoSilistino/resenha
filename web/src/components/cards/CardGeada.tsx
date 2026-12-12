import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, Warp, hash, round, timing, url, useAuraIds, vars } from "../aura/kit.tsx";
import { FLAKE, STAR4 } from "../aura/shapes.tsx";

// Cartão Geada (conjunto com a aura e o nick Geada): gelo cristalizado crescendo dos cantos com um reflexo
// que corre pelos galhos, neve caindo em três profundidades, névoa fria passando e um monte de neve no pé.

/** Galhos de gelo a partir de um canto: cada galho solta dois menores, três gerações. */
function frost(x: number, y: number, deg: number, len: number, depth: number, seed: number): string {
  const a = (deg * Math.PI) / 180;
  const x2 = round(x + len * Math.cos(a));
  const y2 = round(y + len * Math.sin(a));
  let d = `M${round(x)} ${round(y)}L${x2} ${y2}`;
  if (depth > 0) {
    for (let k = 1; k <= 3; k++) {
      const t = k / 4 + (hash(seed, k) - 0.5) * 0.1;
      const bx = x + len * t * Math.cos(a);
      const by = y + len * t * Math.sin(a);
      const spread = 38 + hash(seed, k + 4) * 18;
      const sub = len * (0.42 - k * 0.05);
      d += frost(bx, by, deg + spread, sub, depth - 1, seed * 3 + k);
      d += frost(bx, by, deg - spread, sub, depth - 1, seed * 5 + k);
    }
  }
  return d;
}

const FROST = [
  frost(-4, 404, -52, 90, 2, 1),
  frost(-4, 404, -22, 60, 2, 2),
  frost(304, -4, 128, 84, 2, 3),
  frost(304, -4, 158, 56, 2, 4),
  frost(304, 404, -130, 54, 1, 5),
].join("");

const SNOW_HILL = "M-10 410L-10 372C40 356 80 366 120 360C170 352 210 368 250 358C280 352 300 360 310 356L310 410Z";

function flakes(n: number, seed: number, r0: number, r1: number, d0: number, d1: number) {
  return Array.from({ length: n }, (_, i) => ({
    x: round(-10 + hash(i, seed) * 320),
    y: round(-40 + hash(i, seed + 1) * 80),
    r: round(r0 + hash(i, seed + 2) * (r1 - r0)),
    dx: (hash(i, seed + 3) - 0.5) * 60,
    dur: d0 + hash(i, seed + 4) * (d1 - d0),
    delay: hash(i, seed + 5) * d1,
  }));
}
const FAR = flakes(16, 10, 0.8, 1.4, 14, 20);
const MID = flakes(12, 20, 1.6, 2.6, 9, 13);
const NEAR = flakes(6, 30, 0.9, 1.4, 7, 10);
const GLINTS = [[60, 368], [150, 362], [228, 366], [278, 358]];

export default function CardGeada() {
  const id = useAuraIds("cgd");
  return (
    <SceneRoot name="geada">
      <Defs>
        <Blur id={id("glow")} s={3} box={SCENE_BOX} />
        <Blur id={id("far")} s={1} box={SCENE_BOX} />
        <Blur id={id("mist")} s={18} box={SCENE_BOX} />
        <Warp id={id("ice")} freq="0.12" scale={3} seed={9} box={SCENE_BOX} />
        <linearGradient id={id("tint")} x1={0} y1={0} x2={0} y2={400} gradientUnits="userSpaceOnUse">
          <stop offset="0.3" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id={id("snow")} x1={0} y1={350} x2={0} y2={400} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#bfe9ff" />
        </linearGradient>
      </Defs>
      <SceneLayer>
        <rect x={-10} y={-10} width={320} height={420} fill={url(id("tint"))} />
      </SceneLayer>
      <SceneLayer>
        <g filter={url(id("far"))}>
          {FAR.map((f, i) => (
            <circle key={i} className="cfx-snow" cx={f.x} cy={f.y} r={f.r} fill="#e0f7ff" fillOpacity={0.7} style={vars({ dx: f.dx }, f.dur, f.delay)} />
          ))}
        </g>
      </SceneLayer>
      <SceneLayer className="au-breathe" style={{ animationDuration: "4.5s" }}>
        <g filter={url(id("ice"))}>
          <path d={FROST} fill="none" stroke="#7dd3fc" strokeWidth={4} strokeLinecap="round" filter={url(id("glow"))} />
          <path d={FROST} fill="none" stroke="#e8f8ff" strokeWidth={1.3} strokeLinecap="round" />
        </g>
      </SceneLayer>
      <SceneLayer>
        <path className="cfx-glint" d={FROST} fill="none" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" strokeDasharray="10 150" filter={url(id("glow"))} />
      </SceneLayer>
      <SceneLayer className="cfx-mist">
        <ellipse cx={150} cy={340} rx={190} ry={26} fill="#e0f7ff" fillOpacity={0.35} filter={url(id("mist"))} />
      </SceneLayer>
      <SceneLayer>
        <path d={SNOW_HILL} fill={url(id("snow"))} />
        <path d="M-10 372C40 356 80 366 120 360C170 352 210 368 250 358C280 352 300 360 310 356" fill="none" stroke="#ffffff" strokeWidth={2} filter={url(id("glow"))} />
        {GLINTS.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(2.6)`}>
            <path className="au-tw" d={STAR4} fill="#ffffff" style={timing(1.8 + i * 0.5, i * 0.6)} />
          </g>
        ))}
      </SceneLayer>
      <SceneLayer>
        {MID.map((f, i) => (
          <circle key={i} className="cfx-snow" cx={f.x} cy={f.y} r={f.r} fill="#ffffff" style={vars({ dx: f.dx }, f.dur, f.delay)} />
        ))}
        {NEAR.map((f, i) => (
          <g key={i} transform={`translate(${f.x} ${f.y}) scale(${f.r})`}>
            <g className="cfx-snow" style={vars({ dx: f.dx / f.r }, f.dur, f.delay)}>
              <path className="au-flake" d={FLAKE} fill="none" stroke="#ffffff" strokeWidth={0.9} strokeLinecap="round" />
            </g>
          </g>
        ))}
      </SceneLayer>
    </SceneRoot>
  );
}
