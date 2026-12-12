import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useNavigate } from "react-router";
import {
  CalendarDays,
  ChevronDown,
  Ellipsis,
  HeadphoneOff,
  LayoutGrid,
  Lock,
  MessageSquare,
  MicOff,
  Plus,
  Settings2,
  ShieldAlert,
  Video,
} from "lucide-react";
import type { Channel, ChannelKind, Me, Roda, VoiceMember } from "@resenha/shared";
import { Avatar } from "../components/Avatar.tsx";
import { MuteButton, useMuteContextMenu } from "../components/MuteButton.tsx";
import { placePopover, usePopoverDismiss } from "../chat/popover.ts";
import { prefetchMessages } from "../chat/prefetch.ts";
import { eventWhen, initials } from "../lib/format.ts";
import { bannerImageStyle } from "../lib/look.ts";
import { leaveRoda, moveRoom } from "../lib/rodas.ts";
import { isRodaOwner, rodaColor, rodaPerms, useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { useUi } from "../state/ui.ts";
import { joinVoice, preloadVoice, useVoice } from "../voice/controller.ts";
import { useVoiceModTarget, VoiceModActions } from "../voice/VoiceModActions.tsx";

/** Erro novo no painel do admin que ele ainda não viu. */
export function useAdminBadge() {
  const isAdmin = useApp((s) => !!s.me && s.me.role === "admin");
  const newErrors = useApp((s) => s.latestErrorId) > useSettings((s) => s.errorsSeenId);
  // feedback novo (só o criador do site recebe) também acende o aviso
  const newFeedback = (useApp((s) => s.latestFeedbackId) ?? 0) > useSettings((s) => s.feedbackSeenId);
  // denúncia em aberto fica acesa até alguém resolver
  const openReports = useApp((s) => s.openReports) > 0;
  return { isAdmin, newErrors: isAdmin && (newErrors || newFeedback || openReports) };
}

/** Ícone da roda: a foto dela ou, sem foto, um quadradinho na cor dela com as iniciais. */
export function RodaBadge({ roda, size = 38 }: { roda: Pick<Roda, "name" | "hue" | "iconUrl">; size?: number }) {
  if (roda.iconUrl) {
    return <img className="roda-badge" src={roda.iconUrl} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="roda-badge"
      style={{ background: rodaColor(roda.hue), width: size, height: size, lineHeight: `${size}px`, fontSize: size * 0.32 }}
      aria-hidden="true"
    >
      {initials(roda.name)}
    </span>
  );
}

/** Quem pode abrir os Ajustes da roda: o dono e quem convida, expulsa ou mexe nas salas. */
export function canManageRoda(roda: Roda | undefined, me: Me | null | false): boolean {
  const perms = rodaPerms(roda, me);
  return isRodaOwner(roda, me) || perms.has("convidar") || perms.has("expulsar") || perms.has("salas");
}

/** Painel das salas da roda, na coluna lateral (no celular, na gaveta que abre pelo botão do topo). */
export function Sidebar({ rodaId }: { rodaId: string }) {
  const roda = useApp((s) => s.rodas[rodaId]);
  const me = useApp((s) => s.me);
  const channels = useApp((s) => s.channels).filter((c) => c.rodaId === rodaId);
  const { isAdmin, newErrors } = useAdminBadge();
  const roomDrag = useRoomDrag(rodaId);
  const muteMenu = useMuteContextMenu(rodaId, roda?.name ?? "");
  if (!roda) return null;
  const canRooms = rodaPerms(roda, me).has("salas");
  // salas sem categoria nos grupos de texto e voz; cada categoria vira um grupo com o nome dela
  const categories = roda.categories ?? [];
  const loose = channels.filter((c) => !c.categoryId || !categories.some((k) => k.id === c.categoryId));
  const text = loose.filter((c) => c.kind === "text");
  const voice = loose.filter((c) => c.kind === "voice");
  const next = nextEvent(roda);

  return (
    <nav className="side-roda" aria-label={`Salas de ${roda.name}`}>
      {roda.bannerUrl && (
        <div className="sidebar-banner">
          <img src={roda.bannerUrl} alt="" style={bannerImageStyle(roda)} />
        </div>
      )}
      <header className="sidebar-header" onContextMenu={muteMenu.onContextMenu}>
        <RodaMenu roda={roda} />
        {muteMenu.menu}
        <MuteButton id={roda.id} name={roda.name} levels className="icon-btn" size={18} />
        {isAdmin && newErrors && (
          <button
            type="button"
            className="icon-btn admin-btn"
            data-badge
            onClick={() => useUi.getState().setAdminOpen(true)}
            aria-label="Administrar o site (tem novidade)"
            title="Administrar o site: tem novidade"
          >
            <ShieldAlert size={18} />
          </button>
        )}
      </header>

      <div className="channel-groups">
        <ul className="channel-list">
          <li className="channel-item">
            <NavLink to={`/r/${roda.id}`} end className="channel-link">
              <LayoutGrid size={15} className="channel-icon" aria-hidden="true" />
              <span className="channel-name">Visão geral</span>
              {roda.requests.length > 0 && rodaPerms(roda, me).has("convidar") && (
                <span className="tab-badge" aria-label={`${roda.requests.length} pedidos para entrar`}>
                  {roda.requests.length}
                </span>
              )}
            </NavLink>
          </li>
          {next && (
            <li className="channel-item">
              <Link to={`/r/${roda.id}`} className="channel-link channel-event" title={`${next.title}: ver na Visão geral`}>
                <CalendarDays size={15} className="channel-icon" aria-hidden="true" />
                <span className="channel-name">{next.title}</span>
                <span className="mono-label">{eventWhen(next.startsAt)}</span>
              </Link>
            </li>
          )}
        </ul>
        <section>
          <GroupTitle title="texto" add={canRooms ? { rodaId: roda.id, kind: "text" } : null} />
          <ul className="channel-list">
            {text.map((c) => (
              <TextChannelItem key={c.id} channel={c} canEdit={canRooms} drag={canRooms ? roomDrag(c) : undefined} />
            ))}
          </ul>
        </section>
        <section>
          <GroupTitle title="voz" add={canRooms ? { rodaId: roda.id, kind: "voice" } : null} />
          <ul className="channel-list">
            {voice.map((c) => (
              <VoiceChannelItem key={c.id} channel={c} canEdit={canRooms} drag={canRooms ? roomDrag(c) : undefined} />
            ))}
          </ul>
        </section>
        {categories.map((cat) => {
          const rooms = channels.filter((c) => c.categoryId === cat.id);
          if (rooms.length === 0) return null;
          return (
            <section key={cat.id}>
              <GroupTitle title={cat.name} add={null} />
              <ul className="channel-list">
                {rooms
                  .filter((c) => c.kind === "text")
                  .map((c) => (
                    <TextChannelItem key={c.id} channel={c} canEdit={canRooms} drag={canRooms ? roomDrag(c) : undefined} />
                  ))}
                {rooms
                  .filter((c) => c.kind === "voice")
                  .map((c) => (
                    <VoiceChannelItem key={c.id} channel={c} canEdit={canRooms} drag={canRooms ? roomDrag(c) : undefined} />
                  ))}
              </ul>
            </section>
          );
        })}
      </div>
    </nav>
  );
}

/** O próximo evento da roda (ou o que começou há pouco), para lembrar na lista de salas. */
function nextEvent(roda: Roda) {
  return [...(roda.events ?? [])].sort((a, b) => a.startsAt - b.startsAt)[0];
}

const MENU_WIDTH = 248;

/** O nome da roda no topo da lista abre o menu dela: Visão geral, convidar, apelido, ajustes e sair. */
function RodaMenu({ roda }: { roda: Roda }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        type="button"
        className="roda-menu-btn"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <span className="roda-menu-name">{roda.name}</span>
        <ChevronDown size={18} className="roda-menu-chevron" aria-hidden="true" />
      </button>
      {anchor && <RodaMenuPanel roda={roda} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

function RodaMenuPanel({ roda, anchor, onClose }: { roda: Roda; anchor: HTMLElement; onClose(): void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const me = useApp((s) => s.me);
  const navigate = useNavigate();
  usePopoverDismiss(panel, anchor, onClose);
  const perms = rodaPerms(roda, me);
  const owner = isRodaOwner(roda, me);

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const place = placePopover(anchor, MENU_WIDTH, panel.current?.offsetHeight ?? 0);
    setPos({ top: place.top, left: Math.max(8, Math.min(r.left, innerWidth - MENU_WIDTH - 8)) });
    panel.current?.querySelector("button")?.focus();
  }, [anchor]);

  const done = (task: () => unknown) => {
    onClose();
    void task();
  };
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      anchor.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...panel.current!.querySelectorAll("button")];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    }
  }

  return createPortal(
    <div
      ref={panel}
      className="mute-menu tile-menu roda-menu"
      role="menu"
      aria-label={`Opções de ${roda.name}`}
      style={{ ...(pos ?? { top: anchor.getBoundingClientRect().bottom + 6, left: anchor.getBoundingClientRect().left }), width: MENU_WIDTH }}
      onKeyDown={onKeyDown}
    >
      <button type="button" role="menuitem" onClick={() => done(() => navigate(`/r/${roda.id}`))}>
        Visão geral
      </button>
      {perms.has("convidar") && (
        <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().setInviteRoda(roda.id))}>
          Convidar amigos
        </button>
      )}
      <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().setNicknameRoda(roda.id))}>
        Seu apelido nesta roda
      </button>
      {canManageRoda(roda, me) && (
        <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().openRodaSettings(roda.id))}>
          Ajustes da roda
        </button>
      )}
      {!owner && (
        <>
          <hr />
          <button type="button" role="menuitem" data-danger onClick={() => done(() => leaveRoda(roda, navigate))}>
            Sair da roda
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

function GroupTitle({ title, add }: { title: string; add: { rodaId: string; kind: "text" | "voice" } | null }) {
  const label = add?.kind === "voice" ? "Nova sala de voz" : "Nova sala de texto";
  return (
    <div className="group-head">
      <h2 className="mono-label">{title}</h2>
      {add && (
        <button
          type="button"
          className="icon-btn icon-btn-round"
          onClick={() => useUi.getState().setNewRoom(add)}
          aria-label={label}
          title={label}
        >
          <Plus size={16} />
        </button>
      )}
    </div>
  );
}

/** Três barrinhas de "som": acesas quando tem gente na sala. */
export function VoiceBars({ on }: { on: boolean }) {
  return (
    <span className="voice-bars" data-on={on || undefined} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/** Segurar e arrastar uma sala para outro lugar do mesmo grupo (texto com texto, voz com voz), como no Discord. */
function useRoomDrag(rodaId: string) {
  const [drag, setDrag] = useState<{ id: string; kind: ChannelKind; over?: string; after?: boolean } | null>(null);
  return (c: Channel) => ({
    draggable: true,
    "data-dragging": drag?.id === c.id || undefined,
    "data-drop": drag?.over === c.id && drag.id !== c.id ? (drag.after ? "after" : "before") : undefined,
    onDragStart: (e: DragEvent<HTMLLIElement>) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", c.name);
      setDrag({ id: c.id, kind: c.kind });
    },
    onDragOver: (e: DragEvent<HTMLLIElement>) => {
      if (drag?.kind !== c.kind) return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > box.top + box.height / 2;
      if (drag.over !== c.id || drag.after !== after) setDrag({ ...drag, over: c.id, after });
    },
    onDrop: (e: DragEvent<HTMLLIElement>) => {
      e.preventDefault();
      if (drag?.over) void moveRoom(rodaId, drag.id, drag.over, !!drag.after);
      setDrag(null);
    },
    onDragEnd: () => setDrag(null),
  });
}
type RoomDragProps = ReturnType<ReturnType<typeof useRoomDrag>>;

/** Engrenagem que aparece ao passar o mouse: abre os Ajustes da roda direto em Salas (renomear/apagar). */
function EditRoomButton({ channel }: { channel: Channel }) {
  return (
    <button
      type="button"
      className="icon-btn room-edit"
      aria-label={`Editar ${channel.name}`}
      title="Editar sala"
      onClick={() => useUi.getState().openRodaSettings(channel.rodaId!, "salas")}
    >
      <Settings2 size={15} />
    </button>
  );
}

function TextChannelItem({ channel, canEdit, drag }: { channel: Channel; canEdit: boolean; drag?: RoomDragProps }) {
  const unread = useApp((s) => !!s.unread[channel.id]);
  const mentions = useApp((s) => s.mentions[channel.id] ?? 0);
  return (
    <li className="channel-item" data-editable={canEdit || undefined} {...drag}>
      <NavLink
        to={`/c/${channel.id}`}
        className="channel-link"
        data-unread={unread || undefined}
        onPointerEnter={() => prefetchMessages(channel.id)}
      >
        <span className="channel-hash" aria-hidden="true">
          #
        </span>
        <span className="channel-name">{channel.name}</span>
        {channel.roleIds && <Lock size={12} className="channel-lock" aria-label="só para alguns cargos" />}
        {mentions > 0 ? (
          <span className="mention-badge" aria-label={`${mentions} ${mentions === 1 ? "menção" : "menções"} a você`}>
            {mentions > 99 ? "99+" : mentions}
          </span>
        ) : (
          unread && <span className="unread-dot" aria-label="mensagens novas" />
        )}
      </NavLink>
      {canEdit && <EditRoomButton channel={channel} />}
    </li>
  );
}

function VoiceChannelItem({ channel, canEdit, drag }: { channel: Channel; canEdit: boolean; drag?: RoomDragProps }) {
  const members = useApp((s) => s.voice[channel.id]) ?? [];
  const navigate = useNavigate();
  const connectedHere = useVoice((s) => s.channelId === channel.id && s.status !== "idle");
  const unread = useApp((s) => !!s.unread[channel.id]);
  const mentions = useApp((s) => s.mentions[channel.id] ?? 0);

  return (
    <li className="voice-channel channel-item" data-editable={canEdit || undefined} {...drag}>
      <NavLink
        to={`/c/${channel.id}`}
        className="channel-link"
        data-connected={connectedHere || undefined}
        data-unread={unread || undefined}
        onPointerEnter={preloadVoice}
        onClick={(e) => {
          e.preventDefault();
          navigate(`/c/${channel.id}`);
          void joinVoice(channel.id);
        }}
      >
        <VoiceBars on={members.length > 0} />
        <span className="channel-name">{channel.name}</span>
        {channel.roleIds && <Lock size={12} className="channel-lock" aria-label="só para alguns cargos" />}
        {mentions > 0 ? (
          <span className="mention-badge" aria-label={`${mentions} ${mentions === 1 ? "menção" : "menções"} a você no chat`}>
            {mentions > 99 ? "99+" : mentions}
          </span>
        ) : unread ? (
          <span className="unread-dot" aria-label="mensagens novas no chat" />
        ) : (
          (members.length > 0 || channel.userLimit) && (
            <span className="channel-count" title={channel.userLimit ? `Limite de ${channel.userLimit} pessoas` : undefined}>
              {channel.userLimit ? `${members.length}/${channel.userLimit}` : members.length}
            </span>
          )
        )}
      </NavLink>
      {/* Ler o chat do canal sem entrar na chamada */}
      <button
        type="button"
        className="icon-btn voice-chat-link"
        aria-label={`Abrir o chat de ${channel.name} sem entrar na chamada`}
        title="Abrir o chat sem entrar"
        onPointerEnter={preloadVoice}
        onClick={() => {
          useSettings.getState().set({ voiceChatOpen: true });
          navigate(`/c/${channel.id}`, { state: { openChat: true } });
        }}
      >
        <MessageSquare size={15} />
      </button>
      {canEdit && <EditRoomButton channel={channel} />}
      {members.length > 0 && (
        <ul className="voice-members" aria-label={`Pessoas em ${channel.name}`}>
          {members.map((m) => (
            <VoiceMemberItem key={m.userId} member={m} channelId={channel.id} />
          ))}
        </ul>
      )}
    </li>
  );
}

function VoiceMemberItem({ member, channelId }: { member: VoiceMember; channelId: string }) {
  const user = useApp((s) => s.users[member.userId]);
  const speaking = useVoice((s) => !!s.speaking[member.userId]);
  const canModerate = !!useVoiceModTarget(channelId, member.userId);
  return (
    <li className="voice-member">
      <Avatar user={user} size={22} speaking={speaking} />
      <span className="voice-member-name">{user?.displayName ?? "…"}</span>
      <span className="voice-member-flags">
        {member.streaming && <span className="live-chip" title="Compartilhando a tela">ao vivo</span>}
        {member.video && <Video size={14} aria-label="câmera ligada" />}
        {member.serverDeafened || member.deafened ? (
          <HeadphoneOff size={14} data-forced={member.serverDeafened || undefined} aria-label={member.serverDeafened ? "sem som pela moderação" : "ensurdecido"} />
        ) : member.serverMuted || member.muted ? (
          <MicOff size={14} data-forced={member.serverMuted || undefined} aria-label={member.serverMuted ? "microfone desligado pela moderação" : "microfone desligado"} />
        ) : null}
      </span>
      {canModerate && (
        <details className="voice-mod">
          <summary className="icon-btn" aria-label={`Moderar ${user?.displayName ?? ""}`} title="Moderar">
            <Ellipsis size={15} />
          </summary>
          <div className="voice-mod-menu">
            <VoiceModActions channelId={channelId} userId={member.userId} />
          </div>
        </details>
      )}
    </li>
  );
}
