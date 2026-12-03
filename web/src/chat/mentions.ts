/**
 * Menções (@usuario). Usuários podem ter ".", "-" e "_" no nome, então "@diego." no fim
 * da frase menciona "diego", mas "@diego.silva" é outra pessoa.
 */
/** @todos menciona todo mundo do grupo ou da roda (por isso ninguém pode ter esse usuário). */
export const EVERYONE = "todos";

/** O "@algo" sendo digitado logo antes do cursor, para sugerir quem mencionar; null se não há. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|[^\p{L}\p{N}_.@-])@([\p{L}\p{N}_.-]*)$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[1]!.length - 1, query: m[1]! } : null;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Quem sugerir para o "@" digitado: o usuário ou alguma palavra do nome começa pelo que foi digitado (sem acento). */
export function mentionSuggestions<T extends { username: string; displayName: string }>(query: string, people: T[], max = 8): T[] {
  const q = fold(query);
  return people
    .filter((p) => p.username.startsWith(q) || fold(p.displayName).split(/\s+/).some((w) => w.startsWith(q)))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, max);
}

// "-" fica de fora: fora de colchetes ele não é especial, e "\-" é erro com a flag "u".
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function mentionsUser(content: string, username: string): boolean {
  if (!username) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}_.@-])@${escape(username)}(?![\\p{L}\\p{N}_-])(?!\\.[\\p{L}\\p{N}_-])`, "iu");
  return re.test(content);
}

/**
 * Separa a menção da pontuação colada: "@diego." vira "@diego" + ".".
 * Devolve null quando ninguém com esse nome existe.
 */
export function splitMention(token: string, isKnownUser: (username: string) => boolean): { mention: string; rest: string } | null {
  let name = token.slice(1);
  while (name) {
    if (name.toLowerCase() === EVERYONE || isKnownUser(name.toLowerCase())) return { mention: `@${name}`, rest: token.slice(1 + name.length) };
    if (!/[._-]$/.test(name)) break;
    name = name.slice(0, -1);
  }
  return null;
}
