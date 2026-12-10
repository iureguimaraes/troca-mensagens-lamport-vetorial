# Nota de design

## 1. Linguagem e runtime

Node.js 20 + TypeScript. Servidor HTTP com Express.
Motivo: stack que domino, tipagem ajuda a não errar a estrutura do vetor,
e o modelo single-thread do Node simplifica evitar race-conditions.

## 2. Protocolo de comunicação

HTTP/REST síncrono entre os processos (POST /message).
Motivo: simples de implementar e de demonstrar; dá para disparar eventos
manualmente com curl na demonstração. Cada processo roda em seu contêiner e só
se comunica pela rede, sem memória compartilhada.

## 3. Topologia

Malha completa: 3 processos (P1, P2, P3), cada um conhece o endereço dos
outros via variável de ambiente PEERS.
Envio pode ser unicast (1 destino) ou multicast (todos os outros).
Multicast conta como UM único evento de envio: um só incremento dos
relógios, e o mesmo timestamp (L e V) vai para todos os destinatários.

## 4. Índice do vetor

N = número de processos, definido pela variável de ambiente N (padrão 3).
Cada processo tem PROCESS_ID de 1 a N; a posição no vetor é PROCESS_ID - 1.
Ex.: P1 -> V[0], P2 -> V[1], P3 -> V[2]. Vetor inicial: [0, 0, 0].

## 5. Formato da mensagem

JSON enviado no corpo do POST /message:

```json
{
  "msgId": "p1-7",
  "from": 1,
  "to": [2],
  "lamport": 12,
  "vector": [5, 3, 2],
  "body": "texto livre"
}
```

- msgId: "p<id do processo>-<contador local>", único sem coordenação.
- to: lista de destinos (1 item = unicast, vários = multicast).
- lamport e vector: valores do remetente logo após o incremento do envio.

## 6. Formato do log

Uma linha por evento, com os 5 campos exigidos: processo, tipo,
mensagem, Lamport atualizado e vetor antes -> depois.

```
[P1] INTERNAL                    L=3  V=[2,1,0] -> [3,1,0]
[P1] SEND     msg=p1-4 -> P2     L=4  V=[3,1,0] -> [4,1,0]
[P2] RECEIVE  msg=p1-4 <- P1     L=5  V=[0,2,0] -> [4,3,0]
```

Cada processo tem uma cor no terminal. Os mesmos dados ficam
disponíveis em JSON via GET /events.

## 7. Regra de concorrência

O Node executa um handler por vez (single-thread), mas pode intercalar
handlers em cada `await`. Por isso:

- Atualizar os relógios, copiar o vetor e registrar o evento acontece
  num bloco síncrono, sem nenhum `await` no meio.
- O vetor anexado à mensagem e o salvo no log são sempre cópias
  (`[...vetor]`), nunca a referência do estado interno.
- O atraso aleatório e o POST acontecem só depois desse bloco, já com
  o timestamp fixado.
