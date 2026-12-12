import express from "express";
import { deliver } from "./transport";
import { loadConfig } from "./config";
import { ProcessNode, Message } from "./node";
import { startAutoEvents } from "./auto";

const config = loadConfig();
const node = new ProcessNode(config);
const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, process: `P${config.processId}` });
});

app.post("/message", (req, res) => {
  const msg = req.body as Message;
  node.receiveMessage(msg);
  res.json({ ok: true });
});

// Dispara um evento interno
app.post("/internal", (_req, res) => {
  const event = node.internalEvent();
  res.json(event);
});

// Dispara um envio.
// Ex.: /send?to=2 | /send?to=2,3 | /send?to=all&body=oi
app.post("/send", async (req, res) => {
  const raw = String(req.query.to ?? "all");
  const to =
    raw === "all"
      ? Object.keys(config.peers).map(Number)
      : raw.split(",").map(Number);
  const body = String(req.query.body ?? "");

  const msg = node.createMessage(to, body); // síncrono: relógios atualizados e envio registrado
  await deliver(msg, config.peers); // só depois vai para a rede
  res.json(msg);
});

app.listen(config.port, () => {
  console.log(`[P${config.processId}] ouvindo na porta ${config.port}`);

  if (process.env.AUTO === "true") {
    const interval = Number(process.env.AUTO_INTERVAL_MS ?? 3000);
    startAutoEvents(node, config, interval);
    console.log(
      `[P${config.processId}] eventos automáticos ligados (~${interval} ms)`,
    );
  }
});
