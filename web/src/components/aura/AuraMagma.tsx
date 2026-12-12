import { AuraRoot, Blur, Defs, Hole, Layer, Warp, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";

// Magma: calor pulsando em volta, um anel de lava que escorre (ruído) e, por cima, duas faixas de rocha
// escura e quebrada girando em sentidos opostos: a lava aparece pelas frestas, que mudam de lugar. Brasas sobem.

/** Placas de crosta: segmentos irregulares com frestas estreitas (perímetro de r = 55 ≈ 345). */
const CRUST_A = Array.from({ length: 22 }, (_, i) => `${round(7 + hash(i, 1) * 15)} ${round(2.5 + hash(i, 2) * 5)}`).join(" ");
const CRUST_B = Array.from({ length: 18 }, (_, i) => `${round(10 + hash(i, 3) * 18)} ${round(4 + hash(i, 4) * 9)}`).join(" ");

const EMBERS = Array.from({ length: 12 }, (_, i) => {
  const [x, y] = polar(-80 + i * (160 / 11) + (hash(i, 3) - 0.5) * 10, 56 + hash(i, 4) * 8);
  return { x, y, r: round(0.8 + hash(i, 5) * 1.1), hot: hash(i, 6) > 0.5, dur: 2.2 + hash(i, 7) * 1.6, delay: hash(i, 8) * 4 };
});

export default function AuraMagma() {
  const id = useAuraIds("mg");
  return (
    <AuraRoot name="magma">
      <Defs>
        <Blur id={id("halo")} s={12} />
        <Blur id={id("glow")} s={3} />
        <Warp id={id("flow")} freq="0.045 0.06" scale={12} seed={13} />
        <Warp id={id("rock")} freq="0.11" scale={9} seed={77} />
        <Hole id={id("hole")} />
        <radialGradient id={id("lava")} cx={100} cy={100} r={64} gradientUnits="userSpaceOnUse">
          <stop offset="0.72" stopColor="#fff4b8" />
          <stop offset="0.8" stopColor="#ffb020" />
          <stop offset="0.9" stopColor="#ff5a0a" />
          <stop offset="1" stopColor="#b91c1c" />
        </radialGradient>
        <radialGradient id={id("ember")}>
          <stop offset="0" stopColor="#fff7cc" />
          <stop offset="0.45" stopColor="#ffb020" />
          <stop offset="1" stopColor="#ff3d00" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("emberRed")}>
          <stop offset="0" stopColor="#ffd59e" />
          <stop offset="0.5" stopColor="#ff5a0a" />
          <stop offset="1" stopColor="#b91c1c" stopOpacity="0" />
        </radialGradient>
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "1.9s" }}>
        <circle cx={100} cy={100} r={64} fill="none" stroke="#ff4500" strokeOpacity={0.55} strokeWidth={26} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "24s" }}>
        <g mask={url(id("hole"))} filter={url(id("flow"))}>
          <circle cx={100} cy={100} r={56} fill="none" stroke={url(id("lava"))} strokeWidth={17} />
          <circle cx={100} cy={100} r={56} fill="none" stroke="#fff3b0" strokeOpacity={0.85} strokeWidth={2.6} />
        </g>
      </Layer>
      <Layer className="au-flicker" style={{ animationDuration: "0.7s" }}>
        <circle cx={100} cy={100} r={55} fill="none" stroke="#ffcf5a" strokeOpacity={0.7} strokeWidth={5} filter={url(id("glow"))} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin-r" style={{ animationDuration: "38s" }}>
        <g mask={url(id("hole"))} filter={url(id("rock"))}>
          <circle cx={100} cy={100} r={53.5} fill="none" stroke="#2b0f06" strokeWidth={5.5} strokeDasharray={CRUST_A} />
        </g>
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "52s" }}>
        <g mask={url(id("hole"))} filter={url(id("rock"))}>
          <circle cx={100} cy={100} r={59.5} fill="none" stroke="#3a1308" strokeWidth={5} strokeDasharray={CRUST_B} />
        </g>
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ffb347" strokeWidth={1.3} />
      </Layer>
      <Layer>
        {EMBERS.map((e, i) => (
          <circle key={i} className="au-ember" cx={e.x} cy={e.y} r={e.r * 1.8} fill={url(id(e.hot ? "ember" : "emberRed"))} style={timing(e.dur, e.delay)} />
        ))}
      </Layer>
    </AuraRoot>
  );
}
