'use strict';
/* Hóspedes (parte 2): 13ª, situação do mês, mensalidades, relatório, contratos, renovação, contrato em PDF e documentos.
   Mesmas regras do Painel dos Hóspedes local (cláusulas 7.II, 7.III e 7.VIII do contrato). */

const MULTA = 0.02, JUROS_MES = 0.01, INICIO_PAINEL = '2026-11-01';
const r2h = v => Math.round(v * 100) / 100;
const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dD = iso => new Date(iso.slice(0, 10) + 'T12:00:00');
const diasEntre = (a, b) => Math.round((dD(b) - dD(a)) / 864e5);
const MESES_UP = MESES.map(m => m.toUpperCase());

// ---------- 13ª ----------
// diluída: o valor do cadastro já inclui a 13ª -> parcela = 12/13, 13ª = 1/13 (12 parcelas).
// em dezembro: a 13ª é cobrada de uma vez em dezembro, proporcional aos meses no ano (13 parcelas).
function dilui(hid, ref) {
  const v = valoresDe(hid).filter(x => x.desde <= ref && x.diluida != null).pop();
  if (v) return !!v.diluida;
  return contratoDe(hid)?.forma_13 === 'diluida';
}
function forma13(hid, ref = mesAtual()) { const f = contratoDe(hid)?.forma_13; if (f === 'nao') return 'nao'; return dilui(hid, ref) ? 'diluida' : (f ? 'dezembro' : null); }
const F13_TXT = { diluida: '13ª diluída (12 parcelas)', dezembro: '13ª em dezembro (13 parcelas)', nao: 'não paga 13ª' };
function compoe(h, ref) {
  const m = mensalidade(h.id, ref); if (!m) return { parc: null, d13: 0, total: null, tipo13: '' };
  const v = m.valor;
  if (dilui(h.id, ref)) return { parc: v * 12 / 13, d13: v / 13, total: v, tipo13: 'diluída' };
  if (m.especial) return { parc: v, d13: 0, total: v, tipo13: '' };
  const a = +ref.slice(0, 4);
  if (ref.slice(5, 7) === '12' && contratoDe(h.id)?.forma_13 !== 'nao') {
    let meses = 12;
    if (h.admissao && +h.admissao.slice(0, 4) === a) meses = 12 - (+h.admissao.slice(5, 7) - 1) - (+h.admissao.slice(8, 10) > 15 ? 1 : 0);
    meses = Math.max(0, Math.min(12, meses));
    const d13 = r2h(v * meses / 12);
    return { parc: v, d13, total: v + d13, tipo13: meses < 12 ? `proporcional (${meses}/12)` : 'integral em dezembro' };
  }
  return { parc: v, d13: 0, total: v, tipo13: '' };
}
// vencimento em fim de semana passa para a segunda-feira (cláusula 7.II)
function vencDate(h, ref) {
  const dv = contratoDe(h.id)?.dia_vencimento; if (!dv) return null;
  const [a, m] = ref.split('-').map(Number), ult = new Date(a, m, 0).getDate();
  const d = new Date(a, m - 1, Math.min(+dv, ult), 12); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return isoD(d);
}
// multa de 2% + juros de 1% ao mês, proporcional aos dias (cláusula 7.III)
function encargos(valor, venc, dataPag) { const dd = diasEntre(venc, dataPag); if (dd <= 0 || !valor) return { dias: 0, multa: 0, juros: 0, total: 0 }; const multa = valor * MULTA, juros = valor * JUROS_MES * dd / 30; return { dias: dd, multa, juros, total: r2h(multa + juros) }; }

function situacao(h, ref) {
  let C = compoe(h, ref);
  const L = S.lanc.filter(l => l.hospede_id === h.id && l.referencia === ref);
  if (ref < INICIO_PAINEL && L.length && C.total) { const pg = L.reduce((s, l) => s + (+l.valor || 0), 0), f = pg / C.total; C = { ...C, parc: C.parc * f, d13: C.d13 * f, total: pg }; }
  const prev = C.total, pago = L.reduce((s, l) => s + (+l.valor || 0), 0), juros = L.reduce((s, l) => s + (+l.juros || 0), 0);
  const v = vencDate(h, ref), t = hojeISO(), ult = L.map(l => l.data_pagamento).filter(Boolean).sort().pop() || null;
  let st, cls, txt, atraso = 0;
  if (h.admissao && h.admissao.slice(0, 7) > ref.slice(0, 7)) { st = 'antes'; cls = 'cinza'; txt = 'Ainda não era hóspede'; }
  else if (h.status === 'saiu' && h.saida_data && h.saida_data.slice(0, 7) < ref.slice(0, 7)) { st = 'antes'; cls = 'cinza'; txt = 'Já tinha saído'; }
  else if (h.tipo === 'Day Care' || prev == null) { st = 'var'; cls = 'cinza'; txt = pago ? 'Pago ' + fMoeda(pago) : 'Valor variável'; }
  else if (pago >= prev - 1) { const dd = v && ult ? diasEntre(v, ult) : 0; atraso = Math.max(0, dd); st = dd > 0 ? 'pagoAtraso' : 'pago'; cls = dd > 0 ? 'av' : 'ok'; txt = dd > 0 ? `Pago com ${dd} dia${dd > 1 ? 's' : ''} de atraso` : 'Pago em dia'; }
  else if (v && t > v) { atraso = diasEntre(v, t); st = 'atrasado'; cls = 'atr'; txt = (pago ? 'Parcial · ' : '') + `Atrasado há ${atraso} dia${atraso > 1 ? 's' : ''}`; }
  else if (pago > 0) { st = 'parcial'; cls = 'av'; txt = 'Pago parcial'; }
  else { const dd = v ? diasEntre(t, v) : null; st = 'aberto'; cls = dd === 0 ? 'av' : 'info'; txt = dd === 0 ? 'Vence hoje' : dd != null && dd <= 5 ? `Vence em ${dd} dia${dd > 1 ? 's' : ''}` : 'A vencer'; }
  return { prev, parc: C.parc, d13: C.d13, tipo13: C.tipo13, pago, juros, venc: v, st, cls, txt, atraso, L, ult, falta: prev != null ? Math.max(0, prev - pago) : 0 };
}
// usado no Início, na lista e na ficha
function situacaoMes(h, mes = mesAtual()) {
  const s = situacao(h, mes); if (s.st === 'antes' || s.st === 'var') return null;
  const st = { pago: 'ok', pagoAtraso: 'ok', atrasado: 'atr', parcial: 'atr', aberto: 'av' }[s.st];
  return { st, txt: s.txt, l: s.L[s.L.length - 1] || null, venc: s.venc, s };
}

// ---------- contrato vigente ----------
function contratoVig(h) {
  const c = contratoDe(h.id) || {}; const t = hojeISO();
  let ini = c.inicio, est = false;
  if (!ini) {
    if (!h.admissao) return null; est = true;
    const adm = dD(h.admissao), mes = c.mes_reajuste ? c.mes_reajuste - 1 : adm.getMonth(), ano = +t.slice(0, 4);
    let d = new Date(ano, mes, Math.min(adm.getDate(), new Date(ano, mes + 1, 0).getDate()), 12);
    if (isoD(d) > t) d.setFullYear(d.getFullYear() - 1);
    ini = isoD(d) < h.admissao ? h.admissao : isoD(d);
  }
  let fim; if (c.dados?.fim && !est) fim = c.dados.fim; else { const f = dD(ini); f.setFullYear(f.getFullYear() + 1); fim = isoD(f); }
  return { ini, fim, falta: diasEntre(t, fim), estimado: est };
}
function ctrTag(c) {
  if (!c) return '<span class="selo s-cinza">Sem data</span>';
  const f = c.falta, cls = f <= 30 ? 's-atr' : f <= 60 ? 's-av' : 's-ok';
  const t = f < 0 ? `Vencido há ${-f} dias` : f === 0 ? 'Vence hoje' : f <= 60 ? `Renovar em ${f} dias` : fData(c.fim);
  return `<span class="selo ${cls}" title="${c.estimado ? 'Data estimada pela admissão e mês do reajuste' : ''}">${t}${c.estimado ? ' *' : ''}</span>`;
}

// ---------- abas do financeiro ----------
const subnav = (atual, ym) => `<nav class="abas" style="margin-top:-4px">${[['financeiro', 'Pagamentos do mês'], ['relatorio', 'Relatório'], ['contratos', 'Contratos e renovações']].map(([k, t]) =>
  `<a href="#/${k}${k === 'contratos' ? '' : '/' + ym}" class="${atual === k ? 'on' : ''}">${t}</a>`).join('')}</nav>`;
const ymDe = p => (p && /^\d{4}-\d{2}$/.test(p)) ? p : hojeISO().slice(0, 7);
const noMes = ref => S.hosp.filter(h => !(h.admissao && h.admissao.slice(0, 7) > ref.slice(0, 7)) && !(h.status === 'saiu' && (!h.saida_data || h.saida_data.slice(0, 7) < ref.slice(0, 7))));

// ---------- LEMBRETE POR WHATSAPP ----------
const PIX_PJ = 'CNPJ 45.875.136/0001-83 (Galibert Aquino Instituição para Idosos)';
const PIX_PF = '(11) 96886-7102 (Rebeca Franca de Aquino)';
const WA_ICO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.4-3c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>';
const amanhaISO = () => { const d = new Date(); d.setDate(d.getDate() + 1); return isoD(d); };
function foneWA(t) {
  if (!t) return null; const intl = String(t).trim().startsWith('+'); let d = String(t).replace(/\D/g, '');
  if (!d) return null; if (!intl && !d.startsWith('55')) d = '55' + d; return d.length >= 12 ? d : null;
}
function quando(s) {
  if (s.st === 'atrasado' || s.st === 'parcial' && s.venc && hojeISO() > s.venc) return 'atrasado';
  if (s.venc === hojeISO()) return 'hoje';
  if (s.venc === amanhaISO()) return 'amanha';
  return 'avencer';
}
function msgLembrete(h, s, ref) {
  const c = contratoDe(h.id) || {};
  const trat = h.sexo === 'Masculino' ? 'do Sr. ' : h.sexo === 'Feminino' ? 'da Sra. ' : 'de ';
  const hosp = trat + nomeBonito(h.nome).split(' ')[0], mes = MESES[+ref.slice(5, 7) - 1];
  const valor = fMoeda(s.falta || s.prev), venc = fData(s.venc);
  const pag = c.forma_pagamento === 'Boleto' ? 'O pagamento pode ser feito pelo boleto enviado.' : `Pix: ${c.conta === 'PF' ? PIX_PF : PIX_PJ}.`;
  const oi = 'Olá, familiares! Tudo bem? Aqui é a Paula.';
  const q = quando(s);
  if (q === 'atrasado') return `${oi}\n\nAinda não identificamos o pagamento da mensalidade de ${mes} ${hosp}, no valor de ${valor}, com vencimento em ${venc}.\n\n${pag}\n\nSe o pagamento já foi feito, por favor nos enviem o comprovante para darmos baixa. Qualquer dúvida, estou à disposição. Obrigada!`;
  return `${oi}\n\nPassando para lembrar que a mensalidade de ${mes} ${hosp}, no valor de ${valor}, vence ${q === 'hoje' ? `hoje (${venc})` : q === 'amanha' ? `amanhã (${venc})` : `em ${venc}`}.\n\n${pag}\n\nDepois do pagamento, por favor nos enviem o comprovante. Obrigada!`;
}
function botaoWA(h, s, ref) {
  if (!['aberto', 'atrasado', 'parcial'].includes(s.st)) return '';
  const q = quando(s), tit = { atrasado: 'Cobrar pagamento atrasado', hoje: 'Lembrar: vence hoje', amanha: 'Lembrar: vence amanhã', avencer: 'Mandar lembrete' }[q];
  const g = (contratoDe(h.id)?.dados || {}).wa_grupo;
  if (g) return `<a class="wa-btn ${q}" href="${esc(g.replace('https://chat.whatsapp.com/', 'https://web.whatsapp.com/accept?code='))}" target="whatsapp_ts" rel="noopener" title="${tit}: copia a mensagem e abre o grupo da família" data-wa="${h.id}" data-grupo="1">${WA_ICO}</a>`;
  const r = respPrincipal(h.id), f = foneWA(r?.telefone);
  if (f) return `<a class="wa-btn ${q}" href="https://wa.me/${f}?text=${encodeURIComponent(msgLembrete(h, s, ref))}" target="_blank" rel="noopener" title="${tit}: abre a conversa com ${esc(r.nome || '')} (sem grupo cadastrado)" data-wa="${h.id}" data-ind="1">${WA_ICO}</a>`;
  return `<button type="button" class="wa-btn ${q}" title="${tit}: copia a mensagem (sem grupo nem telefone cadastrado)" data-wa="${h.id}">${WA_ICO}</button>`;
}
function copiaLembrete(h, ref) {
  const t = msgLembrete(h, situacao(h, ref), ref);
  // cópia síncrona (antes de abrir a aba do WhatsApp, enquanto esta página ainda está em foco)
  let ok = false;
  try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.focus(); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e) {}
  if (!ok && navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {});
  return t;
}
function avisoCopia(h, abriu) { aviso(abriu ? 'Mensagem copiada! O grupo da família vai abrir no WhatsApp (pode levar alguns segundos): clique na caixa de mensagem, cole (Ctrl+V) e envie.' : `Mensagem copiada! Abra o grupo da família de ${nomeBonito(h.nome).split(' ')[0]} no WhatsApp e cole (Ctrl+V).`);
}

// ---------- MENSALIDADES ----------
let fin13 = '', finBusca = '', finSit = '';
function vFinanceiro(mesParam) {
  const ym = ymDe(mesParam), ref = ym + '-01';
  let L = noMes(ref).map(h => [h, situacao(h, ref)]).filter(([, s]) => s.st !== 'antes');
  const ordemSt = { atrasado: 0, parcial: 1, aberto: 2, pagoAtraso: 3, pago: 4, var: 5 };
  L.sort((a, b) => ordemSt[a[1].st] - ordemSt[b[1].st] || (a[1].venc || '').localeCompare(b[1].venc || ''));
  const L0 = L.filter(([h]) => (!fin13 || forma13(h.id, ref) === fin13) && (!finBusca || h.nome.toLowerCase().includes(finBusca.toLowerCase())));
  const emAb = s => ['aberto', 'atrasado', 'parcial'].includes(s.st), nSit = k => L0.filter(([, s]) => emAb(s) && quando(s) === k).length;
  const vis = finSit ? L0.filter(([, s]) => emAb(s) && quando(s) === finSit) : L0;
  const prev = vis.reduce((s, [, x]) => s + (x.prev || 0), 0), pago = vis.reduce((s, [, x]) => s + x.pago, 0), atr = vis.filter(([, x]) => x.st === 'atrasado');
  const falta = Math.max(0, prev - vis.filter(([, x]) => x.prev != null).reduce((s, [, x]) => s + Math.min(x.pago, x.prev), 0));
  const soma = (G, k) => G.reduce((s, [, x]) => s + (x[k] || 0), 0);
  tela(`<div class="cabeca"><div><h1>Mensalidades</h1><p>Mês de referência: <b>${fMes(ref)}</b></p></div>
    <div class="acoes"><a class="btn" href="#/financeiro/${addMes(ref, -1).slice(0, 7)}">← ${MESES[+addMes(ref, -1).slice(5, 7) - 1]}</a><a class="btn" href="#/financeiro/${addMes(ref, 1).slice(0, 7)}">${MESES[+addMes(ref, 1).slice(5, 7) - 1]} →</a></div></div>
  ${subnav('financeiro', ym)}
  <div class="grade g4" style="margin-bottom:14px">
    <div class="kpi"><b>${fMoeda(prev)}</b><span>previsto · parcelas ${fMoeda(soma(vis, 'parc'))} · 13ª ${fMoeda(soma(vis, 'd13'))}</span></div>
    <div class="kpi"><b style="color:var(--ok)">${fMoeda(pago)}</b><span>recebido</span></div>
    <div class="kpi"><b style="color:var(--av)">${fMoeda(falta)}</b><span>falta receber</span></div>
    <div class="kpi ${atr.length ? 'alerta' : ''}"><b>${atr.length}</b><span>em atraso · ${fMoeda(atr.reduce((s, [, x]) => s + x.falta, 0))}</span></div></div>
  <div class="filtros"><input type="search" id="f-busca" placeholder="Procurar hóspede" value="${esc(finBusca)}" aria-label="Procurar">
    <div class="chips">${[['', 'Todos'], ['diluida', '13ª diluída'], ['dezembro', '13ª em dezembro']].map(([v, t]) => `<button class="chip ${fin13 === v ? 'on' : ''}" data-f13="${v}">${t}</button>`).join('')}</div>
    <div class="chips" title="Lembretes por WhatsApp">${[['', 'Todas as situações'], ['amanha', '📲 Vencem amanhã'], ['hoje', 'Vencem hoje'], ['atrasado', 'Atrasados']].map(([v, t]) => `<button class="chip ${finSit === v ? 'on' : ''}" data-sit="${v}">${t}${v ? ` (${nSit(v)})` : ''}</button>`).join('')}</div></div>
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Situação</th><th>Hóspede</th><th>Venc.</th><th class="num">Parcela</th><th class="num">13ª</th><th class="num">Total do mês</th><th class="num">Pago</th><th>Data</th><th>Forma</th><th class="num">Encargos</th></tr></thead><tbody>
  ${vis.map(([h, s]) => { const e = s.st === 'atrasado' && s.venc ? encargos(s.falta, s.venc, hojeISO()) : null, l = s.L[s.L.length - 1], f = forma13(h.id, ref);
    return `<tr class="click" data-h="${h.id}" ${l ? `data-l="${l.id}"` : ''}><td><span class="selo s-${s.cls}">${s.txt}</span></td><td><span class="hosp-wa"><b>${esc(nomeBonito(h.nome))}</b>${botaoWA(h, s, ref)}</span><small class="d">${esc(respPrincipal(h.id)?.nome || '')} ${esc(respPrincipal(h.id)?.telefone || '')}</small></td>
      <td>${fData(s.venc)}</td><td class="num">${fMoeda(s.parc)}</td><td class="num">${s.d13 ? fMoeda(s.d13) + `<small class="d">${f === 'diluida' ? 'diluída' : esc(s.tipo13)}</small>` : `<span class="d">${f === 'dezembro' ? 'em dez.' : '—'}</span>`}</td>
      <td class="num"><b>${fMoeda(s.prev)}</b></td><td class="num">${s.pago ? fMoeda(s.pago) : '—'}</td><td>${fData(s.ult)}</td><td>${esc(l ? [l.forma, l.numero_documento].filter(Boolean).join(' · ') : (contratoDe(h.id)?.forma_pagamento || ''))}</td>
      <td class="num">${s.juros ? '+ ' + fMoeda(s.juros) : e ? `<span style="color:var(--atr)" title="Multa 2% + juros 1% ao mês até hoje">${fMoeda(e.total)} a cobrar</span>` : '—'}</td></tr>`; }).join('') || '<tr><td colspan="10" class="vazio">Ninguém.</td></tr>'}
  </tbody></table></div>
  <p class="dica">Vencimento em fim de semana passa para a segunda-feira (cláusula 7.II). Encargos por atraso: multa de 2% + juros de 1% ao mês, proporcional aos dias (cláusula 7.III). Feriados não são considerados automaticamente. Clique na linha para registrar ou corrigir o pagamento. O botão verde do WhatsApp copia a mensagem de lembrete já pronta e abre o grupo da família no WhatsApp Web: é só colar (Ctrl+V) e enviar. Sem grupo cadastrado, abre a conversa com o responsável principal.</p></div>`);
  $('#f-busca').oninput = e => { finBusca = e.target.value; const p = e.target.selectionStart; rota(); const i = $('#f-busca'); i.focus(); i.setSelectionRange(p, p); };
  $$('[data-f13]').forEach(b => b.onclick = () => { fin13 = b.dataset.f13; rota(); });
  $$('[data-sit]').forEach(b => b.onclick = () => { finSit = b.dataset.sit; rota(); });
  $$('[data-wa]').forEach(b => b.onclick = e => { e.stopPropagation(); if (b.dataset.ind) return; const h = H(b.dataset.wa); copiaLembrete(h, ref); avisoCopia(h, !!b.dataset.grupo); });
  $$('tr[data-h]').forEach(tr => tr.onclick = () => {
    const h = H(tr.dataset.h), l = tr.dataset.l ? S.lanc.find(x => x.id === tr.dataset.l) : null, s = situacao(h, ref);
    if (l && s.falta < 1) editaLanc(h, l); else { editaLanc(h, null); const r = $('#f_ref'); if (r) r.value = ym; const v = $('#f_valor'); if (v && s.falta) v.value = r2h(s.falta); }
  });
}

// ---------- RELATÓRIO DE PAGAMENTOS ----------
function donut(itens) {
  const tot = itens.reduce((s, x) => s + x[1], 0) || 1; let a = -Math.PI / 2; const R = 70, r = 44, cx = 90, cy = 90;
  const arcos = itens.filter(x => x[1]).map(([t, n, cor]) => { const ang = n / tot * Math.PI * 2, a2 = a + ang, big = ang > Math.PI ? 1 : 0;
    const p = (rr, an) => [cx + rr * Math.cos(an), cy + rr * Math.sin(an)];
    const [x1, y1] = p(R, a), [x2, y2] = p(R, a2 - 0.0001), [x3, y3] = p(r, a2 - 0.0001), [x4, y4] = p(r, a);
    const d = `M${x1} ${y1}A${R} ${R} 0 ${big} 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 ${big} 0 ${x4} ${y4}Z`; a = a2; return `<path d="${d}" fill="${cor}"><title>${t}: ${n}</title></path>`; }).join('');
  return `<div class="donut"><svg viewBox="0 0 180 180" width="170" height="170" role="img" aria-label="Situação dos pagamentos">${arcos}<text x="90" y="88" text-anchor="middle" font-size="26" font-weight="700" fill="#22251c">${tot}</text><text x="90" y="108" text-anchor="middle" font-size="11" fill="#666b5c">hóspedes</text></svg>
    <ul>${itens.map(([t, n, cor, ic]) => `<li><i style="background:${cor}"></i>${ic} ${t} <b>${n}</b></li>`).join('')}</ul></div>`;
}
function barras(serie) {
  const mx = Math.max(1, ...serie.map(s => Math.max(s.prev, s.pago))), W = 46, G = 18, H = 150;
  return `<svg viewBox="0 0 ${serie.length * (W + G)} ${H + 34}" width="100%" height="190" role="img" aria-label="Previsto e recebido por mês">${serie.map((s, i) => { const x = i * (W + G), hp = s.prev / mx * H, hr = s.pago / mx * H;
    return `<rect x="${x}" y="${H - hp}" width="${W / 2 - 2}" height="${hp}" fill="#cfd3c2"><title>Previsto ${fMoeda(s.prev)}</title></rect><rect x="${x + W / 2}" y="${H - hr}" width="${W / 2 - 2}" height="${hr}" fill="#5f6f34"><title>Recebido ${fMoeda(s.pago)}</title></rect>
      <text x="${x + W / 2}" y="${H + 16}" text-anchor="middle" font-size="12" fill="#666b5c">${fMesCurto(s.m)}</text>`; }).join('')}</svg>`;
}
function vRelatorio(mesParam) {
  const ym = ymDe(mesParam), ref = ym + '-01';
  const S2 = noMes(ref).map(h => [h, situacao(h, ref)]).filter(([, s]) => s.st !== 'var' && s.st !== 'antes');
  const prev = S2.reduce((s, [, x]) => s + (x.prev || 0), 0), pago = S2.reduce((s, [, x]) => s + x.pago, 0), jur = S2.reduce((s, [, x]) => s + x.juros, 0);
  const c = { pago: 0, pagoAtraso: 0, parcial: 0, atrasado: 0, aberto: 0 }; S2.forEach(([, x]) => c[x.st]++);
  const pct = S2.length ? Math.round(100 * c.pago / S2.length) : 0;
  const serie = []; for (let i = 5; i >= 0; i--) { const m = addMes(ref, -i); const T = noMes(m).map(h => situacao(h, m)).filter(s => s.st !== 'var' && s.st !== 'antes'); serie.push({ m, prev: T.reduce((s, x) => s + (x.prev || 0), 0), pago: T.reduce((s, x) => s + x.pago, 0) }); }
  const pend = S2.filter(([, x]) => ['atrasado', 'parcial', 'aberto'].includes(x.st));
  tela(`<div class="cabeca nao-imprime"><div><h1>Mensalidades</h1><p>Mês de referência: <b>${fMes(ref)}</b></p></div>
    <div class="acoes"><a class="btn" href="#/relatorio/${addMes(ref, -1).slice(0, 7)}">← ${MESES[+addMes(ref, -1).slice(5, 7) - 1]}</a><a class="btn" href="#/relatorio/${addMes(ref, 1).slice(0, 7)}">${MESES[+addMes(ref, 1).slice(5, 7) - 1]} →</a><button class="btn" id="r-csv">⬇ Planilha do mês (Excel)</button><button class="btn principal" onclick="print()">🖨 Imprimir / salvar PDF</button></div></div>
  <div class="nao-imprime">${subnav('relatorio', ym)}</div>
  <div class="rel-cab"><div><b>Relatório de pagamentos · ${fMes(ref)}</b><small>Terça da Serra · São José dos Campos</small></div><small>Gerado em ${fData(hojeISO())}</small></div>
  <div class="grade g4" style="margin-bottom:14px"><div class="kpi"><b>${fMoeda(prev)}</b><span>previsto</span></div><div class="kpi"><b style="color:var(--ok)">${fMoeda(pago)}</b><span>recebido</span></div>
    <div class="kpi ${c.atrasado ? 'alerta' : ''}"><b>${fMoeda(Math.max(0, prev - pago))}</b><span>ainda não recebido · ${c.atrasado} em atraso · ${c.aberto} a vencer</span></div>
    <div class="kpi"><b>${pct}%</b><span>pagaram em dia (${c.pago} de ${S2.length}) · juros/multas ${fMoeda(jur)}</span></div></div>
  <div class="grade g2" style="margin-bottom:14px"><div class="cartao"><h3>Situação dos ${S2.length} hóspedes</h3>${donut([['Pago em dia', c.pago, '#2e7d32', '✔'], ['Pago com atraso', c.pagoAtraso, '#d39b1c', '◷'], ['Parcial', c.parcial, '#7c5cbf', '◐'], ['Em atraso', c.atrasado, '#b3261e', '✖'], ['A vencer', c.aberto, '#9aa0a6', '…']])}</div>
    <div class="cartao"><h3>Previsto × recebido · últimos 6 meses</h3>${barras(serie)}<div class="legenda"><span><i style="background:#cfd3c2"></i>Previsto</span><span><i style="background:#5f6f34"></i>Recebido</span></div></div></div>
  ${pend.length ? `<div class="cartao" style="margin-bottom:14px"><h3 style="color:var(--atr)">Pendências (${pend.length})</h3><table class="tab"><tbody>${pend.map(([h, s]) => `<tr><td><span class="selo s-${s.cls}">${s.txt}</span></td><td><b>${esc(nomeBonito(h.nome))}</b></td><td>${esc(respPrincipal(h.id)?.nome || '')} · ${esc(respPrincipal(h.id)?.telefone || '')}</td><td class="num">falta ${fMoeda(s.falta)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="cartao"><table class="tab"><thead><tr><th>Hóspede</th><th>13ª</th><th>Venc.</th><th>Pago em</th><th>Atraso</th><th class="num">Parcela</th><th class="num">13ª</th><th class="num">Previsto</th><th class="num">Pago</th><th class="num">Juros/multa</th><th>Situação</th></tr></thead><tbody>
  ${S2.slice().sort((a, b) => (a[1].venc || '').localeCompare(b[1].venc || '')).map(([h, s]) => `<tr><td>${esc(nomeBonito(h.nome))}</td><td><small>${forma13(h.id, ref) === 'diluida' ? 'diluída' : forma13(h.id, ref) === 'dezembro' ? 'dezembro' : '—'}</small></td><td>${fData(s.venc)}</td><td>${fData(s.ult)}</td><td>${s.atraso ? s.atraso + ' d' : '—'}</td><td class="num">${fMoeda(s.parc)}</td><td class="num">${s.d13 ? fMoeda(s.d13) : '—'}</td><td class="num">${fMoeda(s.prev)}</td><td class="num">${s.pago ? fMoeda(s.pago) : '—'}</td><td class="num">${s.juros ? fMoeda(s.juros) : '—'}</td><td><span class="selo s-${s.cls}">${s.txt}</span></td></tr>`).join('')}
  <tr><td colspan="5"><b>Total</b></td><td class="num"><b>${fMoeda(S2.reduce((a, [, x]) => a + (x.parc || 0), 0))}</b></td><td class="num"><b>${fMoeda(S2.reduce((a, [, x]) => a + (x.d13 || 0), 0))}</b></td><td class="num"><b>${fMoeda(prev)}</b></td><td class="num"><b>${fMoeda(pago)}</b></td><td class="num"><b>${fMoeda(jur)}</b></td><td></td></tr></tbody></table></div>`);
  $('#r-csv').onclick = () => {
    const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"', n = v => (+v || 0).toFixed(2).replace('.', ',');
    let t = ['Hóspede', 'Responsável', 'Telefone', '13ª', 'Vencimento', 'Pago em', 'Dias de atraso', 'Parcela', '13ª valor', 'Previsto', 'Pago', 'Juros/multa', 'Situação'].map(q).join(';') + '\n';
    for (const [h, s] of S2) t += [q(nomeBonito(h.nome)), q(respPrincipal(h.id)?.nome), q(respPrincipal(h.id)?.telefone), q(forma13(h.id, ref) || ''), q(fData(s.venc)), q(fData(s.ult)), s.atraso || 0, n(s.parc), n(s.d13), n(s.prev), n(s.pago), n(s.juros), q(s.txt)].join(';') + '\n';
    baixaArquivo(new Blob(['﻿' + t], { type: 'text/csv;charset=utf-8' }), `Pagamentos hóspedes ${fMes(ref)}.csv`);
  };
}
function baixaArquivo(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

// ---------- CONTRATOS E RENOVAÇÕES ----------
function vContratos() {
  const L = ativos().filter(h => h.tipo !== 'Day Care').map(h => [h, contratoVig(h)]).sort((a, b) => (a[1] ? a[1].falta : 9e9) - (b[1] ? b[1].falta : 9e9));
  const ym = hojeISO().slice(0, 7);
  tela(`<div class="cabeca"><div><h1>Mensalidades</h1><p>Contratos em ordem do que vence primeiro</p></div></div>
  ${subnav('contratos', ym)}
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Renovação</th><th>Hóspede</th><th>Contrato vigente</th><th>Reajuste</th><th>13ª</th><th class="num">Mensalidade atual</th><th></th></tr></thead><tbody>
  ${L.map(([h, c]) => { const ct = contratoDe(h.id) || {}; return `<tr><td>${ctrTag(c)}</td><td><a href="#/hospede/${h.id}/contrato"><b>${esc(nomeBonito(h.nome))}</b></a>${h.tipo === 'Temporária' ? ' <span class="selo s-cinza">Temporária</span>' : ''}<small class="d">entrada ${fData(h.admissao)}</small></td>
    <td>${c ? fData(c.ini) + ' a ' + fData(c.fim) + (c.estimado ? ' *' : '') : '—'}</td><td>${ct.mes_reajuste ? MESES[ct.mes_reajuste - 1] : '—'} · ${esc(ct.indice_reajuste || 'índice não definido')}</td>
    <td><small>${F13_TXT[forma13(h.id)] || '—'}</small></td><td class="num">${fMoeda(mensalidade(h.id)?.valor)}</td>
    <td style="white-space:nowrap"><button class="btn peq" data-renov="${h.id}">🔄 Renovar</button> <a class="btn peq" href="#/contrato/${h.id}">📄 Contrato</a></td></tr>`; }).join('')}
  </tbody></table></div><p class="dica">* Estimado pela data de entrada e pelo mês do reajuste. Para renovar, clique em <b>🔄 Renovar</b>: informe a data, o índice e a porcentagem do reajuste e a forma da 13ª. O sistema calcula o novo valor, abre o contrato já preenchido para imprimir e, ao confirmar, atualiza o cadastro e as mensalidades.</p></div>`);
  $$('[data-renov]').forEach(b => b.onclick = () => dlgRenov(H(b.dataset.renov)));
}
const n2 = v => (Math.round(v * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numBR = x => { const n = parseFloat(String(x ?? '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')); return isNaN(n) ? null : n; };
function dlgRenov(h) {
  const c = contratoVig(h), ct = contratoDe(h.id) || {}, t0 = c ? c.fim : hojeISO(), refI = t0.slice(0, 7) + '-01';
  const vAt = mensalidade(h.id, refI)?.valor ?? mensalidade(h.id)?.valor ?? 0, dilAt = dilui(h.id, refI), baseAt = dilAt ? vAt * 12 / 13 : vAt;
  const temp = h.tipo === 'Temporária', mais30 = iso => { const d = dD(iso); d.setDate(d.getDate() + 31); return isoD(d); };
  abreDialogo(`<h2>Renovar contrato · ${esc(nomeBonito(h.nome))}</h2>
    <div class="alerta-box" style="background:var(--ol3);border-color:var(--line)">Contrato atual: <b>${c ? fData(c.ini) + ' a ' + fData(c.fim) : 'sem data'}</b>${c?.estimado ? ' (estimado)' : ''} · mensalidade <b>${fMoeda(vAt)}</b> · ${dilAt ? '13ª diluída nas mensalidades' : '13ª paga em dezembro'} · índice ${esc(ct.indice_reajuste || '—')}</div>
    <div class="form">${campo('Início do novo contrato', 'ini', t0, { tipo: 'date', cls: 'c3', obrig: true })}${campo('Índice do reajuste', 'ind', ct.indice_reajuste || 'IPCA', { cls: 'c3', opcoes: ['IPCA', 'IGPM', 'Outro', 'Sem reajuste'] })}
      ${campo('Porcentagem do reajuste (%)', 'pct', '', { cls: 'c3', extra: 'inputmode="decimal" placeholder="ex.: 4,68"' })}${campo('Nova mensalidade de hospedagem (R$)', 'base', n2(baseAt), { cls: 'c3', extra: 'inputmode="decimal"' })}
      ${temp ? `${campo('Fim do novo período', 'fim', mais30(t0), { tipo: 'date', cls: 'c3', obrig: true })}<div class="c3"><label>13ª</label><p class="dica" style="margin:6px 0 0">Hospedagem temporária: não tem 13ª.</p></div>` : `<div class="c6"><label>Forma de pagamento da 13ª</label>
        <label class="opc"><input type="radio" name="forma" value="13" ${dilAt ? '' : 'checked'}> <span><b>13 parcelas</b><small>12 mensalidades + a 13ª paga de uma vez em dezembro</small></span></label>
        <label class="opc" style="margin-top:6px"><input type="radio" name="forma" value="12" ${dilAt ? 'checked' : ''}> <span><b>12 parcelas</b><small>13ª diluída: cada mês tem a parcela + a parte da 13ª (valor ajustado)</small></span></label></div>`}</div>
    <div id="r-res" class="alerta-box" style="margin-top:12px;background:#f3f6ea;border-color:var(--line)"></div>
    <p class="dica">1) Confira os valores · 2) <b>Abrir contrato</b> para imprimir (já vai preenchido) · 3) Depois de assinado, <b>Confirmar renovação</b> para atualizar o cadastro.</p>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn" id="r-ctr">📄 Abrir contrato para imprimir</button><button class="btn principal" type="submit">✔ Confirmar renovação</button></div>`, async f => {
    const r = calc(); if (!r.ini || !r.b) { aviso('Preencha a data e o valor.', true); return false; }
    if (temp && !(r.fim > r.ini)) { aviso('Informe o fim do novo período (depois do início).', true); return false; }
    if (!confirm(`Confirmar a renovação de ${nomeBonito(h.nome)}?\n\nNovo contrato a partir de ${fData(r.ini)}${temp ? ' até ' + fData(r.fim) + ' (hospedagem temporária)' : ''}\nMensalidade: ${fMoeda(r.tot)}${temp ? ' (sem 13ª)' : r.f === '12' ? ' (13ª diluída)' : ' + 13ª em dezembro'}`)) return false;
    await renova(h, { ini: r.ini, ind: f.ind, pct: numBR(f.pct), de: vAt, tot: r.tot, dil: r.f === '12', ...(temp ? { temp: true, fim: r.fim } : {}) });
    aviso('Contrato renovado.'); rota();
  });
  const fm = $('#dlg-form'), forma = () => temp ? 'T' : fm.querySelector('input[name=forma]:checked').value;
  const calc = () => { const b = numBR($('#f_base', fm).value) || 0, f = forma(), tot = f === '12' ? b * 13 / 12 : b, ini = $('#f_ini', fm).value, fim = temp ? $('#f_fim', fm).value : '';
    $('#r-res', fm).innerHTML = temp ? `Período de <b>${ini ? fData(ini) : '—'}</b> a <b>${fim ? fData(fim) : '—'}</b>: <b>${fMoeda(b)}</b> por mês, sem 13ª${vAt ? ` · antes ${fMoeda(vAt)}` : ''}` : `Novo valor a partir de <b>${ini ? fMes(ini.slice(0, 7) + '-01') : '—'}</b>: ${f === '12' ? `<b>${fMoeda(tot)}</b> por mês (hospedagem ${fMoeda(tot * 12 / 13)} + 13ª ${fMoeda(tot / 13)})` : `<b>${fMoeda(b)}</b> por mês + 13ª de ${fMoeda(b)} em dezembro`}${vAt ? ` · antes ${fMoeda(vAt)} (${((tot / vAt - 1) * 100).toFixed(2).replace('.', ',')}%)` : ''}`;
    return { b, f, tot: r2h(tot), ini, fim }; };
  $('#f_pct', fm).oninput = () => { const pc = numBR($('#f_pct', fm).value); if (pc != null) $('#f_base', fm).value = n2(baseAt * (1 + pc / 100)); calc(); };
  $('#f_base', fm).oninput = calc; $$('input[name=forma]', fm).forEach(x => x.onchange = calc);
  $('#f_ini', fm).onchange = () => { if (temp) $('#f_fim', fm).value = mais30($('#f_ini', fm).value); calc(); }; if (temp) $('#f_fim', fm).onchange = calc;
  $('#f_ind', fm).onchange = () => { if ($('#f_ind', fm).value === 'Sem reajuste') { $('#f_pct', fm).value = '0'; $('#f_pct', fm).oninput(); } }; calc();
  $('#r-ctr', fm).onclick = e => { e.preventDefault(); const r = calc(); if (!r.ini || !r.b) { aviso('Preencha a data e o valor.', true); return; }
    const ind = $('#f_ind', fm).value, ini = dD(r.ini);
    const dias = temp ? Math.round((dD(r.fim) - ini) / 864e5) : 0, dc2 = iso => fData(iso).slice(0, 6) + iso.slice(2, 4);
    const ctx = { renov: { ini: r.ini, ind, pct: numBR($('#f_pct', fm).value), de: vAt, tot: r.tot, dil: r.f === '12', ...(temp ? { temp: true, fim: r.fim } : {}) },
      vals: { v_valor: n2(r.f === '12' ? r.tot * 12 / 13 : r.b), v_venc: String(ct.dia_vencimento || ''), v_ind: ind === 'IPCA' || ind === 'IGPM' ? ind : 'Em branco', v_13: r.f === '13' ? 'Sim' : 'Não', v_ajust: r.f === '12' ? n2(r.tot) : '',
        d_dia: String(ini.getDate()).padStart(2, '0'), d_mes: MESES_UP[ini.getMonth()], d_ano: String(ini.getFullYear()),
        ...(temp ? { v_obs: `Hospedagem temporária por ${dias >= 28 && dias <= 31 ? 30 : dias} dias.\nPeríodo: ${dc2(r.ini)} a ${dc2(r.fim)}.` } : {}) } };
    try { sessionStorage.setItem('ctr_ctx:' + h.id, JSON.stringify(ctx)); } catch (_) {}
    $('#dlg').close(); location.hash = `#/contrato/${h.id}`; };
}
async function renova(h, r) {
  const desde = r.ini.slice(0, 7) + '-01', ct = contratoDe(h.id);
  const ex = S.vals.find(v => v.hospede_id === h.id && v.desde === desde);
  const dv = { valor: r.tot, diluida: r.temp ? null : r.dil, motivo: `Renovação ${r.ind || ''}${r.pct != null ? ' ' + String(r.pct).replace('.', ',') + '%' : ''}`.trim() };
  if (ex) await grava('vals', 'update', dv, { id: ex.id }); else await grava('vals', 'insert', { hospede_id: h.id, desde, ...dv });
  await grava('reaj', 'insert', { hospede_id: h.id, registrado_em: hojeISO(), inicio: r.ini, indice: r.ind, percentual: r.pct, valor_de: r.de, valor_para: r.tot, forma: r.temp ? 'Temporária (sem 13ª) até ' + fData(r.fim) : r.dil ? '12 parcelas (13ª diluída)' : '13 parcelas' });
  const dc = { inicio: r.ini, mes_reajuste: +r.ini.slice(5, 7), forma_13: r.temp ? 'nao' : r.dil ? 'diluida' : 'dezembro', ...(r.ind && r.ind !== 'Sem reajuste' ? { indice_reajuste: r.ind } : {}) };
  if (r.temp) { dc.mes_reajuste = ct?.mes_reajuste ?? null; dc.dados = { ...(ct?.dados || {}), fim: r.fim, prazo: 'Hospedagem temporária' }; } // temporária: novo período com data de fim, sem 13ª
  else if (ct?.dados?.fim) { const { fim, prazo, ...resto } = ct.dados; dc.dados = resto; } // renovação volta ao prazo normal (1 ano)
  if (ct?.id) await grava('ctr', 'update', dc, { id: ct.id }); else await grava('ctr', 'insert', { hospede_id: h.id, ativo: true, ...dc });
}

// ---------- CONTRATO EM PDF ----------
const MODELO = 'modelos/contrato.pdf';
const Tc = (id, l, s = 6, o = {}) => ({ id, l, s, ...o });
const RESPc = p => [Tc(p + 'nome', 'Nome completo', 6, { up: 1, req: 1 }), Tc(p + 'end', 'Endereço (rua/avenida)', 4, { up: 1 }), Tc(p + 'num', 'Nº', 2, { up: 1 }), Tc(p + 'bairro', 'Bairro', 3, { up: 1 }), Tc(p + 'cep', 'CEP', 3, { m: 'cep' }),
  Tc(p + 'mun', 'Município', 4, { up: 1, d: 'SÃO JOSÉ DOS CAMPOS' }), Tc(p + 'uf', 'UF', 2, { up: 1, d: 'SP' }), Tc(p + 'rg', 'RG', 3, { up: 1 }), Tc(p + 'cpf', 'CPF', 3, { m: 'cpf' }),
  Tc(p + 'civil', 'Estado civil', 3, { up: 1, list: 'lCivil' }), Tc(p + 'prof', 'Profissão', 3, { up: 1 }), Tc(p + 'tel', 'Telefone(s)', 3, { m: 'tel' }), Tc(p + 'email', 'E-mail', 3)];
function secoesCtr() {
  const hj = new Date();
  return [
    { t: '1. Contratada (dados da unidade)', fixo: 1, f: [Tc('c_nome', 'Contratada', 6, { up: 1, d: 'GALIBERT AQUINO INSTITUIÇÃO PARA IDOSOS LTDA' }), Tc('c_cnpj', 'CNPJ', 6, { d: '45.875.136/0001-83' }),
      Tc('c_end', 'Endereço', 6, { up: 1, d: 'AVENIDA BARÃO DO RIO BRANCO, 264 - JARDIM ESPLANADA - SÃO JOSÉ DOS CAMPOS/SP - CEP 12242-800' }), Tc('c_resp', 'Responsável legal', 3, { up: 1, d: 'REBECA FRANÇA DE AQUINO' }), Tc('c_por', 'Preenchido e assinado por', 3, { up: 1, d: 'PAULA GAMEZ' })] },
    { t: '2. Familiar / Responsável solidário', f: [...RESPc('r_'), Tc('r_mais', 'O contrato tem mais de um familiar/responsável?', 6, { seg: ['Não', 'Sim'], d: 'Não' }), Tc('r_qtd', 'Quantos responsáveis a mais? (vão no Anexo I)', 6, { seg: ['1', '2', '3'] })] },
    ...[1, 2, 3].map(n => ({ t: `Responsável adicional ${n}`, ax: n, f: RESPc(`a${n}_`) })),
    { t: '3. Contratante (hóspede)', f: [Tc('h_nome', 'Nome completo', 6, { up: 1, req: 1 }), Tc('h_nasc', 'Data de nascimento', 2, { m: 'data' }), Tc('h_par', 'Parentesco com o responsável', 4, { up: 1, list: 'lPar' }),
      Tc('h_rg', 'RG', 3, { up: 1 }), Tc('h_cpf', 'CPF', 3, { m: 'cpf' }), Tc('h_grau', 'Grau de dependência na admissão', 6, { seg: ['Grau I', 'Grau II', 'Grau III'] }), Tc('h_obs', 'Observações sobre o estado de saúde', 6, { area: 1 })] },
    { t: '4. Da hospedagem', f: [Tc('o_local', 'Local', 6, { up: 1, d: 'AVENIDA BARÃO DO RIO BRANCO, 264 - JARDIM ESPLANADA - SÃO JOSÉ DOS CAMPOS/SP' }), Tc('o_acom', 'Acomodação', 4, { seg: ['Quarto individual', 'Quarto coletivo'] }), Tc('o_ref', 'Refeições (quantidade)', 2), Tc('o_cond', 'Condições específicas e ajustadas', 6, { area: 1 })] },
    { t: '5. Das condições da contratação', f: [Tc('v_valor', 'Valor mensal (R$)', 2, { m: 'din' }), Tc('v_venc', 'Dia do vencimento', 2, { m: 'dia' }), Tc('v_ind', 'Índice do reajuste', 2, { seg: ['IPCA', 'IGPM', 'Em branco'], d: 'Em branco' }),
      Tc('v_13', 'Pagamento em 13 parcelas?', 3, { seg: ['Sim', 'Não'] }), Tc('v_ajust', 'Se não, valor ajustado (R$)', 3, { m: 'din' }), Tc('v_obs', 'Observações', 6, { area: 1 })] },
    { t: 'Local e data da assinatura', f: [Tc('d_cid', 'Cidade', 2, { up: 1, d: 'SÃO JOSÉ DOS CAMPOS' }), Tc('d_dia', 'Dia', 1, { m: 'dia', d: String(hj.getDate()).padStart(2, '0') }), Tc('d_mes', 'Mês', 2, { up: 1, list: 'lMes', d: MESES_UP[hj.getMonth()] }), Tc('d_ano', 'Ano', 1, { d: String(hj.getFullYear()) })] },
    { t: 'Testemunhas (página 4) – opcional', opc: 1, f: [Tc('t1_nome', 'Testemunha 1 – nome', 3, { up: 1 }), Tc('t1_cpf', 'Testemunha 1 – CPF', 3, { m: 'cpf' }), Tc('t2_nome', 'Testemunha 2 – nome', 3, { up: 1 }), Tc('t2_cpf', 'Testemunha 2 – CPF', 3, { m: 'cpf' })] }];
}
const dg = v => String(v || '').replace(/\D/g, '');
const MASC = {
  cpf: v => { v = dg(v).slice(0, 11); return v.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); },
  cep: v => { v = dg(v).slice(0, 8); return v.length > 5 ? v.slice(0, 5) + '-' + v.slice(5) : v; },
  tel: v => { v = dg(v).slice(0, 11); if (v.length < 3) return v; const d = v.slice(0, 2), r = v.slice(2); return '(' + d + ') ' + (r.length > 8 ? r.slice(0, 5) + '-' + r.slice(5) : r.length > 4 ? r.slice(0, 4) + '-' + r.slice(4) : r); },
  data: v => { v = dg(v).slice(0, 8); return v.length > 4 ? v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4) : v.length > 2 ? v.slice(0, 2) + '/' + v.slice(2) : v; },
  din: v => { v = dg(v).replace(/^0+/, ''); if (!v) return ''; v = v.padStart(3, '0'); const c = v.slice(-2); let i = v.slice(0, -2); i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return i + ',' + c; },
  dia: v => dg(v).slice(0, 2)
};
function dadosIniciais(h, ctx) {
  const ct = contratoDe(h.id) || {}, rp = respsDe(h.id), r = rp[0]?.r, d = { ...(ct.dados || {}) };
  const set = (k, v) => { if (v != null && v !== '' && (d[k] == null || d[k] === '')) d[k] = String(v); };
  set('h_nome', h.nome?.toUpperCase()); set('h_nasc', h.nascimento ? fData(h.nascimento) : ''); set('h_cpf', h.cpf); set('h_rg', h.rg); set('h_par', rp[0]?.parentesco?.toUpperCase());
  set('h_grau', { 'Independente': 'Grau I', 'Parcialmente dependente': 'Grau II', 'Totalmente dependente': 'Grau III' }[h.grau_dependencia]);
  if (r) { set('r_nome', r.nome?.toUpperCase()); set('r_tel', r.telefone); set('r_cpf', r.cpf); set('r_rg', r.rg); set('r_email', r.email); set('r_end', r.endereco?.toUpperCase()); set('r_num', r.numero); set('r_bairro', r.bairro?.toUpperCase()); set('r_mun', r.municipio?.toUpperCase()); set('r_uf', r.uf?.toUpperCase()); set('r_cep', r.cep); set('r_prof', r.profissao?.toUpperCase()); set('r_civil', r.estado_civil?.toUpperCase()); }
  const ad = rp.filter(x => x.papel === 'adicional').slice(0, 3);
  ad.forEach((x, i) => { const p = `a${i + 1}_`; set(p + 'nome', x.r.nome?.toUpperCase()); set(p + 'tel', x.r.telefone); set(p + 'cpf', x.r.cpf); set(p + 'rg', x.r.rg); set(p + 'email', x.r.email); set(p + 'end', x.r.endereco?.toUpperCase()); set(p + 'num', x.r.numero); set(p + 'bairro', x.r.bairro?.toUpperCase()); set(p + 'mun', x.r.municipio?.toUpperCase()); set(p + 'uf', x.r.uf?.toUpperCase()); set(p + 'cep', x.r.cep); });
  if (ad.length) { set('r_mais', 'Sim'); set('r_qtd', String(ad.length)); }
  // valores atuais do contrato
  const c = contratoVig(h), ini = ctx?.renov?.ini || c?.ini || hojeISO(), ref = ini.slice(0, 7) + '-01';
  const v = mensalidade(h.id, ref)?.valor ?? mensalidade(h.id)?.valor, dil = dilui(h.id, ref), dt = dD(ini);
  Object.assign(d, { v_valor: v ? n2(dil ? v * 12 / 13 : v) : '', v_venc: String(ct.dia_vencimento || ''), v_ind: ct.indice_reajuste === 'IPCA' || ct.indice_reajuste === 'IGPM' ? ct.indice_reajuste : 'Em branco',
    v_13: dil ? 'Não' : 'Sim', v_ajust: dil && v ? n2(v) : '', d_dia: String(dt.getDate()).padStart(2, '0'), d_mes: MESES_UP[dt.getMonth()], d_ano: String(dt.getFullYear()) }, ctx?.vals || {});
  return d;
}
let pdfLibPronta = null;
function carregaPdfLib() {
  if (window.PDFLib) return Promise.resolve();
  return pdfLibPronta || (pdfLibPronta = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.onload = ok; s.onerror = () => { pdfLibPronta = null; erro(new Error('não carregou o gerador de PDF')); }; document.head.appendChild(s); }));
}
async function baixaModelo() { const { data, error } = await sb.storage.from('privado').download(MODELO); if (error || !data) return null; return new Uint8Array(await data.arrayBuffer()); }

function vContrato(hid) {
  const h = H(hid); if (!h) { tela('<div class="cartao">Hóspede não encontrado.</div>'); return; }
  let ctx = null; try { ctx = JSON.parse(sessionStorage.getItem('ctr_ctx:' + h.id) || 'null'); } catch (_) {}
  const d = dadosIniciais(h, ctx), SEC = secoesCtr();
  const campoC = f => {
    const v = d[f.id] ?? f.d ?? '';
    if (f.seg) return `<div class="c${f.s} campo-ctr"><label>${f.l}</label><div class="seg">${f.seg.map((o, i) => `<label><input type="radio" name="${f.id}" value="${o}" ${String(v) === o ? 'checked' : ''}><span>${o}</span></label>`).join('')}</div></div>`;
    const a = `id="c_${f.id}" name="${f.id}" data-k="${f.id}" ${f.m ? `data-m="${f.m}"` : ''} ${f.up ? 'class="up"' : ''} ${f.list ? `list="${f.list}"` : ''}`;
    return `<div class="c${f.s} campo-ctr"><label for="c_${f.id}">${f.l}${f.req ? ' *' : ''}</label>${f.area ? `<textarea ${a} rows="2">${esc(v)}</textarea>` : `<input type="text" ${a} value="${esc(v)}">`}</div>`;
  };
  tela(`<p style="margin:0 0 10px"><a href="#/hospede/${h.id}/contrato">← ${esc(nomeBonito(h.nome))}</a></p>
  <div class="cabeca"><div><h1>Contrato de hospedagem</h1><p>${ctx?.renov ? `<b>Renovação</b> a partir de ${fData(ctx.renov.ini)} · ` : ''}Confira os dados e gere o PDF. Os dados ficam guardados no cadastro.</p></div>
    <div class="acoes"><button class="btn" id="k-ver">👁 Pré-visualizar</button><button class="btn" id="k-baixar">⬇ Baixar PDF</button><button class="btn" id="k-ficha">📎 Guardar PDF na ficha</button><button class="btn principal" id="k-salvar">💾 Salvar no cadastro${ctx?.renov ? ' e renovar' : ''}</button></div></div>
  <div id="k-modelo"></div><p class="erro" id="k-msg" role="status" style="margin:0 0 10px"></p>
  <form id="k-form" autocomplete="off">${SEC.map(s => `<section class="cartao ${s.ax ? 'ax' : ''}" ${s.ax ? `data-ax="${s.ax}"` : ''} style="margin-bottom:14px"><h3>${s.t}</h3>${s.fixo || s.opc ? `<details><summary>${s.fixo ? 'Ver / alterar dados fixos' : 'Preencher testemunhas'}</summary>` : ''}<div class="form">${s.f.map(campoC).join('')}</div>${s.fixo || s.opc ? '</details>' : ''}</section>`).join('')}
    <datalist id="lCivil">${['SOLTEIRO', 'SOLTEIRA', 'CASADO', 'CASADA', 'DIVORCIADO', 'DIVORCIADA', 'VIÚVO', 'VIÚVA', 'UNIÃO ESTÁVEL'].map(x => `<option value="${x}">`).join('')}</datalist>
    <datalist id="lPar">${['FILHO', 'FILHA', 'IRMÃO', 'IRMÃ', 'CÔNJUGE', 'SOBRINHO', 'SOBRINHA', 'NETO', 'NETA', 'GENRO', 'NORA', 'PAI', 'MÃE'].map(x => `<option value="${x}">`).join('')}</datalist>
    <datalist id="lMes">${MESES_UP.map(x => `<option value="${x}">`).join('')}</datalist></form>
  <div id="k-prev" class="hide cartao" style="margin-top:14px"><div class="cabeca" style="margin-bottom:8px"><h3 style="margin:0">Pré-visualização</h3><button class="btn peq" id="k-fecha">Fechar</button></div><iframe id="k-ifr" title="Contrato" style="width:100%;height:80vh;border:1px solid var(--line);border-radius:8px"></iframe></div>`);
  const F = $('#k-form'), msg = (t, e) => { const m = $('#k-msg'); m.textContent = t; m.style.color = e ? 'var(--atr)' : 'var(--ok)'; };
  const val = id => { const r = F.querySelector(`input[name="${id}"]:checked`); if (r) return r.value; const e = F.querySelector(`[name="${id}"]`); return e && e.type !== 'radio' ? e.value.trim() : ''; };
  const upv = id => { const e = F.querySelector(`[name="${id}"]`); const v = val(id); return e && e.classList.contains('up') ? v.toUpperCase() : v; };
  const anexos = () => { const mais = val('r_mais') === 'Sim'; F.querySelector('[name=r_qtd]').closest('.campo-ctr').style.display = mais ? '' : 'none'; const q = mais ? +(val('r_qtd') || 0) : 0; $$('section[data-ax]', F).forEach(s => s.style.display = +s.dataset.ax <= q ? '' : 'none'); };
  F.addEventListener('input', e => { const t = e.target; if (t.dataset.m && MASC[t.dataset.m]) t.value = MASC[t.dataset.m](t.value); anexos(); });
  F.addEventListener('change', anexos); anexos();
  const dados = () => { const o = {}; SEC.flatMap(s => s.f).forEach(f => o[f.id] = f.up ? upv(f.id) : val(f.id)); return o; };
  const nomeArq = () => 'CTR ' + (upv('h_nome') || 'SEM NOME').replace(/[\\/:*?"<>|]/g, '') + (ctx?.renov ? ' - renovação ' + ctx.renov.ini : '') + '.pdf';
  let modelo = null;
  const pegaModelo = async () => { if (modelo) return modelo; modelo = await baixaModelo(); if (!modelo) mostraEnvioModelo(); return modelo; };
  const mostraEnvioModelo = () => { $('#k-modelo').innerHTML = `<div class="alerta-box"><b>Falta o modelo do contrato.</b> Só precisa enviar uma vez: escolha o arquivo <b>modelo-contrato.pdf</b> (pasta Claude → Sistema online). Ele fica guardado na área protegida do sistema.<br><input type="file" accept="application/pdf" id="k-up" style="margin-top:8px;max-width:420px"></div>`;
    $('#k-up').onchange = async e => { const f = e.target.files[0]; if (!f) return; const { error } = await sb.storage.from('privado').upload(MODELO, f, { upsert: true, contentType: 'application/pdf' }); if (error) { msg('Não consegui enviar o modelo: ' + error.message, true); return; } modelo = new Uint8Array(await f.arrayBuffer()); $('#k-modelo').innerHTML = ''; msg('Modelo do contrato guardado. Agora é só gerar.'); }; };
  const gera = async () => {
    if (!val('h_nome') || !val('r_nome')) { msg('Preencha pelo menos o nome do responsável e do hóspede.', true); return null; }
    msg('Montando o contrato…');
    try { await carregaPdfLib(); const m = await pegaModelo(); if (!m) { msg('Envie o modelo do contrato (acima) e tente de novo.', true); return null; }
      const { bytes, avisos } = await montaPDF(m, dados()); msg('Contrato pronto.' + (avisos.length ? ' Atenção: ' + avisos.join('; ') + '.' : ''), avisos.length > 0); return bytes;
    } catch (e) { console.error(e); msg('Não consegui gerar o PDF: ' + e.message, true); return null; } };
  $('#k-ver').onclick = async () => { const b = await gera(); if (!b) return; $('#k-ifr').src = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); $('#k-prev').classList.remove('hide'); $('#k-prev').scrollIntoView({ behavior: 'smooth' }); };
  $('#k-fecha').onclick = () => $('#k-prev').classList.add('hide');
  $('#k-baixar').onclick = async () => { const b = await gera(); if (b) baixaArquivo(new Blob([b], { type: 'application/pdf' }), nomeArq()); };
  $('#k-ficha').onclick = async () => { const b = await gera(); if (!b) return; try { await guardaDoc(h.id, 'hospede', 'Contrato', nomeArq(), new Blob([b], { type: 'application/pdf' })); msg('PDF guardado na ficha (aba Documentos).'); } catch (e) { msg('Não consegui guardar: ' + e.message, true); } };
  $('#k-salvar').onclick = async () => { try { const r = await salvaContrato(h, dados(), ctx); try { sessionStorage.removeItem('ctr_ctx:' + h.id); } catch (_) {} aviso('Dados do contrato salvos no cadastro' + (r ? ' · ' + r : '') + '.'); } catch (e) { erroBanco(e); } };
  pegaModelo();
}
// mesmos campos e regras do "Preencher Contrato" local
const limpaTxt = s => (s || '').replace(/[\r\u2028\u2029]/g, '').replace(/[^\n\x20-\x7E -ÿ–—‘’“”•€]/g, '');
function quebra(txt, font, size, larg) { const linhas = []; let li = 0; for (const p of limpaTxt(txt).split('\n')) { let at = ''; for (const w of p.split(/\s+/).filter(Boolean)) { const t = at ? at + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > (larg[Math.min(li, larg.length - 1)] - 6) && at) { linhas.push(at); li++; at = w; } else at = t; } linhas.push(at); li++; } return linhas; }
async function montaPDF(modelo, D) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const doc = await PDFDocument.load(modelo), form = doc.getForm(), font = await doc.embedFont(StandardFonts.Helvetica);
  const txt = (n, v) => { try { form.getTextField(n).setText(limpaTxt(v) || ''); } catch (e) { console.warn(n, e); } };
  const ck = (n, on) => { try { const c = form.getCheckBox(n); on ? c.check() : c.uncheck(); } catch (e) { console.warn(n, e); } };
  const dd = (n, v) => { try { form.getDropdown(n).select(v); } catch (e) { console.warn(n, e); } };
  const multi = (nomes, v, size = 9) => { const fs = nomes.map(n => form.getTextField(n)); const larg = fs.map(f => f.acroField.getWidgets()[0].getRectangle().width);
    let ls = quebra(v, font, size, larg); if (ls.length > nomes.length) ls = ls.slice(0, nomes.length - 1).concat(ls.slice(nomes.length - 1).join(' ')); fs.forEach((f, i) => { f.setText(ls[i] || ''); f.setFontSize(size); }); return ls.length <= nomes.length; };
  txt('1CONTRATADA', D.c_nome); txt('CNPJ', D.c_cnpj); txt('Endereço', D.c_end); txt('Responsável legal', D.c_resp); txt('Preenchido e assinado por', D.c_por);
  const R0 = ['2 FAMILIAR RESPONSÁVEL SOLIDÁRIO', 'Endereço_2', 'n', 'Bairro', 'CEP', 'Município', 'UF', 'RG', 'CPF', 'Estado civil', 'Profissão', 'Telefones', 'Email'];
  const K = ['nome', 'end', 'num', 'bairro', 'cep', 'mun', 'uf', 'rg', 'cpf', 'civil', 'prof', 'tel', 'email'];
  K.forEach((k, i) => txt(R0[i], D['r_' + k]));
  const mais = D.r_mais === 'Sim', q = mais ? +(D.r_qtd || 0) : 0; dd('Dropdown3', mais ? 'Sim' : 'Não'); txt('Se sim quantos', mais && q ? String(q) : '--');
  const AX = [['Nome_3', 'Endereço_3', 'n_2', 'Bairro_2', 'CEP_2', 'Município_2', 'UF_2', 'RG_3', 'CPF_4', 'Estado civil_2', 'Profissão_2', 'Telefones_2', 'Email_2'],
    ['Nome_4', 'Endereço_4', 'n_3', 'Bairro_3', 'CEP_3', 'Município_3', 'UF_3', 'RG_4', 'CPF_5', 'Estado civil_3', 'Profissão_3', 'Telefones_3', null],
    ['Nome_5', 'Endereço_5', 'n_4', 'Bairro_4', 'CEP_4', 'Município_4', 'UF_4', 'RG_5', 'CPF_6', 'Estado civil_4', 'Profissão_4', 'Telefones_4', null]];
  let avisoEmail = false;
  AX.forEach((row, n) => { const use = n < q; K.forEach((k, i) => { const v = use ? (D[`a${n + 1}_${k}`] || '') : ''; if (row[i]) txt(row[i], v); else if (v) { form.getTextField(row[11]).setText(limpaTxt((use ? D[`a${n + 1}_tel`] || '' : '') + '   E-mail: ' + v)); avisoEmail = true; } }); });
  txt('3 CONTRATANTE', D.h_nome); txt('Data de nascimento', D.h_nasc); txt('Parentesco com o responsável solidário', D.h_par); txt('RG_2', D.h_rg); txt('CPF_2', D.h_cpf);
  ck('Grau de dependência na admissão', D.h_grau === 'Grau I'); ck('grau I', D.h_grau === 'Grau II'); ck('grau II', D.h_grau === 'Grau III');
  const ok1 = multi(['Observações sobre o estado de saúde do hóspede 1', 'Observações sobre o estado de saúde do hóspede 2'], D.h_obs);
  txt('Local', D.o_local); ck('Acomodação', D.o_acom === 'Quarto individual'); ck('quarto individual', D.o_acom === 'Quarto coletivo'); txt('Quantidade', D.o_ref);
  const ok2 = multi(['Condições específicas e ajustadas sobre a contratação 1', 'Condições específicas e ajustadas sobre a contratação 2', 'Condições específicas e ajustadas sobre a contratação 3'], D.o_cond);
  txt('Valor do contrato R', D.v_valor); txt('Vencimento', D.v_venc); dd('Dropdown1', D.v_ind === 'IPCA' || D.v_ind === 'IGPM' ? D.v_ind : '-');
  ck('Pagamento em 13 parcelas', D.v_13 === 'Sim'); ck('sim_2', D.v_13 === 'Não'); txt('não Se sim qual o valor ajustado da mensalidade R', D.v_ajust);
  const ok3 = multi(['Observações 1', 'Observações 2', 'Observações 3', 'Observações 4'], D.v_obs);
  const DT = [D.d_cid, D.d_dia, D.d_mes, D.d_ano];
  ['undefined', 'undefined_2', 'de', 'de_2'].forEach((n, i) => txt(n, DT[i])); ['undefined_3', 'de_3', 'de_4', 'undefined_4'].forEach((n, i) => txt(n, DT[i]));
  txt('undefined_5', D.t1_nome); txt('CPF_3', D.t1_cpf); txt('undefined_6', D.t2_nome); txt('Página 4 de 5  Rev18', D.t2_cpf);
  fechaPDF(doc, form, font);
  const bytes = await doc.save(), avisos = [];
  if (!(ok1 && ok2 && ok3)) avisos.push('algum texto longo foi apertado na última linha – confira as observações');
  if (avisoEmail) avisos.push('o anexo não tem campo de e-mail para os responsáveis 2 e 3; o e-mail foi junto do telefone');
  return { bytes, avisos };
}
// PDF fechado (não editável): escreve os valores na página e remove os campos
function fechaPDF(doc, form, font) {
  const { rgb, PDFTextField, PDFDropdown, PDFCheckBox, PDFName } = PDFLib, pages = doc.getPages();
  const paginaDo = w => { const ref = w.P(); let pg = ref && pages.find(p => p.ref === ref); if (!pg) { const wr = doc.context.getObjectRef(w.dict); pg = pages.find(p => { const a = p.node.Annots(); return a && a.asArray().some(x => x === wr); }); } return pg; };
  const cabe = (t, l) => { let sz = 10; while (sz > 5 && font.widthOfTextAtSize(t, sz) > l - 3) sz -= 0.25; return sz; };
  for (const f of form.getFields()) for (const w of f.acroField.getWidgets()) {
    const pg = paginaDo(w); if (!pg) continue; const r = w.getRectangle();
    if (f instanceof PDFCheckBox) { if (f.isChecked()) { pg.drawRectangle({ x: r.x - 0.5, y: r.y, width: r.width + 1, height: r.height, color: rgb(1, 1, 1) }); const cx = r.x + r.width / 2, cy = r.y + 3.6, d = 2.8;
      pg.drawRectangle({ x: cx - d, y: cy - d, width: 2 * d, height: 2 * d, borderColor: rgb(0, 0, 0), borderWidth: 0.6 }); pg.drawLine({ start: { x: cx - d + 1, y: cy - d + 1 }, end: { x: cx + d - 1, y: cy + d - 1 }, thickness: 0.9, color: rgb(0, 0, 0) }); pg.drawLine({ start: { x: cx - d + 1, y: cy + d - 1 }, end: { x: cx + d - 1, y: cy - d + 1 }, thickness: 0.9, color: rgb(0, 0, 0) }); } }
    else if (f instanceof PDFDropdown) { const v = (f.getSelected()[0] || '').trim(); pg.drawRectangle({ x: r.x, y: r.y, width: r.width, height: r.height, color: rgb(1, 1, 1) }); if (v && v !== '-') { const t = limpaTxt(v); pg.drawText(t, { x: r.x + 2, y: r.height < 15 ? r.y + 0.8 : r.y + 3.5, size: cabe(t, r.width), font, color: rgb(0, 0, 0) }); } }
    else if (f instanceof PDFTextField) { const t = limpaTxt((f.getText() || '').trim()); if (t) pg.drawText(t, { x: r.x + 2, y: r.y + 3, size: cabe(t, r.width), font, color: rgb(0, 0, 0) }); }
  }
  const W = PDFName.of('Widget'), ST = PDFName.of('Subtype'), AN = PDFName.of('Annots');
  for (const p of pages) { const a = p.node.Annots(); if (!a) continue; const fica = a.asArray().filter(x => { const d = doc.context.lookup(x); return !(d && d.get(ST) === W); }); if (fica.length) p.node.set(AN, doc.context.obj(fica)); else p.node.delete(AN); }
  doc.catalog.delete(PDFName.of('AcroForm'));
}
// valores do contrato (vencimento, mensalidade, 13ª, índice) passam para o cadastro e para as mensalidades
async function salvaContrato(h, d, ctx) {
  const ct = contratoDe(h.id), feito = [];
  const guarda = {}; Object.entries(d).forEach(([k, v]) => { if (/^d_/.test(k) || /^v_(valor|venc|ind|13|ajust)$/.test(k)) return; guarda[k] = v; });
  const dc = { dados: { ...(ct?.dados || {}), ...guarda } };
  const ve = parseInt(d.v_venc, 10); if (ve >= 1 && ve <= 31 && ve !== ct?.dia_vencimento) { dc.dia_vencimento = ve; feito.push('vencimento dia ' + ve); }
  if (d.v_ind === 'IPCA' || d.v_ind === 'IGPM') dc.indice_reajuste = d.v_ind;
  const ini = ctx?.renov?.ini || contratoVig(h)?.ini || h.admissao || hojeISO(), desde = ini.slice(0, 7) + '-01';
  const temDil = d.v_13 === 'Sim' || d.v_13 === 'Não', dil = temDil ? d.v_13 === 'Não' : dilui(h.id, desde);
  const base = numBR(d.v_valor), aj = numBR(d.v_ajust), tot = dil ? (aj || (base ? base * 13 / 12 : null)) : base;
  if (h.tipo === 'Temporária') dc.forma_13 = 'nao'; else if (temDil) dc.forma_13 = dil ? 'diluida' : 'dezembro';
  if (ct?.id) await grava('ctr', 'update', dc, { id: ct.id }); else await grava('ctr', 'insert', { hospede_id: h.id, ativo: true, ...dc });
  if (ctx?.renov) { await renova(h, { ...ctx.renov, tot: tot ? r2h(tot) : ctx.renov.tot, dil }); feito.push('contrato renovado a partir de ' + fData(ctx.renov.ini)); }
  else if (tot && tot > 0) {
    const v = r2h(tot), atual = mensalidade(h.id, desde)?.valor;
    if (atual == null || Math.abs(atual - v) >= 0.01 || (temDil && dil !== dilui(h.id, desde))) {
      const ex = S.vals.find(x => x.hospede_id === h.id && x.desde === desde);
      if (ex) await grava('vals', 'update', { valor: v, diluida: dil }, { id: ex.id }); else await grava('vals', 'insert', { hospede_id: h.id, desde, valor: v, diluida: dil, motivo: 'Contrato' });
      feito.push('mensalidade ' + fMoeda(v) + ' a partir de ' + fMes(desde));
    }
  }
  const dh = {}; const nasc = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d.h_nasc || ''); if (nasc) dh.nascimento = `${nasc[3]}-${nasc[2]}-${nasc[1]}`;
  if (d.h_cpf) dh.cpf = d.h_cpf; if (d.h_rg) dh.rg = d.h_rg; if (Object.keys(dh).length) await grava('hosp', 'update', dh, { id: h.id });
  return feito.join(' · ');
}

// ---------- DOCUMENTOS ----------
const CATS = ['Contrato', 'Contrato assinado', 'Autorização de imagem', 'Documento pessoal', 'Laudo / exame', 'Receita', 'Ficha', 'Folha de ponto', 'Outro'];
async function guardaDoc(donoId, tipo, categoria, nome, blob) {
  const limpo = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]/g, '_');
  const path = `${tipo}/${donoId}/${Date.now()}-${limpo}`;
  const { error } = await sb.storage.from('privado').upload(path, blob, { upsert: false, contentType: blob.type || 'application/octet-stream' }); if (error) throw error;
  return (await grava('docs', 'insert', { dono_tipo: tipo, dono_id: donoId, categoria, nome, arquivo_path: path }))[0];
}
async function abreDoc(d) {
  const { data, error } = await sb.storage.from('privado').createSignedUrl(d.arquivo_path, 120); if (error) { erroBanco(error); return; }
  window.open(data.signedUrl, '_blank');
}
function listaDocs(donoId, tipo) {
  const L = S.docs.filter(d => d.dono_id === donoId).sort((a, b) => (b.criado_em || '').localeCompare(a.criado_em || ''));
  return `<div class="cartao"><div class="cabeca" style="margin-bottom:8px"><h3 style="margin:0">Documentos</h3>
    <div class="acoes"><select id="doc-cat" aria-label="Tipo de documento" style="width:auto">${CATS.map(c => `<option>${c}</option>`).join('')}</select><label class="btn principal" style="margin:0">+ Enviar arquivo<input type="file" id="doc-up" hidden multiple></label></div></div>
    <ul class="lista">${L.map(d => `<li>📄 <a href="#" data-doc="${d.id}">${esc(d.nome)}</a><span class="selo s-cinza">${esc(d.categoria || '')}</span><span class="dir">${d.criado_em ? new Date(d.criado_em).toLocaleDateString('pt-BR') : ''} <button class="btn peq perigo" data-docx="${d.id}" aria-label="Apagar ${esc(d.nome)}">Apagar</button></span></li>`).join('') || '<li class="vazio">Nenhum documento guardado ainda.</li>'}</ul>
    <p class="dica">Os arquivos ficam na área protegida do sistema: só quem tem login consegue abrir.</p></div>`;
}
function ligaDocs(donoId, tipo) {
  $('#doc-up').onchange = async e => { const fs = [...e.target.files]; if (!fs.length) return; aviso('Enviando…');
    try { for (const f of fs) await guardaDoc(donoId, tipo, $('#doc-cat').value, f.name, f); aviso(fs.length > 1 ? `${fs.length} arquivos guardados.` : 'Arquivo guardado.'); rota(); } catch (er) { erroBanco(er); } };
  $$('[data-doc]').forEach(a => a.onclick = e => { e.preventDefault(); abreDoc(S.docs.find(d => d.id === a.dataset.doc)); });
  $$('[data-docx]').forEach(b => b.onclick = async () => { const d = S.docs.find(x => x.id === b.dataset.docx); if (!confirm(`Apagar "${d.nome}"? Não dá para desfazer.`)) return;
    try { await sb.storage.from('privado').remove([d.arquivo_path]); await grava('docs', 'delete', null, { id: d.id }); aviso('Documento apagado.'); rota(); } catch (er) { erroBanco(er); } });
}
function abaDocumentos(h) { area(listaDocs(h.id, 'hospede')); ligaDocs(h.id, 'hospede'); }
