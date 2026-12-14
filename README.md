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
