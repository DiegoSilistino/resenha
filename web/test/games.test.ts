import { beforeEach, describe, expect, it } from "vitest";
import { detectGame } from "../src/lib/games.ts";
import { statusLine } from "../src/lib/look.ts";
import { useApp } from "../src/state/app.ts";

describe("jogo aberto", () => {
  it("a Steam manda; sem ela, vale o primeiro .exe conhecido; programa da Steam que não é jogo fica de fora", () => {
    expect(detectGame(null)).toBeNull();
    expect(detectGame({ processes: ["explorer.exe", "chrome.exe"], steam: null })).toBeNull();
    expect(detectGame({ processes: ["explorer.exe", "fortniteclient-win64-shipping.exe"], steam: null })).toBe("Fortnite");
    expect(detectGame({ processes: ["steam.exe", "cs2.exe"], steam: { id: 730, name: "Counter-Strike 2" } })).toBe("Counter-Strike 2");
    expect(detectGame({ processes: ["steam.exe", "valorant-win64-shipping.exe"], steam: { id: 431960, name: "Wallpaper Engine" } })).toBe(
      "VALORANT",
    );
    expect(detectGame({ processes: ["constructor", "tostring"], steam: null })).toBeNull();
  });

  it("o jogo vem antes da atividade e do status", () => {
    const user = { status: "online" as const, activity: "estudando" };
    expect(statusLine(user, "online", "Roblox")).toBe("🎮 Roblox");
    expect(statusLine(user, "online")).toBe("estudando");
    expect(statusLine({ ...user, activity: "" }, "ausente")).toBe("Ausente");
  });

  describe("estado", () => {
    beforeEach(() => useApp.setState({ online: { u1: true }, games: {} }));

    it("abriu, trocou e fechou o jogo; sair do online também tira o jogo", () => {
      const { applyEvent } = useApp.getState();
      applyEvent({ type: "game", userId: "u1", game: "Fortnite" });
      expect(useApp.getState().games).toEqual({ u1: "Fortnite" });
      applyEvent({ type: "game", userId: "u1", game: null });
      expect(useApp.getState().games).toEqual({});
      applyEvent({ type: "game", userId: "u1", game: "Roblox" });
      applyEvent({ type: "presence", userId: "u1", online: false });
      expect(useApp.getState().games).toEqual({});
      expect(useApp.getState().online).toEqual({});
    });
  });
});
