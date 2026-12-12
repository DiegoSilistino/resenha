import type { FastifyInstance } from "fastify";
import { COINS, shopBundle, shopItem } from "@resenha/shared";
import { requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, notFound } from "../http.ts";

/** Dia no fuso do Brasil ("2026-11-24"): o bônus diário e o teto de moedas de call viram à meia-noite daqui. */
export const coinDay = (now = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Bônus do dia ao conectar: só a primeira conexão do dia ganha (mais a cada dia seguido), e a pessoa fica sabendo. */
export function grantDaily(ctx: AppContext, userId: string): void {
  const got = ctx.store.claimDaily(userId, coinDay());
  if (!got) return;
  const streak = got.streak > 1 ? ` (${got.streak} dias seguidos)` : "";
  const note = `+${got.coins} moedas por aparecer hoje${streak}. Gaste na Loja (Configurações → Loja).`;
  ctx.hub.sendToUser(userId, { type: "wallet", wallet: ctx.store.wallet(userId), note });
}

const payCapped = (ctx: AppContext, userId: string, day: string, kind: "voice" | "message") => {
  if (ctx.store.addCappedCoin(userId, day, kind)) ctx.hub.sendToUser(userId, { type: "wallet", wallet: ctx.store.wallet(userId) });
};

/** Roda a cada minuto: quem está em call com mais alguém ganha moeda (até o teto do dia). */
export function payVoiceMinute(ctx: AppContext): void {
  const day = coinDay();
  for (const members of Object.values(ctx.voice.snapshot())) {
    if (members.length < 2) continue;
    for (const { userId } of members) payCapped(ctx, userId, day, "voice");
  }
}

/** Mensagem enviada: moeda até o teto do dia. */
export const payMessage = (ctx: AppContext, userId: string) => payCapped(ctx, userId, coinDay(), "message");

/** Alguém criou conta pelo convite de `inviterId`: quem convidou ganha e fica sabendo. */
export function payInvite(ctx: AppContext, inviterId: string, newcomer: string): void {
  ctx.store.addCoins(inviterId, COINS.invite);
  const note = `+${COINS.invite} moedas: ${newcomer} entrou pelo seu convite.`;
  ctx.hub.sendToUser(inviterId, { type: "wallet", wallet: ctx.store.wallet(inviterId), note });
}

export function registerShopRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, hub } = ctx;

  app.post<{ Params: { item: string } }>("/api/shop/:item/buy", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const item = shopItem(req.params.item);
    if (!item) throw notFound("Item não encontrado");
    const result = store.buyItem(user.id, item.id, item.price);
    if (result === "owned") throw badRequest("Você já tem esse item");
    if (result === "poor") throw badRequest("Moedas insuficientes");
    const wallet = store.wallet(user.id);
    hub.sendToUser(user.id, { type: "wallet", wallet }); // outras abas abertas
    return { wallet };
  });

  // conjunto: o que falta das peças do mesmo tema, com desconto (preço em bundlePrice, no pacote compartilhado)
  app.post<{ Params: { id: string } }>("/api/shop/bundles/:id/buy", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const bundle = shopBundle(req.params.id);
    if (!bundle) throw notFound("Conjunto não encontrado");
    const { result } = store.buyBundle(user.id, bundle);
    if (result === "owned") throw badRequest("Você já tem o conjunto completo");
    if (result === "poor") throw badRequest("Moedas insuficientes");
    const wallet = store.wallet(user.id);
    hub.sendToUser(user.id, { type: "wallet", wallet });
    return { wallet };
  });

  app.delete<{ Params: { id: string } }>("/api/me/notices/:id", { preHandler: requireUser }, async (req, reply) => {
    if (!store.deleteNotice(currentUser(req).id, Number(req.params.id))) throw notFound("Aviso não encontrado");
    return reply.status(204).send();
  });
}
