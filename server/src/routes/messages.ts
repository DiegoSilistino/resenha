import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  createMessageBody,
  editMessageBody,
  forwardMessageBody,
  LIMITS,
  listMessagesQuery,
  pollVoteBody,
  reactionEmojiSchema,
  type ServerEvent,
} from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, forbidden, notFound, parse } from "../http.ts";
import { AttachmentLinkError, type UserRecord } from "../store.ts";
import { payMessage } from "./shop.ts";

export function registerMessageRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, hub, uploads } = ctx;

  // Canais de voz também têm chat (para mandar link ou print durante a call). Conversa privada
  // de que a pessoa não participa responde como se não existisse.
  const messageChannel = (id: string, userId: string) => {
    const channel = store.channelById(id);
    if (!channel || !store.canAccess(userId, channel.id)) throw notFound("Canal não encontrado");
    return channel;
  };

  /** Mensagem que a pessoa pode ver (de conversa alheia: 404). */
  const visibleMessage = (raw: string, userId: string) => {
    const message = store.messageById(parseMessageId(raw));
    if (!message || !store.canAccess(userId, message.channelId)) throw notFound("Mensagem não encontrada");
    return message;
  };

  const publish = (channelId: string, event: ServerEvent) => hub.publish(store.channelAudience(channelId), event);

  const parseMessageId = (raw: string) => {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0) throw notFound("Mensagem não encontrada");
    return id;
  };

  app.get<{ Params: { id: string } }>(
    "/api/channels/:id/messages",
    { preHandler: requireUser },
    async (req) => {
      const channel = messageChannel(req.params.id, currentUser(req).id);
      const q = parse(listMessagesQuery, req.query);
      if (q.since) return store.listMessagesSince(channel.id, q.before, q.since);
      const messages = store.listMessages(channel.id, q.before, q.limit);
      return { messages, hasMore: messages.length === q.limit };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/channels/:id/messages",
    { preHandler: requireUser, config: rateLimited(ctx, 30, "10 seconds") },
    async (req, reply) => {
      const channel = messageChannel(req.params.id, currentUser(req).id);
      const body = parse(createMessageBody, req.body);
      const perms = store.channelPerms(currentUser(req), channel.id);
      if (!perms.has("enviar")) {
        // na conversa a dois, só falta "enviar" quando há um bloqueio
        throw forbidden(channel.conversation ? "Não dá para mandar mensagem nesta conversa" : "Seu cargo não pode mandar mensagens aqui");
      }
      if (body.attachmentIds.length > 0 && !perms.has("anexar")) throw forbidden("Seu cargo não pode mandar arquivos aqui");
      if (body.replyTo !== undefined) {
        const original = store.messageById(body.replyTo);
        if (!original || original.channelId !== channel.id) {
          throw badRequest("A mensagem que você está respondendo não existe mais");
        }
      }
      // tópico: só nas salas das rodas, a partir de uma mensagem da conversa principal (sem tópico dentro de tópico)
      if (body.threadRoot !== undefined) {
        const root = store.messageById(body.threadRoot);
        if (channel.conversation || !root || root.channelId !== channel.id || root.threadRoot !== null) {
          throw badRequest("Esse tópico não existe mais");
        }
      }
      try {
        const { poll } = body;
        const message = store.createMessage({
          channelId: channel.id,
          authorId: currentUser(req).id,
          content: (poll ? poll.question : body.content).trim(),
          attachmentIds: body.attachmentIds,
          replyTo: body.replyTo ?? null,
          poll: poll ? { options: poll.options, multiple: poll.multiple, endsAt: Date.now() + poll.hours * 3_600_000 } : null,
          threadRoot: body.threadRoot ?? null,
        });
        if (!message) throw new Error("mensagem não criada");
        publish(channel.id, { type: "message.create", message });
        // a mensagem que abriu o tópico mostra o número novo de respostas
        if (message.threadRoot) publish(channel.id, { type: "message.update", message: store.messageById(message.threadRoot)! });
        ctx.push?.message(message);
        payMessage(ctx, currentUser(req).id);
        return reply.status(201).send({ message });
      } catch (err) {
        if (err instanceof AttachmentLinkError) throw badRequest("Um dos anexos é inválido ou já foi usado");
        throw err;
      }
    },
  );

  // Tópico, como no Discord: a mensagem que o abriu e as respostas.
  app.get<{ Params: { id: string } }>("/api/messages/:id/thread", { preHandler: requireUser }, async (req) => {
    const root = visibleMessage(req.params.id, currentUser(req).id);
    return { root, messages: store.threadMessages(root.id) };
  });

  // Encaminhar, como no Discord: cópia na outra sala ou conversa, com os anexos copiados (cada mensagem com o
  // seu arquivo) e sem dizer de onde veio, para não expor uma conversa privada.
  app.post<{ Params: { id: string } }>(
    "/api/messages/:id/forward",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "10 seconds") },
    async (req, reply) => {
      const user = currentUser(req);
      const original = visibleMessage(req.params.id, user.id);
      if (original.poll) throw badRequest("Enquete não dá para encaminhar");
      if (original.call) throw badRequest("Chamada não dá para encaminhar");
      const channel = messageChannel(parse(forwardMessageBody, req.body).channelId, user.id);
      const perms = store.channelPerms(user, channel.id);
      if (!perms.has("enviar")) throw forbidden("Você não pode mandar mensagens lá");
      if (original.attachments.length > 0 && !perms.has("anexar")) throw forbidden("Seu cargo não pode mandar arquivos lá");
      const attachmentIds: string[] = [];
      for (const a of original.attachments) {
        const id = randomUUID();
        await uploads.copy(a.id, id); // se falhar no meio, a limpeza de anexos sem mensagem apaga as cópias
        store.insertAttachment({ id, uploaderId: user.id, filename: a.filename, mime: a.mime, size: a.size, inline: a.inline });
        attachmentIds.push(id);
      }
      const message = store.createMessage({
        channelId: channel.id,
        authorId: user.id,
        content: original.content,
        attachmentIds,
        forwarded: true,
      })!;
      publish(channel.id, { type: "message.create", message });
      ctx.push?.message(message);
      return reply.status(201).send({ message });
    },
  );

  app.patch<{ Params: { id: string } }>("/api/messages/:id", { preHandler: requireUser }, async (req) => {
    const existing = visibleMessage(req.params.id, currentUser(req).id);
    if (existing.authorId !== currentUser(req).id) throw forbidden("Você só pode editar suas mensagens");
    if (existing.poll) throw badRequest("Enquete não dá para editar");
    if (existing.call) throw badRequest("Chamada não dá para editar");
    const { content } = parse(editMessageBody, req.body);
    const message = store.editMessage(existing.id, content)!;
    publish(message.channelId, { type: "message.update", message });
    return { message };
  });

  // ---------- reações ----------

  const reactionTarget = (params: { id: string; emoji: string }, userId: string) => {
    const message = visibleMessage(params.id, userId);
    return { message, emoji: parse(reactionEmojiSchema, params.emoji) };
  };

  const broadcastReactions = (channelId: string, messageId: number) =>
    publish(channelId, { type: "message.reactions", channelId, messageId, reactions: store.reactionsFor(messageId) });

  app.put<{ Params: { id: string; emoji: string } }>(
    "/api/messages/:id/reactions/:emoji",
    { preHandler: requireUser, config: rateLimited(ctx, 40, "10 seconds") },
    async (req, reply) => {
      const { message, emoji } = reactionTarget(req.params, currentUser(req).id);
      const result = store.addReaction(message.id, currentUser(req).id, emoji);
      if (result === "limit") throw badRequest(`Esta mensagem já tem ${LIMITS.reactionsPerMessage} emojis diferentes`);
      if (result === "added") broadcastReactions(message.channelId, message.id);
      return reply.status(204).send();
    },
  );

  app.delete<{ Params: { id: string; emoji: string } }>(
    "/api/messages/:id/reactions/:emoji",
    { preHandler: requireUser, config: rateLimited(ctx, 40, "10 seconds") },
    async (req, reply) => {
      const { message, emoji } = reactionTarget(req.params, currentUser(req).id);
      if (store.removeReaction(message.id, currentUser(req).id, emoji)) {
        broadcastReactions(message.channelId, message.id);
      }
      return reply.status(204).send();
    },
  );

  app.delete<{ Params: { id: string } }>("/api/messages/:id", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const existing = visibleMessage(req.params.id, user.id);
    // quem modera a roda (expulsar) também apaga mensagens dos outros
    if (existing.authorId !== user.id && !store.channelPerms(user, existing.channelId).has("expulsar")) {
      throw forbidden("Você só pode apagar suas mensagens");
    }
    // apagar a que abriu um tópico leva as respostas junto (os arquivos delas saem na limpeza de órfãos)
    await uploads.remove(store.deleteMessage(existing.id));
    publish(existing.channelId, { type: "message.delete", channelId: existing.channelId, messageId: existing.id });
    const root = existing.threadRoot ? store.messageById(existing.threadRoot) : null;
    if (root) publish(root.channelId, { type: "message.update", message: root });
    return reply.status(204).send();
  });

  // ---------- enquetes ----------

  /** Enquete que a pessoa vê (votar não pede mais que isso). */
  const visiblePoll = (raw: string, userId: string) => {
    const message = visibleMessage(raw, userId);
    if (!message.poll) throw notFound("Enquete não encontrada");
    return message;
  };

  app.put<{ Params: { id: string } }>(
    "/api/messages/:id/poll/votes",
    { preHandler: requireUser, config: rateLimited(ctx, 30, "10 seconds") },
    async (req) => {
      const user = currentUser(req);
      const existing = visiblePoll(req.params.id, user.id);
      const { optionIds } = parse(pollVoteBody, req.body);
      const result = store.votePoll(existing.id, user.id, optionIds);
      if (result === "closed") throw badRequest("Esta enquete já terminou");
      if (result === "invalid") throw badRequest("Escolha inválida");
      const message = store.messageById(existing.id)!;
      publish(message.channelId, { type: "message.update", message });
      return { message };
    },
  );

  // Encerrar antes do prazo: quem criou ou quem modera a roda.
  app.post<{ Params: { id: string } }>("/api/messages/:id/poll/end", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const existing = visiblePoll(req.params.id, user.id);
    if (existing.authorId !== user.id && !store.channelPerms(user, existing.channelId).has("expulsar")) {
      throw forbidden("Só quem criou a enquete pode encerrar");
    }
    store.endPoll(existing.id);
    const message = store.messageById(existing.id)!;
    publish(message.channelId, { type: "message.update", message });
    return { message };
  });

  // ---------- fixadas ----------

  /** Quem fixa: na conversa, quem participa (e pode escrever); na roda, quem modera (expulsar) ou cuida das salas. */
  const canPin = (user: UserRecord, channelId: string) => {
    const perms = store.channelPerms(user, channelId);
    return store.channelById(channelId)?.conversation ? perms.has("enviar") : perms.has("expulsar") || perms.has("salas");
  };

  app.get<{ Params: { id: string } }>("/api/channels/:id/pins", { preHandler: requireUser }, async (req) => {
    const channel = messageChannel(req.params.id, currentUser(req).id);
    return { messages: store.pinnedMessages(channel.id) };
  });

  app.put<{ Params: { id: string } }>(
    "/api/messages/:id/pin",
    { preHandler: requireUser, config: rateLimited(ctx, 30, "1 minute") },
    async (req) => {
      const user = currentUser(req);
      const existing = visibleMessage(req.params.id, user.id);
      if (!canPin(user, existing.channelId)) throw forbidden("Seu cargo não pode fixar mensagens aqui");
      if (existing.pinnedAt !== null) return { message: existing };
      if (store.pinnedCount(existing.channelId) >= LIMITS.pinsPerChannel) {
        throw badRequest(`Já tem ${LIMITS.pinsPerChannel} mensagens fixadas aqui. Desafixe alguma antes.`);
      }
      const message = store.setPinned(existing.id, true)!;
      publish(message.channelId, { type: "message.update", message });
      return { message };
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/messages/:id/pin",
    { preHandler: requireUser, config: rateLimited(ctx, 30, "1 minute") },
    async (req) => {
      const user = currentUser(req);
      const existing = visibleMessage(req.params.id, user.id);
      if (!canPin(user, existing.channelId)) throw forbidden("Seu cargo não pode desafixar mensagens aqui");
      if (existing.pinnedAt === null) return { message: existing };
      const message = store.setPinned(existing.id, false)!;
      publish(message.channelId, { type: "message.update", message });
      return { message };
    },
  );
}
