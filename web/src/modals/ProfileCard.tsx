import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { MoreHorizontal, UserPlus } from "lucide-react";
import { LIMITS, type PublicUser, type UserStatus } from "@resenha/shared";
import { usePopoverDismiss } from "../chat/popover.ts";
import { Avatar } from "../components/Avatar.tsx";
import { CARD_SCENES } from "../components/cards/index.ts";
import { Modal } from "../components/Modal.tsx";
import { MuteButton } from "../components/MuteButton.tsx";
import { Nick } from "../components/Nick.tsx";
import { ReportDialog } from "../components/ReportDialog.tsx";
import { useUserMenu } from "../components/UserMenu.tsx";
import { api } from "../lib/api.ts";
import { bannerImageStyle, lookOf, lookVars, shownStatus, STATUS, statusLine, type ShownStatus } from "../lib/look.ts";
import { callFriend, openConversationWith, toggleBlock } from "../lib/social.ts";
import { FriendRequestActions } from "../pages/FriendsPage.tsx";
import { useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";

const closeProfile = () => useUi.getState().openProfile(null);

/**
 * Cartão de quem foi clicado (avatar ou nome): um balão ao lado do clique; clicar na foto abre o perfil no
 * meio da tela, como no Discord. No seu, dá para trocar o status e ir personalizar.
 */
export function ProfileCard() {
  const id = useUi((s) => s.profileId);
  const anchor = useUi((s) => s.profileAnchor);
  const user = useApp((s) => (id ? s.users[id] : undefined));
  const meId = useApp((s) => (s.me ? s.me.id : null));
  const online = useApp((s) => (id ? !!s.online[id] : false));
  const game = useApp((s) => (id ? s.games[id] : undefined));
  if (!id || !user) return null;
  const isMe = id === meId;
  const title = `Perfil de ${user.displayName}`;
  // o seu perfil abre sempre no meio (com o status e os ajustes); o dos outros, no balão
  const popover = isMe ? null : anchor;

  const card = (
    <ProfileCardView
      user={user}
      shown={shownStatus(user, online, isMe)}
      game={game}
      onAvatarClick={popover ? () => useUi.getState().openProfile(id) : undefined}
      bannerActions={popover ? <BannerActions userId={id} /> : undefined}
    >
      {isMe && (
        <>
          <StatusPicker current={user.status} />
          <div className="profile-actions profile-actions-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                closeProfile();
                useUi.getState().setSettingsOpen(true, "profile");
              }}
            >
              Personalizar
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                closeProfile();
                useUi.getState().setSettingsOpen(true, "audio");
              }}
            >
              Configurações
            </button>
            {user.role === "admin" && (
              <button
                type="button"
                className="btn btn-outline profile-admin"
                onClick={() => {
                  closeProfile();
                  useUi.getState().setAdminOpen(true);
                }}
              >
                Administrar o site
              </button>
            )}
          </div>
        </>
      )}
      {!isMe &&
        !user.removed &&
        (popover ? (
          <PopoverActions userId={id} username={user.username} />
        ) : (
          <OtherActions userId={id} name={user.displayName} onDone={closeProfile} />
        ))}
    </ProfileCardView>
  );

  return popover ? (
    <ProfilePopover anchor={popover} title={title}>
      {card}
    </ProfilePopover>
  ) : (
    <Modal title={title} onClose={closeProfile} bare>
      {card}
    </Modal>
  );
}

/**
 * O balão: um <dialog> comum (sem escurecer a tela) ao lado de onde clicaram. Sendo <dialog>, o menu de
 * silenciar e a janela de denúncia abrem dentro dele, então clicar neles não conta como clique fora.
 */
function ProfilePopover({ anchor, title, children }: { anchor: HTMLElement; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    if (!el.open) el.show();
    const r = anchor.getBoundingClientRect();
    const { width, height } = el.getBoundingClientRect();
    // do lado com mais espaço: à esquerda da lista de membros, à direita do autor da mensagem
    const left = innerWidth - r.right >= r.left ? r.right + 8 : r.left - 8 - width;
    setPos({
      top: Math.max(8, Math.min(r.top, innerHeight - height - 8)),
      left: Math.max(8, Math.min(left, innerWidth - width - 8)),
    });
  }, [anchor]);
  usePopoverDismiss(ref, anchor, closeProfile);

  return createPortal(
    <dialog
      ref={ref}
      className="profile-popover"
      aria-label={title}
      // sem esconder antes de posicionar: escondido, o show() não leva o foco para dentro (e o Esc não chega)
      style={pos ?? undefined}
      onKeyDown={(e) => {
        // o Esc da janela de denúncia (aberta daqui) fecha só ela
        if (e.key !== "Escape" || (e.target as Element).closest("dialog") !== e.currentTarget) return;
        closeProfile();
        anchor.focus();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}

/** No balão, como no Discord: adicionar amigo (se ainda não é) e o "…" com o menu da pessoa. */
function BannerActions({ userId }: { userId: string }) {
  const user = useApp((s) => s.users[userId]);
  const canAdd = useApp((s) => !s.friends[userId] && !s.blocked.includes(userId));
  const userMenu = useUserMenu();
  if (!user) return null;
  const add = () =>
    api
      .addFriend(`@${user.username}`)
      .then(() => toast.info(`Pedido de amizade enviado para ${user.displayName}.`))
      .catch((err: unknown) => toast.fromError(err));
  return (
    <div className="profile-banner-actions">
      {canAdd && (
        <button type="button" className="profile-banner-btn" onClick={() => void add()} aria-label="Adicionar amigo" title="Adicionar amigo">
          <UserPlus size={18} />
        </button>
      )}
      <button
        type="button"
        className="profile-banner-btn"
        onClick={(e) => userMenu.open(e, userId)}
        aria-haspopup="menu"
        aria-label="Mais opções"
        title="Mais opções"
      >
        <MoreHorizontal size={18} />
      </button>
      {userMenu.menu}
    </div>
  );
}

/** Embaixo do balão: conversar direto (amigos), o pedido de amizade pendente ou o aviso do bloqueio. */
function PopoverActions({ userId, username }: { userId: string; username: string }) {
  const blocked = useApp((s) => s.blocked.includes(userId));
  const entry = useApp((s) => s.friends[userId]);
  if (blocked) return <p className="muted small-note">{BLOCKED_NOTE}</p>;
  if (entry?.status === "friend") return <QuickMessage userId={userId} username={username} />;
  return entry ? <FriendRequestActions entry={entry} /> : null;
}

/** "Conversar com @fulano": o Enter abre a conversa e já manda o que foi escrito. */
function QuickMessage({ userId, username }: { userId: string; username: string }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const conversation = await openConversationWith([userId], navigate);
    try {
      if (!conversation) return;
      if (text.trim()) await api.sendMessage(conversation.id, text.trim(), []);
      closeProfile();
    } catch (err) {
      toast.fromError(err); // o texto fica no campo para tentar de novo
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void send(e)}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Conversar com @${username}`}
        aria-label={`Mensagem para @${username}`}
        maxLength={LIMITS.messageMax}
        disabled={busy}
      />
    </form>
  );
}

const BLOCKED_NOTE = "Você bloqueou essa pessoa: as mensagens dela ficam escondidas e vocês não conversam no privado.";

/** No cartão de outra pessoa: amizade (ou o aviso do bloqueio) e, discretos embaixo, bloquear e denunciar. */
function OtherActions({ userId, name, onDone }: { userId: string; name: string; onDone(): void }) {
  const blocked = useApp((s) => s.blocked.includes(userId));
  const [reporting, setReporting] = useState(false);

  return (
    <>
      {blocked ? <p className="muted small-note">{BLOCKED_NOTE}</p> : <FriendActions userId={userId} onDone={onDone} />}
      <div className="profile-safety">
        <MuteButton id={userId} name={name} className="link-btn" text />
        <button type="button" className="link-btn" onClick={() => void toggleBlock(userId, name, blocked)}>
          {blocked ? "Desbloquear" : "Bloquear"}
        </button>
        <button type="button" className="link-btn" onClick={() => setReporting(true)}>
          Denunciar
        </button>
      </div>
      {reporting && <ReportDialog userId={userId} name={name} onClose={() => setReporting(false)} />}
    </>
  );
}

/** Conversar e ligar (amigos) ou o pedido de amizade. */
function FriendActions({ userId, onDone }: { userId: string; onDone(): void }) {
  const entry = useApp((s) => s.friends[userId]);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }

  if (entry?.status === "friend") {
    return (
      <div className="profile-actions profile-actions-wrap">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onDone();
            void openConversationWith([userId], navigate);
          }}
        >
          Mensagem
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            onDone();
            void callFriend(userId, navigate);
          }}
        >
          Ligar
        </button>
        <button
          type="button"
          className="btn btn-small btn-ghost profile-unfriend"
          disabled={busy}
          onClick={() => confirm("Desfazer a amizade?") && void run(() => api.removeFriend(userId))}
        >
          Desfazer amizade
        </button>
      </div>
    );
  }
  if (entry) return <FriendRequestActions entry={entry} />;
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={busy}
      onClick={() => void run(() => api.addFriend(`@${useApp.getState().users[userId]?.username ?? ""}`))}
    >
      Adicionar amigo
    </button>
  );
}

type CardUser = Pick<
  PublicUser,
  "displayName" | "username" | "tag" | "avatarColor" | "avatarUrl" | "status" | "activity" | "note" | "look" | "bannerUrl"
>;

/** O cartão em si: também serve de prévia ao vivo na tela de personalizar (aí sem o jogo, para ver a atividade). */
export function ProfileCardView({
  user,
  shown,
  game,
  onAvatarClick,
  bannerActions,
  children,
}: {
  user: CardUser;
  shown: ShownStatus;
  game?: string;
  /** No balão: a foto escurece ao passar o mouse e abre o perfil no meio da tela. */
  onAvatarClick?: () => void;
  /** Botões redondos no canto da capa (no balão, como no Discord). */
  bannerActions?: ReactNode;
  children?: ReactNode;
}) {
  const look = lookOf(user);
  const image = look.banner === "imagem" && user.bannerUrl;
  // cena animada da loja: passa por cima da capa e por baixo do texto (veja .profile-card[data-card-fx] no CSS)
  const Scene = look.cardFx ? CARD_SCENES[look.cardFx] : undefined;
  const avatar = <Avatar user={user} size={84} online={shown !== "offline"} />;
  return (
    <div className="profile-card" data-two={look.twoTone || undefined} data-card-fx={look.cardFx || undefined} style={lookVars(user)}>
      {Scene && <Scene />}
      <div className="profile-banner">
        {image && <img src={image} alt="" style={bannerImageStyle(look)} />}
        {bannerActions}
      </div>
      <div className="profile-card-body">
        {onAvatarClick ? (
          <button type="button" className="profile-avatar profile-avatar-open" onClick={onAvatarClick} aria-label="Ver perfil">
            {avatar}
          </button>
        ) : (
          <span className="profile-avatar">{avatar}</span>
        )}
        <div className="profile-names">
          <span className="profile-nick-row">
            <Nick user={user} className="profile-nick" />
            <span className="profile-handle">#{user.tag}</span>
          </span>
          <span className="profile-sub-handle mono-label">@{user.username}</span>
          <span className="profile-sub">
            <span className="status-dot" style={{ background: STATUS[shown].color }} aria-hidden="true" />
            {statusLine(user, shown, game)}
          </span>
        </div>
        {user.note && (
          <div className="profile-note">
            <span className="mono-label">recado</span>
            <span>{user.note}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

const STATUS_CHOICES: UserStatus[] = ["online", "ausente", "ocupado", "invisivel"];

function StatusPicker({ current }: { current: UserStatus }) {
  const [busy, setBusy] = useState(false);
  async function pick(status: UserStatus) {
    if (status === current || busy) return;
    setBusy(true);
    try {
      const { me } = await api.updateMe({ status });
      useApp.getState().setMe(me);
    } catch (err) {
      toast.fromError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="profile-status">
      <span className="mono-label">seu status</span>
      <div className="status-grid" role="radiogroup" aria-label="Seu status">
        {STATUS_CHOICES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={s === current}
            className="status-option"
            disabled={busy}
            onClick={() => void pick(s)}
          >
            <span className="status-dot" style={{ background: STATUS[s].color }} aria-hidden="true" />
            {STATUS[s].label}
          </button>
        ))}
      </div>
      <small className="muted">No Invisível você some de "Online agora".</small>
    </div>
  );
}
