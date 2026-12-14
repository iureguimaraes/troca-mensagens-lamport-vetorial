# Troca de mensagens com relógios de Lamport e vetoriais

Projeto final de Fundamentos de Sistemas Distribuídos (UFBA, Prof. Raimundo J. de A. Macêdo).

**Autor:** Iure Vieira Guimarães

Sistema distribuído com 3 processos independentes (P1, P2 e P3), cada um no seu próprio contêiner trocando mensagens por HTTP. Cada processo mantém ao mesmo tempo um relógio de Lamport e um relógio vetorial, registrando os três tipos de evento: interno, envio e recebimento. Um painel web mostra a evolução dos relógios e permite apontar relações de causalidade (`a -> b`) e as de concorrência (`a || b`).

## Arquitetura

```mermaid
flowchart TB
    nginx["dashboard<br/>nginx :8080"]
    nav["Navegador<br/>painel em localhost:8080"]

    subgraph rede["rede Docker sd-net (porta interna 3000)"]
        direction LR
        p1["P1<br/>localhost:3001"]
        p2["P2<br/>localhost:3002"]
        p3["P3<br/>localhost:3003"]
    end

    nginx -->|serve index.html| nav
    nav -->|GET /events a cada 2 s| p1
    nav -->|GET /events a cada 2 s| p2
    nav -->|GET /events a cada 2 s| p3
    p1 <-->|POST /message| p2
    p2 <-->|POST /message| p3
    p1 <-->|POST /message| p3
```

- **Processos (`services/process`).** É o mesmo código em TypeScript (Node.js 24), rodando em 3 contêineres com `PROCESS_ID` diferente. Não existe memória compartilhada. Cada processo só conhece os outros pelo endereço HTTP que recebe na variável `PEERS`.
- **Comunicação.** É REST/HTTP. Toda mensagem leva o valor de Lamport e o vetor do evento de envio. No multicast, a mesma mensagem (mesmo `msgId`) vai para vários destinos.
- **Atrasos aleatórios.** Há um atraso de rede de até `MAX_NET_DELAY_MS` (padrão 1500 ms) e um de processamento de até `MAX_PROC_DELAY_MS` (padrão 500 ms). Eles servem para provocar eventos concorrentes e entregas fora de ordem.
- **Modo automático.** Com `AUTO=true` (modo default), cada processo gera um evento.
- **Painel (`dashboard`).** É um único `index.html` em JavaScript puro, servido por nginx na porta 8080. Ele junta os eventos dos 3 processos numa tabela ordenada por `(lamport, processo, seq)` e desenha um diagrama espaço-tempo. Também permite selecionar 2 eventos e ver a relação entre eles pelos vetores e pelo Lamport.

### Onde estão as regras dos relógios

| Arquivo (`services/process/src/`) | Responsabilidade                                                                                                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clocks/lamport.ts`               | `tick()`: `L = L + 1`. `onReceive(Lm)`: `L = max(L, Lm) + 1`                                                                                                                           |
| `clocks/vector.ts`                | `VectorClock`. `tick()`: `V[i] = V[i] + 1`. `onReceive(Vm)`: `V[k] = max(V[k], Vm[k])` para todo k e depois `V[i] = V[i] + 1`. `compare()` devolve before / after / concurrent / equal |
| `node.ts`                         | `ProcessNode`: aplica os dois relógios em `internalEvent`, `createMessage` e `receiveMessage` e registra o evento                                                                      |
| `events.ts`                       | `EventLog`: guarda cada evento com o vetor antes e depois da operação e imprime um log colorido no terminal                                                                            |
| `transport.ts`                    | Entrega das mensagens via `fetch`, com atraso de rede                                                                                                                                  |
| `auto.ts`                         | Gerador automático de eventos                                                                                                                                                          |
| `index.ts`                        | Rotas HTTP (`/health`, `/events`, `/message`, `/internal`, `/send`)                                                                                                                    |
| `config.ts`                       | Leitura das variáveis de ambiente                                                                                                                                                      |

**Sem condição de corrida no estado local.** `internalEvent`, `createMessage` e `receiveMessage` são síncronos: atualizar o relógio e registrar o evento acontece num trecho único, sem `await`. Como o Node.js executa um callback por vez no event loop, nenhum outro evento consegue se intercalar no meio dessa atualização. Os atrasos aleatórios ficam fora desses trechos.

### Tecnologias

- TypeScript e Node.js 24 (`fetch` e `node:test` nativos)
- Docker (imagem multi-stage `node:24-alpine`) e Docker Compose
- nginx (`nginx:alpine`) para servir o painel
- HTML, CSS e JavaScript puros no painel, com SVG para o diagrama

## Como executar

### Pré-requisitos

- Docker com Docker Compose v2 (comando `docker compose`)
- Bash, para o script de demonstração
- Node.js 18 ou mais novo, só para rodar o verificador e os testes fora dos contêineres

### 1. Clonar o repositório

```bash
git clone https://github.com/SEU-USUARIO/troca-mensagens-lamport-vetorial.git
cd troca-mensagens-lamport-vetorial
```

### 2. Modo automático (tráfego aleatório)

```bash
docker compose up --build
```

- O terminal mostra o log colorido de P1, P2 e P3, com o Lamport e o vetor antes e depois de cada evento.
- O painel fica em http://localhost:8080.
- Para parar: `Ctrl+C` e depois `docker compose down`.

### 3. Demonstração controlada (cenário fixo)

```bash
./scripts/demo.sh
```

O script derruba o ambiente, sobe tudo de novo com `AUTO=false` e dispara sempre o mesmo cenário:

1. eventos internos em P1 (a), P2 (c) e P3 (f);
2. P1 envia m1 para P2 (b, recebido em d);
3. P2 envia m2 para P3 (e, recebido em g).

No final, ele roda o verificador automático. Os contêineres continuam no ar, então dá para abrir o painel em http://localhost:8080 e analisar os eventos.

### 4. Disparar eventos manualmente

Com o ambiente no modo manual:

```bash
AUTO=false docker compose up -d --build
```

```bash
# evento interno em P1
curl -X POST http://localhost:3001/internal

# P1 envia para P2 (unicast)
curl -X POST "http://localhost:3001/send?to=2&body=oi"

# P2 envia para P1 e P3 (multicast)
curl -X POST "http://localhost:3002/send?to=1,3&body=ola"

# P3 envia para todos os outros
curl -X POST "http://localhost:3003/send?to=all&body=todos"

# histórico de eventos de P2 (JSON)
curl http://localhost:3002/events
```

### 5. Verificador automático

Com o ambiente no ar (em qualquer modo):

```bash
node scripts/verify.mjs
```

Ele busca o `/events` dos 3 processos e confere:

1. por processo: o Lamport é estritamente crescente, a componente própria do vetor sobe exatamente 1 a cada evento e o vetor antes de cada evento é igual ao vetor depois do evento anterior;
2. por mensagem: existe um SEND, o destino está correto e todo RECEIVE tem `L(send) < L(receive)` e `V(send) -> V(receive)`;
3. a regra de atualização de cada evento: `max` componente a componente no RECEIVE e +1 na posição própria;
4. a consistência entre os relógios: para todo par, se `V(a) -> V(b)` então `L(a) < L(b)`.

Ele imprime uma linha `OK` ou `FALHA` para cada checagem e termina com código 1 se alguma falhar.

### 6. Testes unitários dos relógios

```bash
cd services/process
npm install
npm test
```

### Variáveis de ambiente (por processo)

| Variável            | Significado                                                              | Valor no compose                             |
| ------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| `PROCESS_ID`        | Número do processo (1, 2 ou 3)                                           | 1, 2 e 3                                     |
| `N`                 | Total de processos (tamanho do vetor)                                    | 3                                            |
| `PORT`              | Porta HTTP dentro do contêiner                                           | 3000                                         |
| `PEERS`             | Endereços dos outros processos, ex.: `2=http://p2:3000,3=http://p3:3000` | um por processo                              |
| `AUTO`              | Liga o gerador automático de eventos                                     | `true` (use `AUTO=false` para o modo manual) |
| `AUTO_INTERVAL_MS`  | Intervalo entre eventos automáticos                                      | 3000                                         |
| `MAX_NET_DELAY_MS`  | Atraso máximo de rede                                                    | 1500                                         |
| `MAX_PROC_DELAY_MS` | Atraso máximo de processamento                                           | 500                                          |

## Exemplo de saída esperada

### Eventos da demonstração (`./scripts/demo.sh`)

| Evento | Processo | Tipo     | Mensagem      | Lamport | Vetor antes | Vetor depois |
| ------ | -------- | -------- | ------------- | ------- | ----------- | ------------ |
| a      | P1       | INTERNAL |               | 1       | [0,0,0]     | [1,0,0]      |
| c      | P2       | INTERNAL |               | 1       | [0,0,0]     | [0,1,0]      |
| f      | P3       | INTERNAL |               | 1       | [0,0,0]     | [0,0,1]      |
| b      | P1       | SEND     | m1 (P1 -> P2) | 2       | [1,0,0]     | [2,0,0]      |
| d      | P2       | RECEIVE  | m1            | 3       | [0,1,0]     | [2,2,0]      |
| e      | P2       | SEND     | m2 (P2 -> P3) | 4       | [2,2,0]     | [2,3,0]      |
| g      | P3       | RECEIVE  | m2            | 5       | [0,0,1]     | [2,3,2]      |

No RECEIVE d, o vetor vira `max([0,1,0], [2,0,0]) = [2,1,0]` e depois ganha +1 na posição de P2, ficando `[2,2,0]`. O Lamport vira `max(1, 2) + 1 = 3`.

### Como os vetores comprovam cada relação

- **Causal, `a -> g`:** `[1,0,0]` é menor ou igual a `[2,3,2]` em todas as posições e menor em pelo menos uma. A cadeia é a -> b -> d -> e -> g. O Lamport também respeita: 1 < 5.
- **Concorrente, `a || c`:** `[1,0,0]` e `[0,1,0]` têm cada um uma posição maior que o outro, então nenhum vem antes do outro. Os dois têm Lamport 1.
- **Concorrente, `f || e`:** `[0,0,1]` e `[2,3,0]` também não são comparáveis, só que aqui `L(f) = 1 < L(e) = 4`. Isso mostra que `L(a) < L(b)` **não** implica `a -> b`: o Lamport sozinho não detecta concorrência, e o vetor detecta.

### Saída do verificador

```
OK     P1: 2 eventos carregados
OK     P2: 3 eventos carregados
OK     P3: 2 eventos carregados
OK     P1: Lamport crescente e vetor local consistente (2 eventos)
OK     P2: Lamport crescente e vetor local consistente (3 eventos)
OK     P3: Lamport crescente e vetor local consistente (2 eventos)
OK     Mensagens: 2 SEND, 2 RECEIVE, todos com L(send) < L(receive) e V(send) -> V(receive)
OK     Regras de atualização: 2 RECEIVE e 5 INTERNAL/SEND com vetor e Lamport corretos
OK     Consistência: 14 pares com V(a) -> V(b), todos com L(a) < L(b)
INFO   Concorrentes: 7 pares; em 4 o Lamport é diferente mesmo sem causalidade
INFO   Exemplo: P3 seq 1 (L=1) || P2 seq 3 (L=4)

RESULTADO: tudo OK
```

### Formato de um evento em `/events`

```json
{
  "process": 2,
  "type": "RECEIVE",
  "msgId": "p1-1",
  "peers": [1],
  "body": "oi",
  "lamport": 3,
  "vectorBefore": [0, 1, 0],
  "vectorAfter": [2, 2, 0],
  "seq": 2,
  "at": "2026-12-14T13:00:00.000Z"
}
```

## Estrutura do repositório

```
.
├── docker-compose.yml        # p1, p2, p3 e dashboard na rede sd-net
├── README.md
├── dashboard/
│   └── index.html            # painel: tabela, diagrama espaço-tempo e comparação
├── docs/                     # documento de design
├── scripts/
│   ├── demo.sh               # cenário fixo da demonstração
│   └── verify.mjs            # verificador automático dos relógios
└── services/process/
    ├── Dockerfile
    └── src/
        ├── clocks/           # lamport.ts, vector.ts e testes
        ├── node.ts           # aplicação das regras nos eventos
        ├── events.ts         # registro e log dos eventos
        ├── transport.ts      # envio HTTP com atraso de rede
        ├── delay.ts          # atrasos aleatórios
        ├── auto.ts           # gerador automático
        ├── config.ts         # variáveis de ambiente
        └── index.ts          # servidor HTTP e rotas
```

## Uso de IA generativa

Usei o Claude (Anthropic) como assistente durante o projeto: no planejamento das etapas, na geração de boa parte do código e dos scripts, passo a passo, e na redação desta documentação. Cada parte foi revisada, executada e testada por mim antes de entrar no repositório. Os testes unitários e o verificador automático (`scripts/verify.mjs`) servem para conferir que as regras dos relógios estão corretas. No vídeo, explico cada trecho apresentado.
