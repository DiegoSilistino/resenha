import { describe, expect, it } from "vitest";
import { previewLinks } from "../src/chat/plain.ts";

const SITE = "https://resenha.exemplo.com";

describe("links com prévia", () => {
  it("pega os links da mensagem sem a pontuação do fim, sem repetir e no máximo 3", () => {
    expect(previewLinks("olha isso: https://g1.globo.com/noticia, e https://youtu.be/abc!", SITE)).toEqual([
      "https://g1.globo.com/noticia",
      "https://youtu.be/abc",
    ]);
    expect(previewLinks("https://a.com https://a.com https://b.com https://c.com https://d.com", SITE)).toEqual([
      "https://a.com",
      "https://b.com",
      "https://c.com",
    ]);
  });

  it("link em código ou spoiler e link do próprio site (convite) ficam sem prévia", () => {
    expect(previewLinks("`https://a.com` ||https://b.com|| https://c.com", SITE)).toEqual(["https://c.com"]);
    expect(previewLinks(`entra aí ${SITE}/convite/abc123`, SITE)).toEqual([]);
    expect(previewLinks("sem link nenhum", SITE)).toEqual([]);
  });
});
