import { describe, expect, it } from "vitest";
import type { Channel, Conversation, VoiceMember } from "@resenha/shared";
import { voiceChannelOf, voicePlaceName } from "../src/components/InVoice.tsx";
import { useApp } from "../src/state/app.ts";

const member = (userId: string): VoiceMember => ({ userId, muted: false, deafened: false, streaming: false, video: false, joinedAt: 1 });
const conv = (id: string, type: Conversation["type"], name = ""): Conversation => ({
  id,
  type,
  name,
  memberIds: ["eu", "ana"],
  lastMessage: null,
  reads: {},
  createdAt: 1,
});
const room: Channel = { id: "sala", name: "Jogos", kind: "voice", position: 0, rodaId: "r1" };
const where = (userId: string) => {
  const s = useApp.getState();
  const id = voiceChannelOf(s, userId);
  return id ? voicePlaceName(s, id) : null;
};

describe("Em voz", () => {
  it("sala de roda mostra sala e roda; quem não está em chamada fica de fora", () => {
    useApp.setState({ channels: [room], rodas: { r1: { name: "Turma" } as never }, conversations: {}, voice: { sala: [member("ana")] } });
    expect(where("ana")).toBe("Jogos · Turma");
    expect(where("bia")).toBeNull();
  });

  it("chamada da conversa a dois não conta; a de grupo sim", () => {
    useApp.setState({ channels: [], conversations: { dm: conv("dm", "dm") }, voice: { dm: [member("ana")] } });
    expect(where("ana")).toBeNull();
    useApp.setState({ conversations: { g: conv("g", "group", "Panelinha") }, voice: { g: [member("ana")] } });
    expect(where("ana")).toBe("Panelinha");
  });
});
