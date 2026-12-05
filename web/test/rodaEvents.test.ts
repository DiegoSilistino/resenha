import { describe, expect, it } from "vitest";
import { eventWhen } from "../src/pages/RodaEvents.tsx";

describe("quando é o evento", () => {
  const now = new Date(2026, 11, 5, 18, 0).getTime(); // sexta, 05/12, 18h no fuso da máquina
  it("hoje, amanhã, outro dia e acontecendo agora", () => {
    expect(eventWhen(new Date(2026, 11, 5, 21, 0).getTime(), now)).toBe("Hoje, 21:00");
    expect(eventWhen(new Date(2026, 11, 6, 9, 30).getTime(), now)).toBe("Amanhã, 09:30");
    expect(eventWhen(new Date(2026, 11, 12, 21, 0).getTime(), now)).toMatch(/12\/12, 21:00$/);
    expect(eventWhen(now - 1, now)).toBe("Acontecendo agora");
  });
});
