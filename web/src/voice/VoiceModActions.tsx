import { outranks, type VoiceModerateBody } from "@resenha/shared";
import { api } from "../lib/api.ts";
import { rodaPerms, useApp } from "../state/app.ts";
import { toast } from "../state/toasts.ts";

/** A pessoa na chamada, se você pode moderá-la (quem pode tirar pessoas da roda, e só quem tem cargo abaixo do seu). */
export function useVoiceModTarget(channelId: string, userId: string) {
  const member = useApp((s) => s.voice[channelId]?.find((m) => m.userId === userId));
  const me = useApp((s) => s.me);
  const rodaId = useApp((s) => s.channels.find((c) => c.id === channelId)?.rodaId);
  const roda = useApp((s) => (rodaId ? s.rodas[rodaId] : undefined));
  if (!member || !roda || !me || !outranks(roda, me.id, userId, me.role === "admin") || !rodaPerms(roda, me).has("expulsar")) return null;
  return { member, rodaId: roda.id };
}

/** Moderação de quem está numa chamada da roda: microfone, som, mover de sala e desconectar. */
export function VoiceModActions({ channelId, userId }: { channelId: string; userId: string }) {
  const target = useVoiceModTarget(channelId, userId);
  const allChannels = useApp((s) => s.channels);
  if (!target) return null;
  const { member } = target;
  const rooms = allChannels.filter((c) => c.rodaId === target.rodaId && c.kind === "voice" && c.id !== channelId);

  const act = (body: VoiceModerateBody) => void api.moderateVoice(userId, body).catch((err) => toast.fromError(err));
  return (
    <div className="voice-mod-actions" role="group" aria-label="Moderação">
      <button type="button" className="btn btn-small btn-outline" onClick={() => act({ action: member.serverMuted ? "unmute" : "mute" })}>
        {member.serverMuted ? "Liberar o microfone" : "Desligar o microfone"}
      </button>
      <button type="button" className="btn btn-small btn-outline" onClick={() => act({ action: member.serverDeafened ? "undeafen" : "deafen" })}>
        {member.serverDeafened ? "Devolver o som" : "Tirar o som"}
      </button>
      {rooms.length > 0 && (
        <select value="" aria-label="Mover para outra sala" onChange={(e) => e.target.value && act({ action: "move", channelId: e.target.value })}>
          <option value="">Mover para…</option>
          {rooms.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="btn btn-small btn-outline" data-danger onClick={() => act({ action: "disconnect" })}>
        Desconectar da chamada
      </button>
    </div>
  );
}
