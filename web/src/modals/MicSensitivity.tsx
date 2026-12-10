import { useEffect, useRef, useState } from "react";
import { useSettings } from "../state/settings.ts";
import { toast } from "../state/toasts.ts";
import { gateConfig, micChainConfig, micOptions, setMicTest, useVoice } from "../voice/controller.ts";
import { currentMicLevel, startMicTest } from "../voice/gate/processor.ts";

/** Faixa do medidor, em dBFS. */
const MIN_DB = -80;
const MAX_DB = 0;
const pct = (db: number) => `${Math.round(((Math.min(MAX_DB, Math.max(MIN_DB, db)) - MIN_DB) / (MAX_DB - MIN_DB)) * 100)}%`;

/**
 * Medidor ao vivo: barra do volume, marca do limiar e se o som está passando.
 * Lê o nível a cada quadro direto no DOM (sem re-render do React 60 vezes por segundo).
 */
function Meter() {
  const fill = useRef<HTMLSpanElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const lvl = currentMicLevel();
      if (fill.current && mark.current && label.current) {
        fill.current.style.width = lvl ? pct(lvl.level) : "0%";
        fill.current.dataset.open = lvl?.open ? "true" : "false";
        mark.current.style.left = pct(lvl ? lvl.threshold : useSettings.getState().micGateDb);
        label.current.textContent = !lvl
          ? "Sem leitura do microfone"
          : !lvl.open
            ? "Silêncio (cortado)"
            : useVoice.getState().micTest
              ? "Passando (só você ouve)"
              : "Transmitindo";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="mic-meter-wrap">
      <div className="mic-meter" aria-hidden="true">
        <span ref={fill} className="mic-meter-fill" />
        <span ref={mark} className="mic-meter-mark" />
      </div>
      <span ref={label} className="mic-meter-label" aria-live="off" />
    </div>
  );
}

export function MicSensitivity() {
  const s = useSettings();
  const inCall = useVoice((v) => v.status === "connected");
  const where = inCall ? "call" : "idle";
  // "Me ouvir" vale onde foi marcado: entrar ou sair da chamada desmarca (a chamada não fica muda de surpresa)
  const [hearIn, setHearIn] = useState<"call" | "idle" | null>(null);
  const hear = hearIn === where;
  const [meter, setMeter] = useState(false);
  // Fora da chamada, o teste abre o microfone à parte: o medidor e, com "Me ouvir", o som.
  const testing = !inCall && (meter || hear);
  const test = useRef<Awaited<ReturnType<typeof startMicTest>> | null>(null);
  const monitorRef = useRef(false);

  // Na chamada: enquanto marcado, você se ouve e a chamada fica muda. Fechar as configurações ou sair encerra.
  useEffect(() => {
    if (!inCall || !hear) return;
    setMicTest(true);
    return () => setMicTest(false);
  }, [inCall, hear]);

  // Encerra o teste ao fechar as configurações ou ao entrar numa chamada (aí o medidor usa a chamada).
  // Trocar microfone ou redução de ruído recomeça o teste com a cadeia nova.
  useEffect(() => {
    if (!testing) return;
    let cancelled = false;
    const { deviceId, echoCancellation, noiseSuppression, autoGainControl } = micOptions() as MediaTrackConstraints;
    startMicTest({ deviceId, echoCancellation, noiseSuppression, autoGainControl }, micChainConfig())
      .then((t) => {
        if (cancelled) return t.stop();
        test.current = t;
        t.setMonitor(monitorRef.current);
        if (!t.aiActive) toast.error("A redução de ruído com IA não carregou neste navegador.");
      })
      .catch(() => {
        setMeter(false);
        setHearIn(null);
        toast.error("Não consegui abrir o microfone. Libere o acesso no cadeado ao lado do endereço do site.");
      });
    return () => {
      cancelled = true;
      test.current?.stop();
      test.current = null;
    };
  }, [testing, s.micDeviceId, s.noiseMode, s.echoCancellation, s.autoGainControl]);

  useEffect(() => {
    monitorRef.current = hear && !inCall;
    test.current?.setMonitor(monitorRef.current);
  }, [hear, inCall]);

  useEffect(() => {
    test.current?.reconfigure(gateConfig());
  }, [s.micGate, s.micGateAuto, s.micGateDb, s.pttEnabled]);

  return (
    <>
      <fieldset className="field sensitivity">
        <legend>Sensibilidade do microfone</legend>
        <label className="check">
          <input type="checkbox" checked={s.micGate} onChange={(e) => s.set({ micGate: e.target.checked })} />
          <span>
            Só transmitir quando eu estiver falando
            <small>Nos intervalos entre as falas, não sai nada do seu microfone.</small>
          </span>
        </label>
        {s.micGate && s.pttEnabled && (
          <p className="muted small-note">Com o push-to-talk ligado, a tecla decide quando o microfone abre.</p>
        )}
        {s.micGate && !s.pttEnabled && (
          <>
            <label className="check">
              <input type="checkbox" checked={s.micGateAuto} onChange={(e) => s.set({ micGateAuto: e.target.checked })} />
              <span>
                Ajustar automaticamente
                <small>Acompanha o ruído do seu ambiente. Desmarque para escolher o nível na mão.</small>
              </span>
            </label>
            {/* sempre à vista (apagada no automático), senão parece que não dá para ajustar */}
            <label className="field">
              <span>Nível mínimo para transmitir: {s.micGateAuto ? "automático" : `${s.micGateDb} dB`}</span>
              <input
                type="range"
                min={-80}
                max={-10}
                step={1}
                value={s.micGateDb}
                disabled={s.micGateAuto}
                onChange={(e) => s.set({ micGateDb: Number(e.target.value) })}
              />
              <small>
                {s.micGateAuto
                  ? 'No automático, o nível acompanha o ruído do ambiente. Desmarque "Ajustar automaticamente" para escolher na mão.'
                  : "Fale normalmente: a barra deve passar da marca branca. Se o teclado também passa, suba o nível."}
              </small>
            </label>
          </>
        )}
      </fieldset>

      <fieldset className="field sensitivity">
        <legend>Testar o microfone</legend>
        {(inCall || testing) && <Meter />}
        <label className="check">
          <input type="checkbox" checked={hear} onChange={(e) => setHearIn(e.target.checked ? where : null)} />
          <span>
            Me ouvir
            <small>
              {inCall
                ? "Você escuta a sua voz como os amigos escutam, e a chamada fica muda enquanto estiver marcado: você não ouve ninguém e ninguém ouve você. "
                : "Você escuta a sua voz como os amigos vão escutar. Digite enquanto fala para ver a redução de ruído agindo. "}
              Use fone, senão o som volta para o microfone.
            </small>
          </span>
        </label>
        {inCall
          ? !hear && <small>Na chamada, o medidor mostra o que está indo para os amigos.</small>
          : !hear && (
              <div>
                <button type="button" className={meter ? "btn btn-small btn-ghost" : "btn btn-small"} onClick={() => setMeter(!meter)}>
                  {meter ? "Parar o medidor" : "Só ver o medidor"}
                </button>
              </div>
            )}
      </fieldset>
    </>
  );
}
