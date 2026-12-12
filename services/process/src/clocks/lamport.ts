export class LamportClock {
  private value = 0;

  // Evento interno ou send: L = L + 1
  tick(): number {
    this.value += 1;
    return this.value;
  }

  // Para quando recebe: L = max(L, Lm) + 1
  onReceive(lm: number): number {
    this.value = Math.max(this.value, lm) + 1;
    return this.value;
  }

  get current(): number {
    return this.value;
  }
}
