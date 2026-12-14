#!/usr/bin/env bash
# Reproduz nos contêineres o cenário de referência que está em vector.test.ts:
#   a, b em P1 · c, d, e em P2 · f, g em P3
#   a -> g (causal) · a || c (concorrentes) · f || e (concorrentes)
set -euo pipefail

cd "$(dirname "$0")/.."

# Segundos de espera entre mensagens; precisa ser maior que
# MAX_NET_DELAY_MS + MAX_PROC_DELAY_MS (1,5 s + 0,5 s).
ESPERA="${ESPERA:-3}"

passo() {
  echo
  echo "▶ $1"
}

passo "Subindo os contêineres do zero (AUTO=false)"
docker compose down
AUTO=false docker compose up -d --build

passo "Esperando os 3 processos responderem"
for porta in 3001 3002 3003; do
  until curl -sf "http://localhost:$porta/health" > /dev/null; do sleep 0.5; done
  echo "  localhost:$porta OK"
done

passo "a: P1 evento interno        -> esperado L=1 V=[1,0,0]"
curl -sf -X POST http://localhost:3001/internal > /dev/null

passo "c: P2 evento interno        -> esperado L=1 V=[0,1,0]"
curl -sf -X POST http://localhost:3002/internal > /dev/null

passo "f: P3 evento interno        -> esperado L=1 V=[0,0,1]"
curl -sf -X POST http://localhost:3003/internal > /dev/null

passo "b: P1 envia m1 para P2      -> esperado L=2 V=[2,0,0]"
curl -sf -X POST "http://localhost:3001/send?to=2&body=m1" > /dev/null

passo "d: P2 recebe m1             -> esperado L=3 V=[2,2,0] (aguardando ${ESPERA}s)"
sleep "$ESPERA"

passo "e: P2 envia m2 para P3      -> esperado L=4 V=[2,3,0]"
curl -sf -X POST "http://localhost:3002/send?to=3&body=m2" > /dev/null

passo "g: P3 recebe m2             -> esperado L=5 V=[2,3,2] (aguardando ${ESPERA}s)"
sleep "$ESPERA"

passo "Pronto. Abra http://localhost:8080"
echo "  Compare no painel: a -> g (causal) · a || c (concorrentes) · f || e (concorrentes)"

echo ""
echo "== Verificação automática =="
node "$(dirname "$0")/verify.mjs"