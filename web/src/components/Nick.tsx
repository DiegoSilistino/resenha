import type { PublicUser } from "@resenha/shared";
import { lookOf, lookVars, type LookUser } from "../lib/look.ts";
import { useApp } from "../state/app.ts";

/** Nome de exibição com o estilo escolhido no perfil (cor, degradê e fonte). Com `rodaId`, o apelido da pessoa na roda. */
export function Nick({
  user,
  className = "",
  fallback = "…",
  rodaId,
}: {
  user: (LookUser & Pick<PublicUser, "displayName"> & { id?: string }) | undefined;
  className?: string;
  fallback?: string;
  rodaId?: string;
}) {
  const nickname = useApp((s) => (rodaId && user?.id ? s.rodas[rodaId]?.nicknames?.[user.id] : undefined));
  return (
    <span
      className={`nick ${className}`}
      data-style={user ? lookOf(user).nickStyle : undefined}
      data-font={user ? lookOf(user).font : undefined}
      data-fx={(user && lookOf(user).nickFx) || undefined}
      style={lookVars(user)}
    >
      {nickname ?? user?.displayName ?? fallback}
    </span>
  );
}
