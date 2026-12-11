import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { ChevronRight } from "lucide-react";
import type { Roda } from "@resenha/shared";
import { usePopoverDismiss } from "../chat/popover.ts";
import { api } from "../lib/api.ts";
import { callFriend, openConversationWith, sendRodaInvite, toggleBlock } from "../lib/social.ts";
import { rodaPerms, useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";
import { useUi } from "../state/ui.ts";

const WIDTH = 240;

type Open = { userId: string; anchor: HTMLElement; at: { x: number; y: number } };

/** Clique direito numa pessoa (ou o "…" do balão do perfil): abre o menu dela ali, como no Discord. */
export function useUserMenu() {
  const [open, setOpen] = useState<Open | null>(null);
  return {
    open(e: MouseEvent<HTMLElement>, userId: string) {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      // pelo teclado (Shift+F10, Enter no "…") não há mouse: o menu sai colado embaixo do elemento
      setOpen({ userId, anchor: e.currentTarget, at: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left, y: r.bottom } });
    },
    menu: open && <UserMenu {...open} onClose={() => setOpen(null)} />,
  };
}

function UserMenu({ userId, anchor, at, onClose }: Open & { onClose(): void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const navigate = useNavigate();
  const me = useApp((s) => s.me);
  const user = useApp((s) => s.users[userId]);
  const entry = useApp((s) => s.friends[userId]);
  const blocked = useApp((s) => s.blocked.includes(userId));
  const rodas = useApp((s) => s.rodas);
  usePopoverDismiss(panel, anchor, onClose);

  useLayoutEffect(() => {
    const h = panel.current?.offsetHeight ?? 0;
    setPos({ top: Math.max(8, Math.min(at.y, innerHeight - h - 8)), left: Math.max(8, Math.min(at.x, innerWidth - WIDTH - 8)) });
    panel.current?.querySelector("button")?.focus();
  }, [at]);

  if (!me || !user || user.removed) return null;
  const self = userId === me.id;
  const friend = entry?.status === "friend";
  const invitable = friend ? Object.values(rodas).filter((r) => !(userId in r.members) && rodaPerms(r, me).has("convidar")) : [];
  // perto da borda direita, o submenu abre para a esquerda
  const flip = !!pos && pos.left + WIDTH * 2 > innerWidth;

  const done = (task: () => unknown) => {
    onClose();
    void task();
  };
  const run = (task: Promise<unknown>, ok?: string) =>
    task.then(() => ok && toast.info(ok)).catch((err: unknown) => toast.fromError(err));

  async function invite(roda: Roda) {
    const { invite } = await api.createRodaInvite(roda.id, { expiresInMinutes: 60 * 24 * 7, maxUses: 1, approval: false });
    await sendRodaInvite(roda.name, invite.url, userId);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault(); // dentro do balão do perfil, o Esc fecharia o balão junto
      e.stopPropagation();
      onClose();
      anchor.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // só os itens à vista: o submenu fechado não entra na conta
      const items = [...panel.current!.querySelectorAll("button")].filter((b) => b.getClientRects().length > 0);
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    }
  }

  return createPortal(
    <div
      ref={panel}
      className="mute-menu tile-menu"
      role="menu"
      aria-label={`Opções de ${user.displayName}`}
      data-flip={flip || undefined}
      // nasce no ponto do clique e só é ajustado antes de aparecer: escondido, o foco não entraria no menu
      style={{ ...(pos ?? { top: at.y, left: at.x }), width: WIDTH }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation(); // pelo portal, o evento subiria até a linha e reabriria o menu
      }}
    >
      <button type="button" role="menuitem" onClick={() => done(() => useUi.getState().openProfile(userId))}>
        Perfil
      </button>
      {friend && (
        <>
          <button type="button" role="menuitem" onClick={() => done(() => openConversationWith([userId], navigate))}>
            Mensagem
          </button>
          <button type="button" role="menuitem" onClick={() => done(() => callFriend(userId, navigate))}>
            Iniciar chamada
          </button>
        </>
      )}
      {!self && (
        <>
          <hr />
          {invitable.length > 0 && (
            <Submenu label="Convidar para a roda">
              {invitable.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="menuitem"
                  onClick={() => done(() => run(invite(r), `Convite para ${r.name} enviado no privado de ${user.displayName}.`))}
                >
                  {r.name}
                </button>
              ))}
            </Submenu>
          )}
          {friend ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => done(() => confirm(`Desfazer a amizade com ${user.displayName}?`) && run(api.removeFriend(userId)))}
            >
              Desfazer amizade
            </button>
          ) : (
            !entry &&
            !blocked && (
              <button
                type="button"
                role="menuitem"
                onClick={() => done(() => run(api.addFriend(`@${user.username}`), `Pedido de amizade enviado para ${user.displayName}.`))}
              >
                Adicionar amigo
              </button>
            )
          )}
          <button type="button" role="menuitem" data-danger={!blocked || undefined} onClick={() => done(() => toggleBlock(userId, user.displayName, blocked))}>
            {blocked ? "Desbloquear" : "Bloquear"}
          </button>
        </>
      )}
    </div>,
    // no balão do perfil (um <dialog>), o menu abre dentro dele: clicar no menu não conta como clique fora
    anchor.closest("dialog") ?? document.body,
  );
}

/** Item com seta que abre a lista ao lado (passando o mouse, ou no foco pelo teclado e no toque). */
export function Submenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tile-menu-sub">
      <button type="button" role="menuitem" aria-haspopup="menu">
        {label}
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <div className="mute-menu tile-menu-flyout" role="menu" aria-label={label}>
        {children}
      </div>
    </div>
  );
}
