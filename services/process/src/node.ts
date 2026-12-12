import { Config } from "./config";
import { LamportClock } from "./clocks/lamport";
import { VectorClock, Vector } from "./clocks/vector";
import { EventLog, ProcessEvent } from "./events";

export interface Message {
  msgId: string;
  from: number;
  to: number[];
  lamport: number;
  vector: Vector;
  body: string;
}

export class ProcessNode {
  private lamport = new LamportClock();
  private vector: VectorClock;
  private msgCounter = 0;
  readonly log = new EventLog();

  constructor(private readonly config: Config) {
    this.vector = new VectorClock(config.n, config.index);
  }

  // Evento interno. Bloco síncrono: nenhum await entre atualizar e registrar.
  internalEvent(): ProcessEvent {
    const vectorBefore = this.vector.snapshot();
    const lamport = this.lamport.tick(); // L = L + 1
    const vectorAfter = this.vector.tick(); // V[i] = V[i] + 1

    return this.log.record({
      process: this.config.processId,
      type: "INTERNAL",
      lamport,
      vectorBefore,
      vectorAfter,
    });
  }

  // Envio (unicast ou multicast).
  // Um único tick e o mesmo timestamp vai para todos os destinos.
  createMessage(to: number[], body: string): Message {
    const vectorBefore = this.vector.snapshot();
    const lamport = this.lamport.tick(); // L = L + 1
    const vectorAfter = this.vector.tick(); // V[i] = V[i] + 1

    this.msgCounter += 1;
    const msgId = `p${this.config.processId}-${this.msgCounter}`;

    this.log.record({
      process: this.config.processId,
      type: "SEND",
      msgId,
      peers: to,
      body,
      lamport,
      vectorBefore,
      vectorAfter,
    });

    // Timestamps anexados à mensagem (cópia do vetor)
    return {
      msgId,
      from: this.config.processId,
      to,
      lamport,
      vector: [...vectorAfter],
      body,
    };
  }

  // Recebimento.
  // É síncrono; logo, nenhum await entre atualizar e registrar.
  receiveMessage(msg: Message): ProcessEvent {
    const vectorBefore = this.vector.snapshot();
    const lamport = this.lamport.onReceive(msg.lamport); // L = max(L, Lm) + 1
    const vectorAfter = this.vector.onReceive(msg.vector); // V[k] = max(V[k], Vm[k]); V[i] + 1

    return this.log.record({
      process: this.config.processId,
      type: "RECEIVE",
      msgId: msg.msgId,
      peers: [msg.from],
      body: msg.body,
      lamport,
      vectorBefore,
      vectorAfter,
    });
  }
}
