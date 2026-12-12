import { Blur, Defs, SCENE_BOX, SceneLayer, SceneRoot, Warp, hash, round, timing, url, useAuraIds } from "../aura/kit.tsx";

// Cartão Aurora boreal (conjunto com a aura Aurora boreal): céu de noite com estrelas, duas cortinas de
// aurora feitas de raios finos que ondulam e passeiam de um lado para o outro, montanhas com neve no pé
// e, de vez em quando, uma estrela cadente.

const CURTAIN_A = "M-60 150C0 118 60 178 120 150C180 122 236 172 360 138";
const CURTAIN_B = "M-60 205C10 186 70 222 140 200C210 178 260 214 360 192";
const FAR_RIDGE = "M-10 410L-10 318L30 296L62 312L96 280L130 306L168 274L206 304L240 284L274 300L310 282L310 410Z";
const NEAR_RIDGE = "M-10 410L-10 346L36 322L70 340L112 308L150 338L188 318L226 344L262 324L310 348L310 410Z";
const CAPS = ["M96 280L86 291L91 290L96 295L101 289L106 291Z", "M168 274L158 286L164 285L168 290L173 284L178 286Z", "M240 284L232 293L237 292L240 296L244 291L248 293Z", "M112 308L104 317L109 316L112 320L116 315L120 317Z"];
const STARS = Array.from({ length: 28 }, (_, i) => ({
  x: round(hash(i, 1) * 300),
  y: round(hash(i, 2) * 250),
  r: round(0.5 + hash(i, 3) * 1.1),
  dur: 1.6 + hash(i, 4) * 2.4,
  delay: hash(i, 5) * 3,
}));

export default function CardAurora() {
  const id = useAuraIds("cab");
  return (
    <SceneRoot name="aurora-boreal">
      <Defs>
        <Warp id={id("waveA")} freq="0.011 0.045" scale={26} seed={11} box={SCENE_BOX} />
        <Warp id={id("waveB")} freq="0.016 0.04" scale={20} seed={37} box={SCENE_BOX} />
        <Blur id={id("soft")} s={0.9} box={SCENE_BOX} />
        <Blur id={id("glow")} s={14} box={SCENE_BOX} />
        {/* céu escuro só abaixo da capa (que ocupa o alto do cartão): a capa do perfil não escurece */}
        <linearGradient id={id("sky")} x1={0} y1={0} x2={0} y2={400} gradientUnits="userSpaceOnUse">
          <stop offset="0.24" stopColor="#060a1f" stopOpacity="0" />
          <stop offset="0.34" stopColor="#060a1f" stopOpacity="0.55" />
          <stop offset="0.75" stopColor="#060a1f" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("curtainA")} x1={0} y1={95} x2={0} y2={205} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8b5cf6" stopOpacity="0" />
          <stop offset="0.35" stopColor="#8b5cf6" stopOpacity="0.45" />
          <stop offset="0.72" stopColor="#4ade80" stopOpacity="0.95" />
          <stop offset="0.88" stopColor="#ecfdf5" />
          <stop offset="1" stopColor="#4ade80" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("curtainB")} x1={0} y1={165} x2={0} y2={245} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f472b6" stopOpacity="0" />
          <stop offset="0.4" stopColor="#f472b6" stopOpacity="0.4" />
          <stop offset="0.8" stopColor="#2dd4bf" stopOpacity="0.9" />
          <stop offset="1" stopColor="#2dd4bf" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("shoot")} x1={0} y1={0} x2={1} y2={0}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
      </Defs>
      <SceneLayer>
        <rect x={-10} y={-10} width={320} height={420} fill={url(id("sky"))} />
        {STARS.map((s, i) => (
          <circle key={i} className="au-tw" cx={s.x} cy={s.y} r={s.r} fill="#eef2ff" style={timing(s.dur, s.delay)} />
        ))}
      </SceneLayer>
      <SceneLayer className="au-breathe" style={{ animationDuration: "4s" }}>
        <path d={CURTAIN_A} fill="none" stroke="#22c55e" strokeOpacity={0.35} strokeWidth={60} filter={url(id("glow"))} />
      </SceneLayer>
      <SceneLayer className="cfx-sway-x" style={{ animation: "cfx-sway-x 9s ease-in-out infinite alternate, au-breathe 3.6s ease-in-out -1.8s infinite" }}>
        <g filter={url(id("waveB"))} opacity={0.75}>
          <path d={CURTAIN_B} fill="none" stroke={url(id("curtainB"))} strokeWidth={80} strokeDasharray="1.2 2.2" filter={url(id("soft"))} />
        </g>
      </SceneLayer>
      <SceneLayer className="cfx-sway-x" style={{ animation: "cfx-sway-x 11s ease-in-out -5s infinite alternate-reverse, au-breathe 3s ease-in-out infinite" }}>
        <g filter={url(id("waveA"))}>
          <path d={CURTAIN_A} fill="none" stroke={url(id("curtainA"))} strokeWidth={110} strokeDasharray="1.6 1.8" filter={url(id("soft"))} />
        </g>
      </SceneLayer>
      <SceneLayer>
        <g className="cfx-shoot">
          <line x1={30} y1={40} x2={78} y2={62} stroke={url(id("shoot"))} strokeWidth={1.6} strokeLinecap="round" />
        </g>
      </SceneLayer>
      <SceneLayer>
        <path d={FAR_RIDGE} fill="#1e2a44" />
        {CAPS.map((d, i) => (
          <path key={i} d={d} fill="#e2e8f0" fillOpacity={0.85} />
        ))}
        <path d={NEAR_RIDGE} fill="#0b1220" />
      </SceneLayer>
    </SceneRoot>
  );
}
