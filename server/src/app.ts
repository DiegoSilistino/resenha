import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import { LIMITS } from "@resenha/shared";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { forbidden, HttpError, sendError, unauthorized } from "./http.ts";
import { Hub } from "./realtime/hub.ts";
import { registerSocket } from "./realtime/socket.ts";
import { resolveSession, SESSION_COOKIE } from "./auth/sessions.ts";
import { BackupService } from "./backup/service.ts";
import { registerAdminRoutes } from "./routes/admin.ts";
import { registerAvatarRoutes } from "./routes/avatars.ts";
import { registerSocialRoutes } from "./routes/social.ts";
import { registerRodaRoutes } from "./routes/rodas.ts";
import { registerEventRoutes } from "./routes/events.ts";
import { registerBackupRoutes } from "./routes/backup.ts";
import { registerGifRoutes } from "./routes/gifs.ts";
import { registerLinkRoutes } from "./routes/links.ts";
import { LinkPreviewService, safeFetch, type LinkFetcher } from "./links/preview.ts";
import { registerDiagnosticsRoutes } from "./routes/diagnostics.ts";
import { registerSearchRoutes } from "./routes/search.ts";
import { registerSoundRoutes } from "./routes/sounds.ts";
import { registerStickerRoutes } from "./routes/stickers.ts";
import { registerAccountRoutes } from "./routes/account.ts";
import { registerReportRoutes } from "./routes/reports.ts";
import { createMailer, type Mailer } from "./mail.ts";
import { registerShopRoutes } from "./routes/shop.ts";
import { createGiphy, type GifProvider } from "./gifs/giphy.ts";
import { registerAuthRoutes } from "./routes/auth.ts";
import { registerChannelRoutes } from "./routes/channels.ts";
import { registerMeRoutes } from "./routes/me.ts";
import { registerMessageRoutes } from "./routes/messages.ts";
import { registerUploadRoutes } from "./routes/uploads.ts";
import { registerVoiceRoutes } from "./routes/voice.ts";
import { createFcmSender, type PushSender } from "./push/fcm.ts";
import { PushService } from "./push/service.ts";
import { Store } from "./store.ts";
import { UploadStorage } from "./uploads/storage.ts";
import { LiveKitGateway, type VoiceGateway } from "./voice/livekit.ts";
import { VoicePresence } from "./voice/presence.ts";
import { CallRinger } from "./voice/ringing.ts";
import { createOEmbedFetcher, type TitleFetcher } from "./watch/oembed.ts";
import { WatchService } from "./watch/service.ts";

export interface AppDeps {
  config: Config;
  db: Db;
  /** Substituíveis em testes. */
  voiceGateway?: VoiceGateway;
  fetchTitle?: TitleFetcher;
  /** fetch usado para falar com o GIPHY (substituível em testes). */
  gifFetch?: typeof fetch;
  /** Busca das páginas e imagens da prévia de links (nos testes, uma de mentira; sem ela, a de verdade). */
  linkFetch?: LinkFetcher;
  /** Envio de e-mail (nos testes, um que só guarda as mensagens); sem ele, vem do SMTP do .env. */
  mailer?: Mailer | null;
  /** Push do app Android (nos testes, um que só guarda); sem ele, vem do FCM_SERVICE_ACCOUNT do .env. */
  pushSender?: PushSender | null;
}

export interface AppContext {
  config: Config;
  store: Store;
  hub: Hub;
  voice: VoicePresence;
  /** Toque das chamadas nas conversas privadas. */
  ringer: CallRinger;
  /** Versão do site servido (muda a cada deploy); null sem o site compilado (desenvolvimento). */
  build: string | null;
  watch: WatchService;
  gateway: VoiceGateway;
  uploads: UploadStorage;
  avatars: UploadStorage;
  sounds: UploadStorage;
  backups: BackupService;
  /** null quando o servidor não tem chave do GIPHY. */
  gifs: GifProvider | null;
  /** null sem SMTP: recuperar a senha por e-mail fica desligado. */
  mailer: Mailer | null;
  /** null sem a chave do Firebase: o app Android só avisa com ele aberto. */
  push: PushService | null;
  /** Prévia dos links do chat. */
  links: LinkPreviewService;
}

export const requireUser = async (req: FastifyRequest) => {
  if (!req.auth) throw unauthorized();
};

export const requireAdmin = async (req: FastifyRequest) => {
  if (!req.auth) throw unauthorized();
  if (req.auth.user.role !== "admin") throw forbidden("Só administradores podem fazer isso");
};

/** Limite de requisições por rota (por usuário logado, senão por IP). Relaxado nos testes. */
export const rateLimited = (ctx: AppContext, max: number, timeWindow: string) => ({
  rateLimit: { max: ctx.config.env === "test" ? 10_000 : max, timeWindow },
});

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; ctx: AppContext }> {
  const { config } = deps;
  const hub = new Hub();
  const voice = new VoicePresence(hub);
  const store = new Store(deps.db);
  for (const id of store.invisibleUserIds()) hub.setHidden(id, true);
  // chamada e "assistir juntos" de conversa privada só chegam a quem participa
  // Desligando, o banco fecha antes das conexões saírem da chamada: aí o aviso não vai para ninguém
  // (na dúvida, nunca para todos).
  const audienceOf = (channelId: string): string[] | null => {
    try {
      return store.channelAudience(channelId);
    } catch {
      return [];
    }
  };
  voice.audienceOf = audienceOf;
  voice.scopeOf = (channelId) => {
    try {
      return store.channelById(channelId)?.rodaId ?? channelId;
    } catch {
      return channelId; // banco fechado (desligando)
    }
  };
  const ringer = Object.assign(new CallRinger(hub), { audienceOf });
  // rede privada: o online de cada um só chega a quem o conhece; com o banco fechado (desligando), a ninguém
  hub.presenceAudience = (userId) => {
    try {
      return store.relatedUserIds(userId);
    } catch {
      return [];
    }
  };
  const fetchTitle = deps.fetchTitle ?? createOEmbedFetcher();
  const ctx: AppContext = {
    config,
    store,
    hub,
    voice,
    ringer,
    build: webBuild(config.webDist),
    watch: Object.assign(new WatchService(hub, fetchTitle), {
      audienceOf,
    }),
    links: new LinkPreviewService(deps.linkFetch ?? safeFetch, fetchTitle),
    gateway: deps.voiceGateway ?? new LiveKitGateway(config.livekit),
    uploads: new UploadStorage(config.uploadsDir),
    avatars: new UploadStorage(config.avatarsDir),
    sounds: new UploadStorage(config.soundsDir),
    backups: new BackupService(deps.db, store, {
      data: config.dataDir,
      backups: config.backupsDir,
      uploads: config.uploadsDir,
      avatars: config.avatarsDir,
      sounds: config.soundsDir,
    }),
    gifs: config.giphy ? createGiphy({ ...config.giphy, ...(deps.gifFetch ? { fetch: deps.gifFetch } : {}) }) : null,
    mailer: deps.mailer !== undefined ? deps.mailer : createMailer(config.smtp),
    push: null, // depois do Fastify, para usar o log dele
  };
  await ctx.uploads.init();
  await ctx.avatars.init();
  await ctx.sounds.init();
  await ctx.backups.init();
  voice.onChannelEmpty((channelId) => ctx.watch.endSession(channelId));
  voice.onChannelEmpty((channelId) => ringer.end(channelId)); // quem ligou desistiu antes de atenderem
  // a chamada da conversa ganha a duração no histórico; desligando (banco fechado), fica para o próximo início
  store.endOpenCalls();
  voice.onChannelEmpty((channelId) => {
    try {
      const message = store.endCall(channelId);
      if (message) hub.publish(audienceOf(channelId), { type: "message.update", message });
    } catch {
      /* banco fechado: endOpenCalls fecha ao subir */
    }
  });

  const app = Fastify({
    trustProxy: config.trustProxy,
    logger:
      config.env === "test"
        ? false
        : { level: config.logLevel, redact: ["req.headers.cookie", 'res.headers["set-cookie"]'] },
  });

  const pushSender = deps.pushSender !== undefined ? deps.pushSender : config.fcm ? createFcmSender(config.fcm) : null;
  if (pushSender) ctx.push = new PushService(store, hub, pushSender, app.log);

  app.decorateRequest("auth", null);

  await app.register(cookie);
  await app.register(helmet, {
    // CSP só faz sentido quando este servidor entrega o frontend (produção).
    contentSecurityPolicy: config.webDist ? { useDefaults: false, directives: cspDirectives(config) } : false,
    crossOriginEmbedderPolicy: false,
    // O player do YouTube exige o cabeçalho Referer; "no-referrer" quebra o embed (erro 153).
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  });
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (req) => req.auth?.user.id ?? req.ip,
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
    }),
  });
  await app.register(multipart, {
    limits: { fileSize: LIMITS.uploadMaxBytes, files: 1, fields: 5, parts: 6 },
  });
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  // Registro sem rotas: só habilita reply.sendFile para os anexos.
  await app.register(fastifyStatic, { root: config.uploadsDir, serve: false });

  // Sessão pelo cookie, em toda requisição da API e do WebSocket.
  app.addHook("onRequest", async (req) => {
    if (!req.url.startsWith("/api/") && !req.url.startsWith("/ws")) return;
    const session = resolveSession(ctx.store, req.cookies[SESSION_COOKIE]);
    req.auth = session ? { user: session.user, tokenHash: session.tokenHash } : null;

    // Defesa contra CSRF além do SameSite=Lax: mutações vindas de outro site são recusadas.
    if (!SAFE_METHODS.has(req.method) && !isSameOrigin(req)) throw forbidden("Origem não permitida");
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err instanceof HttpError) return sendError(reply, err);
    const status = err.statusCode ?? 500;
    if (status === 429) return sendError(reply, new HttpError(429, "Muitas tentativas seguidas. Espere um pouco e tente de novo."));
    if (status === 413 || err.code === "FST_REQ_FILE_TOO_LARGE") {
      return sendError(reply, new HttpError(413, `Arquivo maior que ${LIMITS.uploadMaxBytes / 1024 / 1024} MB`));
    }
    if (status < 500) return sendError(reply, new HttpError(status, err.message));
    req.log.error(err);
    return sendError(reply, new HttpError(500, "Erro interno. Tente de novo em instantes."));
  });

  app.get("/api/health", async () => ({ ok: true }));

  registerAuthRoutes(app, ctx);
  registerMeRoutes(app, ctx);
  registerAdminRoutes(app, ctx);
  registerChannelRoutes(app, ctx);
  registerMessageRoutes(app, ctx);
  registerUploadRoutes(app, ctx);
  registerAvatarRoutes(app, ctx);
  registerBackupRoutes(app, ctx);
  registerGifRoutes(app, ctx);
  registerLinkRoutes(app, ctx);
  registerDiagnosticsRoutes(app, ctx);
  registerSearchRoutes(app, ctx);
  registerSoundRoutes(app, ctx);
  registerStickerRoutes(app, ctx);
  registerAccountRoutes(app, ctx);
  registerReportRoutes(app, ctx);
  registerVoiceRoutes(app, ctx);
  registerSocialRoutes(app, ctx);
  registerRodaRoutes(app, ctx);
  registerEventRoutes(app, ctx);
  registerShopRoutes(app, ctx);
  registerSocket(app, ctx);

  await registerFrontend(app, config);

  return { app, ctx };
}

export function isSameOrigin(req: FastifyRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // navegadores sempre mandam Origin em POST cross-site; clientes não-navegador não usam cookie de terceiros
  try {
    return new URL(origin).host === req.host;
  } catch {
    return false;
  }
}

async function registerFrontend(app: FastifyInstance, config: Config) {
  const dist = config.webDist;
  if (!dist || !existsSync(path.join(dist, "index.html"))) {
    app.setNotFoundHandler((_req, reply) => sendError(reply, new HttpError(404, "Não encontrado")));
    return;
  }
  // A prévia do link (WhatsApp, Discord) só aceita o endereço completo da imagem, e o domínio só o servidor sabe.
  const html = readFileSync(path.join(dist, "index.html"), "utf8").replace(
    "</head>",
    `  <meta property="og:image" content="${config.publicUrl}/og.jpg" />\n  </head>`,
  );
  await app.register(fastifyStatic, {
    root: dist,
    decorateReply: false,
    wildcard: false,
    index: false,
    cacheControl: false, // o cabeçalho é definido abaixo, por tipo de arquivo
    setHeaders(reply, filePath) {
      // Arquivos com hash no nome podem ficar em cache para sempre; o index.html nunca.
      reply.header(
        "Cache-Control",
        filePath.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
      );
    },
  });
  // SPA: qualquer rota GET que não seja API/arquivo cai no index.html.
  app.setNotFoundHandler((req, reply) => {
    // Arquivo de /assets que não existe (ex.: de uma versão anterior) é 404 de verdade, nunca a
    // página inicial: assim o navegador entende o erro e o app recarrega na versão nova.
    if (
      (req.method !== "GET" && req.method !== "HEAD") ||
      req.url.startsWith("/api/") ||
      req.url.startsWith("/ws") ||
      req.url.startsWith("/assets/")
    ) {
      return sendError(reply, new HttpError(404, "Não encontrado"));
    }
    reply.header("Cache-Control", "no-cache");
    return reply.type("text/html; charset=utf-8").send(html);
  });
}

/** Impressão do index.html do site: cada build tem outros nomes de arquivo dentro dele, então muda a cada deploy. */
function webBuild(dist: string | null): string | null {
  if (!dist) return null;
  try {
    return createHash("sha256").update(readFileSync(path.join(dist, "index.html"))).digest("hex").slice(0, 12);
  } catch {
    return null;
  }
}

function cspDirectives(config: Config): Record<string, string[]> {
  const connect = ["'self'"];
  if (config.livekit.publicUrl) connect.push(new URL(config.livekit.publicUrl).origin);
  return {
    "default-src": ["'self'"],
    // 'wasm-unsafe-eval' libera só compilar WebAssembly (a IA de redução de ruído), não eval de JavaScript.
    "script-src": ["'self'", "'wasm-unsafe-eval'", "https://www.youtube.com", "https://s.ytimg.com"],
    "frame-src": ["https://www.youtube.com", "https://www.youtube-nocookie.com"],
    // GIFs vêm direto dos servidores do GIPHY (media0..4.giphy.com, i.giphy.com).
    "img-src": ["'self'", "data:", "blob:", "https://i.ytimg.com", "https://*.giphy.com"],
    "media-src": ["'self'", "blob:", "https://*.giphy.com"],
    "connect-src": connect,
    "style-src": ["'self'", "'unsafe-inline'"],
    "font-src": ["'self'", "data:"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
}
