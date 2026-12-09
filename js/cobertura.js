/* ================= COBERTURA (aba própria) =================
   Detalhe da cobertura por setor, por dia da semana e por hora, e simulação:
   quanto a cobertura muda com 1 pessoa a mais (no melhor horário) ou 1 a menos em cada setor.
   Usa as mesmas contas do índice de cobertura (regras.js: presenca / indiceCobertura). */

/* números de um setor na escala Ex: pede, atende, falta, sobra, horas sem ninguém, por dia da semana e por hora */
function cobSetor(Ex, s) {
  const nec = P.necMes && P.necMes[s], horas = P.horas || [];
  const r = { pede: 0, atende: 0, falta: 0, sobra: 0, zero: 0, porW: {}, faltaWH: {} };
  if (!nec) return r;
  Ex.dias.forEach((x, i) => {
    if (x.fechado || x.abre == null || semRegra(x)) return;
    const n = nec[i]; if (!n) return;
    const pr = presenca(Ex, i, s); if (!pr) return;
    const w = (r.porW[x.w] = r.porW[x.w] || { pede: 0, atende: 0 });
    horas.forEach((h, k) => {
      const v = n[k]; if (v == null) return;
      let soma = 0, q = 0;
      pr.slots.forEach((t, j) => { if (t >= h * 60 && t < h * 60 + 60) { soma += pr.cont[j]; q++; } });
      if (!q) return;
      const e = soma / q, at = Math.min(e, v), fl = Math.max(0, v - e);
      r.pede += v; r.atende += at; r.falta += fl; r.sobra += Math.max(0, e - v);
      if (v >= 0.5 && e < 0.5) r.zero++;
      w.pede += v; w.atende += at;
      if (fl > 0) { const key = x.w + "-" + h; r.faltaWH[key] = (r.faltaWH[key] || 0) + fl; }
    });
  });
  r.pct = r.pede ? r.atende / r.pede : 1;
  return r;
}

/* pessoa nova de 5x2 no setor s, entrando sempre às "ini", com as folgas de um colega do setor */
function pessoaSimulada(s, ini) {
  const horas = horaCheia(), base = colegaModelo(s, horas);
  const np = { id: "sim", nome: "+1", setor: s, horas, entradaAtual: null, dias: [] };
  const lim = limiteDia(np), alm = 60;
  np.dias = E.dias.map((x, i) => {
    let c = base ? base.dias[i] : { t: x.w === 0 || x.w === 6 ? "F" : "T" };
    if (c.t === "A" || c.t === "V" || c.t === "N" || c.t === "L") c = { t: "T" };
    if (c.t !== "T" || x.fechado || x.ws == null) return { t: "F" };
    let d = montarDia(ini, ini + lim + alm, null, alm);
    d = ajustarParaDia(d, i, np);
    if (d.ini < x.ws) { const dl = x.ws - d.ini; d.ini += dl; d.fim = Math.min(d.fim + dl, x.we); if (d.alm) d.alm = [d.alm[0] + dl, d.alm[1] + dl]; }
    return d;
  });
  return np;
}

let _cobCache = null;
/* calcula tudo da aba (fica guardado até a escala mudar) */
function calcCobertura() {
  const chave = JSON.stringify(E.pessoas.map((p) => [p.id, p.fora ? 1 : 0, p.setor, p.dias])) + (ESC && ESC.id);
  if (_cobCache && _cobCache.chave === chave) return _cobCache.v;
  const setores = Object.keys(P.necMes || {}).sort((a, b) => ordemSetor(a) - ordemSetor(b) || a.localeCompare(b));
  const linhas = setores.map((s) => ({ s, ...cobSetor(E, s), pessoas: E.pessoas.filter((p) => !p.fora && p.setor === s && !p.diarista).length, diaristas: E.pessoas.filter((p) => !p.fora && p.setor === s && p.diarista).length }));
  const pede = linhas.reduce((a, l) => a + l.pede, 0), atende = linhas.reduce((a, l) => a + l.atende, 0);
  const abreMin = Math.min(...E.dias.filter((x) => x.ws != null).map((x) => x.ws)), fechaMax = Math.max(...E.dias.filter((x) => x.we != null).map((x) => x.we));
  linhas.forEach((l) => {
    if (!l.pede) return;
    // +1: testa entradas de 30 em 30 min e fica com a que mais cobre o setor
    const lim = limiteDia({ horas: horaCheia() }) + 60;
    let melhor = null;
    for (let ini = Math.ceil(abreMin / 30) * 30; ini + lim <= fechaMax + 30; ini += 30) {
      const np = pessoaSimulada(l.s, ini);
      const Ex = { ...E, pessoas: E.pessoas.concat([np]) };
      const r = cobSetor(Ex, l.s);
      if (!melhor || r.atende > melhor.r.atende + 0.01) melhor = { ini, r, np };
    }
    if (melhor) {
      const c = melhor.np.dias.find((d) => d.t === "T");
      l.mais = { pct: melhor.r.pct, geral: pede ? (atende - l.atende + melhor.r.atende) / pede : 1, ganhoH: melhor.r.atende - l.atende, ini: melhor.ini, fim: c ? c.fim : null };
    }
    // −1: a pessoa do setor que menos faz falta
    let menos = null;
    E.pessoas.filter((p) => !p.fora && p.setor === l.s && !p.diarista && !p.vaga).forEach((p) => {
      const Ex = { ...E, pessoas: E.pessoas.filter((q) => q.id !== p.id) };
      const r = cobSetor(Ex, l.s);
      if (!menos || r.atende > menos.r.atende) menos = { p, r };
    });
    if (menos) l.menos = { pct: menos.r.pct, geral: pede ? (atende - l.atende + menos.r.atende) / pede : 1, perdaH: l.atende - menos.r.atende, nome: menos.p.nome, id: menos.p.id };
  });
  const v = { linhas, pede, atende, geral: pede ? atende / pede : 1 };
  _cobCache = { chave, v };
  return v;
}

const pontos = (d) => { const n = Math.round(d * 1000) / 10; return (n > 0 ? "+" : "") + n.toLocaleString("pt-BR"); };
const horasTxtCob = (h) => Math.round(h).toLocaleString("pt-BR") + "h";
let COBV = { aberto: null };

function telaCobertura(c) {
  if (!P.necMes || !P.horas) { c.innerHTML = `<section class="cartao"><h1>Cobertura</h1><p class="dica">Esta loja ainda não tem os dados de movimento para calcular a cobertura.</p></section>`; return; }
  c.innerHTML = `<section class="cartao"><h1>Cobertura</h1><p class="dica">Calculando...</p></section>`;
  setTimeout(() => desenharCobertura(c), 0);
}

function desenharCobertura(c) {
  const R = calcCobertura(), L = R.linhas.filter((l) => l.pede > 0);
  const ordemW = [1, 2, 3, 4, 5, 6, 0].filter((w) => L.some((l) => l.porW[w]));
  const barraPct = (v) => `<div class="cv-barra"><div class="cob-barra ${corPct(v, 0.85, 0.75)}" style="width:${Math.min(100, v * 100)}%"></div></div>`;
  const ranking = L.filter((l) => l.mais && l.mais.geral - R.geral > 0.0005).sort((a, b) => b.mais.geral - a.mais.geral);
  const maxGanho = Math.max(0.001, ...ranking.map((l) => l.mais.geral - R.geral));
  const sobrando = L.filter((l) => l.menos && l.menos.perdaH < 8).sort((a, b) => a.menos.perdaH - b.menos.perdaH);

  c.innerHTML = `
  <section class="cartao"><h1>Cobertura</h1>
    <p class="dica">Quanto do movimento esta escala atende, setor por setor, e o que muda com 1 pessoa a mais ou a menos. Muda na hora quando a escala é mexida.</p>
    ${faixaCobertura()}
  </section>

  <section class="cartao"><h2>Cada setor</h2>
    <p class="dica">Toque no setor para ver os dias e horários que mais faltam e o melhor horário para 1 pessoa a mais.</p>
    <div class="rolagem"><table class="tab cv-tab"><thead><tr><th>Setor</th><th class="n">Pessoas</th><th>Cobertura</th><th class="n">Faltando</th><th class="n">Sobrando</th><th class="n" title="Horas do mês em que o movimento pede gente e não tem ninguém no setor">Sem ninguém</th><th class="n">Com +1</th><th class="n">Com −1</th></tr></thead>
    <tbody>${L.map((l) => {
      const ab = COBV.aberto === l.s;
      return `<tr class="clica${ab ? " aberto" : ""}" data-cs="${esc(l.s)}"><td><b>${esc(l.s)}</b></td>
        <td class="n">${l.pessoas}${l.diaristas ? `<small class="mini"> +${l.diaristas} diar.</small>` : ""}</td>
        <td><div class="cv-pct">${barraPct(l.pct)}<b class="pct ${corPct(l.pct, 0.85, 0.75)}">${pct(l.pct)}</b></div></td>
        <td class="n">${horasTxtCob(l.falta)}</td><td class="n">${horasTxtCob(l.sobra)}</td>
        <td class="n">${l.zero ? `<b style="color:var(--erro)">${l.zero}h</b>` : `<span class="mini">-</span>`}</td>
        <td class="n">${l.mais ? `${pct(l.mais.pct)} <span class="cob-dif sobe">${pontos(l.mais.pct - l.pct)}</span>` : "-"}</td>
        <td class="n">${l.menos ? `${pct(l.menos.pct)} <span class="cob-dif desce">${pontos(l.menos.pct - l.pct)}</span>` : "-"}</td></tr>
        ${ab ? `<tr class="cv-det"><td colspan="8">${detalheSetor(l, ordemW)}</td></tr>` : ""}`;
    }).join("")}</tbody></table></div>
    <p class="mini" style="margin-top:8px">Faltando/Sobrando = horas de pessoa no mês em que a escala tem menos/mais gente do que o movimento pede. "Com +1" = uma pessoa de ${horaCheia()}h no melhor horário, com as folgas de um colega do setor. "Com −1" = tirando quem menos faz falta.</p>
  </section>

  <section class="cartao"><h2>Onde 1 pessoa a mais rende mais</h2>
    <p class="dica">Cobertura geral da loja hoje: <b>${pct(R.geral)}</b>. Quanto ela sobe com 1 pessoa a mais em cada setor, no melhor horário:</p>
    ${ranking.length ? `<div class="hbarras">${ranking.map((l) => `<div class="hbarra" title="${esc(l.s)}: geral iria para ${pct(l.mais.geral)}"><span class="hb-nome">${esc(l.s)} <small class="mini">${hm(l.mais.ini)}–${hm(l.mais.fim)}</small></span><div class="hb-pista"><div class="barra" style="width:${((l.mais.geral - R.geral) / maxGanho) * 100}%"></div></div><span class="hb-val">${pontos(l.mais.geral - R.geral)} pts</span></div>`).join("")}</div>` : `<p class="dica">Nenhum setor melhora com mais 1 pessoa: o movimento já está atendido.</p>`}
  </section>

  ${sobrando.length ? `<section class="cartao"><h2>Onde dá para ter 1 pessoa a menos</h2>
    <p class="dica">Setores em que tirar 1 pessoa (a que menos faz falta) quase não muda a cobertura: menos de 8h de pessoa no mês.</p>
    <table class="tab"><tbody>${sobrando.map((l) => `<tr class="clica" data-pessoa="${esc(l.menos.id)}"><td><b>${esc(l.s)}</b><br><span class="mini">ex.: ${esc(l.menos.nome)}</span></td><td class="n">${pct(l.pct)} para ${pct(l.menos.pct)}</td><td class="n mini">perde ${num1(l.menos.perdaH)}h no mês</td></tr>`).join("")}</tbody></table>
  </section>` : ""}

  <section class="cartao"><h2>Cobertura por dia da semana</h2>
    <p class="dica">Média do mês em cada dia da semana. Verde a partir de 85%, amarelo a partir de 75%.</p>
    <div class="rolagem"><table class="tab-cob cv-sem"><thead><tr><th></th>${ordemW.map((w) => `<th>${DIAS_CURTO[w]}</th>`).join("")}</tr></thead><tbody>
    ${L.map((l) => `<tr><th class="tc-nome">${esc(l.s)}</th>${ordemW.map((w) => { const x = l.porW[w]; if (!x || !x.pede) return "<td></td>"; const v = x.atende / x.pede; return `<td><div class="cob ${v >= 0.85 ? "cob-ok" : v >= 0.75 ? "cob-pouco" : "cob-zero"}" title="${esc(l.s)} · ${esc(DIAS_SEM[w])}: ${pct(v)}">${Math.round(v * 100)}%</div></td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div>
  </section>`;

  $$("[data-cs]", c).forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("button")) return; COBV.aberto = COBV.aberto === tr.dataset.cs ? null : tr.dataset.cs; desenharCobertura(c); }));
  $$("[data-vaga]", c).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); incluirPessoa({ vaga: true, setor: b.dataset.vaga, ini: +b.dataset.ini }); }));
  $$("[data-pessoa]", c).forEach((tr) => (tr.onclick = () => abrirPessoa(tr.dataset.pessoa)));
}

function detalheSetor(l, ordemW) {
  const piores = Object.entries(l.faltaWH).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => { const [w, h] = k.split("-").map(Number); return { w, h, v }; });
  const diasW = ordemW.filter((w) => l.porW[w] && l.porW[w].pede).map((w) => ({ w, v: l.porW[w].atende / l.porW[w].pede }));
  const pior = diasW.slice().sort((a, b) => a.v - b.v)[0];
  return `<div class="cv-detalhe">
    <div><h3>Dias da semana</h3><div class="cv-dias">${diasW.map((d) => `<span class="cv-dia ${corPct(d.v, 0.85, 0.75)}"><small>${DIAS_CURTO[d.w]}</small><b>${Math.round(d.v * 100)}%</b></span>`).join("")}</div>
      ${pior && pior.v < 0.85 ? `<p class="mini">O dia mais fraco é <b>${esc(DIAS_SEM[pior.w])}</b>.</p>` : ""}</div>
    <div><h3>Horários que mais faltam</h3>${piores.length ? `<ol class="cv-piores">${piores.map((x) => `<li><b>${esc(DIAS_SEM[x.w])}, ${x.h}h às ${x.h + 1}h</b> <span class="mini">falta ${num1(x.v)}h de pessoa no mês</span></li>`).join("")}</ol>` : `<p class="mini">Nenhum: o movimento está atendido em todas as horas.</p>`}</div>
    <div><h3>1 pessoa a mais</h3>${l.mais && l.mais.ganhoH > 0.05 ? `<p>Melhor horário: <b>${hm(l.mais.ini)} às ${hm(l.mais.fim)}</b> (${horaCheia()}h, almoço de 1h).<br>O setor vai de <b>${pct(l.pct)}</b> para <b>${pct(l.mais.pct)}</b>; a loja de <b>${pct(COB ? COB.geral : 0)}</b> para <b>${pct(l.mais.geral)}</b>.</p>
      ${travada() ? "" : `<button class="btn primario" data-vaga="${esc(l.s)}" data-ini="${l.mais.ini}">Incluir vaga neste setor</button>`}` : `<p class="mini">Mais 1 pessoa não melhora a cobertura deste setor.</p>`}</div>
  </div>`;
}
