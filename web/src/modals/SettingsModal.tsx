import { useEffect, useRef, useState, type FormEvent } from "react";
import { AVATAR_COLORS, DEFAULT_LOOK, LIMITS, PROFILE_COLORS, SHOP_ITEMS, type Me, type ProfileLook } from "@resenha/shared";
import { BannerEditor, BannerPicker, type PendingBanner } from "../components/Banner.tsx";
import { Modal, SettingsNav, SettingsSection } from "../components/Modal.tsx";
import { api, ApiError } from "../lib/api.ts";
import { ACCENTS, accentColor, BGS, WALLS } from "../lib/theme.ts";
import { notifyPermission, requestNotifyPermission, type NotifyPermission } from "../lib/notify.ts";
import { logout } from "../lib/session.ts";
import { loadedBuildId } from "../lib/realtime.ts";
import { androidApp, desktop } from "../lib/desktop.ts";
import { useAndroid } from "../lib/android.ts";
import { playSound } from "../lib/sounds.ts";
import { useApp } from "../state/app.ts";
import {
  keyLabel,
  useSettings,
  useShopNews,
  type ChatWall,
  type NoiseMode,
  type NotifyMode,
  type ThemeAccent,
  type ThemeBg,
} from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";
import { listDevices } from "../voice/controller.ts";
import { speechSupported } from "../voice/speech.ts";
import { AvatarEditor } from "./AvatarEditor.tsx";
import { MicSensitivity } from "./MicSensitivity.tsx";
import { ProfileCardView } from "./ProfileCard.tsx";
import { SECTIONS, ShopTab } from "./ShopTab.tsx";
import { reopenWhatsNew } from "./WhatsNew.tsx";
import { AccountSecurity } from "./AccountSecurity.tsx";
import { Link } from "react-router";
import comemorando from "../assets/mascote/comemorando.webp";

/** A parte do Windows só existe no app de desktop (e nas versões que sabem iniciar com o Windows). */
const HAS_WINDOWS = !!desktop?.getOpenAtLogin;
// páginas pequenas dividem uma aba só, cada uma na sua seção
const TABS = [
  { id: "profile", label: "Perfil" },
  { id: "shop", label: "Loja" },
  { id: "appearance", label: "Aparência" },
  { id: "audio", label: "Áudio e legendas", sections: ["Áudio", "Legendas"] },
  { id: "notifications", label: HAS_WINDOWS ? "Notificações e Windows" : "Notificações", sections: ["Notificações", "Windows"] },
  { id: "account", label: "Conta", sections: ["Trocar senha", "E-mail", "Verificação em duas etapas", "Bloqueados"] },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function SettingsModal() {
  const [tab, setTab] = useState<TabId>(() => useUi.getState().settingsTab ?? "profile");
  const shopNews = useShopNews();
  // no site, Notificações fica sem a parte do Windows (um título só não vira subitem); a Loja ganha "Novo" até ser aberta
  const tabs = TABS.map((t) =>
    t.id === "notifications" && !HAS_WINDOWS ? { ...t, sections: undefined } : t.id === "shop" && shopNews ? { ...t, badge: "Novo" } : t,
  );
  return (
    <Modal title="Configurações" onClose={() => useUi.getState().setSettingsOpen(false)} settings>
      <SettingsNav<TabId> tabs={tabs} current={tab} onSelect={setTab} />
      <div className="tab-panel">
        {tab === "profile" && <ProfileTab />}
        {tab === "shop" && <ShopTab />}
        {tab === "appearance" && <AppearanceTab />}
        {tab === "audio" && (
          <>
            <SettingsSection title="Áudio">
              <AudioTab />
            </SettingsSection>
            <SettingsSection title="Legendas">
              <CaptionsTab />
            </SettingsSection>
          </>
        )}
        {tab === "notifications" && !HAS_WINDOWS && <NotificationsTab />}
        {tab === "notifications" && HAS_WINDOWS && (
          <>
            <SettingsSection title="Notificações">
              <NotificationsTab />
            </SettingsSection>
            <SettingsSection title="Windows">
              <WindowsTab />
            </SettingsSection>
          </>
        )}
        {tab === "account" && <AccountTab />}
      </div>
    </Modal>
  );
}

const FRAMES: { id: ProfileLook["frame"]; label: string }[] = [
  { id: "nenhuma", label: "Nenhuma" },
  { id: "anel", label: "Anel" },
  { id: "duplo", label: "Anel duplo" },
  { id: "tracejado", label: "Tracejado" },
  { id: "halo", label: "Halo" },
];
const NICK_STYLES: { id: ProfileLook["nickStyle"]; label: string }[] = [
  { id: "padrao", label: "Padrão" },
  { id: "cor", label: "Cor do perfil" },
  { id: "gradiente", label: "Degradê" },
];
const FONTS: { id: ProfileLook["font"]; label: string }[] = [
  { id: "onest", label: "Padrão" },
  { id: "mono", label: "Mono" },
  { id: "larga", label: "Larga" },
  { id: "serif", label: "Serifada" },
  { id: "pixel", label: "Pixel" },
];

function ProfileTab() {
  const me = useApp((s) => s.me);
  const items = useApp((s) => s.wallet.items);
  const [name, setName] = useState(me ? me.displayName : "");
  const [color, setColor] = useState(me ? me.avatarColor : AVATAR_COLORS[0]);
  const [activity, setActivity] = useState(me ? me.activity : "");
  const [note, setNote] = useState(me ? me.note : "");
  const [look, setLook] = useState<ProfileLook>(me ? me.look : DEFAULT_LOOK);
  const [pendingBanner, setPendingBanner] = useState<PendingBanner | null>(null);
  const [busy, setBusy] = useState(false);
  // a prévia de um arquivo usa uma URL local, que precisa ser liberada quando sai de cena
  useEffect(() => () => void (pendingBanner?.kind === "file" && URL.revokeObjectURL(pendingBanner.url)), [pendingBanner]);
  if (!me) return null;
  const patch = (p: Partial<ProfileLook>) => setLook((l) => ({ ...l, ...p }));
  // a foto nova chega com o enquadramento dela; o rascunho acompanha para o "Salvar perfil" não desfazer
  const applyAvatar = (updated: Me) => {
    useApp.getState().setMe(updated);
    patch({ avatarX: updated.look.avatarX, avatarY: updated.look.avatarY, avatarZoom: updated.look.avatarZoom });
  };
  const bannerSrc = pendingBanner?.url ?? me.bannerUrl;
  const draft = { ...me, displayName: name || me.displayName, avatarColor: color, activity, note, look, bannerUrl: bannerSrc };

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (pendingBanner) {
        const { me: withBanner } =
          pendingBanner.kind === "gif" ? await api.bannerGif(pendingBanner.url) : await api.uploadBanner(pendingBanner.file);
        useApp.getState().setMe(withBanner);
        setPendingBanner(null);
      }
      const { me: updated } = await api.updateMe({ displayName: name, avatarColor: color, activity, note, look });
      useApp.getState().setMe(updated);
      toast.info("Perfil salvo.");
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="profile-editor" onSubmit={save}>
      <div className="form">
        <div className="all-free">
          <img src={comemorando} alt="" width={480} height={437} decoding="async" />
          <p>
            <strong>Tudo liberado.</strong> Foto e capa com GIF, molduras, nick em degradê e fontes: tudo de graça, para todo mundo.
            Os extras animados se compram com moedas na aba Loja e aparecem aqui embaixo para usar.
          </p>
        </div>
        <fieldset className="field">
          <legend>Foto de perfil</legend>
          <AvatarEditor
            hasImage={!!me.avatarUrl}
            upload={async (image) => applyAvatar((await api.uploadAvatar(image)).me)}
            uploadGif={async (src, pos) =>
              applyAvatar((typeof src === "string" ? await api.avatarGif(src, pos) : await api.uploadAvatar(src, pos)).me)
            }
            remove={async () => useApp.getState().setMe((await api.removeAvatar()).me)}
          />
        </fieldset>
        <label className="field">
          <span>Nome de exibição</span>
          <input value={name} maxLength={LIMITS.displayNameMax} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>Status</span>
          <input
            value={activity}
            maxLength={LIMITS.activityMax}
            placeholder="maratonando série"
            onChange={(e) => setActivity(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Recado</span>
          <input value={note} maxLength={LIMITS.noteMax} placeholder="uma frase sobre você" onChange={(e) => setNote(e.target.value)} />
        </label>
        <fieldset className="field">
          <legend>{me.avatarUrl ? "Cor do avatar (aparece se a foto não carregar)" : "Cor do avatar"}</legend>
          <div className="swatches">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="swatch"
                style={{ background: c }}
                aria-label={`Cor ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Cor do perfil</legend>
          <small>Aparece no seu cartão, nas molduras e no nick.</small>
          <ColorPicker value={look.a} onChange={(a) => patch({ a })} fallback="Cor do avatar" />
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={look.twoTone} onChange={(e) => patch({ twoTone: e.target.checked })} />
          <span>
            Duas cores
            <small>Pinta o cartão e as molduras com uma segunda cor, que também fecha o degradê do nick.</small>
          </span>
        </label>
        {(look.twoTone || look.nickStyle === "gradiente") && (
          <fieldset className="field">
            <legend>Segunda cor</legend>
            <ColorPicker value={look.b} onChange={(b) => patch({ b })} fallback="Padrão" />
          </fieldset>
        )}
        <Choice label="Capa" value={look.banner} options={[{ id: "cor", label: "Cor do perfil" }, { id: "imagem", label: "Imagem ou GIF" }]} onChange={(banner) => patch({ banner })} />
        {look.banner === "imagem" && (
          <BannerPicker
            hasSaved={!!me.bannerUrl}
            pending={!!pendingBanner}
            onPick={(p) => {
              setPendingBanner(p);
              patch({ bannerX: 50, bannerY: 50, bannerZoom: 1 }); // imagem nova começa centralizada
            }}
            onDiscard={() => {
              setPendingBanner(null);
              patch({ bannerX: me.look.bannerX, bannerY: me.look.bannerY, bannerZoom: me.look.bannerZoom });
            }}
            onRemove={async () => useApp.getState().setMe((await api.removeBanner()).me)}
          />
        )}
        {look.banner === "imagem" && bannerSrc && (
          <BannerEditor
            src={bannerSrc}
            pos={look}
            onChange={patch}
            hint="Arraste para escolher o pedaço que aparece e use o zoom. A prévia mostra como fica; vale ao salvar o perfil."
          />
        )}
        <Choice label="Moldura do avatar" value={look.frame} options={FRAMES} onChange={(frame) => patch({ frame })} />
        <Choice label="Estilo do nick" value={look.nickStyle} options={NICK_STYLES} onChange={(nickStyle) => patch({ nickStyle })} />
        <Choice label="Fonte do nick" value={look.font} options={FONTS} onChange={(font) => patch({ font })} />
        {SECTIONS.map(({ slot, title }) => {
          const owned = SHOP_ITEMS.filter((i) => i.slot === slot && items.includes(i.id));
          // "" = nenhum: o Choice só lida com texto
          return owned.length > 0 && (
            <Choice
              key={slot}
              label={title}
              value={look[slot] ?? ""}
              options={[{ id: "", label: "Nenhum" }, ...owned.map((i) => ({ id: i.id, label: i.name }))]}
              onChange={(id) => patch({ [slot]: id || null })}
            />
          );
        })}
        <div className="save-bar">
          <button className="btn btn-primary" disabled={busy}>
            Salvar perfil
          </button>
        </div>
      </div>
      <aside className="profile-editor-preview" aria-label="Prévia do seu cartão">
        <span className="mono-label">prévia</span>
        <ProfileCardView user={draft} shown={me.status} />
      </aside>
    </form>
  );
}

/** Paleta do perfil; o primeiro botão volta para a cor padrão. */
function ColorPicker({ value, onChange, fallback }: { value: string | null; onChange(c: string | null): void; fallback: string }) {
  return (
    <div className="swatches">
      <button type="button" className="swatch swatch-none" aria-label={fallback} title={fallback} aria-pressed={value === null} onClick={() => onChange(null)} />
      {PROFILE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className="swatch"
          style={{ background: c }}
          aria-label={`Cor ${c}`}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange(v: T): void;
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="choice-row">
        {options.map((o) => (
          <button key={o.id} type="button" className="choice" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Miniatura do app com as escolhas atuais: a janela das Configurações cobre a tela, então o fundo e o
 * fundo do chat aparecem aqui. Lê as mesmas variáveis do :root que o app inteiro (mudam na hora).
 */
function ThemePreview() {
  return (
    <div className="theme-preview" role="img" aria-label="Prévia do fundo e do fundo do chat">
      <span className="theme-preview-side">
        <i />
        <i />
        <i />
      </span>
      <span className="theme-preview-chat">
        <span className="theme-preview-msg">Bora jogar hoje?</span>
        <span className="theme-preview-msg">Tô dentro, 20h?</span>
        <span className="theme-preview-msg" data-mine>
          Fechou! Chamo a galera
        </span>
      </span>
    </div>
  );
}

/** Cor de destaque, fundo e fundo do chat: mudam só para você e aparecem na hora. */
function AppearanceTab() {
  const accent = useSettings((s) => s.themeAccent);
  const bg = useSettings((s) => s.themeBg);
  const wall = useSettings((s) => s.chatWall);
  const set = useSettings.getState().set;
  return (
    <div className="form">
      <p className="small-note muted">Muda só para você, neste aparelho, e aparece na hora.</p>
      <ThemePreview />
      <fieldset className="field">
        <legend>Cor de destaque</legend>
        <div className="swatches">
          {(Object.keys(ACCENTS) as ThemeAccent[]).map((id) => (
            <button
              key={id}
              type="button"
              className="swatch"
              style={{ background: accentColor(id) }}
              aria-label={ACCENTS[id].label}
              title={ACCENTS[id].label}
              aria-pressed={accent === id}
              onClick={() => set({ themeAccent: id })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Fundo</legend>
        <div className="choice-row">
          {(Object.keys(BGS) as ThemeBg[]).map((id) => (
            <button
              key={id}
              type="button"
              className="choice choice-swatch"
              style={{ "--sw": BGS[id].bg1 } as React.CSSProperties}
              aria-pressed={bg === id}
              onClick={() => set({ themeBg: id })}
            >
              {BGS[id].label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Fundo do chat</legend>
        <div className="choice-row">
          {(Object.keys(WALLS) as ChatWall[]).map((id) => (
            <button
              key={id}
              type="button"
              className="choice choice-wall"
              style={{ "--wall": WALLS[id].css } as React.CSSProperties}
              aria-pressed={wall === id}
              onClick={() => set({ chatWall: id })}
            >
              {WALLS[id].label}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

const NOISE_MODES: { id: NoiseMode; label: string; hint: string }[] = [
  {
    id: "browser",
    label: "Do navegador (recomendado)",
    hint: "Voz natural, igual à do Discord. Tira ruído constante, como ventilador e chiado. Teclado passa.",
  },
  {
    id: "ai",
    label: "Com IA",
    hint: "Tira teclado, mouse, ventilador e barulho de fundo, até enquanto você fala. A voz fica um pouco menos aguda, como numa boa ligação.",
  },
  { id: "off", label: "Desligada", hint: "Som puro do microfone. Para quem tem um microfone bom num lugar silencioso." },
];

function AudioTab() {
  const s = useSettings();
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [capturing, setCapturing] = useState(false);

  const refresh = async () => {
    setMics(await listDevices("audioinput"));
    setSpeakers(await listDevices("audiooutput"));
  };
  useEffect(() => {
    void refresh();
  }, []);

  // Sem permissão, o navegador esconde o nome dos dispositivos.
  const needsPermission = mics.length > 0 && mics.every((d) => !d.label);

  async function askPermission() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      await refresh();
    } catch {
      toast.error("Permissão negada. Libere o microfone no cadeado ao lado do endereço do site.");
    }
  }

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape") useSettings.getState().set({ pttKey: e.code });
      setCapturing(false);
    };
    window.addEventListener("keydown", onKey, { capture: true, once: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [capturing]);

  return (
    <div className="form">
      {needsPermission && (
        <p className="callout">
          Para listar seus microfones pelo nome, permita o acesso.{" "}
          <button type="button" className="link-btn" onClick={() => void askPermission()}>
            Permitir microfone
          </button>
        </p>
      )}
      <label className="field">
        <span>Microfone</span>
        <select value={s.micDeviceId ?? ""} onChange={(e) => s.set({ micDeviceId: e.target.value || null })}>
          <option value="">Padrão do sistema</option>
          {mics.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `Microfone ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      {speakers.length > 0 && (
        <label className="field">
          <span>Saída de áudio</span>
          <select value={s.speakerDeviceId ?? ""} onChange={(e) => s.set({ speakerDeviceId: e.target.value || null })}>
            <option value="">Padrão do sistema</option>
            {speakers.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Saída ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="field">
        <legend>Redução de ruído</legend>
        {NOISE_MODES.map((m) => (
          <label key={m.id} className="check">
            <input type="radio" name="noise-mode" checked={s.noiseMode === m.id} onChange={() => s.set({ noiseMode: m.id })} />
            <span>
              {m.label}
              <small>{m.hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input
          type="checkbox"
          checked={s.echoCancellation}
          onChange={(e) => s.set({ echoCancellation: e.target.checked })}
        />
        <span>
          Cancelamento de eco
          <small>Desligue só se usar fone e quiser o som mais natural.</small>
        </span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={s.autoGainControl}
          onChange={(e) => s.set({ autoGainControl: e.target.checked })}
        />
        <span>
          Ajuste automático do volume do microfone
          <small>Iguala voz baixa e alta. No navegador, pode mexer no volume do microfone do Windows.</small>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={s.pttEnabled} onChange={(e) => s.set({ pttEnabled: e.target.checked })} />
        <span>
          Apertar para falar (push-to-talk)
          <small>O microfone só abre enquanto a tecla estiver apertada, com esta janela em foco.</small>
        </span>
      </label>
      {s.pttEnabled && (
        <div className="field">
          <span>Tecla</span>
          <button type="button" className="btn key-capture" onClick={() => setCapturing(true)}>
            {capturing ? "Aperte a tecla desejada (Esc cancela)" : keyLabel(s.pttKey)}
          </button>
        </div>
      )}
      <MicSensitivity />
    </div>
  );
}

const NOTIFY_MODES: { id: NotifyMode; label: string; hint: string }[] = [
  { id: "all", label: "Todas as mensagens", hint: "Bom para um grupo pequeno de amigos." },
  { id: "mentions", label: "Só quando me mencionarem", hint: "Quando alguém escrever @seu-usuario." },
  { id: "none", label: "Nunca", hint: "Sem notificação e sem som de mensagem." },
];

const PERMISSION_TEXT: Record<NotifyPermission, string> = {
  granted: "Ativadas neste navegador.",
  default: "Ainda não ativadas neste navegador.",
  denied: "Bloqueadas neste navegador. Para liberar, clique no cadeado ao lado do endereço do site e permita as notificações.",
  unsupported: "Este navegador não tem notificações. Use o Chrome ou o Edge.",
};

function NotificationsTab() {
  const s = useSettings();
  const [permission, setPermission] = useState(notifyPermission);
  const push = useAndroid();
  const pushOn = useApp((st) => !!st.features.push);

  async function enable() {
    const result = await requestNotifyPermission();
    setPermission(result);
    if (result === "granted") {
      try {
        new Notification("Notificações do Resenha ativadas", { body: "É assim que as mensagens novas vão aparecer.", icon: "/icon-192.png" });
      } catch {
        // navegador que só notifica via service worker: a permissão ficou salva mesmo assim
      }
    }
  }

  return (
    <div className="form">
      {androidApp ? (
        <div className="field">
          <span>Notificações do celular</span>
          <p className="muted notify-status">
            {!push.enabled
              ? "Bloqueadas no Android. Libere em Configurações do celular → Apps → Resenha → Notificações."
              : push.token && pushOn
                ? "Ativadas neste celular."
                : "Este servidor ainda não manda notificações para o app: elas só chegam com o Resenha aberto."}
          </p>
          <small>Chegam mesmo com o app fechado, quando o Resenha não está na sua frente em nenhum aparelho.</small>
        </div>
      ) : (
        <div className="field">
          <span>Notificações do Windows</span>
          <p className="muted notify-status">{PERMISSION_TEXT[permission]}</p>
          {permission === "default" && (
            <div>
              <button type="button" className="btn btn-primary btn-small" onClick={() => void enable()}>
                Ativar notificações
              </button>
            </div>
          )}
          <small>Aparecem quando o Resenha está minimizado ou em outra janela. Com ele aberto na sua frente, nada pisca.</small>
        </div>
      )}
      <fieldset className="field">
        <legend>Avisar sobre</legend>
        {NOTIFY_MODES.map((m) => (
          <label key={m.id} className="check">
            <input type="radio" name="notify-mode" checked={s.notifyMode === m.id} onChange={() => s.set({ notifyMode: m.id })} />
            <span>
              {m.label}
              <small>{m.hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={s.notifyVoiceJoin} onChange={(e) => s.set({ notifyVoiceJoin: e.target.checked })} />
        <span>
          Avisar quando alguém entrar num canal de voz
          <small>Só quando você não está numa chamada. Bom para saber quando a turma começou a jogar.</small>
        </span>
      </label>
      <fieldset className="field">
        <legend>Sons</legend>
        <label className="check">
          <input type="checkbox" checked={s.notifySound} onChange={(e) => s.set({ notifySound: e.target.checked })} />
          <span>
            Som de mensagem nova
            <small>Toca junto com a notificação.</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.callSounds} onChange={(e) => s.set({ callSounds: e.target.checked })} />
          <span>
            Sons da chamada
            <small>Quando alguém entra ou sai da voz, e quando você muta ou ensurdece.</small>
          </span>
        </label>
        <label className="field">
          <span>Volume dos sons: {Math.round(s.soundVolume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.soundVolume}
            onChange={(e) => s.set({ soundVolume: Number(e.target.value) })}
            onPointerUp={() => playSound("join")}
            onKeyUp={() => playSound("join")}
          />
        </label>
        <div className="row-actions">
          <button type="button" className="btn btn-small" onClick={() => playSound("message")}>
            Ouvir som de mensagem
          </button>
          <button type="button" className="btn btn-small" onClick={() => playSound("join")}>
            Ouvir som de entrada
          </button>
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Mesa de sons</legend>
        <label className="check">
          <input
            type="checkbox"
            checked={s.soundboardEnabled}
            onChange={(e) => s.set({ soundboardEnabled: e.target.checked })}
          />
          <span>
            Ouvir os sons que a turma toca na chamada
            <small>Desligado, você continua podendo tocar sons para os outros; só não ouve nenhum.</small>
          </span>
        </label>
        {s.soundboardEnabled && (
          <label className="field">
            <span>Volume da mesa de sons: {Math.round(s.soundboardVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.soundboardVolume}
              onChange={(e) => s.set({ soundboardVolume: Number(e.target.value) })}
            />
          </label>
        )}
      </fieldset>
    </div>
  );
}

function WindowsTab() {
  const showGame = useSettings((s) => s.showGame);
  const [openAtLogin, setOpenAtLogin] = useState<boolean | null>(null);
  useEffect(() => {
    void desktop?.getOpenAtLogin?.().then(setOpenAtLogin);
  }, []);

  async function toggle(on: boolean) {
    await desktop?.setOpenAtLogin?.(on);
    // relê do Windows: mostra o que valeu de fato
    setOpenAtLogin((await desktop?.getOpenAtLogin?.()) ?? false);
  }

  return (
    <div className="form">
      <label className="check">
        <input
          type="checkbox"
          checked={!!openAtLogin}
          disabled={openAtLogin === null}
          onChange={(e) => void toggle(e.target.checked)}
        />
        <span>
          Iniciar o Resenha com o Windows
          <small>
            Abre escondido na bandeja, perto do relógio: as mensagens e chamadas chegam sem a janela pular na tela.
          </small>
        </span>
      </label>
      {desktop?.scanGames && (
        <label className="check">
          <input type="checkbox" checked={showGame} onChange={(e) => useSettings.getState().set({ showGame: e.target.checked })} />
          <span>
            Mostrar o jogo que estou jogando
            <small>
              Aparece "🎮 Fortnite" embaixo do seu nome enquanto o jogo estiver aberto. O app olha os programas abertos a
              cada 15 segundos, sem pesar no computador. No Invisível, ninguém vê.
            </small>
          </span>
        </label>
      )}
    </div>
  );
}

function CaptionsTab() {
  const s = useSettings();
  const supported = speechSupported();
  return (
    <div className="form">
      <p className="muted">
        Cada pessoa transcreve a própria fala e o texto aparece para quem ligou as legendas. Sem custo e sem gravação
        no servidor.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={s.captionsView}
          onChange={(e) => s.set({ captionsView: e.target.checked })}
        />
        <span>Mostrar legendas na chamada</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={s.transcribe}
          disabled={!supported}
          onChange={(e) => s.set({ transcribe: e.target.checked })}
        />
        <span>
          Transcrever minha fala
          <small>
            {supported
              ? "Usa o reconhecimento de voz do navegador: no Chrome o áudio vai para o Google; no Edge, para a Microsoft. Nunca transcreve com o microfone desligado."
              : "Seu navegador não suporta. Use Chrome ou Edge para transcrever."}
          </small>
        </span>
      </label>
      <label className="field">
        <span>Idioma da sua fala</span>
        <select value={s.captionsLang} onChange={(e) => s.set({ captionsLang: e.target.value })}>
          <option value="pt-BR">Português (Brasil)</option>
          <option value="pt-PT">Português (Portugal)</option>
          <option value="en-US">Inglês</option>
          <option value="es-ES">Espanhol</option>
        </select>
      </label>
    </div>
  );
}

function AccountTab() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  useEffect(() => {
    void desktop?.appUpdateStatus?.().then((s) => setAppVersion(s?.version ?? null));
  }, []);

  async function change(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      toast.info("Senha alterada. Outros aparelhos conectados foram desconectados.");
    } catch (err) {
      if (err instanceof ApiError) setErrors({ ...err.fields, _: err.message });
      else toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <form className="form" onSubmit={change}>
        <h3>Trocar senha</h3>
        <label className="field" data-invalid={errors.currentPassword ? true : undefined}>
          <span>Senha atual</span>
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
          {errors.currentPassword && <small className="field-error">{errors.currentPassword}</small>}
        </label>
        <label className="field" data-invalid={errors.newPassword ? true : undefined}>
          <span>Nova senha</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={LIMITS.passwordMin}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
          <small className={errors.newPassword ? "field-error" : undefined}>
            {errors.newPassword ?? `Pelo menos ${LIMITS.passwordMin} caracteres`}
          </small>
        </label>
        <button className="btn btn-primary" disabled={busy}>
          Trocar senha
        </button>
      </form>
      <hr />
      <AccountSecurity />
      <hr />
      <button
        type="button"
        className="btn btn-danger"
        onClick={() => {
          useUi.getState().setSettingsOpen(false);
          void logout();
        }}
      >
        Sair da conta
      </button>
      <p className="small-note muted">
        Versão do site: {loadedBuildId() ?? "desenvolvimento"} ·{" "}
        {appVersion && <>Versão do app: {appVersion} · </>}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            useUi.getState().setSettingsOpen(false);
            reopenWhatsNew();
          }}
        >
          O que mudou
        </button>{" "}
        ·{" "}
        <Link to="/termos" onClick={() => useUi.getState().setSettingsOpen(false)}>
          Termos e privacidade
        </Link>
      </p>
    </div>
  );
}
