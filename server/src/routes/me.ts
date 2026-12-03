import type { FastifyInstance } from "fastify";
import { changePasswordBody, notifyPrefBody, pushTokenBody, SHOP_SLOTS, updateMeBody, WS_CLOSE_SESSION_REVOKED } from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, parse } from "../http.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { toPublicUser } from "../store.ts";
import { publishUser } from "../realtime/socket.ts";

export function registerMeRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, hub } = ctx;

  app.patch("/api/me", { preHandler: requireUser }, async (req) => {
    const body = parse(updateMeBody, req.body);
    if (body.look) {
      const owned = store.wallet(currentUser(req).id).items;
      for (const slot of SHOP_SLOTS) {
        const item = body.look[slot];
        if (item && !owned.includes(item)) throw badRequest("Compre esse item na Loja antes de usar");
      }
    }
    const user = store.updateUserProfile(currentUser(req).id, body);
    const me = toPublicUser(user);
    if (body.status) hub.setHidden(user.id, body.status === "invisivel");
    publishUser(ctx, me);
    return { me };
  });

  // App Android: o endereço de push do aparelho fica preso a esta sessão (sair da conta apaga junto).
  app.put("/api/me/push", { preHandler: requireUser, config: rateLimited(ctx, 20, "1 minute") }, async (req, reply) => {
    const { token, mode } = parse(pushTokenBody, req.body);
    store.savePushToken(token, req.auth!.tokenHash, currentUser(req).id, mode);
    return reply.status(204).send();
  });

  // Silenciar (até quando) e o que avisar numa roda, sala, conversa ou pessoa. Só muda o que chega
  // para você, então não precisa conferir o alvo; o tamanho do id vem limitado como nos outros.
  app.put<{ Params: { targetId: string } }>(
    "/api/me/notify/:targetId",
    { preHandler: requireUser, config: rateLimited(ctx, 60, "1 minute") },
    async (req, reply) => {
      const body = parse(notifyPrefBody, req.body);
      const targetId = req.params.targetId;
      if (targetId.length > 64) throw badRequest("Id inválido");
      const me = currentUser(req);
      const pref = { targetId, ...body };
      store.setNotifyPref(me.id, pref);
      hub.sendToUser(me.id, { type: "notify.pref", pref }); // os outros aparelhos e abas
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/me/password",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "15 minutes") },
    async (req, reply) => {
      const body = parse(changePasswordBody, req.body);
      const user = currentUser(req);
      if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
        throw badRequest("Senha atual incorreta", { currentPassword: "Senha atual incorreta" });
      }
      store.setPasswordHash(user.id, await hashPassword(body.newPassword));
      // Trocar a senha derruba as outras sessões (ex.: um aparelho esquecido logado).
      const revoked = new Set(store.deleteUserSessions(user.id, req.auth!.tokenHash));
      hub.closeWhere((c) => revoked.has(c.tokenHash), WS_CLOSE_SESSION_REVOKED, "senha alterada");
      return reply.status(204).send();
    },
  );
}
