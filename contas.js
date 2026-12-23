'use strict';
/* Terça da Serra SJC · CONTAS A PAGAR (boletos, notas, PIX, folha e impostos que a doutora paga) */

const CP_CATS = ['Aluguel e IPTU', 'Franquia e marketing', 'Empréstimos e bancos', 'Impostos e encargos', 'Água, luz e telefone', 'Serviços contratados',
  'Manutenção', 'Açougue', 'Hortifrúti', 'Mercado e alimentação', 'Limpeza e descartáveis', 'Materiais e itens hospitalares', 'Datas comemorativas',
  'Compras diversas', 'Reembolsos', 'Outros'];
// Pagamentos de pessoas (folha, 13º, rescisões, diárias e equipe multi) ficam na área de Colaboradores: não aparecem aqui
const CP_FOLHA = ['Folguistas e diárias', 'Prestadores (equipe multi)', 'Folha – salários', 'Folha – 13º', 'Rescisões', 'Férias', 'Vale-transporte', 'Outros pagamentos da equipe'];
const cpBase = () => S.contas.filter(c => !CP_FOLHA.includes(c.categoria));
const CP_DOCS = ['Boleto', 'Nota fiscal', 'PIX', 'Fatura', 'Guia de imposto', 'Recibo', 'Outro'];
const CP_CONTAS = ['Empresa (Galibert PJ)', 'Dra. Rebeca (PF)'];
const CP_REC = [['', 'Não repete'], ['semanal', 'Toda semana'], ['mensal', 'Todo mês']];
let cpFiltro = { st: '', cat: '', busca: '' };

const cpYm = iso => (iso || '').slice(0, 7);
const cpRef = c => c.vencimento || c.pago_em || (c.criado_em || '').slice(0, 10);
const cpDias = iso => Math.round((new Date(iso + 'T12:00') - new Date(hojeISO() + 'T12:00')) / 864e5);
const cpMais = (iso, rec) => { const d = new Date(iso + 'T12:00'); if (rec === 'semanal') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); };
const cpVal = c => c.pago ? (c.valor_pago ?? c.valor) : c.valor;
const cpSoma = L => L.reduce((s, c) => s + (Number(cpVal(c)) || 0), 0);
const cpConferir = c => c.valor == null || /confirmar|conferir/i.test(c.obs || '');
const cpYmOk = ym => /^\d{4}-\d{2}$/.test(ym || '') ? ym : hojeISO().slice(0, 7);
const cpYmMais = (ym, n) => { const d = new Date(ym + '-01T12:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
const cpYmNome = ym => `${MESES[+ym.slice(5) - 1]} de ${ym.slice(0, 4)}`;

function cpStatus(c) {
  if (c.pago) return { k: 'paga', txt: 'Paga' + (c.pago_em ? ' ' + fData(c.pago_em).slice(0, 5) : ''), cls: 's-ok' };
  if (!c.vencimento) return { k: 'aberta', txt: 'Sem vencimento', cls: 's-cinza' };
  const d = cpDias(c.vencimento);
  if (d < 0) return { k: 'vencida', txt: `Vencida há ${-d} dia${d === -1 ? '' : 's'}`, cls: 's-atr' };
  if (d === 0) return { k: 'hoje', txt: 'Vence hoje', cls: 's-atr' };
  if (d <= 7) return { k: 'logo', txt: `Vence em ${d} dia${d === 1 ? '' : 's'}`, cls: 's-av' };
  return { k: 'aberta', txt: 'A pagar', cls: 's-cinza' };
}
const cpSelo = c => { const s = cpStatus(c); return `<span class="selo ${s.cls}">${s.txt}</span>${!c.pago && c.enviado_em ? ` <span class="selo s-cinza" title="Mandada para a doutora pagar">📤 com a doutora</span>` : ''}`; };
const cpValorTd = c => c.valor == null && !c.pago ? '<span class="selo s-av">a conferir</span>' : (cpVal(c) == null ? '<span class="selo s-av">a conferir</span>' : fMoeda(cpVal(c)));
const cpAbertas = () => cpBase().filter(c => !c.pago);

// ---------- VISÃO GERAL ----------
function vContas() {
  const ab = cpAbertas(), ym = hojeISO().slice(0, 7);
  const venc = ab.filter(c => c.vencimento && cpDias(c.vencimento) < 0).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const logo = ab.filter(c => c.vencimento && cpDias(c.vencimento) >= 0 && cpDias(c.vencimento) <= 7).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const semVenc = ab.filter(c => !c.vencimento);
  const mandar = ab.filter(c => !c.enviado_em);
  const pagasMes = cpBase().filter(c => c.pago && cpYm(c.pago_em) === ym);
  const conferir = cpBase().filter(cpConferir).sort((a, b) => (cpRef(a) || '').localeCompare(cpRef(b) || ''));
  const recentes = cpBase().filter(c => c.pago).sort((a, b) => (b.pago_em || '').localeCompare(a.pago_em || '')).slice(0, 8);
  const futuras = ab.filter(c => c.vencimento && cpDias(c.vencimento) > 7).sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 8);
  const linhaPagar = c => `<li><label style="display:flex;gap:10px;align-items:center;margin:0;color:var(--ink);flex:1;cursor:pointer"><input type="checkbox" class="cp-sel" value="${c.id}" ${c.enviado_em ? '' : 'checked'} style="width:auto">
      <span style="flex:1"><b>${esc(c.fornecedor)}</b>${c.descricao ? ` <small style="color:var(--soft)">· ${esc(c.descricao)}</small>` : ''}<br><small>${c.vencimento ? 'vence ' + fData(c.vencimento) : 'sem vencimento'} · ${cpValorTd(c)}</small></span></label>
      <span class="dir">${cpSelo(c)}<br><button class="btn peq" data-pagar="${c.id}">Marcar paga</button> <button class="btn peq leve" data-c="${c.id}">Abrir</button></span></li>`;
  const pagar = [...venc, ...logo, ...semVenc];
  tela(`<div class="cabeca"><div><h1>Contas a pagar</h1><p>Despesas da casa (contas fixas, consumo, compras e serviços) que a doutora paga. Cadastre quando chegar, mande para a doutora e marque como paga quando vier o comprovante. Salários, 13º, férias, rescisões, VT e prestadores ficam em Colaboradores.</p></div>
    <div class="acoes"><a class="btn" href="#/contas-mes/${ym}">Ver o mês</a><button class="btn principal" id="cp-novo">+ Nova conta</button></div></div>
  <div class="grade g4" style="margin-bottom:14px">
    <a class="kpi ${venc.length ? 'alerta' : ''}" href="#/contas-mes/${ym}"><b>${venc.length}</b><span>vencida(s) · ${fMoeda(cpSoma(venc))}</span></a>
    <a class="kpi" href="#/contas-mes/${ym}"><b>${logo.length}</b><span>vencem nos próximos 7 dias · ${fMoeda(cpSoma(logo))}</span></a>
    <div class="kpi"><b>${mandar.length}</b><span>em aberto ainda não mandada(s) para a doutora</span></div>
    <a class="kpi" href="#/contas-mes/${ym}"><b>${fMoeda(cpSoma(pagasMes))}</b><span>pago em ${MESES[+ym.slice(5) - 1]} (${pagasMes.length} conta${pagasMes.length === 1 ? '' : 's'})</span></a>
  </div>
  <div class="grade g2">
    <div class="cartao"><div class="cabeca" style="margin-bottom:6px"><h3 style="margin:0">Para pagar agora</h3><button class="btn principal peq" id="cp-msg" ${pagar.length ? '' : 'disabled'}>📋 Mensagem para a doutora</button></div>
      <p class="dica" style="margin-top:0">Vencidas, as que vencem em até 7 dias e as sem vencimento. Marque as que vão na mensagem.</p>
      <ul class="lista">${pagar.map(linhaPagar).join('') || '<li class="vazio">Nada para pagar nos próximos 7 dias. 🎉</li>'}</ul></div>
    <div class="cartao"><h3>Valores a conferir (${conferir.length})</h3><p class="dica" style="margin-top:-6px">Sem valor ou com pagamento ainda não confirmado (comprovante em PDF ou não encontrado).</p>
      <ul class="lista">${conferir.map(c => `<li><a href="#" data-c="${c.id}">${esc(c.fornecedor)}</a><small style="color:var(--soft)"> · ${esc(c.descricao || '')}</small><span class="dir">${fData(cpRef(c))}<br>${cpValorTd(c)}</span></li>`).join('') || '<li class="vazio">Tudo conferido.</li>'}</ul></div>
    <div class="cartao"><h3>Próximas (depois de 7 dias)</h3><ul class="lista">${futuras.map(c => `<li><a href="#" data-c="${c.id}">${esc(c.fornecedor)}</a><span class="dir">${fData(c.vencimento)}<br>${cpValorTd(c)}</span></li>`).join('') || '<li class="vazio">Nenhuma cadastrada.</li>'}</ul></div>
    <div class="cartao"><h3>Pagas por último</h3><ul class="lista">${recentes.map(c => `<li><a href="#" data-c="${c.id}">${esc(c.fornecedor)}</a><small style="color:var(--soft)"> · ${esc(c.categoria)}</small><span class="dir">${fData(c.pago_em)}<br>${fMoeda(cpVal(c))}</span></li>`).join('') || '<li class="vazio">Nenhuma ainda.</li>'}</ul></div>
  </div>
  <details class="cartao" style="margin-top:14px"><summary><b>Como funciona</b></summary>
    <ol style="margin:8px 0 0;padding-left:20px;line-height:1.7">
      <li>Chegou boleto, nota, fatura ou valor da semana (açougue, hortifrúti, diária)? Clique em <b>+ Nova conta</b> e preencha fornecedor, vencimento e valor. Pode anexar a foto ou o PDF.</li>
      <li>Em <b>Para pagar agora</b>, marque as contas e clique em <b>📋 Mensagem para a doutora</b>. O texto fica copiado para colar no grupo Demandas, e as contas ficam marcadas como "com a doutora".</li>
      <li>Quando a doutora mandar o comprovante, clique em <b>Marcar paga</b>: data, valor pago, de qual conta saiu e onde está o comprovante.</li>
      <li>Contas que se repetem (monitoramento, dedetização, açougue...) podem ser marcadas como <b>Todo mês</b> ou <b>Toda semana</b>. Ao marcar como paga, o sistema já cria a próxima.</li>
      <li>Em <b>Ver o mês</b> está tudo o que venceu ou foi pago no mês, com o total por categoria e o botão para baixar no Excel.</li>
    </ol></details>`);
  $('#cp-novo').onclick = () => dlgConta(null);
  $$('[data-c]').forEach(a => a.onclick = e => { e.preventDefault(); dlgConta(S.contas.find(c => c.id === a.dataset.c)); });
  $$('[data-pagar]').forEach(b => b.onclick = e => { e.preventDefault(); dlgPagar(S.contas.find(c => c.id === b.dataset.pagar)); });
  const bm = $('#cp-msg'); if (bm) bm.onclick = () => msgDoutora($$('.cp-sel').filter(x => x.checked).map(x => S.contas.find(c => c.id === x.value)));
}

// ---------- MÊS ----------
function vContasMes(ymP) {
  const ym = cpYmOk(ymP), f = cpFiltro, b = (f.busca || '').toLowerCase();
  const doMes = cpBase().filter(c => cpYm(cpRef(c)) === ym);
  const L = doMes.filter(c => (!f.st || (f.st === 'paga' ? c.pago : f.st === 'vencida' ? cpStatus(c).k === 'vencida' : !c.pago))
    && (!f.cat || c.categoria === f.cat) && (!b || `${c.fornecedor} ${c.descricao || ''} ${c.obs || ''}`.toLowerCase().includes(b)))
    .sort((x, y) => (cpRef(x) || '').localeCompare(cpRef(y) || '') || x.fornecedor.localeCompare(y.fornecedor));
  const pagas = doMes.filter(c => c.pago), abertas = doMes.filter(c => !c.pago);
  const porCat = {}; pagas.forEach(c => porCat[c.categoria] = (porCat[c.categoria] || 0) + (Number(cpVal(c)) || 0));
  const totPago = cpSoma(pagas), cats = Object.entries(porCat).sort((x, y) => y[1] - x[1]);
  const cats2 = [...new Set([...CP_CATS, ...cpBase().map(c => c.categoria)])];
  tela(`<div class="cabeca"><div><h1>Contas de ${cpYmNome(ym)}</h1><p>Tudo o que venceu (ou foi pago) no mês. Clique numa linha para ver, corrigir ou marcar como paga.</p></div>
    <div class="acoes"><a class="btn" href="#/contas-mes/${cpYmMais(ym, -1)}">← ${MESES[+cpYmMais(ym, -1).slice(5) - 1]}</a><a class="btn" href="#/contas-mes/${cpYmMais(ym, 1)}">${MESES[+cpYmMais(ym, 1).slice(5) - 1]} →</a>
      <button class="btn" id="cp-rel">📄 Relatório em PDF</button><button class="btn" id="cp-csv">Baixar para Excel</button><button class="btn principal" id="cp-novo">+ Nova conta</button></div></div>
  <div class="grade g4" style="margin-bottom:14px">
    <div class="kpi"><b>${fMoeda(totPago)}</b><span>pago no mês (${pagas.length})</span></div>
    <div class="kpi ${abertas.some(c => cpStatus(c).k === 'vencida') ? 'alerta' : ''}"><b>${fMoeda(cpSoma(abertas))}</b><span>em aberto (${abertas.length})</span></div>
    <div class="kpi"><b>${doMes.filter(cpConferir).length}</b><span>a conferir</span></div>
    <div class="kpi"><b>${doMes.length}</b><span>contas no mês</span></div></div>
  <div class="filtros"><input id="cp-b" placeholder="Buscar fornecedor ou descrição" value="${esc(f.busca)}">
    <select id="cp-st" aria-label="Situação"><option value="">Todas</option><option value="aberta" ${f.st === 'aberta' ? 'selected' : ''}>Em aberto</option><option value="vencida" ${f.st === 'vencida' ? 'selected' : ''}>Vencidas</option><option value="paga" ${f.st === 'paga' ? 'selected' : ''}>Pagas</option></select>
    <select id="cp-cat" aria-label="Categoria"><option value="">Todas as categorias</option>${cats2.map(c => `<option ${f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Vencimento</th><th>Fornecedor</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Situação</th><th>Saiu da conta</th></tr></thead><tbody>
    ${L.map(c => `<tr class="click" data-c="${c.id}"><td>${fData(c.vencimento)}</td><td><b>${esc(c.fornecedor)}</b>${c.documento ? `<br><small style="color:var(--soft)">${esc(c.documento)}</small>` : ''}</td>
      <td>${esc(c.descricao || '')}${c.obs ? `<br><small style="color:var(--soft)">${esc(c.obs.length > 90 ? c.obs.slice(0, 90) + '…' : c.obs)}</small>` : ''}</td><td>${esc(c.categoria)}</td><td class="num">${cpValorTd(c)}</td><td>${cpSelo(c)}</td><td>${esc(c.conta || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhuma conta neste mês.</td></tr>'}
    </tbody>${L.length ? `<tfoot><tr><td colspan="4"><b>Total da lista (${L.length})</b></td><td class="num"><b>${fMoeda(cpSoma(L))}</b></td><td colspan="2"></td></tr></tfoot>` : ''}</table></div></div>
  <div class="cartao" style="margin-top:14px"><h3>Pago por categoria em ${MESES[+ym.slice(5) - 1]}</h3>
    ${cats.length ? `<table class="tab"><tbody>${cats.map(([k, v]) => `<tr><td style="width:34%">${esc(k)}</td><td><div class="cp-barra"><span style="width:${totPago ? Math.max(2, v / totPago * 100) : 0}%"></span></div></td><td class="num" style="width:130px">${fMoeda(v)}</td><td class="num" style="width:60px">${totPago ? Math.round(v / totPago * 100) : 0}%</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td></td><td class="num"><b>${fMoeda(totPago)}</b></td><td></td></tr></tbody></table>` : '<p class="vazio">Nada pago neste mês.</p>'}
    <p class="dica">Contas sem valor (a conferir) não entram na soma.</p></div>`);
  $('#cp-novo').onclick = () => dlgConta(null, { vencimento: ym === hojeISO().slice(0, 7) ? hojeISO() : ym + '-01' });
  $('#cp-b').oninput = e => { cpFiltro.busca = e.target.value; clearTimeout(vContasMes._t); vContasMes._t = setTimeout(() => { rota(); const i = $('#cp-b'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 350); };
  $('#cp-st').onchange = e => { cpFiltro.st = e.target.value; rota(); };
  $('#cp-cat').onchange = e => { cpFiltro.cat = e.target.value; rota(); };
  $$('tr[data-c]').forEach(tr => tr.onclick = () => dlgConta(S.contas.find(c => c.id === tr.dataset.c)));
  $('#cp-rel').onclick = () => relContasMes(ym);
  $('#cp-csv').onclick = () => {
    const n = v => v == null ? '' : String(Number(v).toFixed(2)).replace('.', ',');
    const linhas = [['Vencimento', 'Fornecedor', 'Descrição', 'Categoria', 'Documento', 'Valor', 'Paga', 'Pago em', 'Valor pago', 'Saiu da conta', 'Comprovante', 'Observação']]
      .concat(L.map(c => [fData(c.vencimento), c.fornecedor, c.descricao || '', c.categoria, c.documento || '', n(c.valor), c.pago ? 'sim' : 'não', c.pago_em ? fData(c.pago_em) : '', n(c.valor_pago), c.conta || '', c.comprovante || '', c.obs || '']));
    const csv = '﻿' + linhas.map(l => l.map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `Contas a pagar - ${cpYmNome(ym)}.csv`; a.click();
  };
}

// ---------- FORNECEDORES ----------
function vContasForn() {
  const ano = hojeISO().slice(0, 4), g = {};
  cpBase().forEach(c => { const k = c.fornecedor; g[k] = g[k] || { n: 0, pago: 0, ult: null, prox: null, cat: c.categoria }; const x = g[k]; x.n++;
    if (c.pago) { if ((c.pago_em || '').startsWith(ano)) x.pago += Number(cpVal(c)) || 0; if (!x.ult || (c.pago_em || '') > x.ult) x.ult = c.pago_em; }
    else if (c.vencimento && (!x.prox || c.vencimento < x.prox)) x.prox = c.vencimento; });
  const L = Object.entries(g).sort((a, b) => b[1].pago - a[1].pago);
  tela(`<div class="cabeca"><div><h1>Fornecedores</h1><p>Para quem a casa paga: quanto já foi pago em ${ano}, o último pagamento e a próxima conta em aberto.</p></div>
    <div class="acoes"><button class="btn principal" id="cp-novo">+ Nova conta</button></div></div>
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Fornecedor</th><th>Categoria</th><th class="num">Contas</th><th class="num">Pago em ${ano}</th><th>Último pagamento</th><th>Próxima em aberto</th></tr></thead><tbody>
  ${L.map(([k, x]) => `<tr class="click" data-f="${esc(k)}"><td><b>${esc(k)}</b></td><td>${esc(x.cat)}</td><td class="num">${x.n}</td><td class="num">${fMoeda(x.pago)}</td><td>${fData(x.ult)}</td><td>${x.prox ? fData(x.prox) : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhum fornecedor ainda.</td></tr>'}
  </tbody></table></div><p class="dica">Clique num fornecedor para ver as contas dele no mês.</p></div>`);
  $('#cp-novo').onclick = () => dlgConta(null);
  $$('tr[data-f]').forEach(tr => tr.onclick = () => { cpFiltro = { st: '', cat: '', busca: tr.dataset.f }; location.hash = '#/contas-mes/' + hojeISO().slice(0, 7); });
}

// ---------- CADASTRO ----------
function dlgConta(c, pre = {}) {
  const v = c || { categoria: 'Outros', documento: 'Boleto', competencia: hojeISO().slice(0, 7) + '-01', ...pre };
  const forn = [...new Set(cpBase().map(x => x.fornecedor))].sort((a, b) => a.localeCompare(b));
  const docs = c ? S.docs.filter(d => d.dono_id === c.id) : [];
  const cats = [...new Set([...CP_CATS, ...(v.categoria ? [v.categoria] : [])])];
  abreDialogo(`<h2>${c ? 'Conta a pagar' : 'Nova conta a pagar'}</h2>
    ${c ? `<p style="margin:-4px 0 10px">${cpSelo(c)}</p>` : ''}
    <div class="form">
      ${campo('Fornecedor (quem recebe)', 'fornecedor', v.fornecedor, { cls: 'c4', obrig: true, extra: 'list="cp-forn" autocomplete="off"' })}
      ${campo('Categoria', 'categoria', v.categoria, { cls: 'c2', opcoes: cats })}
      ${campo('Descrição', 'descricao', v.descricao, { cls: 'c4', extra: 'placeholder="Ex.: material de limpeza, carnes da semana"' })}
      ${campo('Documento', 'documento', v.documento, { cls: 'c2', opcoes: [['', '—'], ...CP_DOCS] })}
      ${campo('Vencimento', 'vencimento', v.vencimento, { tipo: 'date', cls: 'c2' })}
      ${campo('Valor (R$)', 'valor', v.valor == null ? '' : String(v.valor).replace('.', ','), { cls: 'c2', extra: 'inputmode="decimal" placeholder="0,00"' })}
      ${campo('Mês de referência', 'competencia', (v.competencia || '').slice(0, 7), { tipo: 'month', cls: 'c2' })}
      ${campo('Linha digitável do boleto ou chave PIX', 'como_pagar', v.como_pagar, { cls: 'c4' })}
      ${campo('Repete?', 'recorrente', v.recorrente || '', { cls: 'c2', opcoes: CP_REC })}
      <div class="c6"><hr style="border:0;border-top:1px solid var(--line);margin:4px 0 0"></div>
      <div class="c6 chks"><label><input type="checkbox" name="pago" id="cp-pago" ${v.pago ? 'checked' : ''} style="width:auto"> <b>Paga</b></label>
        <label><input type="checkbox" name="enviado" ${v.enviado_em ? 'checked' : ''} style="width:auto"> Mandada para a doutora pagar${v.enviado_em ? ' em ' + fData(v.enviado_em) : ''}</label></div>
      <div class="c6 form cp-pg" style="padding:0">
        ${campo('Pago em', 'pago_em', v.pago_em || (v.pago ? '' : hojeISO()), { tipo: 'date', cls: 'c2' })}
        ${campo('Valor pago (R$)', 'valor_pago', v.valor_pago == null ? '' : String(v.valor_pago).replace('.', ','), { cls: 'c2', extra: 'inputmode="decimal" placeholder="igual ao valor"' })}
        ${campo('Saiu da conta', 'conta', v.conta || '', { cls: 'c2', opcoes: [['', '—'], ...CP_CONTAS] })}
        ${campo('Onde está o comprovante', 'comprovante', v.comprovante, { cls: 'c6', extra: 'placeholder="Ex.: WhatsApp Demandas 30/11"' })}</div>
      ${campo('Observação', 'obs', v.obs, { tipo: 'area', cls: 'c6', extra: 'rows="3"' })}
    </div>
    <datalist id="cp-forn">${forn.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${c ? `<div class="cartao" style="margin-top:12px;padding:10px 14px"><div class="cabeca" style="margin:0 0 4px"><b>Arquivos (boleto, nota, comprovante)</b>
        <label class="btn peq" style="margin:0">+ Anexar<input type="file" id="cp-up" hidden multiple accept="image/*,application/pdf"></label></div>
      <ul class="lista">${docs.map(d => `<li>📄 <a href="#" data-doc="${d.id}">${esc(d.nome)}</a><span class="dir"><button class="btn peq perigo" data-docx="${d.id}">Apagar</button></span></li>`).join('') || '<li class="vazio">Nenhum arquivo.</li>'}</ul></div>`
      : '<p class="dica">Depois de salvar, dá para anexar a foto ou o PDF do boleto e do comprovante.</p>'}
    <div class="rodape-form">${c ? '<button class="btn perigo" id="cp-apaga" style="margin-right:auto">Apagar</button>' : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const num = s => { if (s == null || s === '') return null; const n = Number(String(s).replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : null; };
    if (!f.fornecedor) return false;
    const eraPago = !!c?.pago;
    const d = { fornecedor: f.fornecedor, categoria: f.categoria || 'Outros', descricao: f.descricao, documento: f.documento, vencimento: f.vencimento, valor: num(f.valor),
      competencia: f.competencia ? f.competencia + '-01' : null, como_pagar: f.como_pagar, recorrente: f.recorrente || null, obs: f.obs,
      pago: !!f.pago, pago_em: f.pago ? (f.pago_em || hojeISO()) : null, valor_pago: f.pago ? (num(f.valor_pago) ?? num(f.valor)) : null,
      conta: f.pago ? f.conta : (c?.conta || null), comprovante: f.comprovante,
      enviado_em: f.enviado ? (v.enviado_em || hojeISO()) : null };
    if (c) await grava('contas', 'update', d, { id: c.id }); else await grava('contas', 'insert', d);
    if (d.pago && !eraPago) await cpProxima({ ...v, ...d });
    aviso(c ? 'Conta atualizada.' : 'Conta cadastrada.'); rota();
  });
  const liga = () => $$('.cp-pg').forEach(x => x.style.display = $('#cp-pago').checked ? '' : 'none');
  $('#cp-pago').onchange = liga; liga();
  if (c) {
    $('#cp-apaga').onclick = async e => { e.preventDefault(); if (!confirm(`Apagar a conta de ${c.fornecedor}? Não dá para desfazer.`)) return;
      try { for (const d of docs) { await sb.storage.from('privado').remove([d.arquivo_path]); await grava('docs', 'delete', null, { id: d.id }); }
        await grava('contas', 'delete', null, { id: c.id }); $('#dlg').close(); aviso('Conta apagada.'); rota(); } catch (er) { erroBanco(er); } };
    $('#cp-up').onchange = async e => { const fs = [...e.target.files]; if (!fs.length) return; aviso('Enviando…');
      try { for (const fl of fs) await guardaDoc(c.id, 'conta', 'Conta a pagar', fl.name, fl); $('#dlg').close(); aviso('Arquivo guardado.'); dlgConta(S.contas.find(x => x.id === c.id)); } catch (er) { erroBanco(er); } };
    $$('[data-doc]').forEach(a => a.onclick = e => { e.preventDefault(); abreDoc(S.docs.find(d => d.id === a.dataset.doc)); });
    $$('[data-docx]').forEach(b => b.onclick = async e => { e.preventDefault(); const d = S.docs.find(x => x.id === b.dataset.docx); if (!confirm(`Apagar "${d.nome}"?`)) return;
      try { await sb.storage.from('privado').remove([d.arquivo_path]); await grava('docs', 'delete', null, { id: d.id }); $('#dlg').close(); dlgConta(S.contas.find(x => x.id === c.id)); } catch (er) { erroBanco(er); } });
  }
}
// Conta que se repete: ao marcar como paga, já deixa a próxima cadastrada
async function cpProxima(c) {
  if (!c.recorrente || !c.vencimento) return;
  const venc = cpMais(c.vencimento, c.recorrente);
  if (S.contas.some(x => x.fornecedor === c.fornecedor && x.vencimento === venc)) return;
  await grava('contas', 'insert', { fornecedor: c.fornecedor, categoria: c.categoria, descricao: c.descricao, documento: c.documento, vencimento: venc, valor: c.valor,
    competencia: venc.slice(0, 7) + '-01', como_pagar: c.recorrente === 'mensal' ? null : c.como_pagar, recorrente: c.recorrente, pago: false,
    obs: c.recorrente === 'semanal' ? 'Valor da semana anterior: ajustar quando chegar o valor certo.' : 'Criada automaticamente: conferir o valor quando chegar o boleto.' });
  aviso(`Próxima conta de ${c.fornecedor} criada para ${fData(venc)}.`);
}
function dlgPagar(c) {
  abreDialogo(`<h2>Marcar como paga</h2><p style="margin:-4px 0 10px"><b>${esc(c.fornecedor)}</b>${c.descricao ? ' · ' + esc(c.descricao) : ''}<br><small>${c.vencimento ? 'vence ' + fData(c.vencimento) + ' · ' : ''}${c.valor == null ? 'valor a conferir' : fMoeda(c.valor)}</small></p>
    <div class="form">${campo('Pago em', 'pago_em', hojeISO(), { tipo: 'date', cls: 'c2', obrig: true })}
      ${campo('Valor pago (R$)', 'valor_pago', c.valor == null ? '' : String(c.valor).replace('.', ','), { cls: 'c2', extra: 'inputmode="decimal"' })}
      ${campo('Saiu da conta', 'conta', c.conta || '', { cls: 'c2', opcoes: [['', '—'], ...CP_CONTAS] })}
      ${campo('Onde está o comprovante', 'comprovante', c.comprovante || 'WhatsApp Demandas ' + fData(hojeISO()).slice(0, 5), { cls: 'c6' })}</div>
    ${c.recorrente ? `<p class="dica">Esta conta se repete (${c.recorrente === 'mensal' ? 'todo mês' : 'toda semana'}): a próxima será criada sozinha.</p>` : ''}
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Confirmar pagamento</button></div>`, async f => {
    const n = Number(String(f.valor_pago || '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    const vp = f.valor_pago && isFinite(n) ? Math.round(n * 100) / 100 : c.valor;
    const d = { pago: true, pago_em: f.pago_em || hojeISO(), valor_pago: vp, conta: f.conta, comprovante: f.comprovante };
    if (c.valor == null && vp != null) d.valor = vp;
    await grava('contas', 'update', d, { id: c.id });
    await cpProxima({ ...c, ...d });
    aviso('Pagamento registrado.'); rota();
  });
}

// ---------- MENSAGEM PARA A DOUTORA ----------
function msgDoutora(L) {
  L = L.filter(Boolean).sort((a, b) => (a.vencimento || '9').localeCompare(b.vencimento || '9'));
  if (!L.length) { aviso('Marque pelo menos uma conta.', true); return; }
  const tot = cpSoma(L);
  const txt = `Dra., seguem as contas para pagamento:\n\n${L.map((c, i) => `${i + 1}) *${c.fornecedor}*${c.descricao ? ' – ' + c.descricao : ''}\n   ${c.vencimento ? 'Vence ' + fData(c.vencimento) + ' · ' : ''}${c.valor == null ? 'valor a confirmar' : fMoeda(c.valor)}${c.como_pagar ? `\n   ${c.documento === 'PIX' ? 'PIX' : 'Boleto'}: ${c.como_pagar}` : ''}`).join('\n\n')}\n\n*Total: ${fMoeda(tot)}*${L.some(c => c.valor == null) ? ' (sem contar as de valor a confirmar)' : ''}`;
  abreDialogo(`<h2>Mensagem para a doutora</h2><p class="dica" style="margin:-4px 0 8px">Confira o texto. Ao clicar em <b>Copiar</b>, ele vai para a área de transferência: é só colar no grupo Demandas (Ctrl + V). Os boletos (foto ou PDF) você manda junto, como sempre.</p>
    <div class="form">${campo('Texto', 'txt', txt, { tipo: 'area', cls: 'c6', extra: 'rows="12"' })}</div>
    <div class="chks" style="margin-top:8px"><label><input type="checkbox" name="marcar" checked style="width:auto"> Marcar estas ${L.length} conta(s) como "mandada para a doutora" hoje</label></div>
    <div class="rodape-form"><button class="btn" data-fechar>Fechar</button><button class="btn principal" type="submit">📋 Copiar</button></div>`, async f => {
    const t = f.txt || txt;
    try { await navigator.clipboard.writeText(t); } catch { const ta = $('#f_txt'); ta.select(); document.execCommand('copy'); }
    if (f.marcar) for (const c of L.filter(c => !c.enviado_em)) await grava('contas', 'update', { enviado_em: hojeISO() }, { id: c.id });
    aviso('Mensagem copiada. Cole no grupo Demandas.'); rota();
  });
}

// ---------- relatório do mês (PDF) ----------
function relContasMes(ym) {
  const fim = ym + '-31', pagoRef = c => c.pago_em || c.vencimento || '';
  const pagas = cpBase().filter(c => c.pago && cpYm(pagoRef(c)) === ym).sort((a, b) => a.categoria.localeCompare(b.categoria) || pagoRef(a).localeCompare(pagoRef(b)));
  const abertas = cpBase().filter(c => !c.pago && c.vencimento && c.vencimento <= fim).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const tot = cpSoma(pagas), totA = cpSoma(abertas.filter(c => c.valor != null));
  const cats = {}; pagas.forEach(c => (cats[c.categoria] = cats[c.categoria] || []).push(c));
  const ordem = Object.keys(cats).sort((a, b) => cpSoma(cats[b]) - cpSoma(cats[a]));
  const quem = {}; pagas.forEach(c => { const k = c.conta || 'Não informado'; quem[k] = (quem[k] || 0) + (Number(cpVal(c)) || 0); });
  const linha = c => `<tr><td>${fData(pagoRef(c))}</td><td><b>${esc(c.fornecedor)}</b>${c.descricao ? `<div class="obs">${esc(c.descricao)}</div>` : ''}</td><td>${fData(c.vencimento)}</td><td>${esc(c.conta || '')}</td><td class="n">${fMoeda(cpVal(c))}</td></tr>`;
  const body = `<div class="top"><div><h1>Contas pagas · ${cpYmNome(ym)}</h1><div class="sub">Despesas da casa (não inclui salários, 13º, férias, rescisões e prestadores)</div></div><div class="org">Terça da Serra SJC<span>Galibert Aquino Instituição para Idosos LTDA</span></div></div>
  <div class="k"><div><small>Total pago no mês</small><b>${fMoeda(tot)}</b></div><div><small>Contas pagas</small><b>${pagas.length}</b></div><div><small>Em aberto até o fim do mês</small><b>${fMoeda(totA)}</b></div><div><small>Contas em aberto</small><b>${abertas.length}</b></div></div>
  <h2>Resumo por tipo de despesa</h2><table><thead><tr><th>Tipo de despesa</th><th class="n">Contas</th><th class="n">Valor pago</th><th class="n">%</th></tr></thead><tbody>
  ${ordem.map(k => `<tr><td>${esc(k)}</td><td class="n">${cats[k].length}</td><td class="n">${fMoeda(cpSoma(cats[k]))}</td><td class="n">${tot ? (cpSoma(cats[k]) / tot * 100).toFixed(1).replace('.', ',') + '%' : ''}</td></tr>`).join('')}
  <tr class="t"><td>Total</td><td class="n">${pagas.length}</td><td class="n">${fMoeda(tot)}</td><td class="n">100%</td></tr></tbody></table>
  ${Object.keys(quem).length > 1 ? `<h2>Quem pagou</h2><table><tbody>${Object.entries(quem).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${fMoeda(v)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h2>Contas pagas, por tipo de despesa</h2><table><thead><tr><th style="width:12%">Pago em</th><th>Fornecedor</th><th style="width:12%">Vencimento</th><th style="width:24%">Pago por</th><th class="n" style="width:14%">Valor</th></tr></thead><tbody>
  ${ordem.map(k => `<tr class="t"><td colspan="4">${esc(k)}</td><td class="n">${fMoeda(cpSoma(cats[k]))}</td></tr>${cats[k].map(linha).join('')}`).join('') || '<tr><td colspan="5">Nenhuma conta paga neste mês.</td></tr>'}
  <tr class="t"><td colspan="4">Total pago em ${cpYmNome(ym)}</td><td class="n">${fMoeda(tot)}</td></tr></tbody></table>
  <h2>Em aberto (vencimento até ${fData(ym + '-' + String(new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate()).padStart(2, '0'))})</h2>
  ${abertas.length ? `<table><thead><tr><th style="width:12%">Vencimento</th><th>Fornecedor</th><th>Tipo de despesa</th><th class="n" style="width:14%">Valor</th></tr></thead><tbody>
  ${abertas.map(c => `<tr><td>${fData(c.vencimento)}</td><td><b>${esc(c.fornecedor)}</b>${c.descricao ? `<div class="obs">${esc(c.descricao)}</div>` : ''}</td><td>${esc(c.categoria)}</td><td class="n">${c.valor == null ? 'a conferir' : fMoeda(c.valor)}</td></tr>`).join('')}
  <tr class="t"><td colspan="3">Total em aberto</td><td class="n">${fMoeda(totA)}</td></tr></tbody></table>` : '<p>Nenhuma conta em aberto. 🎉</p>'}
  <div class="ft">Gerado em ${new Date().toLocaleDateString('pt-BR')} pelo sistema Terça da Serra SJC.</div>`;
  abreJanela(`Contas pagas - ${cpYmNome(ym)}`, body, RCSS);
}
