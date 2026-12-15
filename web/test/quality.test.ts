import { describe, expect, it } from "vitest";
import { callStats, linkSnapshot, parsePing, parseWatching, qualityInfo } from "../src/voice/quality.ts";

describe("telas que cada um assiste (chega pela sala)", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  it("aceita só lista de ids de texto", () => {
    expect(parseWatching(bytes('{"ids":["a","b"]}'))).toEqual(["a", "b"]);
    expect(parseWatching(bytes('{"ids":[]}'))).toEqual([]);
    expect(parseWatching(bytes('{"ids":[1]}'))).toBeNull();
    expect(parseWatching(bytes('{"ids":""}'))).toBeNull();
    expect(parseWatching(bytes(JSON.stringify({ ids: Array(51).fill("a") })))).toBeNull();
    expect(parseWatching(bytes("lixo"))).toBeNull();
  });
});

describe("ping que chega pela sala", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  it("aceita só um número razoável de ms (arredondado)", () => {
    expect(parsePing(bytes('{"ms":42.6}'))).toBe(43);
    expect(parsePing(bytes('{"ms":0}'))).toBeNull();
    expect(parsePing(bytes('{"ms":99999}'))).toBeNull();
    expect(parsePing(bytes('{"ms":"42"}'))).toBeNull();
    expect(parsePing(bytes("lixo"))).toBeNull();
  });
});

describe("resumo da conexão para o relatório de sinal ruim", () => {
  const stats = (sent: number, lostUp: number, received: number, lostDown: number, bytes: number, local: Record<string, string> = { candidateType: "srflx", protocol: "udp" }) => [
    { type: "transport", id: "T", selectedCandidatePairId: "P" },
    { type: "candidate-pair", id: "P", localCandidateId: "L", currentRoundTripTime: 0.019, bytesSent: bytes },
    { type: "local-candidate", id: "L", ...local },
    { type: "outbound-rtp", id: "O", packetsSent: sent },
    { type: "remote-inbound-rtp", id: "R", packetsLost: lostUp, jitter: 0.004 },
    { type: "inbound-rtp", id: "I", packetsReceived: received, packetsLost: lostDown, jitter: 0.03 },
  ];

  it("calcula perda e envio só do intervalo desde a última leitura", () => {
    const first = linkSnapshot(stats(1000, 0, 2000, 0, 1_000_000), null, 5);
    const s = linkSnapshot(stats(1250, 0, 2190, 10, 1_625_000), first.totals, 5);
    expect(s).toMatchObject({ path: "UDP direto", rttMs: 19, upLossPct: 0, downLossPct: 5, downJitterMs: 30, upKbps: 1000 });
  });

  it("diz quando a voz passa por TURN ou TCP, que costumam piorar a nota", () => {
    expect(linkSnapshot(stats(1, 0, 1, 0, 0, { candidateType: "relay", protocol: "udp", relayProtocol: "tcp" }), null, 5).path).toBe("TURN (tcp)");
    expect(linkSnapshot(stats(1, 0, 1, 0, 0, { candidateType: "host", protocol: "tcp" }), null, 5).path).toBe("TCP direto");
    expect(linkSnapshot([], null, 5).path).toBe("desconhecido");
  });

  it("caminho, ping e envio vêm da conexão do microfone, mesmo com ids repetidos na de recebimento", () => {
    const receiving = [
      { type: "transport", id: "T", selectedCandidatePairId: "P2" },
      { type: "candidate-pair", id: "P2", localCandidateId: "L2", currentRoundTripTime: 0.5, bytesSent: 625 },
      { type: "local-candidate", id: "L2", candidateType: "relay", protocol: "tcp" },
      { type: "inbound-rtp", id: "I", packetsReceived: 2000, packetsLost: 0, jitter: 0.003 },
    ];
    const sending = stats(1000, 0, 0, 0, 625_000).filter((s) => s.type !== "inbound-rtp");
    const s = linkSnapshot(callStats(sending, receiving), null, 5);
    expect(s).toMatchObject({ path: "UDP direto", rttMs: 19, upKbps: 1000, downJitterMs: 3 });
  });
});

describe("qualidade da conexão", () => {
  it("mapeia os níveis do LiveKit para barras e cores", () => {
    expect(qualityInfo("excellent")).toMatchObject({ bars: 3, tone: "good" });
    expect(qualityInfo("good")).toMatchObject({ bars: 2, tone: "fair" });
    expect(qualityInfo("poor")).toMatchObject({ bars: 1, tone: "bad" });
    expect(qualityInfo("lost")).toMatchObject({ bars: 0, tone: "bad" });
    expect(qualityInfo(undefined)).toMatchObject({ bars: 0, tone: "none" });
  });
});
