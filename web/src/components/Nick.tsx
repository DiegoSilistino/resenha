import type { CSSProperties } from "react";
import type { PublicUser } from "@resenha/shared";
import { lookOf, lookVars, type LookUser } from "../lib/look.ts";
import { useApp } from "../state/app.ts";
import { NICK_FX, graphemes } from "./nicks/index.tsx";

/**
 * Nome letra a letra, agrupado por palavra (.w): a linha só quebra nos espaços, como texto comum, e a palavra
 * maior que a caixa quebra por dentro em vez de vazar. O brilho e as cópias usam a mesma montagem, então quebram
 * no mesmo lugar. `--i` conta as letras do nome inteiro (os atrasos das animações seguem a ordem do nome).
 */
function spell(text: string, className: string) {
  let i = 0;
  return text.split(/(\s+)/).map((part, w) =>
    w % 2 ? (
      part
    ) : part ? (
      <span key={w} className="w">
        {graphemes(part).map((ch) => (
          <span key={i} className={className} style={{ "--i": i++ } as CSSProperties}>
            {ch}
          </span>
        ))}
      </span>
    ) : null,
  );
}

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
  const text = nickname ?? user?.displayName ?? fallback;
  const fx = (user && lookOf(user).nickFx) || undefined;
  const def = fx ? NICK_FX[fx] : undefined;
  return (
    <span
      className={`nick${def ? " nk" : ""} ${className}`}
      data-style={user ? lookOf(user).nickStyle : undefined}
      data-font={user ? lookOf(user).font : undefined}
      data-fx={fx}
      style={lookVars(user)}
    >
      {def ? (
        // efeitos da loja: letra a letra, com brilho e partículas; o leitor de tela ouve o nome inteiro
        <>
          <span className="sr-only">{text}</span>
          {def.rgb ? (
            <>
              <span className="nk-copy nk-m" aria-hidden="true">
                {spell(text, "cc")}
              </span>
              <span className="nk-copy nk-c" aria-hidden="true">
                {spell(text, "cc")}
              </span>
            </>
          ) : (
            <span className="nk-glow" aria-hidden="true">
              {spell(text, "cc")}
            </span>
          )}
          <span className="nk-txt" aria-hidden="true">
            {spell(text, "ch")}
          </span>
          {def.particles && (
            <span className="nk-fx" aria-hidden="true">
              {def.particles()}
            </span>
          )}
        </>
      ) : (
        text
      )}
    </span>
  );
}
