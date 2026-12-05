import type { FastifyInstance } from "fastify";
import { createChannelBody, readConversationBody, updateChannelBody } from "@resenha/shared";
import { requireAdmin, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, forbidden, notFound, parse } from "../http.ts";
import { resync } from "./rodas.ts";

export function registerChannelRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, hub, voice, watch, gateway, uploads } = ctx;

  app.post("/api/channels", { preHandler: requireAdmin }, async (req, reply) => {
    const body = parse(createChannelBody, req.body);
    const channel = store.createChannel(body.name, body.kind);
    hub.publish(store.channelAudience(channel.id), { type: "channel.upsert", channel });
    return reply.status(201).send({ channel });
  });

  /** Sala de roda que a pessoa pode editar (permissão "salas"); conversa privada não passa por aqui. */
  const editableRoom = (id: string, user: Parameters<typeof store.permsOf>[0]) => {
    const channel = store.channelById(id);
    if (!channel || channel.conversation || !channel.rodaId || !store.canAccess(user.id, channel.id)) {
      throw notFound("Canal não encontrado");
    }
    if (!store.permsOf(user, channel.rodaId).has("salas")) throw forbidden("Seu cargo não pode mexer nas salas");
    return channel;
  };

  // Sala de roda: até onde você leu. Seus outros aparelhos apagam as não lidas dela na hora.
  app.post<{ Params: { id: string } }>("/api/channels/:id/read", { preHandler: requireUser }, async (req, reply) => {
    const me = currentUser(req);
    const channel = store.channelById(req.params.id);
    if (!channel || channel.conversation || !store.canAccess(me.id, channel.id)) throw notFound("Canal não encontrado");
    const { messageId } = parse(readConversationBody, req.body);
    if (store.markChannelRead(channel.id, me.id, messageId)) {
      hub.sendToUser(me.id, { type: "channel.read", channelId: channel.id, messageId });
    }
    return reply.status(204).send();
  });

  app.patch<{ Params: { id: string } }>("/api/channels/:id", { preHandler: requireUser }, async (req) => {
    const body = parse(updateChannelBody, req.body);
    const room = editableRoom(req.params.id, currentUser(req));
    if (body.roleIds) {
      const valid = new Set(store.rodaById(room.rodaId!)?.roles.map((r) => r.id));
      if (body.roleIds.some((id) => !valid.has(id))) throw badRequest("Cargo inválido");
    }
    if (body.categoryId && !store.rodaById(room.rodaId!)?.categories.some((c) => c.id === body.categoryId)) {
      throw badRequest("Categoria inválida");
    }
    if (body.userLimit && room.kind !== "voice") throw badRequest("Só sala de voz tem limite de pessoas");
    const before = store.channelAudience(room.id) ?? [];
    const channel = store.updateChannel(req.params.id, body);
    if (!channel) throw notFound("Canal não encontrado");
    if (body.roleIds === undefined) {
      hub.publish(store.channelAudience(channel.id), { type: "channel.upsert", channel });
      return { channel };
    }
    // mudou quem vê: todos da roda recebem as salas de novo, e quem perdeu o acesso sai da chamada dela
    const after = new Set(store.channelAudience(channel.id) ?? []);
    for (const userId of before) if (!after.has(userId) && voice.isIn(userId, channel.id)) await gateway.kick(userId, channel.id);
    resync(ctx, store.rodaMemberIds(room.rodaId!));
    return { channel };
  });

  app.delete<{ Params: { id: string } }>("/api/channels/:id", { preHandler: requireUser }, async (req, reply) => {
    const channel = editableRoom(req.params.id, currentUser(req));
    if (channel.kind === "text" && store.listChannels(channel.rodaId).filter((c) => c.kind === "text").length === 1) {
      throw badRequest("Mantenha pelo menos uma sala de texto na roda");
    }
    // quem via a sala fica sabendo que ela sumiu (depois de apagada não dá mais para saber quem era)
    const audience = store.channelAudience(channel.id);
    const attachmentIds = store.deleteChannel(channel.id);
    await uploads.remove(attachmentIds);

    const kicked = voice.clearChannel(channel.id);
    watch.removeChannel(channel.id);
    hub.publish(audience, { type: "channel.remove", channelId: channel.id });
    await Promise.all(kicked.map((userId) => gateway.kick(userId, channel.id)));
    return reply.status(204).send();
  });
}
