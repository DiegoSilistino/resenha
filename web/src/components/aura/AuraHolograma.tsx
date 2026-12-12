import { AuraRoot, Blur, Defs, Hole, Layer, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";

// Holograma: interface de ficção científica. Anéis tracejados girando em velocidades diferentes, um
// radar varrendo, pontinhos de dado piscando e o aro com as cores separadas (magenta e ciano) que dá
// um tranco de vez em quando, como imagem com falha.

function arc(a0: number, a1: number, r: number) {
  const [x0, y0] = polar(a0, r);
  const [x1, y1] = polar(a1, r);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

/** Fatia do radar: de r = 50 a 76, 46° de abertura, terminando no ângulo 0. */
const [s0x, s0y] = polar(-46, 76);
const [s1x, s1y] = polar(0, 76);
const [s2x, s2y] = polar(0, 50);
const [s3x, s3y] = polar(-46, 50);
const SWEEP = `M${s3x} ${s3y}L${s0x} ${s0y}A76 76 0 0 1 ${s1x} ${s1y}L${s2x} ${s2y}A50 50 0 0 0 ${s3x} ${s3y}Z`;

const BLIPS = Array.from({ length: 8 }, (_, i) => {
  const [x, y] = polar(i * 45 + hash(i, 1) * 30, 66 + hash(i, 2) * 12);
  return { x: round(x - 1.2), y: round(y - 1.2), dur: 0.8 + hash(i, 3) * 1.4, delay: hash(i, 4) * 2 };
});

const TICKS = Array.from({ length: 60 }, (_, i) => {
  const [x0, y0] = polar(i * 6, 70);
  const [x1, y1] = polar(i * 6, i % 5 === 0 ? 74 : 72);
  return `M${x0} ${y0}L${x1} ${y1}`;
}).join("");

export default function AuraHolograma() {
  const id = useAuraIds("hg");
  return (
    <AuraRoot name="holograma">
      <Defs>
        <Blur id={id("halo")} s={10} />
        <Blur id={id("glow")} s={1.4} />
        <Hole id={id("hole")} />
        <linearGradient id={id("sweep")} x1={s0x} y1={s0y} x2={s1x} y2={s1y} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0.55" />
        </linearGradient>
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "2.8s" }}>
        <circle cx={100} cy={100} r={60} fill="none" stroke="#06b6d4" strokeOpacity={0.45} strokeWidth={20} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "2.6s" }}>
        <path d={SWEEP} fill={url(id("sweep"))} />
        <path d={`M${s1x} ${s1y}L${s2x} ${s2y}`} stroke="#a5f3fc" strokeWidth={0.8} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "9s" }}>
        <circle cx={100} cy={100} r={57} fill="none" stroke="#22d3ee" strokeWidth={2.6} strokeDasharray="24 5 5 5 10 5" filter={url(id("glow"))} />
        <circle cx={100} cy={100} r={57} fill="none" stroke="#ecfeff" strokeWidth={0.8} strokeDasharray="24 5 5 5 10 5" />
      </Layer>
      <Layer className="au-spin-r" style={{ animationDuration: "26s" }}>
        <path d={TICKS} stroke="#67e8f9" strokeOpacity={0.6} strokeWidth={0.6} />
      </Layer>
      <Layer className="au-spin-r" style={{ animationDuration: "5.5s" }}>
        <g fill="none" stroke="#f472b6" strokeWidth={1.6} strokeLinecap="round" filter={url(id("glow"))}>
          <path d={arc(10, 64, 64)} />
          <path d={arc(190, 244, 64)} />
        </g>
        <g fill="none" stroke="#fdf2f8" strokeWidth={0.6}>
          <path d={arc(10, 64, 64)} />
          <path d={arc(190, 244, 64)} />
        </g>
      </Layer>
      <Layer>
        {BLIPS.map((b, i) => (
          <rect key={i} className="au-blink" x={b.x} y={b.y} width={2.4} height={2.4} fill={i % 3 ? "#67e8f9" : "#f9a8d4"} style={timing(b.dur, b.delay)} />
        ))}
      </Layer>
      <Layer className="au-glitch-m">
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ff2d95" strokeOpacity={0.9} strokeWidth={1.3} />
      </Layer>
      <Layer className="au-glitch-c">
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#00e5ff" strokeOpacity={0.9} strokeWidth={1.3} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ffffff" strokeWidth={0.9} />
      </Layer>
    </AuraRoot>
  );
}
