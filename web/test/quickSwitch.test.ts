import { describe, expect, it } from "vitest";
import type { Channel, Conversation, PublicUser, Roda } from "@resenha/shared";
import { quickItems, searchQuick, stepPlace, textRoomsInOrder, type QuickScope } from "../src/lib/quickSwitch.ts";

const user = (id: string, displayName: string): PublicUser => ({ id, displayName, username: id }) as PublicUser;
const room = (id: string, rodaId: string, kind: Channel["kind"] = "text", categoryId?: string): Channel =>
  ({ id, rodaId, kind, name: id, position: 0, ...(categoryId ? { categoryId } : {}) }) as Channel;
const roda = (id: string, name: string, createdAt: number, categories: Roda["categories"] = []): Roda =>
  ({ id, name, createdAt, members: { me: "r1" }, categories, events: [] }) as unknown as Roda;
const dm = (id: string, other: string, at: number): Conversation =>
  ({ id, type: "dm", memberIds: ["me", other], createdAt: at, reads: {} }) as unknown as Conversation;

function scope(over: Partial<QuickScope> = {}): QuickScope {
  return {
    me: { id: "me" } as QuickScope["me"],
    users: { me: user("me", "Diego"), kenji: user("kenji", "Kenji"), joao: user("joao", "João") },
    online: {},
    channels: [room("geral", "firma"), room("ranked", "firma", "voice"), room("clipes", "firma", "text", "cat"), room("draft", "lol")],
    conversations: { c1: dm("c1", "kenji", 2) },
    friends: { kenji: { userId: "kenji", status: "friend" }, joao: { userId: "joao", status: "friend" } } as unknown as QuickScope["friends"],
    rodas: {
      firma: roda("firma", "Resenha da Firma", 1, [{ id: "cat", name: "Jogos" }] as Roda["categories"]),
      lol: roda("lol", "Lolzinho", 2),
    },
    notifyPrefs: {},
    unread: {},
    mentions: {},
    voice: {},
    ...over,
  };
}

describe("Ir para… (Ctrl+K)", () => {
  const items = quickItems(scope({ unread: { draft: 2 } }), [], {});

  it("lista rodas, salas, conversas e amigos sem conversa (sem repetir quem já tem)", () => {
    const ids = items.map((i) => `${i.kind}:${i.id}`);
    expect(ids).toEqual(
      expect.arrayContaining(["roda:firma", "sala:geral", "voz:ranked", "roda:lol", "sala:draft", "conversa:c1", "pessoa:joao"]),
    );
    expect(ids).not.toContain("pessoa:kenji");
  });

  it("acha sem acento, pelo começo de qualquer palavra, e o nome vem antes do detalhe", () => {
    expect(searchQuick(items, "joa")[0]?.id).toBe("joao");
    const fir = searchQuick(items, "fir").map((i) => i.id);
    expect(fir[0]).toBe("firma"); // "Resenha da Firma": palavra começa com "fir"
    expect(fir).toContain("geral"); // sala da Firma, pelo detalhe
  });

  it("# só salas, @ só gente, ! só rodas", () => {
    expect(searchQuick(items, "#").every((i) => i.kind === "sala" || i.kind === "voz")).toBe(true);
    expect(searchQuick(items, "@").every((i) => i.kind === "conversa" || i.kind === "pessoa")).toBe(true);
    expect(searchQuick(items, "!lol").map((i) => i.id)).toEqual(["lol"]);
  });

  it("sem nada digitado, o que tem novidade vem primeiro", () => {
    expect(searchQuick(items, "")[0]?.id).toBe("draft");
  });
});

describe("atalhos Alt+↑/↓", () => {
  it("salas de texto na ordem da lista: as soltas, depois as das categorias", () => {
    const s = scope();
    expect(textRoomsInOrder(s.rodas.firma!, s.channels).map((c) => c.id)).toEqual(["geral", "clipes"]);
  });

  it("Alt+↓ desce uma sala dentro da roda e para na última", () => {
    const s = scope();
    expect(stepPlace(s, [], "/c/geral", 1, false)).toBe("/c/clipes");
    expect(stepPlace(s, [], "/c/clipes", 1, false)).toBeNull();
    expect(stepPlace(s, [], "/r/firma", 1, false)).toBe("/c/geral");
    expect(stepPlace(s, [], "/", 1, false)).toBeNull();
  });

  it("Alt+Shift+↓ vai para o próximo lugar com mensagem nova, em outra roda ou conversa, dando a volta", () => {
    const s = scope({ unread: { draft: 1, c1: 3 } });
    expect(stepPlace(s, [], "/c/geral", 1, true)).toBe("/c/draft");
    expect(stepPlace(s, [], "/c/draft", 1, true)).toBe("/conversas/c1");
    expect(stepPlace(s, [], "/conversas/c1", 1, true)).toBe("/c/draft");
    expect(stepPlace(scope(), [], "/c/geral", 1, true)).toBeNull();
  });

  it("sala silenciada não conta como novidade", () => {
    const s = scope({ unread: { draft: 1 }, notifyPrefs: { lol: { mutedUntil: Date.now() + 60_000 } } as unknown as QuickScope["notifyPrefs"] });
    expect(stepPlace(s, [], "/c/geral", 1, true)).toBeNull();
  });
});
