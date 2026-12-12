import { AuraRoot, Blur, Defs, Hole, Layer, Warp, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";

// Aurora boreal: cortinas de luz feitas de raios finos (tracejado de um traço largo), onduladas por ruído
// e acesas só em manchas; duas camadas giram devagar em sentidos opostos e respiram fora de fase.

/** Manchas de brilho em volta do anel: a cortina acende em uns trechos e apaga em outros. */
const PATCHES = "46 18 30 26 58 14 36 22 40 30";

const STARS = Array.from({ length: 9 }, (_, i) => {
  const [x, y] = polar(i * 40 + hash(i, 1) * 30, 82 + hash(i, 2) * 12);
  return { x, y, r: round(0.5 + hash(i, 3) * 0.7), dur: 1.8 + hash(i, 4) * 2, delay: hash(i, 5) * 3 };
});

export default function AuraAurora() {
  const id = useAuraIds("ab");
  return (
    <AuraRoot name="aurora-boreal">
      <Defs>
        <Blur id={id("halo")} s={12} />
        <Blur id={id("patchBlur")} s={6} />
        <Warp id={id("waveA")} freq="0.016 0.045" scale={20} seed={5} />
        <Warp id={id("waveB")} freq="0.022 0.035" scale={16} seed={23} />
        <Blur id={id("soft")} s={0.6} />
        <Blur id={id("edge")} s={2.4} />
        <Hole id={id("hole")} />
        {/* brilho só nas manchas, e nunca no rosto */}
        <mask id={id("patchy")} maskUnits="userSpaceOnUse" x={-50} y={-50} width={300} height={300}>
          <circle cx={100} cy={100} r={64} fill="none" stroke="#fff" strokeWidth={40} strokeDasharray={PATCHES} filter={url(id("patchBlur"))} />
          <circle cx={100} cy={100} r={42} fill="#000" />
        </mask>
        <radialGradient id={id("green")} cx={100} cy={100} r={84} gradientUnits="userSpaceOnUse">
          <stop offset="0.58" stopColor="#ecfdf5" />
          <stop offset="0.67" stopColor="#4ade80" />
          <stop offset="0.84" stopColor="#a78bfa" stopOpacity="0.75" />
          <stop offset="1" stopColor="#6d28d9" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("teal")} cx={100} cy={100} r={86} gradientUnits="userSpaceOnUse">
          <stop offset="0.6" stopColor="#ccfbf1" />
          <stop offset="0.72" stopColor="#2dd4bf" stopOpacity="0.8" />
          <stop offset="0.9" stopColor="#f472b6" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f472b6" stopOpacity="0" />
        </radialGradient>
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "5s" }}>
        <circle cx={100} cy={100} r={62} fill="none" stroke="#10b981" strokeOpacity={0.4} strokeWidth={26} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin-r" style={{ animation: "au-spin 90s linear infinite reverse, au-breathe 4.2s ease-in-out -2.1s infinite" }}>
        <g mask={url(id("patchy"))} opacity={0.8}>
          <g filter={url(id("waveB"))}>
            <circle cx={100} cy={100} r={66} fill="none" stroke={url(id("teal"))} strokeWidth={30} strokeDasharray="1.2 2.2" filter={url(id("soft"))} />
          </g>
        </g>
      </Layer>
      <Layer className="au-spin" style={{ animation: "au-spin 60s linear infinite, au-breathe 3.4s ease-in-out infinite" }}>
        <g mask={url(id("patchy"))}>
          <g filter={url(id("waveA"))}>
            <circle cx={100} cy={100} r={61} fill="none" stroke={url(id("green"))} strokeWidth={24} strokeDasharray="1.4 1.2" filter={url(id("soft"))} />
          </g>
        </g>
      </Layer>
      <Layer className="au-breathe" style={{ animationDuration: "3.4s" }}>
        <circle cx={100} cy={100} r={53} fill="none" stroke="#6ee7b7" strokeWidth={4} filter={url(id("edge"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#d1fae5" strokeWidth={1.3} />
      </Layer>
      <Layer>
        {STARS.map((s, i) => (
          <circle key={i} className="au-tw" cx={s.x} cy={s.y} r={s.r} fill="#ecfdf5" style={timing(s.dur, s.delay)} />
        ))}
      </Layer>
    </AuraRoot>
  );
}
