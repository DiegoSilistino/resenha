import type { FastifyInstance } from "fastify";
import { linkImageQuery, linkPreviewQuery } from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { notFound, parse } from "../http.ts";

export function registerLinkRoutes(app: FastifyInstance, ctx: AppContext) {
  // Prévia de um link do chat (null quando o site não dá título nem resumo).
  app.get("/api/link-preview", { preHandler: requireUser, config: rateLimited(ctx, 120, "1 minute") }, async (req) => {
    const { url } = parse(linkPreviewQuery, req.query);
    return { preview: await ctx.links.preview(url) };
  });

  // Imagem da prévia, pelo servidor: só endereços que a própria prévia deu (vão assinados).
  app.get(
    "/api/link-preview/image",
    { preHandler: requireUser, config: rateLimited(ctx, 240, "1 minute") },
    async (req, reply) => {
      const { u, s } = parse(linkImageQuery, req.query);
      const image = await ctx.links.image(u, s);
      if (!image) throw notFound("Imagem indisponível");
      return reply
        .header("Content-Type", image.mime)
        .header("Cache-Control", "private, max-age=86400")
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .header("X-Content-Type-Options", "nosniff")
        .send(image.body);
    },
  );
}
