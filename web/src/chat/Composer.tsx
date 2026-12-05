import { Suspense, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { BarChart3, Mic, Paperclip, SendHorizontal, Smile, Sticker, Trash2, X } from "lucide-react";
import { LIMITS, type Attachment, type Channel, type PublicUser } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { api, uploadFile } from "../lib/api.ts";
import { lazyChunk } from "../lib/chunks.ts";
import { formatBytes, formatDuration } from "../lib/format.ts";
import { realtime } from "../lib/realtime.ts";
import { displayNameOf, useApp, useChannelPerm } from "../state/app.ts";
import { rememberEmoji } from "../state/settings.ts";
import { micOptions } from "../voice/controller.ts";
import { levelOf } from "./waveform.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { EVERYONE, markMentions, mentionQuery, mentionSuggestions } from "./mentions.ts";
import { GifPicker } from "./GifPicker.tsx";
import { parseGifMessage, parseStickerMessage, stickerMessage } from "./plain.ts";
import { StickerPicker } from "./StickerPicker.tsx";
import { PollCreator } from "./PollCreator.tsx";

// o editor de recorte só baixa quando alguém vai criar uma figurinha
const StickerCreator = lazyChunk(() => import("./StickerCreator.tsx").then((m) => m.StickerCreator));

export interface ComposerHandle {
  addFiles(files: File[]): void;
}

interface Pending {
  key: number;
  file: File;
  progress: number;
  attachment?: Attachment;
  controller: AbortController;
}

/** Rascunho por canal: trocar de canal e voltar não perde o texto. */
const drafts = new Map<string, string>();
/** Um áudio está sendo gravado. */
let recordingNow = false;
/** Tem texto digitado e não enviado, ou um áudio sendo gravado (recarregar a página os perderia). */
export const hasUnsentDraft = () => recordingNow || [...drafts.values()].some((t) => t.trim() !== "");
const TYPING_EVERY_MS = 2_500;
const canRecord = typeof MediaRecorder !== "undefined";
/** Voz em 48 kbps já soa limpa e sobe rápido pelo celular (o padrão do Chrome é ~128 kbps). */
const VOICE_BITS_PER_SECOND = 48_000;
const METER_BARS = 40;
const METER_EVERY_MS = 80;

/**
 * Barras do volume do microfone enquanto grava (como no WhatsApp): a mais nova entra pela direita.
 * Paradas no chão = não está chegando som.
 */
function RecordingMeter({ stream, audio }: { stream: MediaStream; audio: AudioContext }) {
  const [levels, setLevels] = useState<number[]>(() => new Array<number>(METER_BARS).fill(0));
  useEffect(() => {
    const source = audio.createMediaStreamSource(stream);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      setLevels((l) => [...l.slice(1), levelOf(samples)]);
    }, METER_EVERY_MS);
    return () => {
      clearInterval(timer);
      source.disconnect();
    };
  }, [stream, audio]);
  return (
    <div className="voice-wave" aria-hidden="true">
      {levels.map((h, i) => (
        <span key={i} style={{ height: `${Math.round(h * 100)}%` }} />
      ))}
    </div>
  );
}
let pendingKey = 0;

export function Composer({
  channel,
  ref,
  canAttach = true,
  threadRoot,
}: {
  channel: Channel;
  ref: Ref<ComposerHandle>;
  canAttach?: boolean;
  /** Caixa do painel de tópico: manda as mensagens no tópico (sem enquete nem citação). */
  threadRoot?: number;
}) {
  const draftKey = threadRoot ? `${channel.id}:${threadRoot}` : channel.id;
  const [text, setText] = useState(() => drafts.get(draftKey) ?? "");
  const rodaEmojis = useApp((s) => (channel.rodaId ? s.rodas[channel.rodaId]?.emojis : undefined));
  const [pending, setPending] = useState<Pending[]>([]);
  const [sending, setSending] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const [picker, setPicker] = useState<{ kind: "emoji" | "gif" | "sticker"; anchor: HTMLElement } | null>(null);
  const closePicker = useCallback(() => setPicker(null), []);
  /** Criando figurinha: guarda o botão para reabrir o seletor quando ela estiver pronta. */
  const [creating, setCreating] = useState<HTMLElement | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const gifsEnabled = useApp((s) => s.features.gifs);
  const users = useApp((s) => s.users);

  // "@" digitado: sugere quem está no grupo ou na roda (e @todos), como no Discord
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const dismissedAt = useRef(-1); // Esc fecha a lista até começar outro "@"
  const meId = useApp((s) => (s.me ? s.me.id : null));
  const members = useApp((s) => (channel.rodaId ? s.rodas[channel.rodaId]?.members : s.conversations[channel.id]?.memberIds));
  // na roda, só quem tem o cargo com a permissão; em grupo, qualquer um; a dois não faz sentido
  const canEveryone = useChannelPerm(channel.id, "todos") && channel.conversation !== "dm";
  const suggestions = mentionOptions();
  const activeIndex = Math.min(active, suggestions.length - 1);
  const marks = useRef<HTMLDivElement>(null);
  const knownHere = (username: string) =>
    username === EVERYONE ? canEveryone : Object.values(users).some((u) => u.username === username);

  function mentionOptions(): { username: string; label: string; user?: PublicUser }[] {
    if (!mention) return [];
    const everyone = canEveryone && EVERYONE.startsWith(mention.query.toLowerCase());
    const ids = Array.isArray(members) ? members : Object.keys(members ?? {});
    const people = ids.flatMap((id) => (id !== meId && users[id] ? [users[id]] : []));
    const found = mentionSuggestions(mention.query, people, everyone ? 7 : 8).map((u) => ({ username: u.username, label: u.displayName, user: u }));
    return everyone ? [...found, { username: EVERYONE, label: "Todo mundo aqui" }] : found;
  }

  function trackMention(el: HTMLTextAreaElement) {
    const q = el.selectionStart === el.selectionEnd ? mentionQuery(el.value, el.selectionStart) : null;
    const next = q && q.start !== dismissedAt.current ? q : null;
    if (next?.start === mention?.start && next?.query === mention?.query) return;
    setMention(next);
    setActive(0);
  }

  function pickMention(username: string) {
    const el = textarea.current;
    if (!el || !mention) return;
    const caret = mention.start + username.length + 2;
    onChange(`${text.slice(0, mention.start)}@${username} ${text.slice(el.selectionStart)}`);
    setMention(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  // Resposta em andamento neste canal (some sozinha se a original for apagada).
  // (a citação é da conversa principal: no tópico não há)
  const replyingMain = useUi((s) => s.replying[channel.id]);
  const replyingId = threadRoot ? undefined : replyingMain;
  const replyTarget = useApp((s) =>
    replyingId ? s.messages[channel.id]?.items.find((m) => m.id === replyingId) : undefined,
  );
  const loaded = useApp((s) => !!s.messages[channel.id]?.loaded);
  useEffect(() => {
    if (replyingId && loaded && !replyTarget) useUi.getState().setReplying(channel.id, null);
  }, [replyingId, replyTarget, loaded, channel.id]);
  const cancelReply = () => {
    if (!threadRoot) useUi.getState().setReplying(channel.id, null);
  };

  useImperativeHandle(ref, () => ({ addFiles }));

  useEffect(() => {
    drafts.set(draftKey, text);
  }, [draftKey, text]);

  // cancela envios em andamento ao sair do canal
  useEffect(() => () => pendingRef.current.forEach((p) => p.controller.abort()), []);

  /** Áudio em gravação: quando começou (relógio), o microfone e o contexto das barras de volume. */
  const [recording, setRecording] = useState<{ since: number; stream: MediaStream; meter: AudioContext } | null>(null);
  const [now, setNow] = useState(0);
  /** Como parar a gravação, enviando ou descartando. */
  const recorder = useRef<{ stop(send: boolean): void } | null>(null);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [recording]);
  // sair do canal no meio da gravação descarta o áudio e solta o microfone
  useEffect(() => () => recorder.current?.stop(false), []);

  // Altura automática (até ~10 linhas), antes de pintar: o texto à vista (as marcas) depende dela.
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
    // caixa com barra de rolagem: as marcas ganham a mesma barra, senão quebram as linhas em outro lugar
    if (marks.current) marks.current.style.overflowY = el.scrollHeight > el.clientHeight ? "scroll" : "hidden";
  }, [text]);

  function addFiles(files: File[]) {
    const room = LIMITS.attachmentsPerMessage - pendingRef.current.length;
    if (files.length > room) toast.error(`No máximo ${LIMITS.attachmentsPerMessage} arquivos por mensagem.`);
    for (const file of files.slice(0, Math.max(0, room))) {
      if (file.size > LIMITS.uploadMaxBytes) {
        toast.error(`"${file.name}" passa de ${formatBytes(LIMITS.uploadMaxBytes)}.`);
        continue;
      }
      const item: Pending = { key: ++pendingKey, file, progress: 0, controller: new AbortController() };
      setPending((p) => [...p, item]);
      uploadFile(
        file,
        (progress) => setPending((p) => p.map((x) => (x.key === item.key ? { ...x, progress } : x))),
        item.controller.signal,
      )
        .then((attachment) =>
          setPending((p) => p.map((x) => (x.key === item.key ? { ...x, attachment, progress: 1 } : x))),
        )
        .catch((err) => {
          setPending((p) => p.filter((x) => x.key !== item.key));
          if (!item.controller.signal.aborted) toast.fromError(err);
        });
    }
    textarea.current?.focus();
  }

  const uploading = pending.some((p) => !p.attachment);
  const canSend = !sending && !uploading && (text.trim().length > 0 || pending.length > 0);

  async function send() {
    if (!canSend) return;
    const content = text.trim();
    if (content.length > LIMITS.messageMax) {
      toast.error(`A mensagem passou de ${LIMITS.messageMax} caracteres.`);
      return;
    }
    setSending(true);
    try {
      const { message } = await api.sendMessage(
        channel.id,
        content,
        pending.map((p) => p.attachment!.id),
        replyingId,
        threadRoot,
      );
      useApp.getState().upsertMessage(message);
      lastTyping.current = 0; // a próxima digitação já avisa os outros
      setText("");
      setPending([]);
      cancelReply();
    } catch (err) {
      toast.fromError(err, "Não foi possível enviar");
    } finally {
      setSending(false);
      textarea.current?.focus();
    }
  }

  async function startRecording() {
    if (recorder.current) return;
    // segura um segundo clique enquanto o microfone abre; sair do canal nesse meio-tempo cancela
    const opening = { stop: () => void (recorder.current = null) };
    recorder.current = opening;
    // criado ainda no clique: o iPhone só libera áudio dentro do gesto (depois do await já não vale)
    const meter = new AudioContext();
    let stream: MediaStream;
    try {
      // o mesmo microfone e ajustes da chamada; o aparelho tem de ser "exact": com "ideal" o Chrome
      // fica com o padrão do Windows (ex.: um headset desligado) e o áudio sai mudo
      const { deviceId, ...processing } = micOptions();
      const open = (id?: string) =>
        navigator.mediaDevices.getUserMedia({ audio: { ...processing, ...(id ? { deviceId: { exact: id } } : {}) } });
      // o microfone salvo pode ter sido desconectado: aí vai o padrão
      stream = await open(deviceId).catch((err: unknown) =>
        deviceId && (err as Error).name === "OverconstrainedError" ? open() : Promise.reject(err),
      );
    } catch {
      if (recorder.current === opening) recorder.current = null;
      void meter.close();
      toast.error("Não deu para usar o microfone. Libere o microfone para o Resenha e tente de novo.");
      return;
    }
    if (recorder.current !== opening) {
      stream.getTracks().forEach((t) => t.stop());
      void meter.close();
      return;
    }
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: VOICE_BITS_PER_SECOND });
    const chunks: Blob[] = [];
    let send = false;
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      void meter.close();
      recordingNow = false;
      setRecording(null);
      if (send) void sendVoice(new Blob(chunks, { type: rec.mimeType }));
    };
    recorder.current = {
      stop(s) {
        send = s;
        recorder.current = null; // um clique só: o segundo não para de novo
        if (rec.state !== "inactive") rec.stop();
      },
    };
    recordingNow = true;
    rec.start();
    setNow(Date.now());
    setRecording({ since: Date.now(), stream, meter });
  }

  async function sendVoice(blob: Blob) {
    if (!blob.size) return;
    // Chrome e Android gravam webm; iPhone, mp4; Firefox, ogg
    const type = blob.type.split(";")[0] || "audio/webm";
    const ext = type.endsWith("mp4") ? "m4a" : type.endsWith("ogg") ? "ogg" : "webm";
    setSending(true);
    try {
      const attachment = await uploadFile(new File([blob], `Áudio.${ext}`, { type }), () => undefined);
      const { message } = await api.sendMessage(channel.id, "", [attachment.id], replyingId, threadRoot);
      useApp.getState().upsertMessage(message);
      cancelReply();
    } catch (err) {
      toast.fromError(err, "Não foi possível enviar o áudio");
    } finally {
      setSending(false);
    }
  }

  /** GIF e figurinha vão na hora, como no Discord (o texto e os anexos da caixa continuam lá). */
  async function sendNow(content: string, failure: string) {
    closePicker();
    try {
      const { message } = await api.sendMessage(channel.id, content, [], replyingId, threadRoot);
      useApp.getState().upsertMessage(message);
      cancelReply();
    } catch (err) {
      toast.fromError(err, failure);
    } finally {
      textarea.current?.focus();
    }
  }

  function insertAtCursor(value: string) {
    const el = textarea.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    onChange(text.slice(0, start) + value + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + value.length, start + value.length);
    });
  }

  /** Seta ↑ com a caixa vazia edita sua última mensagem (hábito do Discord). */
  function editLastOwn(): boolean {
    const s = useApp.getState();
    const meId = s.me ? s.me.id : null;
    const items = (threadRoot ? s.threads[threadRoot]?.items : s.messages[channel.id]?.items) ?? [];
    const last = items.findLast((m) => m.authorId === meId && m.content && !parseGifMessage(m.content) && !parseStickerMessage(m.content));
    if (!last) return false;
    useUi.getState().setEditing(last.id);
    document.getElementById(`msg-${last.id}`)?.scrollIntoView({ block: "nearest" });
    return true;
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0 && !e.nativeEvent.isComposing) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive((activeIndex + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        e.preventDefault();
        pickMention(suggestions[activeIndex]!.username);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        dismissedAt.current = mention!.start;
        setMention(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    } else if (e.key === "ArrowUp" && !text && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (editLastOwn()) e.preventDefault();
    } else if (e.key === "Escape" && replyingId) {
      e.preventDefault();
      cancelReply();
    }
  }

  function onChange(value: string) {
    setText(value);
    if (!value) dismissedAt.current = -1;
    const now = Date.now();
    if (value.trim() && now - lastTyping.current > TYPING_EVERY_MS) {
      lastTyping.current = now;
      realtime.send({ type: "typing", channelId: channel.id });
    }
  }

  const replyAuthor = replyTarget ? displayNameOf(users, replyTarget.authorId) : "a mensagem";

  return (
    <div className="composer" data-replying={replyingId ? true : undefined}>
      {suggestions.length > 0 && (
        <ul className="mention-suggest" id={`mencoes-${draftKey}`} role="listbox" aria-label="Mencionar">
          {suggestions.map((p, i) => (
            <li
              key={p.username}
              id={`mencao-${draftKey}-${p.username}`}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => e.preventDefault()} // o foco fica na caixa de texto
              onClick={() => pickMention(p.username)}
            >
              {p.user ? <Avatar user={p.user} size={22} plain /> : <span className="mention-suggest-all" aria-hidden="true">@</span>}
              <span className="mention-suggest-name">{p.label}</span>
              <span className="muted">@{p.username}</span>
            </li>
          ))}
        </ul>
      )}
      {replyingId && (
        <div className="reply-bar">
          <span>
            Respondendo a <strong>{replyAuthor}</strong>
          </span>
          <button type="button" className="icon-btn" onClick={cancelReply} aria-label="Cancelar resposta" title="Cancelar resposta (Esc)">
            <X size={14} />
          </button>
        </div>
      )}
      {pending.length > 0 && (
        <ul className="pending-files">
          {pending.map((p) => (
            <li key={p.key} className="pending-file" data-done={!!p.attachment || undefined}>
              <span className="pending-name">{p.file.name}</span>
              <span className="pending-size">{p.attachment ? formatBytes(p.file.size) : `${Math.round(p.progress * 100)}%`}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remover ${p.file.name}`}
                onClick={() => {
                  p.controller.abort();
                  setPending((list) => list.filter((x) => x.key !== p.key));
                }}
              >
                <X size={14} />
              </button>
              <span className="pending-bar" style={{ transform: `scaleX(${p.progress})` }} />
            </li>
          ))}
        </ul>
      )}
      {recording ? (
        <div className="composer-row composer-recording" role="group" aria-label="Gravando áudio">
          <button
            type="button"
            className="icon-btn"
            onClick={() => recorder.current?.stop(false)}
            aria-label="Descartar áudio"
            title="Descartar áudio"
          >
            <Trash2 size={20} />
          </button>
          <span className="recording-dot" aria-hidden="true" />
          <span className="recording-time" role="timer" aria-label="Tempo gravado">
            {formatDuration((now - recording.since) / 1000)}
          </span>
          <RecordingMeter stream={recording.stream} audio={recording.meter} />
          <button
            type="button"
            className="icon-btn send-btn"
            onClick={() => recorder.current?.stop(true)}
            aria-label="Enviar áudio"
            title="Enviar áudio"
            autoFocus
          >
            <SendHorizontal size={20} />
          </button>
        </div>
      ) : (
      <div className="composer-row">
        {canAttach && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => fileInput.current?.click()}
            aria-label="Anexar arquivo"
            title={`Anexar arquivo (até ${LIMITS.uploadMaxBytes / 1024 / 1024} MB)`}
          >
            <Paperclip size={20} />
          </button>
        )}
        {!threadRoot && (
          <button type="button" className="icon-btn" onClick={() => setPollOpen(true)} aria-label="Criar enquete" title="Criar enquete">
            <BarChart3 size={20} />
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <div className="composer-field">
          {/* o texto à vista, com as @menções coloridas (a caixa de texto, transparente por cima, não colore pedaços) */}
          <div ref={marks} className="composer-marks" aria-hidden="true">
            {markMentions(text, knownHere).map((p, i) => (p.mention ? <mark key={i}>{p.text}</mark> : p.text))}
            {" " /* sem nada depois, a última linha vazia (Shift+Enter no fim) não contaria na altura */}
          </div>
          <textarea
            ref={textarea}
            className="composer-input"
            rows={1}
            value={text}
            onScroll={(e) => {
              if (marks.current) marks.current.scrollTop = e.currentTarget.scrollTop;
            }}
            placeholder={
              threadRoot
                ? "Responder no tópico"
                : channel.conversation
                  ? `Mensagem para ${channel.name}`
                  : channel.kind === "voice"
                    ? "Mensagem no chat"
                    : `Mensagem em #${channel.name}`
            }
            aria-label={
              channel.conversation
                ? `Mensagem para ${channel.name}`
                : channel.kind === "voice"
                  ? `Mensagem no chat de ${channel.name}`
                  : `Mensagem em #${channel.name}`
            }
            onChange={(e) => {
              onChange(e.target.value);
              trackMention(e.target);
            }}
            onSelect={(e) => trackMention(e.currentTarget)}
            // ao abrir o canal já dá para digitar; no celular não (o teclado cobriria a conversa)
            // nem no chat da chamada (com foco na caixa, o aperte-para-falar não funciona)
            autoFocus={channel.kind !== "voice" && !matchMedia("(hover: none)").matches}
            aria-autocomplete="list"
            aria-controls={suggestions.length ? `mencoes-${draftKey}` : undefined}
            aria-activedescendant={suggestions.length ? `mencao-${draftKey}-${suggestions[activeIndex]!.username}` : undefined}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              if (files.length) {
                e.preventDefault();
                addFiles(files);
              }
            }}
          />
        </div>
        {gifsEnabled && (
          <button
            type="button"
            className="icon-btn gif-btn"
            aria-label="Enviar GIF"
            title="Enviar GIF"
            aria-expanded={picker?.kind === "gif"}
            onClick={(e) => setPicker(picker?.kind === "gif" ? null : { kind: "gif", anchor: e.currentTarget })}
          >
            GIF
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Enviar figurinha"
          title="Enviar figurinha"
          aria-expanded={picker?.kind === "sticker"}
          onClick={(e) => setPicker(picker?.kind === "sticker" ? null : { kind: "sticker", anchor: e.currentTarget })}
        >
          <Sticker size={20} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Inserir emoji"
          title="Inserir emoji"
          aria-expanded={picker?.kind === "emoji"}
          onClick={(e) => setPicker(picker?.kind === "emoji" ? null : { kind: "emoji", anchor: e.currentTarget })}
        >
          <Smile size={20} />
        </button>
        {/* caixa vazia e sem anexos: o enviar vira gravar áudio (como no WhatsApp) */}
        {canRecord && canAttach && !text.trim() && pending.length === 0 ? (
          <button
            type="button"
            className="icon-btn send-btn"
            disabled={sending}
            onClick={() => void startRecording()}
            aria-label="Gravar áudio"
            title={sending ? "Enviando o áudio…" : "Gravar áudio"}
          >
            <Mic size={20} />
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn send-btn"
            disabled={!canSend}
            onClick={() => void send()}
            aria-label="Enviar"
            title={uploading ? "Aguarde o envio dos arquivos" : "Enviar"}
          >
            <SendHorizontal size={20} />
          </button>
        )}
      </div>
      )}
      {picker?.kind === "emoji" && (
        <EmojiPicker
          anchor={picker.anchor}
          custom={rodaEmojis}
          onClose={closePicker}
          onPick={(emoji) => {
            closePicker();
            // o da roda (":caramelo:") não entra nos recentes: eles também servem para reagir
            if (!emoji.startsWith(":")) rememberEmoji(emoji);
            insertAtCursor(emoji);
          }}
        />
      )}
      {picker?.kind === "gif" && (
        <GifPicker
          anchor={picker.anchor}
          onClose={closePicker}
          onPick={(g) => void sendNow(`${g.mp4Url}#${g.width}x${g.height}`, "Não foi possível enviar o GIF")}
        />
      )}
      {picker?.kind === "sticker" && (
        <StickerPicker
          anchor={picker.anchor}
          onClose={closePicker}
          onPick={(s) => void sendNow(stickerMessage(s.id), "Não foi possível enviar a figurinha")}
          onCreate={() => {
            setCreating(picker.anchor);
            closePicker();
          }}
        />
      )}
      {creating && (
        <Suspense fallback={null}>
          <StickerCreator
            onClose={() => setCreating(null)}
            onCreated={() => {
              setCreating(null);
              setPicker({ kind: "sticker", anchor: creating }); // a nova já aparece em "Suas figurinhas"
            }}
          />
        </Suspense>
      )}
      {pollOpen && <PollCreator channel={channel} onClose={() => setPollOpen(false)} />}
    </div>
  );
}
