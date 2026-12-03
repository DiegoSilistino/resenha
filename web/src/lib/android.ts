/**
 * Dentro do app Android (pasta android/): conta ao app quando há chamada (ele segura o microfone com a
 * tela bloqueada), registra o aparelho no servidor para o push e abre a conversa da notificação tocada.
 * No navegador não faz nada.
 */
import { create } from "zustand";
import { api } from "./api.ts";
import { androidPort } from "./desktop.ts";
import { openPath } from "./notify.ts";
import { realtime } from "./realtime.ts";
import { useApp } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";
import { useVoice } from "../voice/state.ts";

type FromApp = { type: "push"; token: string | null; enabled: boolean } | { type: "open"; path: string };

/** O push deste aparelho: token do Firebase (null: o app veio sem Firebase) e se o Android deixa notificar. */
export const useAndroid = create(() => ({ token: null as string | null, enabled: true }));

const post = (msg: object) => androidPort?.postMessage(JSON.stringify(msg));
const inCall = () => useVoice.getState().status !== "idle";

/** O servidor guarda o aparelho na sessão, com o "Avisar sobre" daqui (vale onde a roda ou a sala não escolheu). */
function register() {
  const { token } = useAndroid.getState();
  if (!token || useApp.getState().connection !== "online") return;
  // falhou (rede): a próxima conexão tenta de novo
  api.setPushToken(token, useSettings.getState().notifyMode).catch(() => undefined);
}

if (androidPort) {
  androidPort.onmessage = (e) => {
    const msg = JSON.parse(e.data) as FromApp;
    if (msg.type === "open") openPath(msg.path);
    if (msg.type === "push") {
      useAndroid.setState({ token: msg.token, enabled: msg.enabled });
      register();
    }
  };
  post({ type: "hello", call: inCall() });
  useVoice.subscribe((s, prev) => {
    if ((s.status !== "idle") !== (prev.status !== "idle")) post({ type: "call", on: inCall() });
  });
  realtime.onHello(register);
  useSettings.subscribe((s, prev) => {
    if (s.notifyMode !== prev.notifyMode) register();
  });
}
