import { Vector } from "./clocks/vector";

export type EventType = "INTERNAL" | "SEND" | "RECEIVE";

export interface ProcessEvent {
  seq: number; // ordem local do evento neste processo
  process: number;
  type: EventType;
  msgId?: string;
  peers?: number[]; // SEND: destinos | RECEIVE: [remetente]
  body?: string;
  lamport: number;
  vectorBefore: Vector;
  vectorAfter: Vector;
  at: string; // hora física, só para referência
}

type NewEvent = Omit<ProcessEvent, "seq" | "at">;

// Códigos ANSI de cor:
// P1 ciano, P2 amarelo, P3 magenta, P4 verde, P5 azul
const COLORS = ["\x1b[36m", "\x1b[33m", "\x1b[35m", "\x1b[32m", "\x1b[34m"];
const RESET = "\x1b[0m";

function format(e: ProcessEvent): string {
  const p = `[P${e.process}]`;
  const type = e.type.padEnd(8);
  const peers = (e.peers ?? []).map((id) => `P${id}`).join(",");

  let msg = "";
  if (e.type === "SEND") msg = `msg=${e.msgId} -> ${peers}`;
  if (e.type === "RECEIVE") msg = `msg=${e.msgId} <- ${peers}`;

  const line = `${p} ${type} ${msg.padEnd(22)} L=${e.lamport}  V=[${e.vectorBefore}] -> [${e.vectorAfter}]`;
  const color = COLORS[(e.process - 1) % COLORS.length];
  return `${color}${line}${RESET}`;
}

export class EventLog {
  private events: ProcessEvent[] = [];

  record(data: NewEvent): ProcessEvent {
    const event: ProcessEvent = {
      ...data,
      seq: this.events.length + 1,
      at: new Date().toISOString(),
    };
    this.events.push(event);
    console.log(format(event));
    return event;
  }

  all(): ProcessEvent[] {
    return [...this.events];
  }
}
