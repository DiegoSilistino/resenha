/**
 * Cadeia do microfone: supressão de ruído com IA (GTCRN) -> portão de sensibilidade.
 *
 * Roda num AudioContext próprio a 48 kHz: a GTCRN só aceita 16 ou 48 kHz, e o contexto
 * da sala segue a placa de som (muitos fones no Windows vêm em 44,1 kHz).
 */
import type { AudioProcessorOptions, Track, TrackProcessor } from "livekit-client";
import { GtcrnWorkletNode } from "@sapphi-red/web-noise-suppressor";
import gtcrnWorkletUrl from "@sapphi-red/web-noise-suppressor/gtcrnWorklet.js?url";
import gtcrnWasmUrl from "@sapphi-red/web-noise-suppressor/gtcrn.wasm?url";
import gateWorkletUrl from "./worklet.ts?worker&url";
import type { GateConfig } from "./engine.ts";
import { useSettings } from "../../state/settings.ts";

export interface MicChainConfig {
  /** Supressão de ruído com IA (tira teclado e barulho até durante a fala). */
  ai: boolean;
  gate: GateConfig;
}

export interface MicLevel {
  /** Volume atual (dBFS), já depois da IA. */
  level: number;
  /** Limiar em uso (dBFS); no automático, muda com o ambiente. */
  threshold: number;
  /** true = o som está passando (você está "transmitindo"). */
  open: boolean;
  /** performance.now() da leitura. */
  at: number;
}

const SAMPLE_RATE = 48_000;

/** Última leitura, de quem estiver medindo (a chamada ou o teste das configurações). */
let latest: MicLevel | null = null;
export const currentMicLevel = (): MicLevel | null => (latest && performance.now() - latest.at < 500 ? latest : null);

/** O modelo (~200 KB) é baixado uma vez e fica em cache (o arquivo tem hash no nome). */
let wasm: Promise<ArrayBuffer> | null = null;
function gtcrnWasm(): Promise<ArrayBuffer> {
  if (!wasm) {
    wasm = fetch(gtcrnWasmUrl).then((r) => {
      if (!r.ok) throw new Error(`modelo de IA indisponível (${r.status})`);
      return r.arrayBuffer();
    });
    wasm.catch(() => {
      wasm = null; // tenta de novo na próxima vez
    });
  }
  return wasm;
}

/**
 * Contexto do microfone parado = nada sai para a chamada. O navegador para no começo (exige um clique)
 * e o aparelho pode parar no meio (fone Bluetooth trocando de modo, tela apagada no celular): religa
 * sozinho quando der e, se o navegador exigir um gesto, no próximo clique.
 */
function keepRunning(ctx: AudioContext) {
  const wake = () => {
    if (ctx.state === "closed") {
      ctx.removeEventListener("statechange", wake);
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("pointerdown", wake, true);
    } else if (ctx.state !== "running") {
      void ctx.resume().catch(() => undefined);
    }
  };
  ctx.addEventListener("statechange", wake);
  document.addEventListener("visibilitychange", wake);
  document.addEventListener("pointerdown", wake, true);
  wake();
}

class MicChain {
  private source: MediaStreamAudioSourceNode | null = null;
  private ai: GtcrnWorkletNode | null = null;
  private aiModule: Promise<void> | null = null;
  private player: HTMLAudioElement | null = null;
  /** false se a IA foi pedida mas não carregou (a cadeia segue sem ela). */
  aiActive = true;

  private constructor(
    private readonly ctx: AudioContext,
    private readonly gate: AudioWorkletNode,
    private readonly sendGain: GainNode,
    private readonly destination: MediaStreamAudioDestinationNode,
    private readonly monitorGain: GainNode,
    private readonly monitorOut: MediaStreamAudioDestinationNode,
    readonly output: MediaStreamTrack,
  ) {}

  static async create(track: MediaStreamTrack, config: MicChainConfig): Promise<MicChain> {
    // Sem saída de som (sinkId "none"): a cadeia não depende do alto-falante. Aberto logo depois do microfone,
    // o fone (Bluetooth, USB) pode estar trocando de modo, e a saída travada parava tudo, até o medidor.
    // O "me ouvir" toca por um <audio> à parte. Navegador sem a opção a ignora (fica como antes).
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive", sinkId: { type: "none" } } as AudioContextOptions);
    try {
      keepRunning(ctx);
      await ctx.audioWorklet.addModule(gateWorkletUrl);

      const gate = new AudioWorkletNode(ctx, "resenha-gate", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        // fone estéreo vira mono antes de tudo (voz não precisa de dois canais)
        channelCount: 1,
        channelCountMode: "explicit",
        channelInterpretation: "speakers",
      });
      gate.port.onmessage = (e: MessageEvent<Omit<MicLevel, "at">>) => {
        latest = { ...e.data, at: performance.now() };
      };
      gate.port.postMessage({ type: "config", ...config.gate });

      const destination = ctx.createMediaStreamDestination();
      destination.channelCount = 1;
      // O som do teste "me ouvir" (ganho 0 fora dele), tocado pelo <audio> de setMonitor.
      const monitorGain = ctx.createGain();
      monitorGain.gain.value = 0;
      const monitorOut = ctx.createMediaStreamDestination();
      // O que vai para a chamada; o teste "me ouvir" na chamada zera (os amigos não ouvem o teste).
      const sendGain = ctx.createGain();
      // Ligado ao destino, mudo: garante que o grafo seja processado em todo navegador, mesmo sem ninguém ouvindo.
      const pull = ctx.createGain();
      pull.gain.value = 0;

      gate.connect(sendGain).connect(destination);
      gate.connect(monitorGain).connect(monitorOut);
      gate.connect(pull).connect(ctx.destination);

      const chain = new MicChain(ctx, gate, sendGain, destination, monitorGain, monitorOut, destination.stream.getAudioTracks()[0]!);
      await chain.setInput(track, config);
      return chain;
    } catch (err) {
      void ctx.close();
      throw err;
    }
  }

  /**
   * Liga ou troca a entrada: microfone novo, captura refeita (outra redução de ruído) ou IA ligada e
   * desligada. O contexto e a saída continuam os mesmos: o que vai para a chamada não é trocado no meio.
   * Antes, cada troca recriava tudo, e o contexto novo podia nascer parado: o microfone ficava mudo.
   */
  async setInput(track: MediaStreamTrack, config: MicChainConfig): Promise<void> {
    const ai = config.ai ? (this.ai ?? (await this.loadAi())) : null;
    const source = this.ctx.createMediaStreamSource(new MediaStream([track]));
    // daqui para baixo sem await: a troca acontece de uma vez
    this.source?.disconnect();
    this.ai?.disconnect();
    if (this.ai && this.ai !== ai) this.ai.destroy(); // libera a memória do modelo dentro do worklet
    this.source = source;
    this.ai = ai;
    if (ai) source.connect(ai).connect(this.gate);
    else source.connect(this.gate);
    this.gate.port.postMessage({ type: "config", ...config.gate });
    this.aiActive = !config.ai || !!ai;
  }

  private async loadAi(): Promise<GtcrnWorkletNode | null> {
    try {
      this.aiModule ??= this.ctx.audioWorklet.addModule(gtcrnWorkletUrl);
      const [binary] = await Promise.all([gtcrnWasm(), this.aiModule]);
      const ai = new GtcrnWorkletNode(this.ctx, { maxChannels: 1, wasmBinary: binary });
      ai.channelCount = 1;
      ai.channelCountMode = "explicit";
      return ai;
    } catch (err) {
      this.aiModule = null; // tenta de novo na próxima troca
      console.warn("[voz] supressão de ruído com IA indisponível", err);
      return null;
    }
  }

  reconfigureGate(gate: GateConfig): void {
    this.gate.port.postMessage({ type: "config", ...gate });
  }

  /** "Me ouvir": toca na saída de áudio escolhida nas configurações (a mesma da chamada). */
  setMonitor(on: boolean): void {
    this.monitorGain.gain.value = on ? 1 : 0;
    if (!on) {
      this.player?.pause();
      this.player = null;
      return;
    }
    if (this.player) return;
    const player = new Audio();
    player.srcObject = this.monitorOut.stream;
    const sink = useSettings.getState().speakerDeviceId;
    if (sink) void player.setSinkId(sink).catch(() => undefined);
    void player.play().catch((err) => console.warn("[voz] não consegui tocar o teste do microfone", err));
    this.player = player;
  }

  setSend(on: boolean): void {
    this.sendGain.gain.value = on ? 1 : 0;
  }

  close(): void {
    this.setMonitor(false);
    for (const n of [this.source, this.ai, this.gate, this.sendGain, this.destination, this.monitorGain, this.monitorOut]) n?.disconnect();
    this.ai?.destroy(); // libera a memória do modelo dentro do worklet
    this.gate.port.close();
    this.output.stop();
    void this.ctx.close();
    latest = null;
  }
}

/** Processador de áudio do LiveKit: o que vai para a chamada é a saída da cadeia. */
export class MicProcessor implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  readonly name = "resenha-mic";
  processedTrack?: MediaStreamTrack;
  private chain: MicChain | null = null;
  private testing = false;

  constructor(
    private readonly config: () => MicChainConfig,
    private readonly onAiUnavailable?: () => void,
  ) {}

  async init({ track }: AudioProcessorOptions): Promise<void> {
    await this.build(track);
  }

  async restart({ track }: AudioProcessorOptions): Promise<void> {
    const chain = this.chain;
    if (!chain) return this.build(track);
    // mesma cadeia: só a entrada muda, e a faixa que vai para a chamada (processedTrack) continua a mesma
    await chain.setInput(track, this.config());
    if (!chain.aiActive) this.onAiUnavailable?.();
  }

  async destroy(): Promise<void> {
    this.teardown();
  }

  /** Sensibilidade, automático ou push-to-talk mudaram: aplica sem recriar nada. */
  reconfigure(): void {
    this.chain?.reconfigureGate(this.config().gate);
  }

  /** Teste "me ouvir" na chamada: você se ouve e nada vai para os amigos. Vale também depois de trocar de microfone. */
  setTesting(on: boolean): void {
    this.testing = on;
    this.chain?.setMonitor(on);
    this.chain?.setSend(!on);
  }

  private async build(track: MediaStreamTrack): Promise<void> {
    this.chain = await MicChain.create(track, this.config());
    this.setTesting(this.testing);
    if (!this.chain.aiActive) this.onAiUnavailable?.();
    this.processedTrack = this.chain.output;
  }

  private teardown(): void {
    this.chain?.close();
    this.chain = null;
    this.processedTrack = undefined;
  }
}

/**
 * Teste do microfone fora da chamada (aba Áudio): a mesma cadeia da chamada. Com `monitor`,
 * a pessoa se ouve exatamente como os amigos vão ouvir. Devolve os controles do teste.
 */
export async function startMicTest(
  constraints: MediaTrackConstraints,
  config: MicChainConfig,
): Promise<{ stop(): void; reconfigure(gate: GateConfig): void; setMonitor(on: boolean): void; aiActive: boolean }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
  try {
    const chain = await MicChain.create(stream.getAudioTracks()[0]!, config);
    return {
      aiActive: chain.aiActive,
      stop() {
        chain.close();
        stream.getTracks().forEach((t) => t.stop());
      },
      reconfigure: (gate) => chain.reconfigureGate(gate),
      setMonitor: (on) => chain.setMonitor(on),
    };
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
}
