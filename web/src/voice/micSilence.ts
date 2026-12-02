/**
 * Microfone sem som, como no Discord: logo depois de entrar na chamada ou trocar de microfone, se ele
 * só entrega silêncio absoluto (zeros: mudo no Windows, aparelho errado ou bloqueado) por alguns
 * segundos com o microfone aberto, vale avisar. Um microfone que funciona sempre tem algum chiado,
 * mesmo numa sala quieta; o primeiro som prova que ele funciona e desliga o aviso até a próxima troca
 * (quem só fica ouvindo calado não é incomodado).
 */
export const SILENT_DB = -110;
export const SILENT_MS = 5_000;

export class MicSilenceWatch {
  private since = 0;
  private proven = false;

  /** Entrou na chamada ou trocou de microfone: volta a vigiar. */
  arm(): void {
    this.proven = false;
    this.since = 0;
  }

  /** level: dBFS do microfone (null = sem leitura); live: o microfone deveria estar aberto. Devolve se avisa. */
  step(level: number | null, live: boolean, now: number): boolean {
    if (this.proven || level === null || !live) {
      this.since = 0;
      return false;
    }
    if (level > SILENT_DB) {
      this.proven = true;
      return false;
    }
    this.since ||= now;
    return now - this.since >= SILENT_MS;
  }
}
