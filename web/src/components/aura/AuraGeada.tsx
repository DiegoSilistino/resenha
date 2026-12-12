import { AuraRoot, Blur, Defs, Hole, Layer, Warp, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";
import { FLAKE } from "./shapes.tsx";

// Geada: névoa fria que respira, aro de gelo com borda cristalizada (ruído fino), lascas de gelo
// saindo da foto e brilhando uma de cada vez, flocos girando em volta e um reflexo que corre o aro.

const SHARDS = Array.from({ length: 16 }, (_, i) => {
  const a = i * 22.5 + (hash(i, 1) - 0.5) * 12;
  const len = 9 + hash(i, 2) * 16;
  const w = 1.6 + hash(i, 3) * 1.4;
  const [lx, ly] = polar(a - w, 49);
  const [rx, ry] = polar(a + w, 49);
  const [mx, my] = polar(a + (hash(i, 4) - 0.5) * 2, 49 + len * 0.55);
  const [tx, ty] = polar(a + (hash(i, 5) - 0.5) * 3, 49 + len);
  return { d: `M${lx} ${ly}L${mx} ${my}L${tx} ${ty}L${rx} ${ry}Z`, dur: 2.4 + hash(i, 6) * 2, delay: hash(i, 7) * 4 };
});

const FLAKES = Array.from({ length: 6 }, (_, i) => {
  const [x, y] = polar(i * 60 + 25 + hash(i, 8) * 20, 74 + hash(i, 9) * 10);
  return { x, y, s: round(0.6 + hash(i, 10) * 0.6), dur: 7 + hash(i, 11) * 6 };
});

export default function AuraGeada() {
  const id = useAuraIds("gd");
  return (
    <AuraRoot name="geada">
      <Defs>
        <Blur id={id("halo")} s={12} />
        <Blur id={id("mist")} s={4} />
        <Blur id={id("soft")} s={1.4} />
        <Warp id={id("frostA")} freq="0.16" scale={7} seed={7} />
        <Warp id={id("frostB")} freq="0.22" scale={5} seed={41} />
        <Hole id={id("hole")} />
        <radialGradient id={id("shard")} cx={100} cy={100} r={80} gradientUnits="userSpaceOnUse">
          <stop offset="0.6" stopColor="#ffffff" />
          <stop offset="0.78" stopColor="#bdefff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "4s" }}>
        <circle cx={100} cy={100} r={62} fill="none" stroke="#38bdf8" strokeOpacity={0.5} strokeWidth={24} filter={url(id("halo"))} mask={url(id("hole"))} />
        <circle cx={100} cy={100} r={54} fill="none" stroke="#e0f7ff" strokeOpacity={0.5} strokeWidth={5} filter={url(id("mist"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "70s" }}>
        <g mask={url(id("hole"))}>
          {SHARDS.map((s, i) => (
            <path key={i} className="au-glint" d={s.d} fill={url(id("shard"))} style={timing(s.dur, s.delay)} />
          ))}
        </g>
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={52} fill="none" stroke="#dff6ff" strokeWidth={4.5} filter={url(id("frostA"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin-r au-breathe" style={{ animation: "au-spin 50s linear infinite reverse, au-breathe 2.6s ease-in-out infinite" }}>
        <circle cx={100} cy={100} r={53} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={2} filter={url(id("frostB"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#f0fbff" strokeWidth={1.3} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "3.6s" }}>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ffffff" strokeWidth={3} strokeDasharray="7 311" strokeLinecap="round" filter={url(id("soft"))} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "40s" }}>
        {FLAKES.map((f, i) => (
          <g key={i} transform={`translate(${f.x} ${f.y}) scale(${f.s})`}>
            <path className="au-flake" d={FLAKE} fill="none" stroke="#f0fbff" strokeWidth={0.9} strokeLinecap="round" style={{ animationDuration: `${round(f.dur)}s` }} />
          </g>
        ))}
      </Layer>
    </AuraRoot>
  );
}
