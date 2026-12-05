import { afterEach, describe, expect, it } from "vitest";
import { decodeEntities, guardedLookup, isPublicAddress, parsePreview, safeFetch, type Fetched, type LinkFetcher } from "../src/links/preview.ts";
import { createTestApp, registerUser, type TestApp } from "./helpers.ts";

describe("prévia de links: segurança", () => {
  it("só endereços da internet de verdade", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.0.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["8.8.8.8", "200.147.67.142", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
    expect(isPublicAddress("nao-e-ip")).toBe(false);
  });

  it("nome que aponta para a própria máquina é recusado na hora de conectar", async () => {
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) => guardedLookup("localhost", {}, (e) => resolve(e)));
    expect(err?.code).toBe("EBLOCKED");
  });

  it("IP interno, porta fora do padrão e esquema estranho nem são tentados", async () => {
    for (const url of ["http://127.0.0.1/", "http://[::1]/", "https://exemplo.com:8443/", "file:///etc/passwd", "http://user:senha@exemplo.com/"]) {
      expect(await safeFetch(url, "page"), url).toBeNull();
    }
  });
});

describe("prévia de links: leitura da página", () => {
  it("pega o Open Graph, em qualquer ordem de atributos, com acentos e imagem relativa", () => {
    const html = `<html><head>
      <meta content="Not&iacute;cia &amp; mais" property="og:title">
      <meta property='og:description' content='Resumo da mat&eacute;ria em portugu&#234;s'>
      <meta property="og:image" content="/capa.png"><meta property="og:site_name" content="Jornal">
      <title>ignorado</title></head><body><meta property="og:title" content="do corpo"></body></html>`;
    expect(parsePreview(html, "https://exemplo.com.br/noticias/1")).toEqual({
      siteName: "Jornal",
      title: "Notícia & mais",
      description: "Resumo da matéria em português",
      image: "https://exemplo.com.br/capa.png",
    });
  });

  it("sem Open Graph usa o <title> e a descrição; sem nada, não tem prévia", () => {
    expect(parsePreview(`<title> Página\n inicial </title><meta name="description" content="Oi">`, "https://www.site.com/")).toEqual({
      siteName: "site.com",
      title: "Página inicial",
      description: "Oi",
      image: null,
    });
    expect(parsePreview("<html><body>nada</body></html>", "https://site.com/")).toBeNull();
    expect(decodeEntities("&Atilde;o &ccedil; &#x1F600; &naoexiste;")).toBe("Ão ç 😀 &naoexiste;");
  });
});

describe("prévia de links: rotas", () => {
  let t: TestApp;
  afterEach(async () => t.close());

  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  const pages: Record<string, Fetched> = {
    "https://exemplo.com.br/noticia": {
      url: "https://exemplo.com.br/noticia",
      contentType: "text/html; charset=utf-8",
      body: Buffer.from(`<meta property="og:title" content="Manchete"><meta property="og:image" content="https://cdn.exemplo.com.br/capa.png">`),
    },
    "https://exemplo.com.br/foto.jpg": { url: "https://exemplo.com.br/foto.jpg", contentType: "image/jpeg", body: Buffer.alloc(0) },
  };
  const images: Record<string, Fetched> = {
    "https://cdn.exemplo.com.br/capa.png": { url: "https://cdn.exemplo.com.br/capa.png", contentType: "image/png", body: PNG },
    "https://exemplo.com.br/foto.jpg": { url: "https://exemplo.com.br/foto.jpg", contentType: "image/jpeg", body: Buffer.from("<html>não é imagem</html>") },
  };
  const calls: string[] = [];
  const linkFetch: LinkFetcher = async (url, kind) => {
    calls.push(`${kind} ${url}`);
    return (kind === "page" ? pages : images)[url] ?? null;
  };
  const get = (url: string, cookie?: string) => t.app.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });

  it("prévia com imagem pelo servidor (assinada), em cache, e só para quem está logado", async () => {
    calls.length = 0;
    t = await createTestApp({ linkFetch });
    const { cookie } = await registerUser(t, "member", "alice");
    const q = `/api/link-preview?url=${encodeURIComponent("https://exemplo.com.br/noticia")}`;
    expect((await get(q)).statusCode).toBe(401);

    const { preview } = (await get(q, cookie)).json();
    expect(preview).toMatchObject({ url: "https://exemplo.com.br/noticia", siteName: "exemplo.com.br", title: "Manchete", youtubeId: null });
    expect(preview.image).toMatch(/^\/api\/link-preview\/image\?u=.+&s=.+$/);
    await get(q, cookie);
    expect(calls.filter((c) => c.startsWith("page"))).toHaveLength(1);

    const img = await get(preview.image, cookie);
    expect(img.statusCode).toBe(200);
    expect(img.headers["content-type"]).toBe("image/png");
    expect(img.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
    // endereço trocado ou assinatura inventada: o caminho da imagem não serve de proxy para qualquer coisa
    expect((await get(preview.image.replace("capa.png", "outra.png"), cookie)).statusCode).toBe(404);
    expect((await get(`/api/link-preview/image?u=${encodeURIComponent("https://cdn.exemplo.com.br/capa.png")}&s=inventada`, cookie)).statusCode).toBe(404);
  });

  it("YouTube vem com o vídeo para tocar; link direto de imagem só com a imagem (que precisa ser imagem mesmo); endereço interno, nada", async () => {
    calls.length = 0;
    t = await createTestApp({ linkFetch });
    const { cookie } = await registerUser(t, "member", "alice");
    const preview = async (url: string) => (await get(`/api/link-preview?url=${encodeURIComponent(url)}`, cookie)).json().preview;

    expect(await preview("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({
      siteName: "YouTube",
      title: "Título dQw4w9WgXcQ",
      youtubeId: "dQw4w9WgXcQ",
      image: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    });

    const photo = await preview("https://exemplo.com.br/foto.jpg");
    expect(photo).toMatchObject({ title: null, description: null });
    expect((await get(photo.image, cookie)).statusCode).toBe(404); // veio HTML no lugar da imagem

    expect(await preview("http://127.0.0.1/admin")).toBeNull();
    expect(calls.some((c) => c.includes("127.0.0.1") || c.includes("youtu"))).toBe(false);
  });
});
