import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

/**
 * Migrações em ordem. Nunca edite uma migração já publicada: acrescente outra.
 * A versão aplicada fica em PRAGMA user_version.
 */
export const MIGRATIONS: string[] = [
  /* 1 */ `
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    display_name  TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    avatar_color  TEXT NOT NULL,
    created_at    INTEGER NOT NULL,
    disabled_at   INTEGER
  );

  CREATE TABLE sessions (
    token_hash   TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    user_agent   TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE invites (
    code       TEXT PRIMARY KEY,
    role       TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    max_uses   INTEGER NOT NULL,
    uses       INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    revoked_at INTEGER
  );

  CREATE TABLE channels (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('text', 'voice')),
    position   INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    author_id  TEXT NOT NULL REFERENCES users(id),
    content    TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    edited_at  INTEGER
  );
  CREATE INDEX messages_channel ON messages(channel_id, id);

  CREATE TABLE attachments (
    id          TEXT PRIMARY KEY,
    uploader_id TEXT NOT NULL REFERENCES users(id),
    message_id  INTEGER REFERENCES messages(id) ON DELETE CASCADE,
    filename    TEXT NOT NULL,
    mime        TEXT NOT NULL,
    size        INTEGER NOT NULL,
    inline      INTEGER NOT NULL,
    created_at  INTEGER NOT NULL
  );
  CREATE INDEX attachments_message ON attachments(message_id);
  `,
  /* 2: foto de perfil, reações e pequenos valores do sistema */ `
  ALTER TABLE users ADD COLUMN avatar_id TEXT;
  ALTER TABLE users ADD COLUMN avatar_mime TEXT;

  CREATE TABLE reactions (
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id),
    emoji      TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (message_id, emoji, user_id)
  );

  CREATE TABLE meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  /* 3: respostas. Sem chave estrangeira de propósito: se a original for apagada, a
     resposta continua apontando para ela e mostra "mensagem apagada". */ `
  ALTER TABLE messages ADD COLUMN reply_to INTEGER;
  `,
  /* 4: painel de erros e soundboard */ `
  CREATE TABLE client_errors (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    message    TEXT NOT NULL,
    detail     TEXT NOT NULL,
    user_agent TEXT NOT NULL,
    context    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE sounds (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    emoji       TEXT NOT NULL,
    uploader_id TEXT NOT NULL REFERENCES users(id),
    mime        TEXT NOT NULL,
    size        INTEGER NOT NULL,
    created_at  INTEGER NOT NULL
  );
  `,
  /* 5: contas removidas (a linha fica só para assinar mensagens antigas como "Ex-membro") */ `
  ALTER TABLE users ADD COLUMN removed_at INTEGER;
  `,
  // 6: status, atividade, recado, visual do perfil (JSON validado pelo lookSchema) e capa.
  `
  ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'online';
  ALTER TABLE users ADD COLUMN activity TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN note TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN look TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE users ADD COLUMN banner_id TEXT;
  ALTER TABLE users ADD COLUMN banner_mime TEXT;
  `,
  // 7: conversas privadas (canal de texto com membros), amizades e link de amizade.
  // O CHECK de channels.kind não deixa outro tipo; recriar a tabela apagaria as mensagens em
  // cascata, então a conversa é um canal de texto marcado na coluna nova.
  `
  ALTER TABLE channels ADD COLUMN conversation TEXT CHECK (conversation IN ('dm', 'group'));

  CREATE TABLE channel_members (
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at  INTEGER NOT NULL,
    last_read  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (channel_id, user_id)
  );
  CREATE INDEX channel_members_user ON channel_members (user_id);

  -- uma linha por par: quem pediu (user_id) e quem recebeu (friend_id)
  CREATE TABLE friendships (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status     TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, friend_id)
  );
  CREATE INDEX friendships_friend ON friendships (friend_id);

  ALTER TABLE users ADD COLUMN friend_code TEXT;
  CREATE UNIQUE INDEX users_friend_code ON users (friend_code);
  `,
  // 8: rodas (grupos com salas, cargos e membros). O grupo que já existia vira a roda "Resenha":
  // o admin mais antigo é o Dono, os outros admins ficam na Moderação e o resto como Membro.
  `
  CREATE TABLE rodas (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    hue         INTEGER NOT NULL,
    privacy     TEXT NOT NULL CHECK (privacy IN ('privada', 'aberta')),
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE roda_roles (
    id         TEXT PRIMARY KEY,
    roda_id    TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    color      TEXT NOT NULL,
    perms      TEXT NOT NULL,
    position   INTEGER NOT NULL,
    is_owner   INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX roda_roles_roda ON roda_roles (roda_id);

  CREATE TABLE roda_members (
    roda_id   TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id   TEXT NOT NULL REFERENCES roda_roles(id),
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (roda_id, user_id)
  );
  CREATE INDEX roda_members_user ON roda_members (user_id);

  CREATE TABLE roda_requests (
    roda_id    TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (roda_id, user_id)
  );

  ALTER TABLE channels ADD COLUMN roda_id TEXT REFERENCES rodas(id) ON DELETE CASCADE;
  ALTER TABLE invites ADD COLUMN roda_id TEXT REFERENCES rodas(id) ON DELETE CASCADE;
  ALTER TABLE invites ADD COLUMN approval INTEGER NOT NULL DEFAULT 0;

  INSERT INTO rodas (id, name, description, hue, privacy, created_at)
    VALUES ('resenha', 'Resenha', '', 122, 'privada', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
  INSERT INTO roda_roles (id, roda_id, name, color, perms, position, is_owner, is_default) VALUES
    ('resenha-dono', 'resenha', 'Dono', '#ffb27a',
     '["ver","enviar","anexar","voz","tela","convidar","salas","expulsar"]', 0, 1, 0),
    ('resenha-mod', 'resenha', 'Moderação', '#7cc4ff',
     '["ver","enviar","anexar","voz","tela","convidar","expulsar"]', 1, 0, 0),
    ('resenha-membro', 'resenha', 'Membro', '#b4b4bc', '["ver","enviar","anexar","voz","tela"]', 2, 0, 1);
  INSERT INTO roda_members (roda_id, user_id, role_id, joined_at)
    SELECT 'resenha', u.id,
      CASE
        WHEN u.id = (SELECT id FROM users WHERE role = 'admin' AND removed_at IS NULL ORDER BY created_at LIMIT 1)
          THEN 'resenha-dono'
        WHEN u.role = 'admin' THEN 'resenha-mod'
        ELSE 'resenha-membro'
      END,
      u.created_at
    FROM users u WHERE u.removed_at IS NULL;
  UPDATE channels SET roda_id = 'resenha' WHERE conversation IS NULL;
  UPDATE invites SET roda_id = 'resenha';
  `,
  // 9: tag de 4 números que separa nicks iguais ("bia#0912"), sorteada para quem já existe.
  `
  ALTER TABLE users ADD COLUMN tag TEXT NOT NULL DEFAULT '0000';
  UPDATE users SET tag = printf('%04d', abs(random()) % 10000);
  `,
  // 10: capa da roda (imagem ou GIF, na pasta das fotos), com posição e zoom como a do perfil.
  `
  ALTER TABLE rodas ADD COLUMN banner_id TEXT;
  ALTER TABLE rodas ADD COLUMN banner_mime TEXT;
  ALTER TABLE rodas ADD COLUMN banner_x REAL NOT NULL DEFAULT 50;
  ALTER TABLE rodas ADD COLUMN banner_y REAL NOT NULL DEFAULT 50;
  ALTER TABLE rodas ADD COLUMN banner_zoom REAL NOT NULL DEFAULT 1;
  `,
  // 11: foto da roda (no lugar das iniciais), na pasta das fotos como a do perfil.
  `
  ALTER TABLE rodas ADD COLUMN icon_id TEXT;
  ALTER TABLE rodas ADD COLUMN icon_mime TEXT;
  `,
  // 12: loja (moedas, dia do bônus, moedas de call no dia, itens comprados), feedback implementado
  // e avisos guardados para a pessoa.
  `
  ALTER TABLE users ADD COLUMN coins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN daily_on TEXT;
  ALTER TABLE users ADD COLUMN voice_on TEXT;
  ALTER TABLE users ADD COLUMN voice_coins INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE user_items (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item TEXT NOT NULL,
    bought_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, item)
  );
  ALTER TABLE client_errors ADD COLUMN done_at INTEGER;
  CREATE TABLE notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX notices_user ON notices(user_id);
  `,
  // 13: vídeo do iPhone (.mov) passa a tocar no chat, inclusive os que já foram enviados.
  `
  UPDATE attachments SET inline = 1 WHERE mime = 'video/quicktime';
  `,
  // 14: mesa de sons pessoal e figurinhas pessoais (as criadas e as favoritadas de outras pessoas).
  `
  ALTER TABLE sounds ADD COLUMN personal INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE stickers (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL REFERENCES users(id),
    mime TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE user_stickers (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sticker_id TEXT NOT NULL REFERENCES stickers(id),
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, sticker_id)
  );
  `,
  // 15: segurança: e-mail (recuperar a senha), verificação em duas etapas, bloqueios e denúncias.
  `
  ALTER TABLE users ADD COLUMN email TEXT;
  ALTER TABLE users ADD COLUMN totp_secret TEXT;
  ALTER TABLE users ADD COLUMN totp_pending TEXT;
  ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
  CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL;
  CREATE TABLE auth_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, purpose)
  );
  CREATE TABLE recovery_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    PRIMARY KEY (user_id, code_hash)
  );
  CREATE TABLE blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  );
  CREATE TABLE reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id TEXT NOT NULL REFERENCES users(id),
    target_user_id TEXT NOT NULL REFERENCES users(id),
    message_id INTEGER,
    channel_id TEXT,
    content TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    done_at INTEGER
  );
  `,
  // 16: silenciar (até quando) e o que avisar por roda, sala, conversa ou pessoa, em todos os aparelhos.
  `
  CREATE TABLE notify_prefs (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL,
    muted_until INTEGER,
    level TEXT,
    PRIMARY KEY (user_id, target_id)
  );
  `,
  // 17: permissão de mencionar @todos. Os cargos que já existem e tiram pessoas da roda (a Moderação)
  // ganham; o Membro não, como o @everyone do Discord. O dono sempre pode tudo.
  `
  UPDATE roda_roles SET perms = json_insert(perms, '$[#]', 'todos')
  WHERE is_owner = 0
    AND CASE WHEN json_valid(perms) THEN
      EXISTS (SELECT 1 FROM json_each(roda_roles.perms) WHERE value = 'expulsar')
      AND NOT EXISTS (SELECT 1 FROM json_each(roda_roles.perms) WHERE value = 'todos')
    ELSE 0 END;
  `,
  // 18: aparelhos que recebem push (app Android). Saem junto com a sessão: sair da conta para de avisar.
  `
  CREATE TABLE push_tokens (
    token        TEXT PRIMARY KEY,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode         TEXT NOT NULL CHECK (mode IN ('all', 'mentions', 'none')),
    created_at   INTEGER NOT NULL
  );
  CREATE INDEX push_tokens_user ON push_tokens (user_id);
  `,
  // 19: até onde cada pessoa leu cada sala de roda (as conversas usam channel_members.last_read). Quem já
  // está nas rodas começa com tudo lido: antes as não lidas ficavam só no navegador.
  `
  CREATE TABLE channel_reads (
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_read  INTEGER NOT NULL,
    PRIMARY KEY (channel_id, user_id)
  ) WITHOUT ROWID;
  INSERT INTO channel_reads (channel_id, user_id, last_read)
    SELECT c.id, rm.user_id, (SELECT COALESCE(MAX(m.id), 0) FROM messages m WHERE m.channel_id = c.id)
    FROM roda_members rm JOIN channels c ON c.roda_id = rm.roda_id AND c.conversation IS NULL;
  `,
  // 20: mensagens fixadas (como no Discord): quando foi fixada; null = não está.
  `
  ALTER TABLE messages ADD COLUMN pinned_at INTEGER;
  CREATE INDEX messages_pinned ON messages (channel_id, pinned_at) WHERE pinned_at IS NOT NULL;
  `,
  // 21: enquetes (a pergunta é o texto da mensagem): respostas e votos.
  `
  CREATE TABLE polls (
    message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    multiple   INTEGER NOT NULL DEFAULT 0,
    ends_at    INTEGER NOT NULL
  );
  CREATE TABLE poll_options (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL REFERENCES polls(message_id) ON DELETE CASCADE,
    position   INTEGER NOT NULL,
    text       TEXT NOT NULL
  );
  CREATE INDEX poll_options_message ON poll_options (message_id, position);
  CREATE TABLE poll_votes (
    option_id  INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (option_id, user_id)
  ) WITHOUT ROWID;
  `,
  // 22: mensagem encaminhada de outra sala ou conversa (cópia com a marca "Encaminhada"; não diz de onde veio).
  `
  ALTER TABLE messages ADD COLUMN forwarded INTEGER NOT NULL DEFAULT 0;
  `,
  // 23: emojis próprios da roda (`:caramelo:`). O id é o da imagem, na pasta das fotos.
  `
  CREATE TABLE roda_emojis (
    id         TEXT PRIMARY KEY,
    roda_id    TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    mime       TEXT NOT NULL,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (roda_id, name)
  );
  `,
  // 24: moderação da roda: banidos (não voltam nem por convite), castigo (só lê até a hora) e sala só para alguns cargos.
  `
  CREATE TABLE roda_bans (
    roda_id    TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    banned_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (roda_id, user_id)
  );
  ALTER TABLE roda_members ADD COLUMN timeout_until INTEGER;
  ALTER TABLE channels ADD COLUMN role_ids TEXT;
  `,
  // 25: apelido de cada um na roda e categorias que agrupam as salas (apagar a categoria solta as salas).
  `
  ALTER TABLE roda_members ADD COLUMN nickname TEXT;
  CREATE TABLE channel_categories (
    id       TEXT PRIMARY KEY,
    roda_id  TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    name     TEXT NOT NULL,
    position INTEGER NOT NULL
  );
  ALTER TABLE channels ADD COLUMN category_id TEXT REFERENCES channel_categories(id) ON DELETE SET NULL;
  `,
  // 26: eventos marcados na roda ("sexta 21h, filme"), quem disse "Vou" e se o aviso da hora já saiu.
  `
  CREATE TABLE roda_events (
    id          TEXT PRIMARY KEY,
    roda_id     TEXT NOT NULL REFERENCES rodas(id) ON DELETE CASCADE,
    channel_id  TEXT REFERENCES channels(id) ON DELETE SET NULL,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    starts_at   INTEGER NOT NULL,
    created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL,
    notified    INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX roda_events_roda ON roda_events (roda_id, starts_at);
  CREATE INDEX roda_events_due ON roda_events (starts_at) WHERE notified = 0;
  CREATE TABLE roda_event_going (
    event_id   TEXT NOT NULL REFERENCES roda_events(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (event_id, user_id)
  ) WITHOUT ROWID;
  `,
  // 27: tópicos (como no Discord): a resposta guarda a mensagem que abriu o tópico e fica fora da conversa
  // principal; apagar a que abriu leva as respostas.
  `
  ALTER TABLE messages ADD COLUMN thread_root INTEGER REFERENCES messages(id) ON DELETE CASCADE;
  CREATE INDEX messages_thread ON messages (thread_root, id) WHERE thread_root IS NOT NULL;
  `,
  // 28: limite de pessoas na chamada de uma sala de voz (null = sem limite).
  `
  ALTER TABLE channels ADD COLUMN user_limit INTEGER;
  `,
  // 29: moedas novas: dias seguidos do bônus diário e moedas de mensagem no dia (teto como o da call).
  `
  ALTER TABLE users ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN message_on TEXT;
  ALTER TABLE users ADD COLUMN message_coins INTEGER NOT NULL DEFAULT 0;
  `,
  // 30: chamada da conversa vira uma linha no histórico ("ana iniciou uma chamada que durou 2 horas"):
  // quem entrou (lista JSON; preenchida = é chamada) e quando acabou; o índice acha a chamada aberta.
  `
  ALTER TABLE messages ADD COLUMN call_participants TEXT;
  ALTER TABLE messages ADD COLUMN call_ended_at INTEGER;
  CREATE INDEX messages_open_call ON messages (channel_id) WHERE call_participants IS NOT NULL AND call_ended_at IS NULL;
  `,
];

/**
 * Índice de busca (FTS5, sem diferenciar acentos e maiúsculas). Fica fora das migrações
 * numeradas de propósito: se um dia o SQLite vier sem FTS5, o app sobe do mesmo jeito e a
 * busca usa LIKE. Devolve se o índice está disponível.
 */
export function ensureSearchIndex(db: Db): boolean {
  try {
    const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'messages_fts'").get();
    if (exists) return true;
    transaction(db, () => {
      db.exec(`
        CREATE VIRTUAL TABLE messages_fts USING fts5(
          content, content='messages', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
        );
        CREATE TRIGGER messages_fts_ai AFTER INSERT ON messages BEGIN
          INSERT INTO messages_fts(rowid, content) VALUES (new.id, new.content);
        END;
        CREATE TRIGGER messages_fts_ad AFTER DELETE ON messages BEGIN
          INSERT INTO messages_fts(messages_fts, rowid, content) VALUES ('delete', old.id, old.content);
        END;
        CREATE TRIGGER messages_fts_au AFTER UPDATE OF content ON messages BEGIN
          INSERT INTO messages_fts(messages_fts, rowid, content) VALUES ('delete', old.id, old.content);
          INSERT INTO messages_fts(rowid, content) VALUES (new.id, new.content);
        END;
        INSERT INTO messages_fts(messages_fts) VALUES ('rebuild');
      `);
    });
    return true;
  } catch {
    return false;
  }
}

export function openDatabase(file: string): Db {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  backupBeforeMigrating(db, file);
  migrate(db);
  ensureSearchIndex(db);
  return db;
}

/**
 * Antes de mudar a estrutura de um banco que já tem dados, guarda uma cópia em
 * DATA_DIR/backups/resenha-antes-da-vN-<data>.db. Se a atualização der errado, é só voltar.
 */
function backupBeforeMigrating(db: Db, file: string): void {
  if (file === ":memory:") return;
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  if (user_version === 0 || user_version >= MIGRATIONS.length) return;
  const dir = path.join(path.dirname(path.resolve(file)), "backups");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  db.prepare("VACUUM INTO ?").run(path.join(dir, `resenha-antes-da-v${MIGRATIONS.length}-${stamp}.db`));
}

export function migrate(db: Db): void {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

/** Executa `fn` numa transação; desfaz tudo se lançar erro. */
export function transaction<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
