/**
 * Motor da chamada de voz (LiveKit), carregado sob demanda pela fachada (controller.ts).
 * Fica fora do React: a conexão sobrevive à troca de páginas, igual ao Discord.
 */
import {
  ConnectionError,
  ConnectionErrorReason,
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  type LocalAudioTrack,
  type LocalTrackPublication,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from "livekit-client";
import { CAPTIONS_TOPIC, type VoiceMember } from "@resenha/shared";
import { api, ApiError } from "../lib/api.ts";
import { desktop } from "../lib/desktop.ts";
import { realtime } from "../lib/realtime.ts";
import { reportError } from "../lib/errors.ts";
import { playSound } from "../lib/sounds.ts";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { SpeechCaptioner, type CaptionChunk } from "./speech.ts";
import { screenQuality, screenShareErrorAdvice, screenShareOptions, type ScreenQualityId } from "./screenQuality.ts";
import { useUi } from "../state/ui.ts";
import { useApp } from "../state/app.ts";
import { openPath } from "../lib/notify.ts";
import { micChainConfig, micOptions, withMic } from "./controller.ts";
import { currentMicLevel, MicProcessor } from "./gate/processor.ts";
import { MicSilenceWatch } from "./micSilence.ts";
import { useVoice } from "./state.ts";
import { participantVolumes } from "./volumes.ts";
import { callStats, linkSnapshot, parsePing, parseWatching, type LinkTotals, type StatLike } from "./quality.ts";
import { CallEncryption, e2eeSupported } from "./e2ee.ts";

const setV = useVoice.setState;
const bump = () => setV((s) => ({ version: s.version + 1 }));

let room: Room | null = null;
let joinSeq = 0;
/** Cadeia do microfone (IA + sensibilidade) da chamada atual. */
let gate: MicProcessor | null = null;
/** Criptografia de ponta a ponta da chamada atual (troca de chaves e legendas). */
let e2ee: CallEncryption | null = null;
/** Até quando ignorar entradas/saídas dos outros (a reconexão da sala gera eventos em rajada). */
let quietUntil = 0;
/** Salas que chegaram a conectar (antes disso, falhas são tratadas pelo joinVoice). */
const established = new WeakSet<Room>();

export const currentRoom = () => room;

/** Participantes da sala atual (você primeiro). Use junto com `useVoice(s => s.version)`. */
export function roomParticipants(): Participant[] {
  if (!room) return [];
  return [room.localParticipant, ...room.remoteParticipants.values()];
}

// ---------------------------------------------------------------- entrar/sair

export async function joinVoice(channelId: string): Promise<void> {
  const st = useVoice.getState();
  if (st.channelId === channelId && st.status !== "idle") return;
  if (room) await leaveVoice({ sound: false });
  // toda chamada é criptografada de ponta a ponta: sem suporte, não entra (nada de cair para uma chamada aberta)
  if (!e2eeSupported()) {
    toast.error("Este navegador não faz chamadas criptografadas de ponta a ponta. Use o Chrome, o Edge, o Safari ou o app do Resenha.");
    return;
  }

  const seq = ++joinSeq;
  quietUntil = 0;
  setV({ status: "connecting", channelId, screenSharing: false, cameraOn: false, speaking: {}, captions: {} });
  let r: Room | null = null;
  let url = "";
  const encryption = new CallEncryption();
  try {
    const credentials = await api.voiceToken(channelId);
    url = credentials.url;
    const { token } = credentials;
    await encryption.prepare();
    if (seq !== joinSeq) return encryption.stop();

    const s = useSettings.getState();
    r = new Room({
      e2ee: { keyProvider: encryption.keyProvider, worker: encryption.worker },
      // "screen": usa a escala real da tela (125%/150% no Windows) para pedir a camada
      // de vídeo certa; sem isso, quem assiste recebe uma resolução abaixo da que vê.
      adaptiveStream: { pixelDensity: "screen" },
      dynacast: true,
      // Mixagem via Web Audio: permite volume individual acima de 100%.
      webAudioMix: { audioContext: callMixer() },
      audioCaptureDefaults: micOptions(),
      audioOutput: s.speakerDeviceId ? { deviceId: s.speakerDeviceId } : undefined,
      publishDefaults: {
        dtx: true,
        red: true,
      },
    });
    room = r;
    wire(r);
    await r.setE2EEEnabled(true);
    await r.connect(url, token);
    if (seq !== joinSeq) {
      await r.disconnect();
      encryption.stop();
      return;
    }
    // chave e troca de chaves prontas antes de publicar o microfone: nada sai sem cifra
    e2ee = encryption;
    await encryption.start(r);

    established.add(r);
    setV({ status: "connected", audioBlocked: !r.canPlaybackAudio });
    applyForced(credentials); // o token já veio sem microfone: entra mudo, sem tentar abrir
    startPing(r);
    playSound("join");
    realtime.send({ type: "voice.join", channelId });
    applyVolumes();
    await applyMic();
    watchMicSilence();
    syncFlags();
    bump();
  } catch (err) {
    if (seq !== joinSeq) return encryption.stop();
    if (r) await r.disconnect().catch(() => undefined);
    encryption.stop();
    if (e2ee === encryption) e2ee = null;
    if (room === r) room = null;
    resetCallState();
    console.error("[voz] falha ao conectar em", url || "(sem URL)", err);
    const message = joinErrorMessage(err, url);
    toast.error(message);
    reportError("voz", message, err, { url, ...(err instanceof ConnectionError ? { motivo: String(err.reason) } : {}) });
  }
}

/**
 * O servidor já confirmou que o LiveKit está no ar antes de liberar o token; então,
 * se falhou aqui, o problema está entre ESTE navegador e o LiveKit.
 */
export function joinErrorMessage(err: unknown, url: string): string {
  if (err instanceof ApiError) return err.message; // ex.: "O servidor de voz não está rodando…"
  if (err instanceof ConnectionError) {
    if (err.reason === ConnectionErrorReason.NotAllowed) {
      return "O servidor de voz recusou a entrada (credenciais do LiveKit diferentes das do app).";
    }
    if (err.reason === ConnectionErrorReason.Cancelled) return "Conexão de voz cancelada.";
    if (/pc connection/i.test(err.message) || err.reason === ConnectionErrorReason.Timeout) {
      return import.meta.env.DEV
        ? "Conectou ao servidor de voz, mas o áudio não passou. Se o Windows perguntou sobre o Firewall, permita o livekit-server e tente de novo."
        : "Conectou ao servidor de voz, mas o áudio não passou: libere as portas 7881/TCP e 7882/UDP no servidor (e confira o firewall da sua rede).";
    }
    return `Seu navegador não alcançou o servidor de voz em ${url}. ${
      import.meta.env.DEV
        ? "Ele está rodando? Veja as linhas [voz] no terminal do npm run dev."
        : "Confira LIVEKIT_PUBLIC_URL e o encaminhamento de /rtc no Caddy."
    }`;
  }
  return "Não foi possível conectar à voz. Tente de novo; se continuar, recarregue a página.";
}

/** `sound: false` ao trocar de canal (só toca o som de entrar no novo). */
export async function leaveVoice({ sound = true }: { sound?: boolean } = {}): Promise<void> {
  joinSeq++;
  const r = room;
  const encryption = e2ee;
  room = null;
  gate = null;
  e2ee = null;
  if (r && sound) playSound("leave");
  captioner.setActive(false, useSettings.getState().captionsLang);
  if (r) await r.disconnect().catch(() => undefined);
  encryption?.stop();
  clearAudioSink();
  resetCallState();
  realtime.send({ type: "voice.leave" });
}

function resetCallState() {
  forced = {};
  useUi.getState().setShareDialogOpen(false);
  stopPing();
  if (micSilenceTimer) clearInterval(micSilenceTimer);
  micSilenceTimer = null;
  mixerPauseReported = false;
  void mixer?.suspend().catch(() => undefined); // fora da chamada o mixer não gasta bateria
  setV((s) => ({
    status: "idle",
    channelId: null,
    micTest: false,
    screenSharing: false,
    cameraOn: false,
    pttActive: false,
    audioBlocked: false,
    micSilent: false,
    speaking: {},
    captions: {},
    pings: {},
    watching: {},
    peerWatching: {},
    focused: null,
    e2ee: null,
    version: s.version + 1,
  }));
}

// ---------------------------------------------------------------- ping (ms) de cada um

/**
 * O LiveKit só dá as barrinhas da conexão de cada um. O ping em ms cada app mede o seu (no caminho
 * real da voz) e conta para a sala pelo canal de dados, a cada 5 s e quando alguém entra.
 */
const PING_TOPIC = "ping";
const PING_EVERY_MS = 5_000;
let pingTimer: ReturnType<typeof setInterval> | null = null;

async function measurePing(r: Room): Promise<number | null> {
  let rtt: number | undefined;
  const mic = r.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
  const report = await mic?.getRTCStatsReport().catch(() => undefined);
  report?.forEach((s: { type: string; nominated?: boolean; currentRoundTripTime?: number }) => {
    if (s.type === "candidate-pair" && s.nominated && typeof s.currentRoundTripTime === "number") rtt = s.currentRoundTripTime * 1000;
  });
  // sem microfone publicado (ex.: sem permissão): o ping da conexão de sinalização com o mesmo servidor
  rtt ??= r.engine.client.rtt || undefined;
  return rtt === undefined ? null : Math.max(1, Math.round(rtt)); // na mesma rede pode medir 0: mostra 1 ms
}

async function sharePing(r: Room): Promise<void> {
  const ms = await measurePing(r);
  if (room !== r || ms === null) return;
  setV((s) => ({ pings: { ...s.pings, [r.localParticipant.identity]: ms } }));
  const data = new TextEncoder().encode(JSON.stringify({ ms }));
  void r.localParticipant.publishData(data, { reliable: false, topic: PING_TOPIC }).catch(() => undefined);
}

function receivePing(identity: string, payload: Uint8Array): void {
  const ms = parsePing(payload);
  if (ms !== null) setV((s) => ({ pings: { ...s.pings, [identity]: ms } }));
}

// ---------------------------------------------------------------- quem assiste cada tela (como no Discord)

/** Cada app conta para a sala quais telas está assistindo: quando muda e quando alguém entra. */
const WATCH_TOPIC = "watching";

function shareWatching(r: Room): void {
  const ids = Object.keys(useVoice.getState().watching);
  setV((s) => ({ peerWatching: { ...s.peerWatching, [r.localParticipant.identity]: ids } }));
  const data = new TextEncoder().encode(JSON.stringify({ ids }));
  void r.localParticipant.publishData(data, { reliable: true, topic: WATCH_TOPIC }).catch(() => undefined);
}

/** Quem transmite ouve quando alguém abre ou fecha a sua tela. */
function receiveWatching(r: Room, identity: string, payload: Uint8Array): void {
  const ids = parseWatching(payload);
  if (!ids) return;
  const me = r.localParticipant.identity;
  const was = !!useVoice.getState().peerWatching[identity]?.includes(me);
  if (was !== ids.includes(me) && r.localParticipant.isScreenShareEnabled) playSound(was ? "viewerLeave" : "viewerJoin");
  setV((s) => ({ peerWatching: { ...s.peerWatching, [identity]: ids } }));
}

useVoice.subscribe((s, prev) => {
  if (room && s.watching !== prev.watching) shareWatching(room);
});

function startPing(r: Room): void {
  stopPing();
  void sharePing(r);
  pingTimer = setInterval(() => {
    void sharePing(r);
    void watchSignal(r);
  }, PING_EVERY_MS);
}

function stopPing(): void {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  lastTotals = null;
  badSince = 0;
  badReported = false;
}

// ---------------------------------------------------------------- sinal ruim: os números vão para o admin

/**
 * Sinal ruim (nota do LiveKit) por 15 s seguidos vira um relatório em Admin → Erros com os números da
 * conexão naquela hora: caminho, perda e variação de atraso nos dois sentidos. Um por episódio.
 */
const BAD_SIGNAL_REPORT_MS = 15_000;
let lastTotals: LinkTotals | null = null;
let badSince = 0;
let badReported = false;

async function roomStats(r: Room): Promise<StatLike[]> {
  // o microfone traz o lado de envio; o som de outra pessoa, o de recebimento
  const remote = [...r.remoteParticipants.values()]
    .map((p) => p.getTrackPublication(Track.Source.Microphone)?.track)
    .find(Boolean);
  const [sending = [], receiving = []] = await Promise.all(
    [r.localParticipant.getTrackPublication(Track.Source.Microphone)?.track, remote].map(async (track) => {
      const report = await track?.getRTCStatsReport().catch(() => undefined);
      return report ? ([...report.values()] as StatLike[]) : [];
    }),
  );
  return callStats(sending, receiving);
}

async function watchSignal(r: Room): Promise<void> {
  const snap = linkSnapshot(await roomStats(r), lastTotals, PING_EVERY_MS / 1000);
  if (room !== r) return;
  lastTotals = snap.totals;
  const quality = r.localParticipant.connectionQuality;
  if (quality !== ConnectionQuality.Poor && quality !== ConnectionQuality.Lost) {
    badSince = 0;
    badReported = false;
    return;
  }
  badSince ||= Date.now();
  if (badReported || Date.now() - badSince < BAD_SIGNAL_REPORT_MS) return;
  badReported = true;
  reportError("voz", "Sinal ruim na chamada (medido automaticamente)", undefined, {
    qualidade: quality,
    caminho: snap.path,
    pingMs: snap.rttMs ?? -1,
    perdaEnvioPct: snap.upLossPct,
    jitterEnvioMs: snap.upJitterMs,
    perdaRecebePct: snap.downLossPct,
    jitterRecebeMs: snap.downJitterMs,
    envioKbps: snap.upKbps,
    pessoas: r.remoteParticipants.size + 1,
    transmitindoTela: r.localParticipant.isScreenShareEnabled,
    // no celular, tela apagada ou outro app na frente costuma parar o microfone sem cair a rede
    paginaVisivel: document.visibilityState === "visible",
    app: desktop ? "desktop" : "navegador",
  });
}

// ---------------------------------------------------------------- microfone sem som (aviso como no Discord)

const micSilence = new MicSilenceWatch();
let micSilenceTimer: ReturnType<typeof setInterval> | null = null;

function watchMicSilence(): void {
  micSilence.arm();
  if (micSilenceTimer) clearInterval(micSilenceTimer);
  micSilenceTimer = setInterval(() => {
    const silent = micSilence.step(currentMicLevel()?.level ?? null, micShouldBeLive(), Date.now());
    if (silent === useVoice.getState().micSilent) return;
    setV({ micSilent: silent });
    if (!silent) return;
    toast.error("Não está saindo som do seu microfone. Confira se ele não está mudo e se é o certo em Configurações → Áudio.");
    reportError("voz", "Microfone sem som (só silêncio) depois de entrar ou trocar de microfone", undefined, {
      app: desktop ? "desktop" : "navegador",
    });
  }, 1000);
}

// ---------------------------------------------------------------- eventos da sala

function wire(r: Room) {
  r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    if (track.kind === Track.Kind.Audio) attachAudio(track);
    applyVolumes();
    bump();
  })
    .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      for (const el of track.detach()) el.remove();
      bump();
    })
    .on(RoomEvent.ParticipantConnected, () => {
      if (room === r && performance.now() > quietUntil) playSound("join");
      void sharePing(r); // quem chegou vê o seu ping na hora, sem esperar a próxima medição
      shareWatching(r); // e quem está assistindo cada tela
      bump();
    })
    .on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
      // Ao sairmos, o LiveKit "desconecta" cada participante: room já é null aqui e nada toca.
      if (room === r && performance.now() > quietUntil) playSound("leave");
      setV((s) => {
        const captions = { ...s.captions };
        delete captions[p.identity];
        const pings = { ...s.pings };
        delete pings[p.identity];
        const peerWatching = { ...s.peerWatching };
        delete peerWatching[p.identity];
        return { captions, pings, peerWatching, version: s.version + 1 };
      });
    })
    .on(RoomEvent.ConnectionQualityChanged, bump)
    .on(RoomEvent.TrackMuted, bump)
    .on(RoomEvent.TrackUnmuted, bump)
    .on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => {
      // só telas novas: as que já estavam no ar ao entrar não disparam este evento
      if (pub.source === Track.Source.ScreenShare && room === r && performance.now() > quietUntil) playSound("streamStart");
      bump();
    })
    .on(RoomEvent.TrackUnpublished, (pub: RemoteTrackPublication, p: RemoteParticipant) => {
      // Quem saiu da call já não está na lista: aí toca só o som de saída.
      if (pub.source === Track.Source.ScreenShare && room === r && r.remoteParticipants.has(p.identity) && performance.now() > quietUntil) {
        playSound("streamStop");
      }
      // Parou de transmitir: se voltar, a turma clica em Assistir de novo (como no Discord).
      if (pub.source === Track.Source.ScreenShare && useVoice.getState().watching[p.identity]) {
        setV((s) => {
          const watching = { ...s.watching };
          delete watching[p.identity];
          return { watching };
        });
      }
      bump();
    })
    .on(RoomEvent.ParticipantNameChanged, bump)
    .on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => {
      onLocalTracksChanged(r);
      if (pub.source === Track.Source.ScreenShare && performance.now() > quietUntil) playSound("streamStart");
      if (pub.source === Track.Source.Microphone && pub.track) void attachGate(pub.track as LocalAudioTrack);
    })
    .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
      onLocalTracksChanged(r);
      // ao sair da call room já é null: só o som de saída
      if (pub.source === Track.Source.ScreenShare && room === r && performance.now() > quietUntil) playSound("streamStop");
    })
    .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      setV({ speaking: Object.fromEntries(speakers.map((p) => [p.identity, true as const])) });
    })
    .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
      if (topic === PING_TOPIC && participant) return receivePing(participant.identity, payload);
      if (topic === WATCH_TOPIC && participant) return receiveWatching(r, participant.identity, payload);
      if (topic !== CAPTIONS_TOPIC || !participant) return;
      // legendas também vão cifradas: sem a chave de quem falou (ainda), a linha é descartada
      void e2ee?.openCaption(participant.identity, payload).then((plain) => {
        if (!plain) return;
        try {
          const chunk = JSON.parse(new TextDecoder().decode(plain)) as CaptionChunk;
          if (typeof chunk.text === "string") setCaption(participant.identity, chunk);
        } catch {
          // pacote malformado: ignora
        }
      });
    })
    .on(RoomEvent.AudioPlaybackStatusChanged, () => setV({ audioBlocked: !r.canPlaybackAudio }))
    .on(RoomEvent.Reconnecting, () => {
      quietUntil = Infinity;
      setV({ status: "reconnecting" });
    })
    .on(RoomEvent.Reconnected, () => {
      quietUntil = performance.now() + 2_000;
      setV({ status: "connected" });
    })
    .on(RoomEvent.MediaDevicesError, (err: Error) => {
      // Falhas da captura de tela têm aviso próprio (em startScreenShare); este é de microfone/câmera.
      if (capturingScreen) return;
      toast.error(deviceErrorMessage(err));
      reportError("microfone", deviceErrorMessage(err), err);
    })
    .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      // saída iniciada por nós, ou falha ao conectar (o joinVoice avisa com a mensagem certa)
      if (room !== r || !established.has(r)) return;
      room = null;
      gate = null;
      playSound("leave");
      captioner.setActive(false, useSettings.getState().captionsLang);
      clearAudioSink();
      resetCallState();
      realtime.send({ type: "voice.leave" });
      // O próprio LiveKit desconecta ao fechar ou recarregar a página: não é queda.
      if (reason === DisconnectReason.CLIENT_INITIATED) return;
      toast.error(disconnectMessage(reason));
      if (isUnexpectedDisconnect(reason)) {
        reportError("voz", disconnectMessage(reason), undefined, { motivo: DisconnectReason[reason ?? 0] ?? String(reason) });
      }
    });
}

function onLocalTracksChanged(r: Room) {
  const lp = r.localParticipant;
  setV({ screenSharing: lp.isScreenShareEnabled, cameraOn: lp.isCameraEnabled });
  syncFlags();
  bump();
}

/** Saídas com motivo conhecido (outra aba, removido, sala encerrada) não são erro para o painel. */
function isUnexpectedDisconnect(reason?: DisconnectReason): boolean {
  return (
    reason !== DisconnectReason.DUPLICATE_IDENTITY &&
    reason !== DisconnectReason.PARTICIPANT_REMOVED &&
    reason !== DisconnectReason.ROOM_DELETED
  );
}

function disconnectMessage(reason?: DisconnectReason): string {
  switch (reason) {
    case DisconnectReason.DUPLICATE_IDENTITY:
      return "Você entrou na voz por outra aba ou aparelho, então esta saiu.";
    case DisconnectReason.PARTICIPANT_REMOVED:
      return "Você foi removido da chamada.";
    case DisconnectReason.ROOM_DELETED:
      return "O canal de voz foi encerrado.";
    default:
      return "A conexão de voz caiu. Entre de novo no canal.";
  }
}

// ---------------------------------------------------------------- áudio

let sinkEl: HTMLDivElement | null = null;
function sink(): HTMLDivElement {
  if (!sinkEl) {
    sinkEl = document.createElement("div");
    sinkEl.id = "audio-sink";
    sinkEl.hidden = true;
    document.body.appendChild(sinkEl);
  }
  return sinkEl;
}

function attachAudio(track: RemoteTrack) {
  sink().appendChild(track.attach());
}

function clearAudioSink() {
  if (sinkEl) sinkEl.replaceChildren();
}

export function applyVolumes() {
  const r = room;
  if (!r) return;
  const { deafened, micTest, streamMuted, watching } = useVoice.getState();
  const { userVolumes, streamVolumes } = useSettings.getState();
  for (const p of r.remoteParticipants.values()) {
    const v = participantVolumes({
      deafened: deafened || micTest,
      voice: userVolumes[p.identity],
      stream: streamVolumes[p.identity],
      // Tela que você não abriu fica muda. O vídeo dela nem chega: sem <video> ligado, o adaptiveStream pausa a faixa.
      streamMuted: !!streamMuted[p.identity] || !watching[p.identity],
    });
    p.setVolume(v.voice, Track.Source.Microphone);
    p.setVolume(v.stream, Track.Source.ScreenShareAudio);
  }
}

/** Alguns navegadores bloqueiam áudio até um clique: chamado pelo botão "Ativar som". */
export async function unlockAudio(): Promise<void> {
  // iPhone: depois de uma interrupção o mixer fica "interrupted", que o startAudio do LiveKit não religa
  await mixer?.resume().catch(() => undefined);
  await room?.startAudio();
  setV({ audioBlocked: room ? !room.canPlaybackAudio : false });
}

/**
 * Mixer do som dos outros. É nosso, e não do LiveKit, porque o celular o pausa no meio da chamada
 * (tela apagada, outro app tocando, notificação, ligação) e o LiveKit não religa: a chamada seguia
 * conectada e muda. Um só para a página toda; fora da chamada fica suspenso.
 */
let mixer: AudioContext | null = null;
let mixerPauseReported = false;

function callMixer(): AudioContext {
  if (!mixer) {
    mixer = new AudioContext({ latencyHint: "interactive" });
    mixer.addEventListener("statechange", () => void wakeMixer());
    document.addEventListener("visibilitychange", () => void wakeMixer());
  }
  return mixer;
}

/** Religa o mixer parado no meio da chamada; se o navegador exigir um toque, aparece o "Ativar som". */
async function wakeMixer(): Promise<void> {
  const ctx = mixer;
  // antes de conectar, o suspenso é o nosso (da chamada anterior) e o LiveKit religa ao entrar
  if (!room || !established.has(room) || !ctx || ctx.state === "running" || ctx.state === "closed") return;
  if (!mixerPauseReported) {
    mixerPauseReported = true;
    reportError("voz", "O aparelho pausou o som da chamada", undefined, {
      estado: ctx.state,
      paginaVisivel: document.visibilityState === "visible",
      app: desktop ? "desktop" : "navegador",
    });
  }
  await unlockAudio().catch(() => undefined);
  // pelo mixer, não pelo LiveKit: ele dá o som por liberado mesmo com o mixer ainda "interrupted"
  if (room) setV({ audioBlocked: (ctx.state as AudioContextState) !== "running" });
}

// ---------------------------------------------------------------- microfone

let warnedAi = false;
function aiUnavailable() {
  if (warnedAi) return;
  warnedAi = true;
  reportError("ruido", "A redução de ruído com IA não carregou");
  toast.error(
    "A redução de ruído com IA não funcionou neste navegador. Em Configurações → Áudio, escolha a do navegador.",
  );
}

async function attachGate(track: LocalAudioTrack) {
  if (track.getProcessor()) return;
  const g = new MicProcessor(micChainConfig, aiUnavailable);
  try {
    await track.setProcessor(g);
    gate = g;
    g.setTesting(useVoice.getState().micTest); // o teste pode ter começado com o microfone ainda fechado
  } catch (err) {
    // sem a cadeia a chamada funciona igual, só sem IA e sem cortar o ruído entre as falas
    console.warn("[voz] não foi possível ligar a redução de ruído e a sensibilidade", err);
    reportError("ruido", "Não foi possível ligar a redução de ruído e a sensibilidade", err);
    if (useSettings.getState().noiseMode === "ai") aiUnavailable();
  }
}

/** Microfone deve estar aberto agora? */
function micShouldBeLive(): boolean {
  const v = useVoice.getState();
  const s = useSettings.getState();
  // no teste o microfone abre mesmo mutado (nada vai para a chamada); travado pela moderação, não
  if (v.micTest) return !forced.serverMuted && !forced.serverDeafened;
  return !v.muted && !v.deafened && (!s.pttEnabled || v.pttActive);
}

// As operações de microfone são assíncronas; enfileirar garante que o estado final
// seja sempre o mais recente, mesmo apertando o push-to-talk muito rápido.
let micChain: Promise<void> = Promise.resolve();
function applyMic(): Promise<void> {
  micChain = micChain.then(doApplyMic, doApplyMic);
  return micChain;
}

async function doApplyMic() {
  const r = room;
  if (!r || r.state !== ConnectionState.Connected) return;
  try {
    await r.localParticipant.setMicrophoneEnabled(micShouldBeLive(), micOptions());
  } catch (err) {
    setV({ muted: true });
    syncFlags();
    toast.error(deviceErrorMessage(err));
    reportError("microfone", deviceErrorMessage(err), err);
  }
  updateCaptioner();
  bump();
}

function deviceErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError") {
    return "O navegador bloqueou o microfone/câmera. Libere no cadeado ao lado do endereço do site.";
  }
  if (name === "NotFoundError") return "Nenhum microfone ou câmera encontrado.";
  if (name === "NotReadableError") return "O dispositivo está sendo usado por outro programa.";
  return "Não foi possível acessar o dispositivo de áudio/vídeo.";
}

/**
 * Teste "me ouvir" na chamada: você ouve o seu microfone (com a redução de ruído) e a chamada fica muda
 * nos dois sentidos. Ligando, corta o envio antes de abrir o microfone; desligando, só volta a enviar
 * depois que o microfone voltou ao que era (mutado continua mutado).
 */
export function setMicTest(on: boolean) {
  if (useVoice.getState().micTest === on) return;
  setV({ micTest: on });
  if (on) gate?.setTesting(true);
  applyVolumes();
  syncFlags();
  void applyMic().then(() => {
    if (!useVoice.getState().micTest) gate?.setTesting(false);
  });
}

/** Mute/ensurdecer mudaram na fachada: aplica na sala. */
export function afterLocalAudioChange() {
  applyVolumes();
  void applyMic();
  syncFlags();
}

// ---------------------------------------------------------------- push-to-talk

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

const MODIFIERS = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight"]);

function setPtt(active: boolean) {
  if (useVoice.getState().pttActive === active) return;
  setV({ pttActive: active });
  void applyMic();
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    const s = useSettings.getState();
    if (!s.pttEnabled || e.code !== s.pttKey || e.repeat || !room) return;
    if (isTyping(e.target) && !MODIFIERS.has(e.code)) return;
    if (!MODIFIERS.has(e.code)) e.preventDefault();
    setPtt(true);
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === useSettings.getState().pttKey) setPtt(false);
  });
  // Trocar de janela com a tecla apertada não pode deixar o microfone preso aberto.
  window.addEventListener("blur", () => setPtt(false));
}

// App de desktop: com outra janela em foco (o jogo), quem vê a tecla é o atalho global do app.
if (desktop) {
  const bridge = desktop;
  const sync = () => {
    const s = useSettings.getState();
    bridge.setPushToTalkKey(s.pttEnabled ? s.pttKey : null);
  };
  sync();
  useSettings.subscribe((s, prev) => {
    if (s.pttEnabled !== prev.pttEnabled || s.pttKey !== prev.pttKey) sync();
  });
  bridge.onPushToTalk((down) => {
    if (room && useSettings.getState().pttEnabled) setPtt(down);
  });
}

// ---------------------------------------------------------------- tela e câmera

/** Botão de tela: se já transmite, para; senão abre a escolha de qualidade. */
export function toggleScreenShare(): void {
  if (room?.localParticipant.isScreenShareEnabled) void stopScreenShare();
  else if (room) useUi.getState().setShareDialogOpen(true);
}

export async function stopScreenShare(): Promise<void> {
  const r = room;
  if (!r) return;
  try {
    await r.localParticipant.setScreenShareEnabled(false);
  } finally {
    onLocalTracksChanged(r);
  }
}

/** Começa a transmitir. Chame direto do clique (o navegador exige um gesto para abrir a escolha de tela). */
let capturingScreen = false;

/** Começa a transmitir. Chame direto do clique (o navegador exige um gesto para abrir a escolha de tela). */
export async function startScreenShare(qualityId: ScreenQualityId, withAudio: boolean): Promise<void> {
  const r = room;
  if (!r) return;
  useSettings.getState().set({ screenQuality: qualityId, screenAudio: withAudio });
  const { capture, publish } = screenShareOptions(screenQuality(qualityId), { audio: withAudio });
  capturingScreen = true;
  try {
    await r.localParticipant.setScreenShareEnabled(true, capture, publish);
  } catch (err) {
    const advice = screenShareErrorAdvice(err, qualityId);
    if (advice.message) {
      const e = err as { name?: string; message?: string };
      console.error(`[voz] falha ao transmitir a tela (perfil ${qualityId}): ${e?.name}: ${e?.message}`, err);
      toast.error(advice.message);
      reportError("tela", advice.message, err, { perfil: qualityId, comSom: withAudio });
    }
    if (advice.retryWith) {
      // Reabre a escolha já no perfil sugerido: tentar de novo é um clique.
      useSettings.getState().set({
        screenQuality: advice.retryWith,
        ...(advice.retryWithoutAudio ? { screenAudio: false } : {}),
      });
      useUi.getState().setShareDialogOpen(true);
    }
  } finally {
    capturingScreen = false;
    onLocalTracksChanged(r);
  }
}

export async function toggleCamera(): Promise<void> {
  const r = room;
  if (!r) return;
  try {
    await r.localParticipant.setCameraEnabled(!r.localParticipant.isCameraEnabled, {
      resolution: VideoPresets.h720.resolution,
    });
  } catch (err) {
    toast.error(deviceErrorMessage(err));
    reportError("microfone", `Câmera: ${deviceErrorMessage(err)}`, err);
  } finally {
    onLocalTracksChanged(r);
  }
}

// ---------------------------------------------------------------- estado para os outros

function syncFlags() {
  const v = useVoice.getState();
  if (v.status === "idle") return;
  realtime.send({
    type: "voice.flags",
    // no teste do microfone os outros veem você sem som (não ouve nem fala)
    muted: v.muted || v.deafened || v.micTest,
    deafened: v.deafened || v.micTest,
    streaming: v.screenSharing,
    video: v.cameraOn,
  });
}

// Reconexão do WebSocket: o servidor esqueceu em que canal estávamos, reanuncia.
realtime.onHello(() => {
  const v = useVoice.getState();
  if (v.status !== "idle" && v.channelId && room) {
    realtime.send({ type: "voice.join", channelId: v.channelId });
    syncFlags();
  }
});

// ---------------------------------------------------------------- moderação da roda

type Forced = Pick<VoiceMember, "serverMuted" | "serverDeafened">;
let forced: Forced = {};

/** O que a moderação da roda travou em você nesta chamada. */
export const forcedNow = (): Forced => forced;

/** Segue o que a moderação travou e avisa. Liberar não religa nada sozinho: você liga quando quiser. */
function applyForced(next: Forced): boolean {
  const was = forced;
  forced = { serverMuted: !!next.serverMuted, serverDeafened: !!next.serverDeafened };
  if (forced.serverMuted === !!was.serverMuted && forced.serverDeafened === !!was.serverDeafened) return false;
  if (forced.serverDeafened && !was.serverDeafened) {
    setV({ deafened: true });
    toast.info("A moderação da roda tirou seu som: você não ouve nem fala até liberarem.");
  } else if (forced.serverMuted && !was.serverMuted) {
    setV({ muted: true });
    toast.info("A moderação da roda desligou seu microfone até liberarem.");
  } else if (!forced.serverMuted && !forced.serverDeafened) {
    toast.info("A moderação liberou você. Ligue o microfone e o som quando quiser.");
  }
  return true;
}

realtime.onEvent((e) => {
  const v = useVoice.getState();
  if (v.status === "idle" || !v.channelId) return;
  if (e.type === "voice.channel" && e.channelId === v.channelId) {
    const me = useApp.getState().me;
    const mine = me ? e.members.find((m) => m.userId === me.id) : undefined;
    if (mine && applyForced(mine)) afterLocalAudioChange();
  } else if (e.type === "voice.move" && e.channelId !== v.channelId) {
    const name = useApp.getState().channels.find((c) => c.id === e.channelId)?.name;
    toast.info(`A moderação moveu você para ${name ?? "outra sala"}.`);
    if (location.pathname === `/c/${v.channelId}`) openPath(`/c/${e.channelId}`); // estava olhando a sala antiga
    void joinVoice(e.channelId);
  }
});

// ---------------------------------------------------------------- legendas

function setCaption(identity: string, chunk: CaptionChunk) {
  setV((s) => ({
    captions: { ...s.captions, [identity]: { text: chunk.text.slice(0, 500), final: chunk.final, at: Date.now() } },
  }));
}

let pendingInterim: CaptionChunk | null = null;
let interimTimer: ReturnType<typeof setTimeout> | null = null;

function publishCaption(chunk: CaptionChunk) {
  const r = room;
  if (!r) return;
  const data = new TextEncoder().encode(JSON.stringify(chunk));
  // Final: confiável. Parcial: pode perder pacote, o próximo substitui. Cifrada com a chave da chamada.
  void e2ee?.sealCaption(data).then((sealed) => {
    if (sealed) void r.localParticipant.publishData(sealed, { reliable: chunk.final, topic: CAPTIONS_TOPIC }).catch(() => undefined);
  });
}

const captioner = new SpeechCaptioner(
  (chunk) => {
    const r = room;
    if (!r) return;
    setCaption(r.localParticipant.identity, chunk);
    if (chunk.final) {
      pendingInterim = null;
      publishCaption(chunk);
      return;
    }
    // Parciais chegam muitas vezes por segundo: envia no máximo ~3 por segundo.
    pendingInterim = chunk;
    interimTimer ??= setTimeout(() => {
      interimTimer = null;
      if (pendingInterim) publishCaption(pendingInterim);
      pendingInterim = null;
    }, 300);
  },
  (message) => {
    useSettings.getState().set({ transcribe: false });
    toast.error(message);
  },
);

/** Só transcreve com consentimento E com o microfone realmente aberto (nunca quando mutado). */
function updateCaptioner() {
  const s = useSettings.getState();
  // no teste do microfone a fala não vira legenda para os outros
  const active = !!room && useVoice.getState().status !== "idle" && !useVoice.getState().micTest && s.transcribe && micShouldBeLive();
  captioner.setActive(active, s.captionsLang);
}

// ---------------------------------------------------------------- mudanças nas preferências

useSettings.subscribe((s, prev) => {
  const r = room;
  if (s.userVolumes !== prev.userVolumes || s.streamVolumes !== prev.streamVolumes) applyVolumes();
  if (s.pttEnabled !== prev.pttEnabled) {
    setV({ pttActive: false });
    void applyMic();
  }
  if (s.transcribe !== prev.transcribe || s.captionsLang !== prev.captionsLang) updateCaptioner();
  if (
    s.micGate !== prev.micGate ||
    s.micGateAuto !== prev.micGateAuto ||
    s.micGateDb !== prev.micGateDb ||
    s.pttEnabled !== prev.pttEnabled
  ) {
    gate?.reconfigure();
  }
  if (!r) return;
  // microfone novo (ou cadeia refeita): volta a conferir se sai som
  if (
    s.micDeviceId !== prev.micDeviceId ||
    s.noiseMode !== prev.noiseMode ||
    s.echoCancellation !== prev.echoCancellation ||
    s.autoGainControl !== prev.autoGainControl
  ) {
    micSilence.arm();
  }
  if (s.micDeviceId !== prev.micDeviceId && s.micDeviceId) {
    void r.switchActiveDevice("audioinput", s.micDeviceId).catch((e) => toast.error(deviceErrorMessage(e)));
  }
  if (s.speakerDeviceId !== prev.speakerDeviceId && s.speakerDeviceId) {
    void r.switchActiveDevice("audiooutput", s.speakerDeviceId).catch(() =>
      toast.error("Não foi possível trocar a saída de áudio neste navegador."),
    );
  }
  // Reiniciar o microfone também reconstrói a cadeia (o LiveKit chama restart no processador).
  // Microfone de volta ao "Padrão" (ou viva-voz desligado): não há id para trocar, então reinicia sem id.
  if (
    (s.micDeviceId !== prev.micDeviceId && !s.micDeviceId) ||
    s.noiseMode !== prev.noiseMode ||
    s.echoCancellation !== prev.echoCancellation ||
    s.autoGainControl !== prev.autoGainControl
  ) {
    const track = r.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as LocalAudioTrack | undefined;
    // withMic: o restartTrack do LiveKit manda o aparelho como "ideal" e caía no padrão do Windows (mudo)
    if (track) void withMic((audio) => track.restartTrack(audio)).catch((e) => toast.error(deviceErrorMessage(e)));
  }
});
