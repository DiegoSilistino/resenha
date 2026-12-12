import { AuraRoot, Blur, Defs, Hole, Layer, round, url, useAuraIds } from "./kit.tsx";

// Onda sonora (na cor do perfil): três ondas circulares de frequências diferentes girando em ritmos e
// sentidos opostos, o que faz o desenho "falar" como um osciloscópio, e anéis de som saindo da foto.

function wave(r: number, amp: number, k: number, phase = 0) {
  const pts: string[] = [];
  for (let d = 0; d < 360; d += 2) {
    const t = (d * Math.PI) / 180;
    const rr = r + amp * Math.sin(k * t + phase);
    pts.push(`${round(100 + rr * Math.sin(t))} ${round(100 - rr * Math.cos(t))}`);
  }
  return `M${pts.join("L")}Z`;
}

const WAVE_A = wave(56, 3.6, 9);
const WAVE_B = wave(58.5, 2.6, 13, 1);
const WAVE_C = wave(54.5, 4.4, 6, 2);
const PA = { stroke: "var(--pa)" };

export default function AuraOnda() {
  const id = useAuraIds("os");
  return (
    <AuraRoot name="onda">
      <Defs>
        <Blur id={id("halo")} s={10} />
        <Blur id={id("glow")} s={1.6} />
        <Hole id={id("hole")} />
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "2.4s" }}>
        <circle cx={100} cy={100} r={60} fill="none" style={PA} strokeOpacity={0.5} strokeWidth={20} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        {[0, 0.8, 1.6].map((d) => (
          <circle key={d} className="au-ripple" cx={100} cy={100} r={51} fill="none" style={{ ...PA, animationDelay: `${-d}s` }} strokeWidth={1.4} />
        ))}
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "7s" }}>
        <path d={WAVE_C} fill="none" style={PA} strokeOpacity={0.55} strokeWidth={1.2} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin-r" style={{ animationDuration: "5s" }}>
        <path d={WAVE_B} fill="none" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={0.9} mask={url(id("hole"))} />
      </Layer>
      <Layer className="au-spin" style={{ animationDuration: "3.2s" }}>
        <path d={WAVE_A} fill="none" style={PA} strokeWidth={3.2} filter={url(id("glow"))} mask={url(id("hole"))} />
        <path d={WAVE_A} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={0.9} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" style={PA} strokeWidth={1.5} />
      </Layer>
    </AuraRoot>
  );
}
