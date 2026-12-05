import type { FastifyInstance } from "fastify";
import { createEventBody, LIMITS } from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, forbidden, notFound, parse } from "../http.ts";
import { publishRoda } from "./rodas.ts";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Eventos marcados na roda ("sexta 21h, filme"), como no Discord: quem escreve na roda marca, todo mundo diz
 * "Vou" ou não, e na hora quem disse "Vou" recebe o aviso. A lista vai junto com a roda (roda.upsert).
 */
export function registerEventRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store } = ctx;

  const memberRoda = (rodaId: string, userId: string) => {
    const roda = store.rodaById(rodaId);
    if (!roda || !(userId in roda.members)) throw notFound("Roda não encontrada");
    return roda;
  };
  const eventIn = (rodaId: string, eventId: string) => {
    const event = store.rodaEventById(eventId);
    if (!event || event.rodaId !== rodaId) throw notFound("Evento não encontrado");
    return event;
  };

  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/events",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "10 minutes") },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = memberRoda(req.params.id, user.id);
      if (!store.permsOf(user, roda.id).has("enviar")) throw forbidden("Seu cargo não pode marcar eventos nesta roda");
      const body = parse(createEventBody, req.body);
      const now = Date.now();
      if (body.startsAt < now - 60_000) throw badRequest("Escolha um horário que ainda não passou");
      if (body.startsAt > now + YEAR_MS) throw badRequest("Marque para até um ano daqui");
      if (body.channelId && store.channelById(body.channelId)?.rodaId !== roda.id) throw badRequest("Essa sala não é desta roda");
      if (roda.events.filter((e) => e.startsAt > now).length >= LIMITS.rodaEventsMax) {
        throw badRequest(`A roda já tem ${LIMITS.rodaEventsMax} eventos marcados`);
      }
      store.insertRodaEvent({ rodaId: roda.id, ...body, createdBy: user.id });
      publishRoda(ctx, roda.id);
      return reply.status(201).send({ roda: store.rodaById(roda.id) });
    },
  );

  // Desmarcar: quem marcou ou quem cuida das salas.
  app.delete<{ Params: { id: string; eventId: string } }>("/api/rodas/:id/events/:eventId", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const roda = memberRoda(req.params.id, user.id);
    const event = eventIn(roda.id, req.params.eventId);
    if (event.createdBy !== user.id && !store.permsOf(user, roda.id).has("salas")) {
      throw forbidden("Só quem marcou (ou quem cuida das salas) desmarca o evento");
    }
    store.deleteRodaEvent(event.id);
    publishRoda(ctx, roda.id);
    return { roda: store.rodaById(roda.id) };
  });

  for (const going of [true, false]) {
    app.route<{ Params: { id: string; eventId: string } }>({
      method: going ? "PUT" : "DELETE",
      url: "/api/rodas/:id/events/:eventId/going",
      preHandler: requireUser,
      handler: async (req) => {
        const user = currentUser(req);
        const roda = memberRoda(req.params.id, user.id);
        store.setGoing(eventIn(roda.id, req.params.eventId).id, user.id, going);
        publishRoda(ctx, roda.id);
        return { roda: store.rodaById(roda.id) };
      },
    });
  }
}

/** A cada 30 s: avisa quem disse "Vou" (e ainda está na roda) dos eventos que começaram, no app e por push. */
export function announceDueEvents(ctx: AppContext, now = Date.now()): void {
  for (const { rodaId, ...event } of ctx.store.takeDueEvents(now)) {
    const roda = ctx.store.rodaById(rodaId);
    const to = event.goingIds.filter((id) => roda && id in roda.members);
    if (to.length === 0) continue;
    ctx.hub.sendToUsers(to, { type: "event.start", rodaId, event });
    ctx.push?.event(rodaId, event, to);
  }
}
