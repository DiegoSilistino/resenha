import { AuraRoot, Blur, Defs, Hole, Layer, hash, polar, round, timing, url, useAuraIds } from "./kit.tsx";
import { PixelCoin } from "./shapes.tsx";

// Fliperama: arte de 8 bits. Um anel de pixels coloridos com uma luz correndo por eles, como letreiro,
// uma moedinha girando em órbita (sempre em pé), estrelinhas de pixel piscando e um brilho quadrado.

const COLORS = ["#ffd23d", "#ff5f9e", "#5ec8ff", "#7cf29c"];
const PIX = 5.4;

const RING = Array.from({ length: 32 }, (_, i) => {
  const [x, y] = polar(i * (360 / 32), 57.5);
  return { x: round(x - PIX / 2), y: round(y - PIX / 2), c: COLORS[Math.floor(i / 2) % 4] };
});

const STARS = Array.from({ length: 6 }, (_, i) => {
  const [x, y] = polar(i * 60 + 30 + hash(i, 1) * 20, 76 + hash(i, 2) * 10);
  return { x: round(x), y: round(y), c: COLORS[i % 4], dur: 0.9 + hash(i, 3) * 0.8, delay: hash(i, 4) * 1.6 };
});

export default function AuraFliperama() {
  const id = useAuraIds("fp");
  const [cx, cy] = polar(0, 74);
  return (
    <AuraRoot name="fliperama">
      <Defs>
        <Blur id={id("halo")} s={9} />
        <Blur id={id("glow")} s={2.2} />
        <Hole id={id("hole")} />
      </Defs>
      <Layer className="au-breathe" style={{ animationDuration: "2s" }}>
        <rect x={38} y={38} width={124} height={124} rx={30} fill="none" stroke="#a855f7" strokeOpacity={0.45} strokeWidth={18} filter={url(id("halo"))} mask={url(id("hole"))} />
      </Layer>
      <Layer>
        <g filter={url(id("glow"))}>
          {RING.map((p, i) => (
            <rect key={i} x={p.x} y={p.y} width={PIX} height={PIX} fill={p.c} />
          ))}
        </g>
        <g shapeRendering="crispEdges">
          {RING.map((p, i) => (
            // pixel não gira (ficaria torto): a luz corre acendendo um de cada vez
            <rect key={i} className="au-chase" x={p.x} y={p.y} width={PIX} height={PIX} fill={p.c} style={{ animationDelay: `${round(-(32 - i) * 0.05)}s` }} />
          ))}
        </g>
      </Layer>
      <Layer>
        <circle cx={100} cy={100} r={50.6} fill="none" stroke="#ffffff" strokeWidth={1.3} />
      </Layer>
      <Layer className="au-step-orbit">
        <g transform={`translate(${round(cx - 7)} ${round(cy - 7)})`}>
          <g className="au-coin-upright">
            <g className="au-coin">
              <PixelCoin px={1.75} />
            </g>
          </g>
        </g>
      </Layer>
      <Layer>
        <g shapeRendering="crispEdges">
          {STARS.map((s, i) => (
            <g key={i} className="au-blink" fill={s.c} style={timing(s.dur, s.delay)}>
              <rect x={s.x - 0.9} y={s.y - 0.9} width={1.8} height={1.8} />
              <rect x={s.x - 0.9} y={s.y - 3.6} width={1.8} height={1.8} />
              <rect x={s.x - 0.9} y={s.y + 1.8} width={1.8} height={1.8} />
              <rect x={s.x - 3.6} y={s.y - 0.9} width={1.8} height={1.8} />
              <rect x={s.x + 1.8} y={s.y - 0.9} width={1.8} height={1.8} />
            </g>
          ))}
        </g>
      </Layer>
    </AuraRoot>
  );
}
