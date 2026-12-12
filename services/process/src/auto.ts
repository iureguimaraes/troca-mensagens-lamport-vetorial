import { ProcessNode } from "./node";
import { Config } from "./config";
import { deliver } from "./transport";

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// A cada intervalo aleatório em torno de intervalMs, sorteia:
// 30% evento interno, 50% unicast, 20% multicast
export function startAutoEvents(
  node: ProcessNode,
  config: Config,
  intervalMs: number,
): void {
  const peerIds = Object.keys(config.peers).map(Number);

  const nextDelay = () => randomInt(intervalMs / 2, intervalMs * 1.5);

  const step = async () => {
    const r = Math.random();

    if (r < 0.3) {
      node.internalEvent();
    } else if (r < 0.8) {
      const to = [peerIds[randomInt(0, peerIds.length - 1)]];
      const msg = node.createMessage(to, "auto");
      await deliver(msg, config.peers);
    } else {
      const msg = node.createMessage(peerIds, "auto-multicast");
      await deliver(msg, config.peers);
    }

    setTimeout(step, nextDelay());
  };

  setTimeout(step, nextDelay());
}
