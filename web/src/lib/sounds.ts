/**
 * Sons do app, sintetizados com Web Audio (sem arquivos para baixar).
 * Curtos e suaves, no estilo dos avisos do Discord: entrar/sair sobe/desce, mutar é um "tic".
 */
import { useSettings } from "../state/settings.ts";

export type SoundName =
  | "join"
  | "leave"
  | "mute"
  | "unmute"
  | "deafen"
  | "undeafen"
  | "message"
  | "friendJoined"
  | "ring"
  | "ringback"
  | "streamStart"
  | "streamStop"
  | "viewerJoin"
  | "viewerLeave";

export interface Tone {
  /** Início, em segundos a partir do disparo. */
  at: number;
  dur: number;
  /** Frequência inicial (Hz); com `to`, desliza até ela. */
  from: number;
  to?: number;
  type?: OscillatorType;
  /** Volume relativo da nota (1 = normal). */
  gain?: number;
  /** Tempo até o volume máximo, em segundos (padrão 6 ms). Mais longo = começo macio, sem "clique". */
  attack?: number;
}

const D5 = 587.33;
const E5 = 659.25;
const G5 = 783.99;
const B5 = 987.77;

export const SOUNDS: Record<SoundName, Tone[]> = {
  join: [
    { at: 0, dur: 0.12, from: E5 },
    { at: 0.09, dur: 0.2, from: B5 },
  ],
  leave: [
    { at: 0, dur: 0.12, from: B5 },
    { at: 0.09, dur: 0.22, from: E5 },
  ],
  mute: [{ at: 0, dur: 0.1, from: 620, to: 430, type: "triangle", gain: 1.2 }],
  unmute: [{ at: 0, dur: 0.1, from: 430, to: 620, type: "triangle", gain: 1.2 }],
  deafen: [
    { at: 0, dur: 0.08, from: 560, to: 420, type: "triangle", gain: 1.2 },
    { at: 0.08, dur: 0.12, from: 420, to: 300, type: "triangle", gain: 1.2 },
  ],
  undeafen: [
    { at: 0, dur: 0.08, from: 300, to: 420, type: "triangle", gain: 1.2 },
    { at: 0.08, dur: 0.12, from: 420, to: 560, type: "triangle", gain: 1.2 },
  ],
  // alguém entrou na voz (aviso opcional): o "entrar" da chamada, uma oitava acima
  friendJoined: [
    { at: 0, dur: 0.12, from: E5 * 2, gain: 0.7 },
    { at: 0.1, dur: 0.22, from: B5 * 2, gain: 0.7 },
  ],
  // aviso de mensagem: "ti-dum" macio na região média (sol, depois ré), começo suave e sem harmônico agudo,
  // para não irritar quem recebe muitas mensagens
  message: [
    { at: 0, dur: 0.16, from: G5, to: 740, gain: 0.5, attack: 0.012 },
    { at: 0.07, dur: 0.26, from: D5, gain: 0.45, attack: 0.02 },
  ],
  // alguém te ligando: arpejo claro (dó-mi-sol agudos), repetido em loop enquanto toca
  ring: [
    { at: 0, dur: 0.1, from: 1046.5, gain: 0.7 },
    { at: 0.1, dur: 0.1, from: 1318.5, gain: 0.7 },
    { at: 0.2, dur: 0.15, from: 1568, gain: 0.7 },
  ],
  // você ligando, esperando atenderem: o "tuu" grave de telefone (duas notas juntas)
  ringback: [
    { at: 0, dur: 0.35, from: 440, gain: 0.35, attack: 0.03 },
    { at: 0, dur: 0.35, from: 480, gain: 0.3, attack: 0.03 },
  ],
  // alguém começou a transmitir a tela: três notas subindo (sol-si-ré), diferente do "entrar"
  streamStart: [
    { at: 0, dur: 0.1, from: G5, gain: 0.8 },
    { at: 0.08, dur: 0.1, from: B5, gain: 0.8 },
    { at: 0.16, dur: 0.18, from: D5 * 2, gain: 0.8 },
  ],
  // a transmissão terminou: as mesmas notas descendo
  streamStop: [
    { at: 0, dur: 0.1, from: D5 * 2, gain: 0.8 },
    { at: 0.08, dur: 0.1, from: B5, gain: 0.8 },
    { at: 0.16, dur: 0.18, from: G5, gain: 0.8 },
  ],
  // só para quem transmite: alguém abriu (sobe) ou fechou (desce) a sua tela
  viewerJoin: [{ at: 0, dur: 0.14, from: 700, to: 1050, gain: 0.6, attack: 0.01 }],
  viewerLeave: [{ at: 0, dur: 0.14, from: 1050, to: 700, gain: 0.6, attack: 0.01 }],
};

const CALL_SOUNDS = new Set<SoundName>([
  "join",
  "leave",
  "mute",
  "unmute",
  "deafen",
  "undeafen",
  "ringback",
  "streamStart",
  "streamStop",
  "viewerJoin",
  "viewerLeave",
]);
/** Intervalo mínimo entre repetições do mesmo som (evita metralhadora de "plim"). */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = { message: 1_500, friendJoined: 3_000 };
const DEFAULT_GAP_MS = 120;

let ctx: AudioContext | null = null;
let appliedSink: string | null = null;
const lastPlayed = new Map<SoundName, number>();

function context(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  ctx ??= new AudioContext({ latencyHint: "interactive" });
  applySink();
  return ctx;
}

/** Os sons saem no mesmo fone/caixa escolhido para a chamada. */
function applySink() {
  const id = useSettings.getState().speakerDeviceId ?? "";
  if (!ctx || appliedSink === id) return;
  const withSink = ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
  if (!withSink.setSinkId) return;
  appliedSink = id;
  void withSink.setSinkId(id).catch(() => {
    appliedSink = null;
  });
}

export function soundDuration(name: SoundName): number {
  return Math.max(...SOUNDS[name].map((t) => t.at + t.dur));
}

/** Toca o som se a preferência permitir. Nunca lança erro: som é enfeite. */
export function playSound(name: SoundName): void {
  const s = useSettings.getState();
  if (CALL_SOUNDS.has(name) ? !s.callSounds : !s.notifySound) return;
  if (s.soundVolume <= 0) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? -Infinity) < (MIN_GAP_MS[name] ?? DEFAULT_GAP_MS)) return;
  lastPlayed.set(name, now);

  try {
    const ac = context();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume().catch(() => undefined);
    const master = ac.createGain();
    // curva de volume perceptual: 50% no controle soa como metade
    master.gain.value = 0.35 * s.soundVolume ** 2;
    master.connect(ac.destination);
    const t0 = ac.currentTime + 0.01;
    for (const tone of SOUNDS[name]) {
      const osc = ac.createOscillator();
      const env = ac.createGain();
      osc.type = tone.type ?? "sine";
      osc.frequency.setValueAtTime(tone.from, t0 + tone.at);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, t0 + tone.at + tone.dur);
      const peak = tone.gain ?? 1;
      env.gain.setValueAtTime(0.0001, t0 + tone.at);
      env.gain.linearRampToValueAtTime(peak, t0 + tone.at + (tone.attack ?? 0.006));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.at + tone.dur);
      osc.connect(env).connect(master);
      osc.start(t0 + tone.at);
      osc.stop(t0 + tone.at + tone.dur + 0.02);
    }
    setTimeout(() => master.disconnect(), (soundDuration(name) + 0.1) * 1000);
  } catch {
    // navegador sem Web Audio ou contexto bloqueado: segue sem som
  }
}

/** Toque de chamada: o som duas vezes seguidas, repetido a cada `everyMs`, até chamar a função devolvida. */
export function loopSound(name: SoundName, everyMs: number): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const burst = () => {
    playSound(name);
    timers.push(setTimeout(() => playSound(name), 450));
  };
  burst();
  const loop = setInterval(burst, everyMs);
  return () => {
    clearInterval(loop);
    timers.forEach(clearTimeout);
  };
}

useSettings.subscribe((s, prev) => {
  if (s.speakerDeviceId !== prev.speakerDeviceId) applySink();
});
