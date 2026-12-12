export type Vector = number[];
export type Ordering = "before" | "after" | "concurrent" | "equal";

export class VectorClock {
  private v: Vector;

  // n = número de processos
  // index = posição do processo (PROCESS_ID - 1)
  constructor(
    private readonly n: number,
    private readonly index: number,
  ) {
    this.v = new Array(n).fill(0);
  }

  // Evento interno ou send: V[i] = V[i] + 1
  tick(): Vector {
    this.v[this.index] += 1;
    return this.snapshot();
  }

  // Recebimento:
  // V[k] = max(V[k], Vm[k]) para todo k,
  // depois V[i] = V[i] + 1
  onReceive(vm: Vector): Vector {
    if (vm.length !== this.n) {
      throw new Error(
        `Vetor recebido tem tamanho ${vm.length}, esperado ${this.n}`,
      );
    }
    for (let k = 0; k < this.n; k++) {
      this.v[k] = Math.max(this.v[k], vm[k]);
    }
    this.v[this.index] += 1;
    return this.snapshot();
  }

  // Sempre devolve uma cópia, nunca a referência interna
  snapshot(): Vector {
    return [...this.v];
  }
}

// a -> b se a <= b em todas as posições e a < b em pelo menos uma
// a || b se cada um é maior que o outro em alguma posição
export function compare(a: Vector, b: Vector): Ordering {
  let aMenor = false;
  let bMenor = false;

  for (let k = 0; k < a.length; k++) {
    if (a[k] < b[k]) aMenor = true;
    else if (a[k] > b[k]) bMenor = true;
  }

  if (!aMenor && !bMenor) return "equal";
  if (aMenor && !bMenor) return "before"; // a -> b
  if (!aMenor && bMenor) return "after"; // b -> a
  return "concurrent"; // a || b
}
