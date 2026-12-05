import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emojiOnly, renderMessage } from "../src/chat/markdown.tsx";
import { emojiNameFromFile } from "../src/modals/RodaEmojisTab.tsx";

const emojiUrl = (name: string) => (name === "caramelo" ? "/api/avatars/c" : null);
const html = (text: string) => renderToStaticMarkup(createElement(Fragment, null, ...renderMessage(text, () => false, emojiUrl)));

describe("emojis da roda", () => {
  it(":nome: da roda vira imagem; o que a roda não tem (ou um horário) fica texto", () => {
    // (o render do servidor do React 19 ainda põe um <link rel="preload"> na frente)
    expect(html("oi :Caramelo:!")).toContain('oi <img class="custom-emoji" src="/api/avatars/c" alt=":Caramelo:" title=":Caramelo:" draggable="false"/>!');
    expect(html("às 10:30:45 :nada:")).toBe("às 10:30:45 :nada:");
    expect(html("`:caramelo:`")).toBe('<code class="md-code">:caramelo:</code>');
  });

  it("só emojis da roda na mensagem: grandes", () => {
    expect(emojiOnly(" :caramelo: :caramelo: ", emojiUrl)).toBe(true);
    expect(emojiOnly(":caramelo: kkk", emojiUrl)).toBe(false);
    expect(emojiOnly(":nada:", emojiUrl)).toBe(false);
  });

  it("nome sugerido pelo arquivo", () => {
    expect(emojiNameFromFile("Gato Feliz (1).png")).toBe("gato_feliz_1");
    expect(emojiNameFromFile("ação.gif")).toBe("acao");
  });
});
