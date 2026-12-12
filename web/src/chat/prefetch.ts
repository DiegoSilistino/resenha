import { api } from "../lib/api.ts";
import { useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

/**
 * Busca a primeira página de mensagens de uma sala ou conversa, se ainda não veio. A lista chama ao abrir;
 * a lista de salas e o Ctrl+K chamam antes (ao passar o mouse), então a conversa já abre pronta.
 * `quiet`: sem aviso de erro (a pessoa ainda nem clicou; a lista tenta de novo ao abrir).
 */
export function loadMessages(channelId: string, quiet = false): void {
  const s = useApp.getState().messages[channelId];
  if (s?.loaded || s?.loading) return;
  useApp.getState().setMessages(channelId, { loading: true });
  api
    .messages(channelId)
    .then((r) => useApp.getState().setMessages(channelId, { items: r.messages, hasMore: r.hasMore, loaded: true, loading: false }))
    .catch((err) => {
      useApp.getState().setMessages(channelId, { loading: false });
      if (!quiet) toast.fromError(err, "Não foi possível carregar as mensagens");
    });
}

/** Ao passar o mouse (ou o teclado) por cima: deixa a conversa pronta para abrir. */
export const prefetchMessages = (channelId: string) => loadMessages(channelId, true);
