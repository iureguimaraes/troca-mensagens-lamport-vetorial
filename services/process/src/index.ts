import express from "express";
import { deliver } from "./transport";
import { loadConfig } from "./config";
import { ProcessNode, Message } from "./node";
import { randomDelay } from "./delay";
import { startAutoEvents } from "./auto";

const config = loadConfig();
const node = new ProcessNode(config);
const MAX_PROC_DELAY_MS = Number(process.env.MAX_PROC_DELAY_MS ?? 500);
const app = express();
app.use(express.json());

// Permite que o painel leia /events pelo navegador (CORS)
app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  next();
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, process: `P${config.processId}` });
});

// Rota de histórico completo de eventos do processo
app.get("/events", (_req, res) => {
  res.json(node.log.all());
});

app.post("/message", async (req, res) => {
  const msg = req.body as Message;

  // simula fila/processamento antes da entrega
  await randomDelay(MAX_PROC_DELAY_MS);
  // relógios atualizados e evento registrado juntos de forma síncrona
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

  // síncrono: relógios atualizados e envio registrado
  const msg = node.createMessage(to, body);
  // só depois vai para a rede
  await deliver(msg, config.peers);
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
