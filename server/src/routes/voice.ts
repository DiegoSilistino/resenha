import type { FastifyInstance, FastifyRequest } from "fastify";
import { outranks, voiceModerateBody, voiceTokenBody, type VoiceTokenResponse } from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, forbidden, HttpError, notFound, parse } from "../http.ts";
import type { UserRecord } from "../store.ts";
import type { VoiceHealth } from "../voice/livekit.ts";

/** Mensagem para quem tentou entrar na voz: o que aconteceu e o que fazer. */
export function voiceProblemMessage(health: VoiceHealth & { ok: false }, development: boolean): string {
  switch (health.problem) {
    case "unreachable":
      return development
        ? "O servidor de voz (LiveKit) não está rodando. Use `npm run dev`, que inicia ele junto, e veja as linhas [voz] no terminal."
        : "O servidor de voz está fora do ar. Quem administra: confira se o serviço livekit está rodando (docker compose ps).";
    case "unauthorized":
      return "O servidor de voz recusou as credenciais: LIVEKIT_API_KEY e LIVEKIT_API_SECRET do app não batem com as do LiveKit.";
    case "error":
      return "O servidor de voz respondeu com erro. Tente de novo em instantes.";
  }
}

export function registerVoiceRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, gateway, config, voice, hub } = ctx;
  const development = config.env === "development";
  let lastWarnAt = 0;

  async function ensureVoiceServer(req: FastifyRequest): Promise<void> {
    const health = await gateway.check();
    if (health.ok) return;
    // Registra no log do servidor (no máximo 1 vez por minuto, para não poluir).
    if (Date.now() - lastWarnAt > 60_000) {
      lastWarnAt = Date.now();
      req.log.warn({ problem: health.problem, detail: health.detail }, "servidor de voz indisponível");
    }
    throw new HttpError(503, voiceProblemMessage(health, development));
  }

  /** O que a pessoa transmite na sala: a tela depende do cargo; o microfone, de a moderação não ter travado. */
  const rightsOf = (user: UserRecord, channelId: string) => {
    const forced = voice.forcedOf(user.id, channelId);
    return { screen: store.channelPerms(user, channelId).has("tela"), mic: !forced.serverMuted && !forced.serverDeafened };
  };

  /** A sala tem limite e não cabe mais ninguém (quem já está nela não conta como novo)? */
  const isFull = (channelId: string, userId: string) => {
    const limit = store.channelById(channelId)?.userLimit;
    return !!limit && !voice.isIn(userId, channelId) && voice.members(channelId).length >= limit;
  };

  app.post(
    "/api/voice/token",
    { preHandler: requireUser, config: rateLimited(ctx, 30, "1 minute") },
    async (req): Promise<VoiceTokenResponse> => {
      const { channelId } = parse(voiceTokenBody, req.body);
      const me = currentUser(req);
      const channel = store.channelById(channelId);
      if (!channel || !store.canAccess(me.id, channel.id)) throw notFound("Canal não encontrado");
      if (!store.canCall(me.id, channel.id)) {
        throw badRequest(channel.conversation ? "Não dá para ligar nesta conversa" : "Esse canal não é de voz");
      }
      // quem modera entra mesmo com a sala cheia, como no Discord
      if (isFull(channel.id, me.id) && !(channel.rodaId && store.permsOf(me, channel.rodaId).has("expulsar"))) {
        throw forbidden(`A sala está cheia (limite de ${channel.userLimit} pessoas)`);
      }
      await ensureVoiceServer(req);
      // sem permissão (tela pelo cargo, microfone travado pela moderação), o próprio LiveKit recusa a transmissão
      return {
        url: gateway.publicUrl(req.protocol, req.host),
        token: await gateway.createToken(me, channel.id, rightsOf(me, channel.id)),
        ...voice.forcedOf(me.id, channel.id),
      };
    },
  );

  // Moderação na chamada de uma roda (quem pode tirar pessoas dela): microfone, som, mover e desconectar.
  app.post<{ Params: { userId: string } }>(
    "/api/voice/members/:userId",
    { preHandler: requireUser, config: rateLimited(ctx, 60, "1 minute") },
    async (req, reply) => {
      const me = currentUser(req);
      const body = parse(voiceModerateBody, req.body);
      const target = store.userById(req.params.userId);
      const fromId = target && voice.channelOf(target.id);
      const room = fromId ? store.channelById(fromId) : null;
      if (!target || !room?.rodaId || !store.canAccess(me.id, room.id)) throw notFound("Essa pessoa não está numa chamada");
      if (!store.permsOf(me, room.rodaId).has("expulsar")) throw forbidden("Seu cargo não modera as chamadas");
      if (target.id === me.id) throw badRequest("Use os seus botões de microfone e som");
      if (store.memberRole(room.rodaId, target.id)?.owner) throw forbidden("O dono não pode ser alvo disso");
      if (!outranks(store.rodaById(room.rodaId)!, me.id, target.id, me.role === "admin")) {
        throw forbidden("Essa pessoa está no seu cargo ou acima dele");
      }

      switch (body.action) {
        case "disconnect":
          await gateway.kick(target.id, room.id); // o app dela sai da chamada e avisa que foi removida
          break;
        case "move": {
          const to = store.channelById(body.channelId);
          if (!to || to.rodaId !== room.rodaId || to.kind !== "voice" || !store.canAccess(me.id, to.id)) throw notFound("Sala não encontrada");
          if (to.id === room.id) throw badRequest("A pessoa já está nessa sala");
          if (!store.canCall(target.id, to.id)) throw badRequest("Essa pessoa não pode entrar nessa sala");
          if (isFull(to.id, target.id)) throw forbidden(`A sala está cheia (limite de ${to.userLimit} pessoas)`);
          hub.sendToUser(target.id, { type: "voice.move", channelId: to.id }); // o app dela troca de sala
          break;
        }
        default: {
          const on = body.action === "mute" || body.action === "deafen";
          voice.setForced(target.id, room.id, body.action.endsWith("mute") ? { serverMuted: on } : { serverDeafened: on });
          await gateway.setRights(target.id, room.id, rightsOf(target, room.id));
        }
      }
      return reply.status(204).send();
    },
  );

  /** Diagnóstico rápido: abra /api/voice/health logado para ver se o app alcança o LiveKit. */
  app.get("/api/voice/health", { preHandler: requireUser }, async (req) => {
    const health = await gateway.check();
    return health.ok
      ? { ok: true, browserUrl: gateway.publicUrl(req.protocol, req.host) }
      : { ok: false, problem: health.problem, message: voiceProblemMessage(health, development) };
  });
}
