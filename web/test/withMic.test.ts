import { beforeEach, describe, expect, it } from "vitest";
import { useSettings } from "../src/state/settings.ts";
import { withMic } from "../src/voice/controller.ts";

const failure = (name: string) => Object.assign(new Error(name), { name });

describe("withMic: abre o microfone escolhido", () => {
  beforeEach(() => useSettings.setState({ micDeviceId: "fifine", noiseMode: "browser", echoCancellation: true, autoGainControl: false }));

  it("pede o aparelho como exact (com ideal o Chrome pega o padrão do Windows, que pode estar mudo)", async () => {
    const asked: MediaTrackConstraints[] = [];
    await withMic(async (audio) => void asked.push(audio));
    expect(asked).toEqual([{ deviceId: { exact: "fifine" }, echoCancellation: true, noiseSuppression: true, autoGainControl: false }]);
  });

  it("microfone salvo que sumiu: tenta de novo com o padrão", async () => {
    const asked: MediaTrackConstraints[] = [];
    const got = await withMic(async (audio) => {
      asked.push(audio);
      if (audio.deviceId) throw failure("OverconstrainedError");
      return "padrão";
    });
    expect(got).toBe("padrão");
    expect(asked).toHaveLength(2);
    expect(asked[1]).not.toHaveProperty("deviceId");
  });

  it("outro erro (permissão negada) não tenta de novo; sem aparelho escolhido, não manda nenhum", async () => {
    let calls = 0;
    const denied = withMic(async () => {
      calls++;
      throw failure("NotAllowedError");
    });
    await expect(denied).rejects.toThrow("NotAllowedError");
    expect(calls).toBe(1);

    useSettings.setState({ micDeviceId: null });
    const asked: MediaTrackConstraints[] = [];
    await withMic(async (audio) => void asked.push(audio));
    expect(asked[0]).not.toHaveProperty("deviceId");
  });
});
