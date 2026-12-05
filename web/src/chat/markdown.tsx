import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { splitMention } from "./mentions.ts";

/**
 * Formatação leve estilo Discord, gerando elementos React (nunca HTML cru, então
 * não há como injetar script): **negrito**, *itálico* ou _itálico_, ~~riscado~~,
 * `código`, blocos ```código```, ||spoiler||, links automáticos, @menções e :emojis: da roda.
 */
const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(~~[^~\n]+~~)|(\*[^*\n]+\*)|((?<![\p{L}\p{N}_])_(?![\s_])[^_\n]+?(?<![\s_])_(?![\p{L}\p{N}_]))|(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])|(@[a-z0-9._-]+)|(\|\|[^|\n]+?\|\|)|(:[a-z0-9_]{2,32}:)/giu;

/** Imagem do emoji da roda pelo nome (sem os dois-pontos); null se a roda não tem. */
export type EmojiLookup = (name: string) => string | null;

const EMOJI_TOKEN = /^:[a-z0-9_]{2,32}:$/i;

/** Só emojis da roda (até 10), como no Discord: aparecem grandes. */
export function emojiOnly(text: string, emojiUrl: EmojiLookup): boolean {
  const tokens = text.trim().split(/\s+/);
  return tokens.length <= 10 && tokens.every((t) => EMOJI_TOKEN.test(t) && !!emojiUrl(t.slice(1, -1).toLowerCase()));
}

/** Texto escondido até alguém clicar (para não estragar o final do filme). */
function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <span
      className="spoiler"
      data-shown={shown || undefined}
      role={shown ? undefined : "button"}
      tabIndex={shown ? undefined : 0}
      aria-label={shown ? undefined : "Spoiler escondido. Clique para ver."}
      onClick={() => setShown(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setShown(true);
        }
      }}
    >
      <span aria-hidden={!shown}>{children}</span>
    </span>
  );
}

export function renderMessage(
  text: string,
  isKnownUser: (username: string) => boolean,
  emojiUrl: EmojiLookup = () => null,
): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = text.split(/```(?:[a-z0-9]*\n)?([\s\S]*?)```/gi);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      out.push(
        <pre key={`b${i}`} className="md-pre">
          <code>{part.replace(/\n$/, "")}</code>
        </pre>,
      );
    } else if (part) {
      out.push(...renderInline(part, isKnownUser, emojiUrl, `p${i}`));
    }
  });
  return out;
}

function renderInline(text: string, isKnownUser: (u: string) => boolean, emojiUrl: EmojiLookup, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    const index = m.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const token = m[0];
    const key = `${keyPrefix}-${k++}`;
    if (m[1]) nodes.push(<code key={key} className="md-code">{token.slice(1, -1)}</code>);
    else if (m[2]) nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    else if (m[3]) nodes.push(<s key={key}>{token.slice(2, -2)}</s>);
    else if (m[4] || m[5]) nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    else if (m[6]) {
      const path = appPath(token);
      nodes.push(
        path ? (
          <Link key={key} to={path}>
            {token}
          </Link>
        ) : (
          <a key={key} href={token} target="_blank" rel="noreferrer noopener">
            {token}
          </a>
        ),
      );
    } else if (m[8]) {
      nodes.push(<Spoiler key={key}>{renderInline(token.slice(2, -2), isKnownUser, emojiUrl, `${key}s`)}</Spoiler>);
    } else if (m[9]) {
      // sem esse emoji na roda (ou "10:30:45"), fica o texto
      const url = emojiUrl(token.slice(1, -1).toLowerCase());
      nodes.push(url ? <img key={key} className="custom-emoji" src={url} alt={token} title={token} draggable={false} /> : token);
    } else if (m[7]) {
      const split = splitMention(token, isKnownUser);
      if (split) {
        nodes.push(
          <span key={key} className="mention">
            {split.mention}
          </span>,
        );
        if (split.rest) nodes.push(split.rest);
      } else nodes.push(token);
    } else nodes.push(token);
    last = index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * Caminho de um link para uma tela deste Resenha (convite, amigo, roda...), que abre no próprio app,
 * sem nova aba; no app do Windows a nova aba ia parar no navegador. API e arquivos (.png...) ficam de fora.
 */
export function appPath(url: string, origin = location.origin): string | null {
  if (url !== origin && !url.startsWith(`${origin}/`)) return null;
  const path = url.slice(origin.length) || "/";
  return /^\/(?!api\/)[^.]*$/.test(path) ? path : null;
}

/** Links do YouTube citados na mensagem (para o botão "pôr no Assistir juntos"). */
export function youTubeLinks(text: string): string[] {
  const links = text.match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s<]+/gi) ?? [];
  return [...new Set(links)].slice(0, 3);
}
