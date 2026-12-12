import { Volume2 } from "lucide-react";
import { Avatar } from "../components/Avatar.tsx";
import { Nick } from "../components/Nick.tsx";
import { useUserMenu } from "../components/UserMenu.tsx";
import { bannerImageStyle, gameLine, lookOf } from "../lib/look.ts";
import { useApp } from "../state/app.ts";
import { useUi } from "../state/ui.ts";

/**
 * "Quem está aqui": por cargo (na ordem dos cargos), online antes de quem está fora. Na página da roda é um
 * cartão; com `column`, a coluna ao lado das salas de texto (some em tela estreita).
 */
export function MemberList({ rodaId, column = false }: { rodaId: string; column?: boolean }) {
  const roda = useApp((s) => s.rodas[rodaId]);
  const users = useApp((s) => s.users);
  const online = useApp((s) => s.online);
  const games = useApp((s) => s.games);
  const voice = useApp((s) => s.voice);
  const userMenu = useUserMenu();
  if (!roda) return null;

  const inVoice = new Set(Object.values(voice).flatMap((members) => members.map((m) => m.userId)));
  const groups = roda.roles
    .map((role) => ({
      role,
      people: Object.entries(roda.members)
        .filter(([uid, rid]) => rid === role.id && users[uid] && !users[uid].removed)
        .map(([uid]) => users[uid]!)
        .sort((a, b) => Number(!!online[b.id]) - Number(!!online[a.id]) || a.displayName.localeCompare(b.displayName, "pt-BR")),
    }))
    .filter((g) => g.people.length > 0);

  return (
    <aside className={`members card${column ? " members-col" : ""}`} aria-labelledby={`members-title-${rodaId}`}>
      <h2 id={`members-title-${rodaId}`} className="card-title">
        Quem está aqui
      </h2>
      {groups.map(({ role, people }) => (
        <section key={role.id}>
          <h3 className="mono-label" style={{ color: role.color }}>
            {role.name} · {people.length}
          </h3>
          <ul className="member-list">
            {people.map((u) => {
              // a capa do perfil (imagem ou GIF) aparece no fundo da linha, sem precisar abrir o cartão
              const look = lookOf(u);
              const banner = look.banner === "imagem" ? u.bannerUrl : null;
              const game = games[u.id];
              const sub = online[u.id] && (game ? gameLine(game) : u.activity);
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    className="member"
                    data-offline={!online[u.id] || undefined}
                    data-banner={banner ? true : undefined}
                    onClick={(e) => useUi.getState().openProfile(u.id, e.currentTarget)}
                    onContextMenu={(e) => userMenu.open(e, u.id)}
                  >
                    {banner && (
                      <span className="member-banner">
                        <img src={banner} alt="" style={bannerImageStyle(look)} />
                      </span>
                    )}
                    <Avatar user={u} size={32} online={!!online[u.id]} />
                    <span className="member-names">
                      <Nick user={u} className="member-name" rodaId={rodaId} />
                      {sub && <span className="member-activity">{sub}</span>}
                    </span>
                    {inVoice.has(u.id) && <Volume2 size={14} className="member-voice" aria-label="em uma chamada" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {userMenu.menu}
    </aside>
  );
}
