/**
 * Menções (@usuario). Usuários podem ter ".", "-" e "_" no nome, então "@diego." no fim
 * da frase menciona "diego", mas "@diego.silva" é outra pessoa.
 */
export { EVERYONE, mentionsUser } from "@resenha/shared";

/** O "@algo" sendo digitado logo antes do cursor, para sugerir quem mencionar; null se não há. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|[^\p{L}\p{N}_.@-])@([\p{L}\p{N}_.-]*)$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[1]!.length - 1, query: m[1]! } : null;
}

/** Sem acento e em minúsculas, para comparar nomes ("João" acha "joao"). */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Quem sugerir para o "@" digitado: o usuário ou alguma palavra do nome começa pelo que foi digitado (sem acento). */
export function mentionSuggestions<T extends { username: string; displayName: string }>(query: string, people: T[], max = 8): T[] {
  const q = fold(query);
  return people
    .filter((p) => p.username.startsWith(q) || fold(p.displayName).split(/\s+/).some((w) => w.startsWith(q)))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, max);
}

/** O texto em pedaços, com as @menções de quem existe separadas (para pintá-las na caixa de texto). */
export function markMentions(text: string, isKnownUser: (username: string) => boolean): { text: string; mention: boolean }[] {
  const out: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_.@-])@[\p{L}\p{N}_.-]+/gu)) {
    const split = splitMention(m[0], isKnownUser);
    if (!split) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index), mention: false });
    out.push({ text: split.mention, mention: true });
    last = m.index + split.mention.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), mention: false });
  return out;
}

/**
 * Separa a menção da pontuação colada: "@diego." vira "@diego" + ".".
 * Devolve null quando ninguém com esse nome existe.
 */
export function splitMention(token: string, isKnownUser: (username: string) => boolean): { mention: string; rest: string } | null {
  let name = token.slice(1);
  while (name) {
    if (isKnownUser(name.toLowerCase())) return { mention: `@${name}`, rest: token.slice(1 + name.length) };
    if (!/[._-]$/.test(name)) break;
    name = name.slice(0, -1);
  }
  return null;
}
