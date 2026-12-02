/** Barras de áudio do chat: o desenho de um áudio no tocador e o volume do microfone enquanto grava. */

/**
 * Volume de um trecho, de 0 a 1, em decibéis: -60 dB ou menos é 0 e 0 dB é 1. Em escala de dB a voz
 * baixa ainda mexe as barras (em escala linear ela mal sairia do chão).
 */
export function levelOf(samples: Float32Array): number {
  let sum = 0;
  for (const v of samples) sum += v * v;
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? Math.min(1, Math.max(0, (20 * Math.log10(rms) + 60) / 60)) : 0;
}

/** Desenho do áudio em `bars` barras de 0 a 1, proporcionais ao trecho mais alto. */
export function waveformOf(samples: Float32Array, bars: number): number[] {
  const size = Math.max(1, Math.floor(samples.length / bars));
  const levels = Array.from({ length: bars }, (_, i) => levelOf(samples.subarray(i * size, (i + 1) * size)));
  const max = Math.max(...levels);
  return levels.map((l) => (max > 0 ? l / max : 0));
}
