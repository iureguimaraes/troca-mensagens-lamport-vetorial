export interface Config {
  processId: number; // 1..N
  n: number; // total de processos
  index: number; // posição no vetor = processId - 1
  port: number;
  peers: Record<number, string>; // id do processo -> URL base
}

// PEERS no formato: "2=http://p2:3000,3=http://p3:3000"
function parsePeers(raw: string): Record<number, string> {
  const peers: Record<number, string> = {};
  for (const entry of raw.split(",").filter(Boolean)) {
    const sep = entry.indexOf("=");
    const id = Number(entry.slice(0, sep));
    const url = entry.slice(sep + 1);
    peers[id] = url;
  }
  return peers;
}

export function loadConfig(): Config {
  const processId = Number(process.env.PROCESS_ID);
  const n = Number(process.env.N ?? 3);
  const port = Number(process.env.PORT ?? 3000);

  if (!Number.isInteger(processId) || processId < 1 || processId > n) {
    throw new Error(`PROCESS_ID inválido: ${process.env.PROCESS_ID}`);
  }

  return {
    processId,
    n,
    index: processId - 1,
    port,
    peers: parsePeers(process.env.PEERS ?? ""),
  };
}
