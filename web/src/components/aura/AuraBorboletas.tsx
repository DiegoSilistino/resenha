import { AuraRoot, Blur, Defs, Hole, Layer, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";
import { Butterfly, WingGradient } from "./shapes.tsx";

// Borboletas: quatro borboletas-azuis voando em volta da foto, cada uma na sua órbita e velocidade,
// batendo as asas e deixando um rastro de pó dourado; halo violeta e uma trilha pontilhada.

const FLIERS = [
  { r: 68, start: 20, dur: 11, rev: false, s: 1.7 },
  { r: 64, start: 140, dur: 15, rev: true, s: 1.4 },
  { r: 76, start: 230, dur: 13, rev: false, s: 1.2 },
  { r: 71, start: 310, dur: 17, rev: true, s: 1.05 },
];

const DUST = Array.from({ length: 16 }, (_, i) => ({ dur: 1.2 + hash(i, 1) * 1.2, delay: hash(i, 2) * 2 }));

export default function AuraBorboletas() {
  const id = useAuraIds("bb");
  const grad = id("wing");
  return (
    <AuraRoot name="borboletas">
      <Defs>
        <Blur id={id("halo")} s={11} />
        <Blur id={id("glow")} s={2} />
        <Hole id={id("hole")} />
        <WingGradient id={grad} />
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "3.6s" }}>
        <circle cx={100} cy={100} r={60} fill="none" stroke="#7c3aed" strokeOpacity={0.6} strokeWidth={24} filter={url(id("halo"))} mask={url(id("hole"))} />
        <circle cx={100} cy={100} r={66} fill="none" stroke="#38bdf8" strokeOpacity={0.25} strokeWidth={14} filter={url(id("halo"))} mask={url(id("hole"))} />
        <circle cx={100} cy={100} r={53} fill="none" stroke="#93c5fd" strokeOpacity={0.5} strokeWidth={3} filter={url(id("glow"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#dbeafe" strokeWidth={1.3} />
        <circle cx={100} cy={100} r={68} fill="none" stroke="#a5b4fc" strokeOpacity={0.35} strokeWidth={0.6} strokeDasharray="0.6 3.4" strokeLinecap="round" />
      </Layer>
      {FLIERS.map((f, k) => {
        const [x, y] = polar(0, f.r);
        return (
          <Layer key={k} className={f.rev ? "au-spin-r" : "au-spin"} style={{ animationDuration: `${f.dur}s` }}>
            <g transform={`rotate(${f.start} 100 100)`}>
              {DUST.slice(k * 4, k * 4 + 4).map((d, i) => {
                const [dx, dy] = polar(f.rev ? 9 + i * 5 : -9 - i * 5, f.r + (hash(k, i) - 0.5) * 5);
                return <circle key={i} className="au-tw" cx={dx} cy={dy} r={round(1.1 - i * 0.18)} fill="#fde68a" style={timing(d.dur, d.delay)} />;
              })}
              <g transform={`translate(${x} ${y}) scale(${f.rev ? -f.s : f.s} ${f.s})`}>
                {/* cabeça para +x: a camada gira no sentido horário, então no topo ela voa para a direita */}
                <g transform="rotate(90)">
                  <Butterfly grad={grad} flap={0.16 + k * 0.03} />
                </g>
              </g>
            </g>
          </Layer>
        );
      })}
    </AuraRoot>
  );
}
