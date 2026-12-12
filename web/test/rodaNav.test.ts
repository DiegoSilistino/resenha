import { describe, expect, it } from "vitest";
import type { Channel } from "@resenha/shared";
import { eventWhen } from "../src/lib/format.ts";
import { orderRodas, rodaActivity, rodaHref, rodaOfPath } from "../src/lib/rodaNav.ts";

const room = (id: string, rodaId: string, kind: Channel["kind"] = "text"): Channel => ({ id, rodaId, kind, name: id, position: 0 });
const channels = [room("geral", "firma"), room("ranked", "firma", "voice"), room("draft", "lol")];

describe("trilho das rodas", () => {
  it("a roda abre na última sala de texto vista; sem ela, na Visão geral", () => {
    expect(rodaHref("firma", channels, "geral")).toBe("/c/geral");
    expect(rodaHref("firma", channels, undefined)).toBe("/r/firma");
    // a sala sumiu, é de voz ou mudou de roda: Visão geral
    expect(rodaHref("firma", channels, "apagada")).toBe("/r/firma");
    expect(rodaHref("firma", channels, "ranked")).toBe("/r/firma");
    expect(rodaHref("firma", channels, "draft")).toBe("/r/firma");
  });

  it("sabe a roda da tela aberta (página da roda ou sala dela)", () => {
    expect(rodaOfPath("/r/firma", channels)).toBe("firma");
    expect(rodaOfPath("/c/draft", channels)).toBe("lol");
    expect(rodaOfPath("/c/desconhecida", channels)).toBeNull();
    expect(rodaOfPath("/conversas/abc", channels)).toBeNull();
    expect(rodaOfPath("/", channels)).toBeNull();
  });

  it("segue a ordem arrumada; rodas novas vão para o fim, da mais antiga", () => {
    const rodas = [
      { id: "a", createdAt: 1 },
      { id: "b", createdAt: 2 },
      { id: "c", createdAt: 3 },
      { id: "d", createdAt: 0 },
    ];
    expect(orderRodas(rodas, ["c", "a"]).map((r) => r.id)).toEqual(["c", "a", "d", "b"]);
    expect(orderRodas(rodas, []).map((r) => r.id)).toEqual(["d", "a", "b", "c"]);
  });

  it("acende com mensagem nova, conta menções e quem está em call; roda silenciada não acende", () => {
    const base = {
      me: false as const,
      channels,
      conversations: {},
      notifyPrefs: {},
      unread: { geral: 3 },
      mentions: { geral: 1, ranked: 2 },
      voice: { ranked: [{ userId: "u1" }, { userId: "u2" }] as never },
    };
    expect(rodaActivity(base, "firma")).toEqual({ unread: true, mentions: 3, inCall: 2 });
    expect(rodaActivity(base, "lol")).toEqual({ unread: false, mentions: 0, inCall: 0 });
    const muted = { ...base, notifyPrefs: { firma: { mutedUntil: Date.now() + 60_000 } } as never };
    expect(rodaActivity(muted, "firma").unread).toBe(false);
  });
});

describe("eventWhen", () => {
  const now = new Date(2026, 11, 12, 15, 0).getTime(); // sábado
  const at = (day: number, h = 21) => new Date(2026, 11, day, h, 0).getTime();
  it("hoje, amanhã, dia da semana e, mais longe, a data", () => {
    expect(eventWhen(at(12), now)).toBe("hoje 21:00");
    expect(eventWhen(at(13), now)).toBe("amanhã 21:00");
    expect(eventWhen(at(18), now)).toBe("sex 21:00");
    expect(eventWhen(at(24), now)).toBe("24/12");
    // começou há pouco (ainda aparece na lista)
    expect(eventWhen(at(12, 13), now)).toBe("hoje 13:00");
  });
});
