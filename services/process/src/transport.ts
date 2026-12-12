import { Message } from "./node";
import { randomDelay } from "./delay";

const MAX_NET_DELAY_MS = Number(process.env.MAX_NET_DELAY_MS ?? 1500);

// Entrega a mensagem a cada destino via HTTP. O timestamp já está fixado em createMessage().
export async function deliver(
  msg: Message,
  peers: Record<number, string>,
): Promise<void> {
  await Promise.all(
    msg.to.map(async (id) => {
      const url = peers[id];
      if (!url) {
        console.error(`[P${msg.from}] destino P${id} desconhecido`);
        return;
      }
      try {
        // simula latência de rede variável
        await randomDelay(MAX_NET_DELAY_MS);

        await fetch(`${url}/message`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(msg),
        });
      } catch (err) {
        console.error(
          `[P${msg.from}] falha ao enviar ${msg.msgId} para P${id}: ${(err as Error).message}`,
        );
      }
    }),
  );
}
