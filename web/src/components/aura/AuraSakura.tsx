import { AuraRoot, Blur, Defs, Hole, Layer, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";
import { Blossom, PETAL } from "./shapes.tsx";

// Sakura: halo rosado que respira, duas rodas de pétalas girando em sentidos opostos,
// três flores abertas presas ao aro e pétalas soltas caindo pelos lados (somem na frente do rosto).

const RING_A = Array.from({ length: 11 }, (_, i) => {
  const a = i * (360 / 11) + (hash(i, 1) - 0.5) * 18;
  const [x, y] = polar(a, 57 + (hash(i, 2) - 0.5) * 6);
  return { x, y, rot: round(a + 90 + (hash(i, 3) - 0.5) * 80), s: round(0.75 + hash(i, 4) * 0.4) };
});
const RING_B = Array.from({ length: 8 }, (_, i) => {
  const a = i * 45 + 20 + (hash(i, 5) - 0.5) * 20;
  const [x, y] = polar(a, 68 + (hash(i, 6) - 0.5) * 8);
  return { x, y, rot: round(a + (hash(i, 7) - 0.5) * 120), s: round(0.5 + hash(i, 8) * 0.3) };
});
const BLOSSOMS = [38, 158, 268].map((a, i) => {
  const [x, y] = polar(a, 52);
  return { x, y, s: [1.15, 0.95, 1.05][i], d: i * 1.3 };
});
const FALLING = [36, 58, 142, 166, 76, 124, 50, 150].map((x, i) => ({
  x,
  y: round(18 + hash(i, 9) * 22),
  s: round(0.55 + hash(i, 10) * 0.35),
  dur: 4.2 + hash(i, 11) * 2.4,
  delay: hash(i, 12) * 6,
}));
const GLINTS: [number, number][] = [
  [154, 60],
  [44, 128],
  [150, 150],
  [62, 44],
];

export default function AuraSakura() {
  const id = useAuraIds("sk");
  const petal = id("petal");
  return (
    <AuraRoot name="sakura">
      <Defs>
        <Blur id={id("halo")} s={10} />
        <Blur id={id("soft")} s={1.2} />
        <Hole id={id("hole")} />
        <radialGradient id={petal} cx="0.5" cy="0.95" r="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#ffd9e8" />
          <stop offset="1" stopColor="#ff6fa8" />
        </radialGradient>
      </Defs>
      <Layer className="au-breathe">
        <circle cx={100} cy={100} r={60} fill="none" stroke="#ff6fa8" strokeOpacity={0.55} strokeWidth={20} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ffe1ee" strokeWidth={1.5} />
        <circle cx={100} cy={100} r={54.5} fill="none" stroke="#ff9cc5" strokeOpacity={0.55} strokeWidth={0.7} strokeDasharray="0.8 3.2" strokeLinecap="round" />
      </Layer>
      <Layer className="au-spin-r" style={{ animationDuration: "46s" }}>
        <g mask={url(id("hole"))} opacity={0.75}>
          {RING_B.map((p, i) => (
            <path key={i} d={PETAL} fill={url(petal)} transform={`translate(${p.x} ${p.y}) rotate(${p.rot}) scale(${p.s})`} />
          ))}
        </g>
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "30s" }}>
        <g mask={url(id("hole"))}>
          {RING_A.map((p, i) => (
            <path key={i} d={PETAL} fill={url(petal)} transform={`translate(${p.x} ${p.y}) rotate(${p.rot}) scale(${p.s})`} />
          ))}
        </g>
      </Layer>
      <Layer>
        {BLOSSOMS.map((b, i) => (
          <g key={i} transform={`translate(${b.x} ${b.y}) scale(${b.s})`}>
            <Blossom fill={url(petal)} className="au-pulse" style={timing(3.2, b.d)} />
          </g>
        ))}
      </Layer>
      <Layer>
        <g mask={url(id("hole"))}>
          {FALLING.map((p, i) => (
            // o transform animado (CSS) substitui o atributo: posição e escala ficam nos <g> de fora
            <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`}>
              <path className="au-sk-fall" d={PETAL} fill={url(petal)} style={timing(p.dur, p.delay)} />
            </g>
          ))}
        </g>
      </Layer>
      <Layer>
        {GLINTS.map(([x, y], i) => (
          <path
            key={i}
            className="au-tw"
            d={`M${x} ${y - 2.6}L${x + 0.6} ${y - 0.6}L${x + 2.6} ${y}L${x + 0.6} ${y + 0.6}L${x} ${y + 2.6}L${x - 0.6} ${y + 0.6}L${x - 2.6} ${y}L${x - 0.6} ${y - 0.6}Z`}
            fill="#fff"
            style={timing(2.2 + i * 0.4, i * 0.7)}
          />
        ))}
      </Layer>
    </AuraRoot>
  );
}
