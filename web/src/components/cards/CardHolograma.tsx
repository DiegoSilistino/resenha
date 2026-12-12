import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, hash, polar, round, timing, url, useAuraIds } from "../aura/kit.tsx";

// Cartão Holograma (conjunto com a aura e o nick Holograma): chão quadriculado em perspectiva correndo
// para a frente a partir de um horizonte magenta, uma varredura descendo pelo cartão, cantos de mira que
// falham em RGB e um radar com dados piscando por cima da capa.

/** Horizonte e ponto de fuga do chão, nas unidades da cena (300 × 400). */
const HZ = 290;
const RAYS = Array.from({ length: 17 }, (_, i) => `M150 ${HZ}L${-330 + i * 60} 410`).join("");

const BLIPS = Array.from({ length: 10 }, (_, i) => ({
  x: round(20 + hash(i, 1) * 260),
  y: round(130 + hash(i, 2) * 120),
  w: round(3 + hash(i, 3) * 10),
  dur: 0.8 + hash(i, 4) * 1.6,
  delay: hash(i, 5) * 2,
  pink: hash(i, 6) > 0.7,
}));

/** Radar no canto de cima (sobre a capa): anéis e uma fatia varrendo. */
const RX = 248;
const RY = 58;
const ring = (r: number) => `M${RX} ${RY - r}A${r} ${r} 0 1 1 ${RX - 0.01} ${RY - r}`;
const [sx, sy] = polar(0, 30);
const [ex, ey] = polar(-50, 30);
const SWEEP = `M${RX} ${RY}L${round(ex + RX - 100)} ${round(ey + RY - 100)}A30 30 0 0 1 ${round(sx + RX - 100)} ${round(sy + RY - 100)}Z`;

export default function CardHolograma() {
  const id = useAuraIds("chg");
  return (
    <SceneRoot name="holograma">
      <Defs>
        <Blur id={id("glow")} s={2} box={SCENE_BOX} />
        <Blur id={id("halo")} s={5} box={SCENE_BOX} />
        {/* o chão some perto do horizonte e acende na frente */}
        <linearGradient id={id("floorFade")} x1={0} y1={HZ} x2={0} y2={400} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.15" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <mask id={id("floor")} maskUnits="userSpaceOnUse" x={-60} y={HZ} width={420} height={130}>
          <rect x={-60} y={HZ} width={420} height={130} fill={url(id("floorFade"))} />
        </mask>
        <linearGradient id={id("sweep")} x1={round(ex + RX - 100)} y1={round(ey + RY - 100)} x2={round(sx + RX - 100)} y2={round(sy + RY - 100)} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0.6" />
        </linearGradient>
      </Defs>
      <SceneLayer>
        <g stroke="#22d3ee" strokeWidth={0.9} mask={url(id("floor"))}>
          <path d={RAYS} strokeOpacity={0.55} />
          {Array.from({ length: 8 }, (_, i) => (
            <line key={i} className="cfx-hline" x1={-60} y1={HZ} x2={360} y2={HZ} style={{ animationDelay: `${-i * 0.3}s` }} />
          ))}
        </g>
        <line className="au-breathe" x1={-60} y1={HZ} x2={360} y2={HZ} stroke="#f472b6" strokeWidth={6} filter={url(id("halo"))} style={{ animationDuration: "2.4s" }} />
        <line x1={-60} y1={HZ} x2={360} y2={HZ} stroke="#fbcfe8" strokeWidth={1.2} />
      </SceneLayer>
      <span className="cfx-scan" />
      <SceneLayer>
        {BLIPS.map((b, i) => (
          <rect key={i} className="au-blink" x={b.x} y={b.y} width={b.w} height={2.2} fill={b.pink ? "#f9a8d4" : "#67e8f9"} fillOpacity={0.8} style={timing(b.dur, b.delay)} />
        ))}
      </SceneLayer>
      <SceneLayer>
        <g fill="none" stroke="#22d3ee" strokeWidth={1.4} filter={url(id("glow"))}>
          <path d={ring(30)} strokeDasharray="14 5 4 5" />
        </g>
        <g fill="none" stroke="#a5f3fc" strokeOpacity={0.7} strokeWidth={0.7}>
          <path d={ring(30)} />
          <path d={ring(20)} strokeDasharray="2 3" />
          <path d={`M${RX - 34} ${RY}H${RX + 34}M${RX} ${RY - 34}V${RY + 34}`} strokeOpacity={0.35} />
        </g>
        <g className="cfx-radar" style={{ transformOrigin: `${RX}px ${RY}px` }}>
          <path d={SWEEP} fill={url(id("sweep"))} />
        </g>
        <circle className="au-blink" cx={RX + 12} cy={RY - 14} r={2} fill="#f472b6" style={timing(1.4, 0.3)} />
        <circle className="au-blink" cx={RX - 18} cy={RY + 8} r={1.6} fill="#67e8f9" style={timing(1.1, 0.8)} />
      </SceneLayer>
      <span className="cfx-corner cfx-tl" />
      <span className="cfx-corner cfx-tr" />
      <span className="cfx-corner cfx-bl" />
      <span className="cfx-corner cfx-br" />
    </SceneRoot>
  );
}
