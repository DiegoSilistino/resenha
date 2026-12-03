import { describe, expect, it } from "vitest";
import { markMentions, mentionQuery, mentionsUser, mentionSuggestions, splitMention } from "../src/chat/mentions.ts";

describe("menções", () => {
  it("acha a menção em qualquer lugar da frase, sem diferenciar maiúsculas", () => {
    expect(mentionsUser("@diego bora?", "diego")).toBe(true);
    expect(mentionsUser("bora, @Diego!", "diego")).toBe(true);
    expect(mentionsUser("valeu @diego.", "diego")).toBe(true);
    expect(mentionsUser("(@diego)", "diego")).toBe(true);
  });

  it("não confunde com outro usuário, e-mail ou palavra", () => {
    expect(mentionsUser("@diegao chegou", "diego")).toBe(false);
    expect(mentionsUser("@diego.silva chegou", "diego")).toBe(false);
    expect(mentionsUser("@diego_2 chegou", "diego")).toBe(false);
    expect(mentionsUser("manda pra joao@diego.com", "diego")).toBe(false);
    expect(mentionsUser("diego, vem", "diego")).toBe(false);
  });

  it("usuários com ponto e hífen no nome", () => {
    expect(mentionsUser("oi @ana.paula", "ana.paula")).toBe(true);
    expect(mentionsUser("oi @anaxpaula", "ana.paula")).toBe(false); // o ponto não vira curinga
    expect(mentionsUser("oi @jo-ao", "jo-ao")).toBe(true);
  });

  it("separa a pontuação colada na menção", () => {
    const known = (u: string) => ["diego", "ana.paula"].includes(u);
    expect(splitMention("@diego.", known)).toEqual({ mention: "@diego", rest: "." });
    expect(splitMention("@ana.paula", known)).toEqual({ mention: "@ana.paula", rest: "" });
    expect(splitMention("@Diego", known)).toEqual({ mention: "@Diego", rest: "" });
    expect(splitMention("@ninguem.", known)).toBeNull();
  });

  it("separa as menções do texto para pintar na caixa", () => {
    const known = (u: string) => ["diego", "todos"].includes(u);
    expect(markMentions("oi @Diego. e @ninguem e eu@diego @todos", known)).toEqual([
      { text: "oi ", mention: false },
      { text: "@Diego", mention: true },
      { text: ". e @ninguem e eu@diego ", mention: false },
      { text: "@todos", mention: true },
    ]);
    expect(markMentions("", known)).toEqual([]);
  });
});

describe("sugestões do @", () => {
  it("pega o @ sendo digitado antes do cursor; e-mail e espaço não contam", () => {
    expect(mentionQuery("oi @di", 6)).toEqual({ start: 3, query: "di" });
    expect(mentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionQuery("eu@site", 7)).toBeNull();
    expect(mentionQuery("@diego oi", 9)).toBeNull();
    expect(mentionQuery("oi @di e tal", 6)).toEqual({ start: 3, query: "di" }); // cursor no meio
  });

  it("acha pelo usuário ou por qualquer palavra do nome, sem acento, em ordem alfabética", () => {
    const people = [
      { username: "zeca", displayName: "José Carlos" },
      { username: "diego", displayName: "Diego Souza" },
      { username: "bia", displayName: "Beatriz" },
    ];
    const names = (q: string) => mentionSuggestions(q, people).map((p) => p.username);
    expect(names("")).toEqual(["bia", "diego", "zeca"]);
    expect(names("jo")).toEqual(["zeca"]);
    expect(names("car")).toEqual(["zeca"]);
    expect(names("Sou")).toEqual(["diego"]);
    expect(names("x")).toEqual([]);
  });
});
