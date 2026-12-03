import { Bell, BellOff } from "lucide-react";
import { toggleMuted } from "../state/app.ts";
import { useSettings } from "../state/settings.ts";

/** Sino que silencia uma sala, conversa ou roda: sem notificação, som, não lida nem número no ícone. */
export function MuteButton({ id, name, className = "icon-btn header-action", size = 20 }: { id: string; name: string; className?: string; size?: number }) {
  const muted = useSettings((s) => s.muted.includes(id));
  return (
    <button
      type="button"
      className={className}
      aria-pressed={muted}
      aria-label={`Silenciar ${name}`}
      title={muted ? `${name} está no silencioso neste aparelho. Clique para voltar a avisar.` : `Silenciar ${name}: sem notificação, som nem número no ícone`}
      onClick={() => toggleMuted(id)}
    >
      {muted ? <BellOff size={size} /> : <Bell size={size} />}
    </button>
  );
}
