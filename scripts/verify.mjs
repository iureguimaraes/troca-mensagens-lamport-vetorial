// Verificador automático dos relógios de Lamport e vetoriais.
// Uso: node scripts/verify.mjs
// Busca /events de cada processo e confere as regras dos relógios.
// Sai com código 1 se alguma checagem falhar.

const PORTAS = [3001, 3002, 3003];

let falhas = 0;

function ok(msg) {
  console.log(`OK     ${msg}`);
}

function falha(msg) {
  falhas++;
  console.log(`FALHA  ${msg}`);
}

async function buscarEventos(porta) {
  const resp = await fetch(`http://localhost:${porta}/events`);
  if (!resp.ok) {
    throw new Error(`porta ${porta} respondeu HTTP ${resp.status}`);
  }
  const dados = await resp.json();
  const lista = Array.isArray(dados) ? dados : dados.events;
  if (!Array.isArray(lista)) {
    throw new Error(`porta ${porta} não devolveu uma lista de eventos`);
  }
  return lista;
}

function fmt(v) {
  return `[${v.join(",")}]`;
}

function vetoresIguais(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// Checagem 1: regras locais de cada processo, em ordem de seq
function checarSequenciaLocal(porProcesso) {
  for (const [p, eventos] of porProcesso) {
    const i = p - 1; // posição do próprio processo no vetor
    let erros = 0;

    for (let k = 0; k < eventos.length; k++) {
      const ev = eventos[k];
      const ant = eventos[k - 1];
      const onde = `P${p} seq ${ev.seq}`;

      // seq sem buracos
      if (ant && ev.seq !== ant.seq + 1) {
        falha(`${onde}: seq anterior era ${ant.seq}, esperava ${ant.seq + 1}`);
        erros++;
      }

      // Lamport crescente
      const lamportAnt = ant ? ant.lamport : 0;
      if (ev.lamport <= lamportAnt) {
        falha(`${onde}: Lamport ${ev.lamport} não é maior que ${lamportAnt}`);
        erros++;
      }

      // vectorBefore = vectorAfter do anterior (ou zeros no primeiro evento)
      let esperadoBefore = null;
      if (ant) esperadoBefore = ant.vectorAfter;
      else if (ev.seq === 1) esperadoBefore = ev.vectorBefore.map(() => 0);
      if (esperadoBefore && !vetoresIguais(ev.vectorBefore, esperadoBefore)) {
        falha(
          `${onde}: vectorBefore ${fmt(ev.vectorBefore)}, esperava ${fmt(esperadoBefore)}`,
        );
        erros++;
      }

      // componente própria sobe exatamente 1
      if (ev.vectorAfter[i] !== ev.vectorBefore[i] + 1) {
        falha(
          `${onde}: componente própria foi de ${ev.vectorBefore[i]} para ${ev.vectorAfter[i]}, esperava +1`,
        );
        erros++;
      }
    }

    if (erros === 0) {
      ok(
        `P${p}: Lamport crescente e vetor local consistente (${eventos.length} eventos)`,
      );
    }
  }
}

// Mesma regra do compare do projeto: before / after / concurrent / equal
function compararVetores(a, b) {
  let menor = false;
  let maior = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) menor = true;
    if (a[i] > b[i]) maior = true;
  }
  if (menor && !maior) return "before";
  if (maior && !menor) return "after";
  if (!menor && !maior) return "equal";
  return "concurrent";
}

// Checagem 2: cada RECEIVE contra o SEND da mesma mensagem
function checarMensagens(todos) {
  // msgId -> { sends: [], receives: [] }
  const porMsg = new Map();
  for (const ev of todos) {
    if (ev.type !== "SEND" && ev.type !== "RECEIVE") continue;
    if (!porMsg.has(ev.msgId))
      porMsg.set(ev.msgId, { sends: [], receives: [] });
    const grupo = porMsg.get(ev.msgId);
    if (ev.type === "SEND") grupo.sends.push(ev);
    else grupo.receives.push(ev);
  }

  let erros = 0;
  let totalSends = 0;
  let totalReceives = 0;

  for (const [msgId, { sends, receives }] of porMsg) {
    totalSends += sends.length;
    totalReceives += receives.length;

    if (sends.length !== 1) {
      falha(`${msgId}: esperava 1 SEND, achei ${sends.length}`);
      erros++;
      continue;
    }
    const send = sends[0];

    for (const rec of receives) {
      const onde = `${msgId} P${send.process} -> P${rec.process}`;

      if (!send.peers.includes(rec.process)) {
        falha(
          `${onde}: P${rec.process} não está nos destinos do SEND ${fmt(send.peers)}`,
        );
        erros++;
      }

      if (!(send.lamport < rec.lamport)) {
        falha(
          `${onde}: L(send) ${send.lamport} não é menor que L(receive) ${rec.lamport}`,
        );
        erros++;
      }

      const rel = compararVetores(send.vectorAfter, rec.vectorAfter);
      if (rel !== "before") {
        falha(
          `${onde}: V(send) ${fmt(send.vectorAfter)} x V(receive) ${fmt(rec.vectorAfter)} deu "${rel}", esperava "before"`,
        );
        erros++;
      }
    }
  }

  if (erros === 0) {
    ok(
      `Mensagens: ${totalSends} SEND, ${totalReceives} RECEIVE, todos com L(send) < L(receive) e V(send) -> V(receive)`,
    );
  }
}

// Checagem 3: cada evento aplica a regra certa de atualização dos relógios
function checarRegrasDeAtualizacao(porProcesso, todos) {
  const sendPorMsg = new Map();
  for (const ev of todos) {
    if (ev.type === "SEND") sendPorMsg.set(ev.msgId, ev);
  }

  let erros = 0;
  let totalReceives = 0;
  let totalOutros = 0;

  for (const [p, eventos] of porProcesso) {
    const i = p - 1; // posição do próprio processo no vetor

    for (let k = 0; k < eventos.length; k++) {
      const ev = eventos[k];
      const ant = eventos[k - 1];
      const onde = `P${p} seq ${ev.seq} (${ev.type})`;

      // Lamport antes do evento: do anterior, 0 no primeiro, null se não der para saber
      let lamportAnt = null;
      if (ant) lamportAnt = ant.lamport;
      else if (ev.seq === 1) lamportAnt = 0;

      let esperadoVetor;
      let esperadoLamport = null;

      if (ev.type === "RECEIVE") {
        const send = sendPorMsg.get(ev.msgId);
        if (!send) continue; // falta do SEND já aparece na checagem 2
        totalReceives++;
        esperadoVetor = ev.vectorBefore.map((x, j) =>
          Math.max(x, send.vectorAfter[j]),
        );
        if (lamportAnt !== null)
          esperadoLamport = Math.max(lamportAnt, send.lamport) + 1;
      } else {
        totalOutros++;
        esperadoVetor = [...ev.vectorBefore];
        if (lamportAnt !== null) esperadoLamport = lamportAnt + 1;
      }
      esperadoVetor[i] += 1;

      if (!vetoresIguais(ev.vectorAfter, esperadoVetor)) {
        falha(
          `${onde}: vectorAfter ${fmt(ev.vectorAfter)}, esperava ${fmt(esperadoVetor)}`,
        );
        erros++;
      }

      if (esperadoLamport !== null && ev.lamport !== esperadoLamport) {
        falha(`${onde}: Lamport ${ev.lamport}, esperava ${esperadoLamport}`);
        erros++;
      }
    }
  }

  if (erros === 0) {
    ok(
      `Regras de atualização: ${totalReceives} RECEIVE e ${totalOutros} INTERNAL/SEND com vetor e Lamport corretos`,
    );
  }
}

function info(msg) {
  console.log(`INFO   ${msg}`);
}

function nome(ev) {
  return `P${ev.process} seq ${ev.seq}`;
}

// Checagem 4: se V(a) -> V(b) então L(a) < L(b), para todo par
function checarConsistencia(todos) {
  let erros = 0;
  let causais = 0;
  let concorrentes = 0;
  let concorrentesLDiferente = 0;
  let exemplo = null;

  for (let x = 0; x < todos.length; x++) {
    for (let y = x + 1; y < todos.length; y++) {
      const a = todos[x];
      const b = todos[y];
      const rel = compararVetores(a.vectorAfter, b.vectorAfter);

      if (rel === "equal") {
        falha(
          `${nome(a)} e ${nome(b)}: eventos diferentes com o mesmo vetor ${fmt(a.vectorAfter)}`,
        );
        erros++;
        continue;
      }

      if (rel === "concurrent") {
        concorrentes++;
        if (a.lamport !== b.lamport) {
          concorrentesLDiferente++;
          const dif = Math.abs(a.lamport - b.lamport);
          if (!exemplo || dif > exemplo.dif) exemplo = { a, b, dif };
        }
        continue;
      }

      causais++;
      const [antes, depois] = rel === "before" ? [a, b] : [b, a];
      if (!(antes.lamport < depois.lamport)) {
        falha(
          `${nome(antes)} -> ${nome(depois)}: L ${antes.lamport} não é menor que ${depois.lamport}`,
        );
        erros++;
      }
    }
  }

  if (erros === 0) {
    ok(
      `Consistência: ${causais} pares com V(a) -> V(b), todos com L(a) < L(b)`,
    );
  }
  info(
    `Concorrentes: ${concorrentes} pares; em ${concorrentesLDiferente} o Lamport é diferente mesmo sem causalidade`,
  );
  if (exemplo) {
    const [menor, maior] =
      exemplo.a.lamport < exemplo.b.lamport
        ? [exemplo.a, exemplo.b]
        : [exemplo.b, exemplo.a];
    info(
      `Exemplo: ${nome(menor)} (L=${menor.lamport}) || ${nome(maior)} (L=${maior.lamport})`,
    );
  }
}

async function main() {
  // Busca os 3 ao mesmo tempo para a "foto" ficar o mais próxima possível
  const listas = await Promise.all(PORTAS.map(buscarEventos));
  const todos = listas.flat();

  // processo -> eventos em ordem de seq
  const porProcesso = new Map();
  for (const ev of todos) {
    if (!porProcesso.has(ev.process)) porProcesso.set(ev.process, []);
    porProcesso.get(ev.process).push(ev);
  }
  for (const lista of porProcesso.values()) {
    lista.sort((a, b) => a.seq - b.seq);
  }

  const processos = [...porProcesso.keys()].sort((a, b) => a - b);
  for (const p of processos) {
    ok(`P${p}: ${porProcesso.get(p).length} eventos carregados`);
  }

  checarSequenciaLocal(porProcesso);
  checarMensagens(todos);
  checarRegrasDeAtualizacao(porProcesso, todos);

  checarConsistencia(todos);

  console.log("");
  if (falhas > 0) {
    console.log(`RESULTADO: ${falhas} falha(s)`);
    process.exitCode = 1;
  } else {
    console.log("RESULTADO: tudo OK");
  }
}

main().catch((err) => {
  console.log(`FALHA  não consegui buscar os eventos: ${err.message}`);
  process.exitCode = 1;
});
