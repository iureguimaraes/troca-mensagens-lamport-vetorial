export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Atraso aleatório entre 0 e maxMs
export function randomDelay(maxMs: number): Promise<void> {
  return sleep(Math.floor(Math.random() * (maxMs + 1)));
}
