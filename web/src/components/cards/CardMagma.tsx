import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, Warp, hash, round, url, useAuraIds, vars } from "../aura/kit.tsx";

// Cartão Magma (conjunto com a aura e o nick Magma): um lago de lava borbulhando no pé do cartão, entre
// rochas escuras com a borda acesa; crostas boiando, o calor pulsando e brasas subindo pelo cartão inteiro.

const SURFACE = "M-20 352C20 336 52 362 96 346C138 330 168 356 212 342C250 330 280 352 320 338";
const POOL = `${SURFACE}L320 420L-20 420Z`;
const ROCK_L = "M-10 410L-10 286L14 298L26 318L44 334L58 352L70 410Z";
const ROCK_R = "M310 410L310 262L286 280L272 304L258 330L246 352L236 410Z";
const CRUSTS = ["M60 370L84 364L96 372L80 380L62 378Z", "M128 384L150 376L170 382L158 392L134 392Z", "M196 362L214 356L226 364L210 370Z", "M98 396L118 390L126 398L104 402Z"];
const CRACKS = ["M16 330L24 346L20 362", "M290 300L280 318L284 336", "M8 372L18 384"];

const EMBERS = Array.from({ length: 18 }, (_, i) => ({
  x: round(20 + hash(i, 1) * 260),
  y: round(332 + hash(i, 2) * 40),
  r: round(1.2 + hash(i, 3) * 1.8),
  dx: (hash(i, 4) - 0.5) * 70,
  dy: -380 - hash(i, 5) * 60,
  dur: 3.5 + hash(i, 6) * 3.5,
  delay: hash(i, 7) * 7,
}));

export default function CardMagma() {
  const id = useAuraIds("cmg");
  return (
    <SceneRoot name="magma">
      <Defs>
        <Blur id={id("heat")} s={30} box={SCENE_BOX} />
        <Blur id={id("rim")} s={2.5} box={SCENE_BOX} />
        <Warp id={id("flow")} freq="0.025 0.05" scale={14} seed={19} box={SCENE_BOX} />
        <Warp id={id("rock")} freq="0.08" scale={6} seed={5} box={SCENE_BOX} />
        <linearGradient id={id("lava")} x1={0} y1={334} x2={0} y2={404} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="0.18" stopColor="#ffb020" />
          <stop offset="0.5" stopColor="#ff5a0a" />
          <stop offset="1" stopColor="#9f1a10" />
        </linearGradient>
        <radialGradient id={id("ember")}>
          <stop offset="0" stopColor="#fff7cc" />
          <stop offset="0.45" stopColor="#ffb020" />
          <stop offset="1" stopColor="#ff3d00" stopOpacity="0" />
        </radialGradient>
      </Defs>
      <SceneLayer className="au-breathe" style={{ animationDuration: "2.2s" }}>
        <ellipse cx={150} cy={440} rx={260} ry={190} fill="#ff4500" fillOpacity={0.6} filter={url(id("heat"))} />
      </SceneLayer>
      <SceneLayer className="cfx-slosh">
        <g filter={url(id("flow"))}>
          <path d={POOL} fill={url(id("lava"))} />
          <g fill="#2a0e06" fillOpacity={0.85}>
            {CRUSTS.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        </g>
      </SceneLayer>
      <SceneLayer className="au-flicker" style={{ animationDuration: "0.6s" }}>
        <path d={SURFACE} fill="none" stroke="#fff3b0" strokeWidth={3} filter={url(id("rim"))} />
      </SceneLayer>
      <SceneLayer>
        <g filter={url(id("rock"))}>
          <path d={ROCK_L} fill="#1a0904" />
          <path d={ROCK_R} fill="#1a0904" />
        </g>
        <g fill="none" stroke="#ff7a1a" strokeOpacity={0.75} strokeWidth={1.6} filter={url(id("rim"))}>
          <path d="M26 318L44 334L58 352L70 410" />
          <path d="M258 330L246 352L236 410" />
        </g>
        <g className="au-flicker" fill="none" stroke="#ffb020" strokeWidth={1.1} strokeLinecap="round" style={{ animationDuration: "0.8s" }}>
          {CRACKS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      </SceneLayer>
      <SceneLayer>
        {EMBERS.map((e, i) => (
          <circle key={i} className="cfx-rise" cx={e.x} cy={e.y} r={e.r * 1.8} fill={url(id("ember"))} style={vars({ dx: e.dx, dy: e.dy }, e.dur, e.delay)} />
        ))}
      </SceneLayer>
    </SceneRoot>
  );
}
