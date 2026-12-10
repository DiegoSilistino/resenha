import type { FastifyInstance } from "fastify";
import {
  bannerGifBody,
  categoryBody,
  createChannelBody,
  createRodaBody,
  LIMITS,
  memberRoleBody,
  nicknameBody,
  outranks,
  reorderChannelsBody,
  roleBelow,
  rodaEmojiQuery,
  roleBody,
  rodaInviteBody,
  timeoutBody,
  transferOwnerBody,
  updateRodaBody,
  type Invite,
  type Permission,
  type Roda,
  type RodaRole,
} from "@resenha/shared";
import { rateLimited, requireUser, type AppContext } from "../app.ts";
import { badRequest, currentUser, forbidden, notFound, parse } from "../http.ts";
import { buildHello, introduce } from "../realtime/socket.ts";
import { toRodaSummary, type UserRecord } from "../store.ts";
import { inviteUrl, newInviteCode } from "./admin.ts";
import { readBannerUpload, receiveAvatar, writeBanner } from "./avatars.ts";
import { isInviteUsable } from "./auth.ts";

/** Cores das rodas novas (matiz): sorteia uma para cada. */
const RODA_HUES = [40, 85, 125, 160, 215, 260, 305, 350];

/** Manda o estado completo de novo para quem entrou, saiu ou mudou de cargo (as salas visíveis mudam). */
export function resync(ctx: AppContext, userIds: Iterable<string>) {
  for (const id of new Set(userIds)) {
    const user = ctx.store.userById(id);
    if (user) ctx.hub.sendToUser(id, buildHello(ctx, user));
  }
}

/**
 * Avisa quem faz parte que a roda mudou (membros, cargos, pedidos, nome). Se ela é aberta,
 * todo mundo fica sabendo também (a lista "Abertas para entrar" se atualiza sozinha).
 */
export function publishRoda(ctx: AppContext, rodaId: string) {
  const roda = ctx.store.rodaById(rodaId);
  if (!roda) return;
  ctx.hub.sendToUsers(Object.keys(roda.members), { type: "roda.upsert", roda });
  if (roda.privacy === "aberta") ctx.hub.broadcast({ type: "roda.open", roda: toRodaSummary(roda) });
}

/**
 * Entrar na roda pelo convite: direto ou, se o convite pede aprovação, como pedido.
 * Quem chama já consumiu (ou vai consumir) um uso do convite.
 */
export function joinViaInvite(ctx: AppContext, user: UserRecord, invite: Invite): "joined" | "requested" | "already" {
  const { store } = ctx;
  if (!invite.rodaId || !store.rodaById(invite.rodaId)) return "already";
  if (store.memberRole(invite.rodaId, user.id)) return "already";
  if (invite.approval) {
    store.addRequest(invite.rodaId, user.id);
    introduce(ctx, user.id); // quem vai aprovar precisa ver quem pediu
    publishRoda(ctx, invite.rodaId);
    return "requested";
  }
  store.addMember(invite.rodaId, user.id, user.role === "admin");
  introduce(ctx, user.id); // quem já estava na roda passa a ver quem chegou
  publishRoda(ctx, invite.rodaId);
  resync(ctx, [user.id]);
  return "joined";
}

export function registerRodaRoutes(app: FastifyInstance, ctx: AppContext) {
  const { store, hub, voice, watch, gateway, uploads } = ctx;

  /** A roda, se a pessoa faz parte (senão, para ela, não existe). */
  const rodaFor = (id: string, user: UserRecord): Roda => {
    const roda = store.rodaById(id);
    if (!roda || !(user.id in roda.members)) throw notFound("Roda não encontrada");
    return roda;
  };

  const need = (user: UserRecord, rodaId: string, perm: Permission, msg: string) => {
    if (!store.permsOf(user, rodaId).has(perm)) throw forbidden(msg);
  };

  const ownerOnly = (user: UserRecord, rodaId: string) => {
    if (!store.memberRole(rodaId, user.id)?.owner && user.role !== "admin") {
      throw forbidden("Só o dono da roda pode fazer isso");
    }
  };

  /** Hierarquia: só age sobre quem tem um cargo abaixo do seu (o dono e o admin do site, sobre todos menos o dono). */
  const above = (user: UserRecord, roda: Roda, targetId: string) => {
    if (!outranks(roda, user.id, targetId, user.role === "admin")) throw forbidden("Essa pessoa está no seu cargo ou acima dele");
  };

  /** Editar, apagar ou dar um cargo: precisa de "cargos" e ele tem que estar abaixo do seu. */
  const manageRole = (user: UserRecord, roda: Roda, role: RodaRole) => {
    need(user, roda.id, "cargos", "Seu cargo não mexe nos cargos");
    if (!roleBelow(roda, user.id, role, user.role === "admin")) throw forbidden("Esse cargo está no nível do seu ou acima");
  };

  /** Você só liga ou desliga os poderes que você mesmo tem; os outros ficam como estavam. */
  const grantable = (user: UserRecord, rodaId: string, wanted: Permission[], had: Permission[]) => {
    const mine = store.permsOf(user, rodaId);
    return [...wanted.filter((p) => mine.has(p)), ...had.filter((p) => !mine.has(p))];
  };

  /** Tira alguém de todas as chamadas da roda (saiu, foi expulso, a roda acabou). */
  const dropFromCalls = async (rodaId: string, userId: string) => {
    for (const c of store.listChannels(rodaId)) {
      if (voice.isIn(userId, c.id)) await gateway.kick(userId, c.id);
    }
  };

  const leave = async (rodaId: string, userId: string) => {
    await dropFromCalls(rodaId, userId);
    store.removeMember(rodaId, userId);
    publishRoda(ctx, rodaId);
    resync(ctx, [userId]);
  };

  // ---------- a roda ----------

  app.post("/api/rodas", { preHandler: requireUser, config: rateLimited(ctx, 10, "10 minutes") }, async (req, reply) => {
    const body = parse(createRodaBody, req.body);
    const hue = RODA_HUES[Math.floor(Math.random() * RODA_HUES.length)]!;
    const roda = store.createRoda({ name: body.name, description: body.description, privacy: body.privacy, hue }, currentUser(req).id, body.template);
    resync(ctx, [currentUser(req).id]);
    publishRoda(ctx, roda.id);
    return reply.status(201).send({ roda });
  });

  app.patch<{ Params: { id: string } }>("/api/rodas/:id", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    ownerOnly(user, req.params.id);
    const roda = store.updateRoda(req.params.id, parse(updateRodaBody, req.body))!;
    publishRoda(ctx, roda.id);
    if (roda.privacy === "privada") hub.broadcast({ type: "roda.closed", rodaId: roda.id });
    return { roda };
  });

  app.delete<{ Params: { id: string } }>("/api/rodas/:id", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    ownerOnly(user, roda.id);
    const members = Object.keys(roda.members);
    const { channelIds, attachmentIds, imageIds } = store.deleteRoda(roda.id);
    for (const id of channelIds) {
      const kicked = voice.clearChannel(id);
      watch.removeChannel(id);
      await Promise.all(kicked.map((userId) => gateway.kick(userId, id)));
    }
    await uploads.remove(attachmentIds);
    await ctx.avatars.remove(imageIds);
    resync(ctx, members);
    hub.broadcast({ type: "roda.closed", rodaId: roda.id });
    return reply.status(204).send();
  });

  // ---------- capa e foto (só o dono, como o resto da aba Geral) ----------

  /** Troca a capa ou a foto, apaga a anterior do disco e avisa quem está na roda. */
  const replaceImage = async (rodaId: string, kind: "banner" | "icon", image: { id: string; mime: string } | null) => {
    const previous = store.setRodaImage(rodaId, kind, image);
    if (previous) await ctx.avatars.remove([previous]);
    publishRoda(ctx, rodaId);
    return { roda: store.rodaById(rodaId)! };
  };
  /** Confere antes de ler o arquivo: quem não pode nem chega a mandar os bytes para o disco. */
  const ownedRoda = (rodaId: string, user: UserRecord) => {
    rodaFor(rodaId, user);
    ownerOnly(user, rodaId);
  };

  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/banner",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "10 minutes") },
    async (req) => {
      ownedRoda(req.params.id, currentUser(req));
      return replaceImage(req.params.id, "banner", await writeBanner(ctx, await readBannerUpload(req)));
    },
  );

  // GIF escolhido no seletor: o servidor baixa do GIPHY e guarda como se fosse enviado.
  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/banner/gif",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "10 minutes") },
    async (req) => {
      if (!ctx.gifs) throw notFound();
      ownedRoda(req.params.id, currentUser(req));
      const { url } = parse(bannerGifBody, req.body);
      return replaceImage(req.params.id, "banner", await writeBanner(ctx, await ctx.gifs.download(url, LIMITS.bannerMaxBytes)));
    },
  );

  app.delete<{ Params: { id: string } }>("/api/rodas/:id/banner", { preHandler: requireUser }, async (req) => {
    ownedRoda(req.params.id, currentUser(req));
    return replaceImage(req.params.id, "banner", null);
  });

  // Foto da roda: as mesmas regras da foto de perfil (imagem parada, recortada no navegador).
  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/icon",
    { preHandler: requireUser, config: rateLimited(ctx, 10, "10 minutes") },
    async (req) => {
      ownedRoda(req.params.id, currentUser(req));
      return replaceImage(req.params.id, "icon", await receiveAvatar(req, ctx));
    },
  );

  app.delete<{ Params: { id: string } }>("/api/rodas/:id/icon", { preHandler: requireUser }, async (req) => {
    ownedRoda(req.params.id, currentUser(req));
    return replaceImage(req.params.id, "icon", null);
  });

  // Roda aberta: qualquer pessoa entra sem convite.
  app.post<{ Params: { id: string } }>("/api/rodas/:id/join", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = store.rodaById(req.params.id);
    if (!roda || roda.privacy !== "aberta") throw notFound("Roda não encontrada");
    if (store.isBanned(roda.id, user.id)) throw forbidden("Você foi banido desta roda");
    store.addMember(roda.id, user.id, user.role === "admin");
    introduce(ctx, user.id);
    publishRoda(ctx, roda.id);
    resync(ctx, [user.id]);
    return reply.status(204).send();
  });

  // ---------- membros ----------

  app.delete<{ Params: { id: string } }>("/api/rodas/:id/members/me", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    if (store.memberRole(req.params.id, user.id)?.owner) {
      throw badRequest("O dono não sai da roda: apague a roda em Ajustes, se for o caso");
    }
    await leave(req.params.id, user.id);
    return reply.status(204).send();
  });

  app.delete<{ Params: { id: string; userId: string } }>(
    "/api/rodas/:id/members/:userId",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "expulsar", "Seu cargo não pode tirar pessoas da roda");
      const target = req.params.userId;
      if (!(target in roda.members)) throw notFound("Essa pessoa não está na roda");
      if (target === user.id) throw badRequest("Para sair, use Sair da roda");
      if (store.memberRole(roda.id, target)?.owner) throw forbidden("O dono não pode ser tirado da roda");
      above(user, roda, target);
      await leave(roda.id, target);
      return reply.status(204).send();
    },
  );

  // ---------- apelido e categorias de salas ----------

  // Seu apelido nesta roda (vazio volta ao nome de sempre).
  app.put<{ Params: { id: string } }>("/api/rodas/:id/members/me/nickname", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    const { nickname } = parse(nicknameBody, req.body);
    store.setNickname(roda.id, user.id, nickname || null);
    publishRoda(ctx, roda.id);
    return reply.status(204).send();
  });

  app.post<{ Params: { id: string } }>("/api/rodas/:id/categories", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    need(user, roda.id, "salas", "Seu cargo não pode mexer nas salas");
    if (roda.categories.length >= 30) throw badRequest("Uma roda tem no máximo 30 categorias");
    store.createCategory(roda.id, parse(categoryBody, req.body).name);
    publishRoda(ctx, roda.id);
    return reply.status(201).send({ roda: store.rodaById(roda.id) });
  });

  app.patch<{ Params: { id: string; categoryId: string } }>(
    "/api/rodas/:id/categories/:categoryId",
    { preHandler: requireUser },
    async (req) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "salas", "Seu cargo não pode mexer nas salas");
      if (!store.renameCategory(roda.id, req.params.categoryId, parse(categoryBody, req.body).name)) throw notFound("Categoria não encontrada");
      publishRoda(ctx, roda.id);
      return { roda: store.rodaById(roda.id) };
    },
  );

  // Apagar a categoria não apaga as salas: elas voltam para os grupos de texto e voz.
  app.delete<{ Params: { id: string; categoryId: string } }>(
    "/api/rodas/:id/categories/:categoryId",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "salas", "Seu cargo não pode mexer nas salas");
      if (!store.deleteCategory(roda.id, req.params.categoryId)) throw notFound("Categoria não encontrada");
      publishRoda(ctx, roda.id);
      resync(ctx, store.rodaMemberIds(roda.id)); // as salas dela mudaram de grupo
      return reply.status(204).send();
    },
  );

  // ---------- banir e castigo (quem pode tirar pessoas da roda) ----------

  /** Alvo de banimento ou castigo: outra pessoa, que não seja o dono. */
  const moderationTarget = (user: UserRecord, roda: Roda, targetId: string, action: string) => {
    need(user, roda.id, "expulsar", `Seu cargo não pode ${action}`);
    if (targetId === user.id) throw badRequest(`Você não pode ${action} a si mesmo`);
    const target = store.userById(targetId);
    if (!target) throw notFound("Pessoa não encontrada");
    if (store.memberRole(roda.id, targetId)?.owner) throw forbidden(`O dono não pode ser alvo disso`);
    above(user, roda, targetId);
    return target;
  };

  // Banir: tira da roda e não deixa voltar, nem por convite nem pela roda aberta.
  app.put<{ Params: { id: string; userId: string } }>("/api/rodas/:id/bans/:userId", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    const target = moderationTarget(user, roda, req.params.userId, "banir");
    store.ban(roda.id, target.id, user.id);
    if (target.id in roda.members) await leave(roda.id, target.id);
    else publishRoda(ctx, roda.id);
    return reply.status(204).send();
  });

  app.delete<{ Params: { id: string; userId: string } }>("/api/rodas/:id/bans/:userId", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    need(user, roda.id, "expulsar", "Seu cargo não pode desbanir");
    if (!store.unban(roda.id, req.params.userId)) throw notFound("Essa pessoa não está banida");
    return reply.status(204).send();
  });

  app.get<{ Params: { id: string } }>("/api/rodas/:id/bans", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    need(user, roda.id, "expulsar", "Seu cargo não vê os banidos");
    return { bans: store.bansOf(roda.id) };
  });

  // Castigo: por um tempo a pessoa só lê (não escreve nem entra na chamada). 0 minutos tira.
  app.put<{ Params: { id: string; userId: string } }>(
    "/api/rodas/:id/members/:userId/timeout",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      const target = moderationTarget(user, roda, req.params.userId, "pôr de castigo");
      if (!(target.id in roda.members)) throw notFound("Essa pessoa não está na roda");
      if (target.role === "admin") throw forbidden("Administrador do site não fica de castigo");
      const { minutes } = parse(timeoutBody, req.body);
      store.setTimeoutUntil(roda.id, target.id, minutes ? Date.now() + minutes * 60_000 : null);
      if (minutes) {
        await dropFromCalls(roda.id, target.id);
        // quando acabar, todos ficam sabendo (a caixa de mensagem dela volta sozinha)
        setTimeout(() => {
          try {
            publishRoda(ctx, roda.id);
          } catch {
            // servidor desligando: quem abrir depois já recebe sem o castigo
          }
        }, minutes * 60_000).unref();
      }
      publishRoda(ctx, roda.id);
      return reply.status(204).send();
    },
  );

  app.patch<{ Params: { id: string; userId: string } }>(
    "/api/rodas/:id/members/:userId",
    { preHandler: requireUser },
    async (req) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "cargos", "Seu cargo não mexe nos cargos");
      const { roleId } = parse(memberRoleBody, req.body);
      if (store.memberRole(roda.id, req.params.userId)?.owner) throw forbidden("O cargo do dono não muda");
      const role = store.roleById(roleId);
      if (!role || role.rodaId !== roda.id || role.owner) throw badRequest("Cargo inválido");
      above(user, roda, req.params.userId);
      manageRole(user, roda, role);
      if (!store.setMemberRole(roda.id, req.params.userId, roleId)) throw badRequest("Cargo inválido");
      publishRoda(ctx, roda.id);
      resync(ctx, [req.params.userId]);
      return { roda: store.rodaById(roda.id) };
    },
  );

  // Passar a posse: a pessoa vira Dono e quem era dono fica com o cargo que ela tinha.
  app.post<{ Params: { id: string } }>("/api/rodas/:id/owner", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    ownerOnly(user, roda.id);
    const { userId } = parse(transferOwnerBody, req.body);
    const previous = store.transferOwnership(roda.id, userId);
    if (previous === null) throw badRequest("Essa pessoa não está na roda ou já é a dona");
    publishRoda(ctx, roda.id);
    resync(ctx, [userId, previous].filter(Boolean));
    return { roda: store.rodaById(roda.id) };
  });

  // ---------- cargos ----------

  app.post<{ Params: { id: string } }>("/api/rodas/:id/roles", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    need(user, req.params.id, "cargos", "Seu cargo não mexe nos cargos");
    // o cargo novo entra embaixo (logo acima do de quem entra), sempre abaixo do de quem criou
    const body = parse(roleBody, req.body);
    const role = store.createRole(req.params.id, { ...body, perms: grantable(user, req.params.id, body.perms, []) });
    publishRoda(ctx, req.params.id);
    return reply.status(201).send({ role });
  });

  // Ordem dos cargos do meio, do mais alto ao mais baixo (o dono fica no topo e o de quem entra, embaixo).
  // Quem não é o dono só arruma os que estão abaixo do seu: do seu para cima, nada muda de lugar.
  app.put<{ Params: { id: string } }>("/api/rodas/:id/roles/order", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    need(user, roda.id, "cargos", "Seu cargo não mexe nos cargos");
    const { ids } = parse(reorderChannelsBody, req.body);
    const middle = roda.roles.filter((r) => !r.owner && !r.isDefault);
    const current = middle.map((r) => r.id);
    if (ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((id) => current.includes(id))) {
      throw badRequest("Os cargos mudaram enquanto você arrumava; tente de novo");
    }
    const locked = middle.filter((r) => !roleBelow(roda, user.id, r, user.role === "admin"));
    if (locked.some((r) => ids.indexOf(r.id) !== current.indexOf(r.id))) throw forbidden("Você só muda de lugar os cargos abaixo do seu");
    store.reorderRoles(ids);
    publishRoda(ctx, roda.id);
    return { roda: store.rodaById(roda.id) };
  });

  app.patch<{ Params: { id: string; roleId: string } }>("/api/rodas/:id/roles/:roleId", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    const roda = rodaFor(req.params.id, user);
    const role = store.roleById(req.params.roleId);
    if (!role || role.rodaId !== roda.id) throw notFound("Cargo não encontrado");
    if (role.owner) ownerOnly(user, roda.id); // nome e cor do cargo de dono: só o dono
    else manageRole(user, roda, role);
    const body = parse(roleBody, req.body);
    store.updateRole(role.id, { ...body, perms: grantable(user, roda.id, body.perms, role.perms) });
    publishRoda(ctx, roda.id);
    // os poderes mudaram: quem tem o cargo pode passar a ver (ou deixar de ver) salas
    resync(ctx, Object.entries(roda.members).filter(([, r]) => r === role.id).map(([u]) => u));
    return { roda: store.rodaById(roda.id) };
  });

  app.delete<{ Params: { id: string; roleId: string } }>(
    "/api/rodas/:id/roles/:roleId",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "cargos", "Seu cargo não mexe nos cargos");
      const role = store.roleById(req.params.roleId);
      if (!role || role.rodaId !== roda.id) throw notFound("Cargo não encontrado");
      if (!role.owner) manageRole(user, roda, role);
      if (!store.deleteRole(role.id)) throw badRequest("O cargo de dono e o cargo de quem entra não podem ser apagados");
      publishRoda(ctx, roda.id);
      resync(ctx, Object.entries(roda.members).filter(([, r]) => r === role.id).map(([u]) => u));
      return reply.status(204).send();
    },
  );

  // ---------- convites e pedidos ----------

  const withUrl = (invite: Invite) => ({ ...invite, url: inviteUrl(ctx, invite.code) });

  app.get<{ Params: { id: string } }>("/api/rodas/:id/invites", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    need(user, req.params.id, "convidar", "Seu cargo não pode convidar");
    return { invites: store.listRodaInvites(req.params.id).map(withUrl) };
  });

  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/invites",
    { preHandler: requireUser, config: rateLimited(ctx, 20, "10 minutes") },
    async (req, reply) => {
      const user = currentUser(req);
      rodaFor(req.params.id, user);
      need(user, req.params.id, "convidar", "Seu cargo não pode convidar");
      const body = parse(rodaInviteBody, req.body ?? {});
      const invite = store.createInvite({
        code: newInviteCode(),
        role: "member",
        maxUses: body.maxUses,
        expiresAt: body.expiresInMinutes === null ? null : Date.now() + body.expiresInMinutes * 60_000,
        createdBy: user.id,
        rodaId: req.params.id,
        approval: body.approval,
      });
      return reply.status(201).send({ invite: withUrl(invite) });
    },
  );

  app.delete<{ Params: { id: string; code: string } }>(
    "/api/rodas/:id/invites/:code",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      rodaFor(req.params.id, user);
      need(user, req.params.id, "convidar", "Seu cargo não pode mexer nos convites");
      if (store.inviteByCode(req.params.code)?.rodaId !== req.params.id || !store.revokeInvite(req.params.code)) {
        throw notFound("Convite não encontrado");
      }
      return reply.status(204).send();
    },
  );

  app.post<{ Params: { id: string; userId: string } }>(
    "/api/rodas/:id/requests/:userId/approve",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "convidar", "Seu cargo não pode aprovar pedidos");
      const target = store.userById(req.params.userId);
      if (!roda.requests.includes(req.params.userId) || !target || store.isBanned(roda.id, target.id)) {
        throw notFound("Pedido não encontrado");
      }
      store.addMember(roda.id, target.id, target.role === "admin");
      introduce(ctx, target.id);
      publishRoda(ctx, roda.id);
      resync(ctx, [target.id]);
      return reply.status(204).send();
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>(
    "/api/rodas/:id/requests/:userId",
    { preHandler: requireUser },
    async (req, reply) => {
      const user = currentUser(req);
      rodaFor(req.params.id, user);
      need(user, req.params.id, "convidar", "Seu cargo não pode recusar pedidos");
      if (store.removeRequest(req.params.id, req.params.userId)) publishRoda(ctx, req.params.id);
      return reply.status(204).send();
    },
  );

  // Quem já tem conta abre o convite e entra (ou pede para entrar).
  app.post<{ Params: { code: string } }>(
    "/api/invites/:code/join",
    { preHandler: requireUser, config: rateLimited(ctx, 20, "10 minutes") },
    async (req) => {
      const user = currentUser(req);
      const invite = store.inviteByCode(req.params.code);
      if (!isInviteUsable(invite) || !invite.rodaId) throw notFound("Convite inválido, expirado ou já usado");
      if (store.memberRole(invite.rodaId, user.id)) return { status: "already", rodaId: invite.rodaId };
      if (store.isBanned(invite.rodaId, user.id)) throw forbidden("Você foi banido desta roda");
      if (!store.consumeInvite(invite.code)) throw notFound("Convite inválido, expirado ou já usado");
      return { status: joinViaInvite(ctx, user, invite), rodaId: invite.rodaId };
    },
  );

  // ---------- salas ----------

  app.post<{ Params: { id: string } }>("/api/rodas/:id/channels", { preHandler: requireUser }, async (req, reply) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    need(user, req.params.id, "salas", "Seu cargo não pode criar salas");
    const body = parse(createChannelBody, req.body);
    const channel = store.createChannel(body.name, body.kind, req.params.id);
    hub.publish(store.channelAudience(channel.id), { type: "channel.upsert", channel });
    return reply.status(201).send({ channel });
  });

  /** Reordenar (arrastar na lateral ou setinhas nos ajustes): recebe a lista inteira, de uma vez. */
  app.put<{ Params: { id: string } }>("/api/rodas/:id/channels/order", { preHandler: requireUser }, async (req) => {
    const user = currentUser(req);
    rodaFor(req.params.id, user);
    need(user, req.params.id, "salas", "Seu cargo não pode mexer nas salas");
    const { ids } = parse(reorderChannelsBody, req.body);
    const current = new Set(store.listChannels(req.params.id).map((c) => c.id));
    if (ids.length !== current.size || new Set(ids).size !== ids.length || !ids.every((id) => current.has(id))) {
      throw badRequest("As salas mudaram enquanto você arrumava; tente de novo");
    }
    const channels = store.reorderChannels(ids);
    for (const channel of channels) hub.publish(store.channelAudience(channel.id), { type: "channel.upsert", channel });
    return { channels };
  });

  // ---------- emojis da roda (`:caramelo:`), como no Discord: quem cuida das salas põe e tira ----------

  app.post<{ Params: { id: string } }>(
    "/api/rodas/:id/emojis",
    { preHandler: requireUser, config: rateLimited(ctx, 20, "10 minutes") },
    async (req, reply) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "salas", "Seu cargo não pode mexer nos emojis da roda");
      const { name } = parse(rodaEmojiQuery, req.query);
      if (roda.emojis.length >= LIMITS.rodaEmojisMax) throw badRequest(`A roda já tem ${LIMITS.rodaEmojisMax} emojis. Tire algum antes.`);
      if (roda.emojis.some((e) => e.name === name)) throw badRequest(`Já existe o :${name}: nesta roda`);
      const image = await receiveAvatar(req, ctx, { animated: true, maxBytes: LIMITS.rodaEmojiMaxBytes });
      if (!store.insertRodaEmoji({ ...image, rodaId: roda.id, name, createdBy: user.id })) {
        await ctx.avatars.remove([image.id]); // dois enviaram o mesmo nome ao mesmo tempo
        throw badRequest(`Já existe o :${name}: nesta roda`);
      }
      publishRoda(ctx, roda.id);
      return reply.status(201).send({ roda: store.rodaById(roda.id) });
    },
  );

  // Mensagens antigas com o emoji passam a mostrar o texto `:nome:`.
  app.delete<{ Params: { id: string; emojiId: string } }>(
    "/api/rodas/:id/emojis/:emojiId",
    { preHandler: requireUser },
    async (req) => {
      const user = currentUser(req);
      const roda = rodaFor(req.params.id, user);
      need(user, roda.id, "salas", "Seu cargo não pode mexer nos emojis da roda");
      if (!store.deleteRodaEmoji(roda.id, req.params.emojiId)) throw notFound("Emoji não encontrado");
      await ctx.avatars.remove([req.params.emojiId]);
      publishRoda(ctx, roda.id);
      return { roda: store.rodaById(roda.id) };
    },
  );
}
