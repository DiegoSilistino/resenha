import { createSign } from "node:crypto";

/**
 * Push para o app Android pelo Firebase Cloud Messaging (API HTTP v1). Sem biblioteca: a conta de
 * serviço assina um JWT (RS256), troca por um token de acesso de 1 h e manda a mensagem.
 */
export interface PushSender {
  /** "gone": o aparelho não existe mais (desinstalou o app); esqueça o token. Outros erros lançam. */
  send(token: string, data: Record<string, string>): Promise<"ok" | "gone">;
}

export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Aceita o JSON da chave como está ou em base64 (uma linha só, que cabe no .env). */
export function parseServiceAccount(raw: string): ServiceAccount {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw.trim(), "base64").toString("utf8");
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("não é o JSON da chave da conta de serviço do Firebase (nem em base64)");
  }
  const { project_id, client_email, private_key } = json;
  if (typeof project_id !== "string" || typeof client_email !== "string" || typeof private_key !== "string") {
    throw new Error("faltam project_id, client_email ou private_key (baixe a chave em Firebase → Contas de serviço)");
  }
  return { projectId: project_id, clientEmail: client_email, privateKey: private_key };
}

export function createFcmSender(account: ServiceAccount, fetchImpl: typeof fetch = fetch): PushSender {
  let cached: { token: string; until: number } | null = null;

  async function accessToken(): Promise<string> {
    if (cached && cached.until > Date.now()) return cached.token;
    const now = Math.floor(Date.now() / 1000);
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
      iss: account.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(account.privateKey, "base64url");
    const res = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    if (!res.ok) throw new Error(`o Google recusou a chave do Firebase (${res.status}): ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    return cached.token;
  }

  return {
    async send(token, data) {
      const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
        // só "data": quem monta a notificação é o app (canal, toque, o que abre ao tocar)
        body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ttl: data.kind === "call" ? "30s" : "86400s" } } }),
      });
      if (res.ok) return "ok";
      const text = await res.text();
      if (res.status === 404 || (res.status === 400 && text.includes("registration token"))) return "gone";
      throw new Error(`push recusado (${res.status}): ${text.slice(0, 300)}`);
    },
  };
}
