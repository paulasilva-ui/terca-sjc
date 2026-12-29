'use strict';
/* Relatórios da equipe: apontamentos para o RH, pagamento para a doutora, planilha e recibos. Mesmo conteúdo do Painel dos Colaboradores local. */

const RCSS = `@page{size:A4 portrait;margin:14mm 12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:11px/1.4 "Segoe UI",Arial,sans-serif;color:#22251c;margin:0}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #5f6f34;padding-bottom:8px;margin-bottom:12px}h1{margin:0;color:#5f6f34;font-size:20px}.sub{color:#666b5c;font-size:11px}.org{text-align:right;color:#5f6f34;font-weight:700;font-size:13px}.org span{display:block;font-weight:400;color:#666b5c;font-size:10px}
h2{font-size:12.5px;color:#5f6f34;text-transform:uppercase;letter-spacing:.04em;margin:16px 0 6px}table{width:100%;border-collapse:collapse}th{background:#eef0e4;color:#5f6f34;font-size:9.5px;text-transform:uppercase;text-align:left;padding:5px 6px}
td{padding:5px 6px;border-bottom:1px solid #e2e3d8;vertical-align:top}td.n,th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}td.c,th.c{text-align:center;font-variant-numeric:tabular-nums}tr.t td{background:#eef0e4;font-weight:700}tr.z td{color:#9a9c8c}
.k{display:flex;gap:10px;margin:4px 0 6px}.k div{flex:1;border:1px solid #d9dacf;border-radius:8px;padding:7px 10px}.k small{display:block;color:#666b5c;font-size:9.5px}.k b{font-size:16px}
.al{background:#fbefd2;color:#6b4500;border-radius:6px;padding:6px 9px;margin:6px 0}.obs{font-size:9.5px;color:#666b5c}.ass{margin-top:38px;display:flex;gap:60px}.ass div{flex:1;border-top:1px solid #22251c;padding-top:4px;text-align:center;font-size:10px}
.ft{margin-top:14px;font-size:9px;color:#8b8d7e}@media screen{body{padding:20px;max-width:1000px;margin:auto}}`;
const RECCSS = `@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:11.5px/1.45 "Segoe UI",Arial,sans-serif;color:#22251c;margin:0}
.rec{border:1px solid #bfc2b2;border-radius:8px;padding:14px 18px;page-break-inside:avoid}.rh{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #5f6f34;padding-bottom:6px;margin-bottom:8px}
.rh b{font-size:18px;color:#5f6f34;letter-spacing:.08em}.rh span{display:block;font-size:10px;color:#666b5c}.rv{font-size:18px;font-weight:700;border:2px solid #5f6f34;border-radius:6px;padding:3px 10px}
table{width:100%;border-collapse:collapse;margin:6px 0}th{background:#eef0e4;color:#5f6f34;font-size:9.5px;text-transform:uppercase;text-align:left;padding:4px 6px}td{padding:4px 6px;border-bottom:1px solid #e2e3d8}.n{text-align:right;white-space:nowrap}tr.t td{font-weight:700;background:#eef0e4}
.lc{text-align:right;margin:10px 0 26px}.as{display:flex;justify-content:center}.as div{width:60%;border-top:1px solid #22251c;text-align:center;padding-top:4px;font-size:10.5px}
.cut{text-align:center;color:#9a9c8c;margin:14px 0;font-size:10px;letter-spacing:2px}.pb{page-break-after:always}@media screen{body{padding:20px;max-width:800px;margin:auto}}`;
const EMPRESA = 'Galibert Aquino Instituição para Idosos LTDA';
const nfmt = v => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const curtoN = n => { const p = nomeBonito(n).split(' ').filter(x => !['de', 'da', 'do', 'dos', 'das'].includes(x.toLowerCase())); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : nomeBonito(n); };
const ymTit = ym => { const x = ymNomeE(ym); return x[0].toUpperCase() + x.slice(1); };
const dmy = (ym, d) => `${String(d).padStart(2, '0')}/${ym.slice(5)}/${ym.slice(0, 4)}`;
const cabR = (tit, sub) => `<div class="top"><div><h1>${tit}</h1><div class="sub">${sub}</div></div><div class="org">Terça da Serra<span>São José dos Campos</span><span>${EMPRESA}</span></div></div>`;
const NOMES_AP = { P: 'Plantão', E: 'Plantão extra', FJ: 'Falta justificada / atestado', FI: 'Falta injustificada', AB: 'Abandono de plantão', AT: 'Atraso / saída antecipada', FE: 'Férias', AF: 'Afastamento', X: 'Folga' };

function docRH(ymT) {
  const E = EQ(), n = Regras.diasMes(ymT);
  const L = E.listaCLT(ymT).filter(c => c.ativo || S.escala.some(r => r.colaborador_id === c.id && r.data.startsWith(ymT)));
  let tE = 0, tH = 0, tF = 0; const det = [], oc = [];
  let h = cabR('Apontamentos do mês – ' + ymNomeE(ymT), `Horas extras, faltas e ocorrências · período de 01/${ymT.slice(5)}/${ymT.slice(0, 4)} a ${n}/${ymT.slice(5)}/${ymT.slice(0, 4)} · emitido em ${fData(hojeISO())}`);
  h += `<table><tr><th>Funcionário</th><th>Função</th><th class="c">Plantões extras</th><th class="c">Horas extras</th><th class="c">Faltas injustificadas</th><th class="c">Abandono / atraso</th><th class="c">Férias / afastamento</th></tr>`;
  for (const c of L) {
    const s = E.stats(c, ymT), ds = k => s.dF.filter(x => x[1] === k).map(x => x[0]), fi = ds('FI'), ab = ds('AB'), at = ds('AT');
    tE += s.E; tH += s.hE; tF += s.dF.length;
    for (const d of s.dE) {
      const x = E.info(c, ymT, d), f = E.feriado(ymT, d), lg = x.lug && C(x.lug), au = E.codigo(c, ymT, d) !== 'E';
      det.push([d, c.nome, au ? (E.horasTrab(E.turnoDia(c, ymT, d)) ?? E.R.hPl) : E.hLiq(x.h),
        au ? `🎌 Feriado (${f.nome}) · trabalhou no plantão da escala (${E.turnoDia(c, ymT, d)})` : [x.mot || '', lg && !(x.mot || '').toLowerCase().includes(nome1(lg).toLowerCase()) ? 'no lugar de ' + nome1(lg) : '', f && f.tipo !== 'PF' ? `🎌 feriado (${f.nome})` : ''].filter(Boolean).join(' · ')]);
    }
    for (const [d, hx, m, lug] of s.xE) { const lg = lug && C(lug), f = E.feriado(ymT, d); det.push([d, c.nome, hx, [m || 'Plantão / dia extra', lg && !(m || '').toLowerCase().includes(nome1(lg).toLowerCase()) ? 'no lugar de ' + nome1(lg) : '', f && f.tipo !== 'PF' ? `🎌 feriado (${f.nome})` : ''].filter(Boolean).join(' · ')]); }
    for (const [d, hx, m] of s.dX) det.push([d, c.nome, hx, 'Ajuste de horas extras' + (m ? ' · ' + m : '')]);
    for (const [d, k] of s.dF) { const x = E.info(c, ymT, d); oc.push([d, c.nome, NOMES_AP[k], (k === 'AT' || k === 'AB') ? (x.h != null ? fH(x.h) : 'a informar') : '—', [x.mot || '', x.nd ? 'não descontar' : '', x.dec ? 'aguardando decisão da doutora' : ''].filter(Boolean).join(' · ')]); }
    const dm = d => String(d).padStart(2, '0') + '/' + ymT.slice(5);
    const dl = a => a.length ? a.length + (a.length > 1 ? ' faltas (dias ' : ' falta (dia ') + a.map(dm).join(', ') + ')' : '—';
    const aa = (k, d) => { const x = E.info(c, ymT, d); return `dia ${dm(d)}: ${k === 'AB' ? 'saiu antes do fim do plantão' : 'atraso ou saída antecipada'}${x.h == null ? ' · ⚠ horas a informar' : x.nd ? ' · com atestado, não desconta' : ' · ' + fH(x.h) + 'h a descontar'}`; };
    if (!s.E && !s.hX && !fi.length && !ab.length && !at.length && !s.FE && !s.AF) continue;
    h += `<tr><td><b>${esc(nomeBonito(c.nome))}</b></td><td>${esc(c.funcao || '')}</td><td class="c">${s.E || '—'}</td><td class="c">${s.hE ? fH(s.hE) : '—'}</td><td class="c">${dl(fi)}</td>
      <td class="c">${ab.length || at.length ? [...ab.map(d => aa('AB', d)), ...at.map(d => aa('AT', d))].join('<br>') : '—'}</td>
      <td class="c">${[s.FE ? 'férias: ' + s.FE + ' dia' + (s.FE > 1 ? 's' : '') + ' no mês' : '', s.AF ? 'afastamento: ' + s.AF + ' dia' + (s.AF > 1 ? 's' : '') + ' no mês' : ''].filter(Boolean).join('<br>') || '—'}</td></tr>`;
  }
  h += `<tr class="t"><td colspan="2">Total</td><td class="c">${tE}</td><td class="c">${fH(tH)}</td><td colspan="3" class="c">${tF} ocorrência(s) — detalhes abaixo</td></tr></table>`;
  if (det.length) { det.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])); h += `<h2>Detalhe das horas extras</h2><table><tr><th>Data</th><th>Funcionário</th><th class="n">Horas</th><th>Motivo</th></tr>${det.map(([d, nm, hr, m]) => `<tr><td>${dmy(ymT, d)}</td><td>${esc(nomeBonito(nm))}</td><td class="n">${fH(hr)}</td><td>${esc(m) || '—'}</td></tr>`).join('')}</table>`; }
  if (oc.length) { oc.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])); h += `<h2>Detalhe das faltas, atrasos e abandonos</h2><table><tr><th>Data</th><th>Funcionário</th><th>Ocorrência</th><th class="n">Horas</th><th>Observação</th></tr>${oc.map(([d, nm, t, hr, m]) => `<tr><td>${dmy(ymT, d)}</td><td>${esc(nomeBonito(nm))}</td><td>${t}</td><td class="n">${hr}</td><td>${esc(m) || '—'}</td></tr>`).join('')}</table>`; }
  if (!tE && !tH && !tF) h += `<div class="al">Nenhuma hora extra ou falta lançada em ${ymNomeE(ymT)}.</div>`;
  h += `<div class="ass"><div>Gestora da unidade</div><div>Recebido por (RH / contabilidade)</div></div><div class="ft">Gerado pelo sistema da Terça da Serra a partir da escala e dos apontamentos do mês (plantões extras lançados em Apontamentos). Plantão extra padrão = ${fH(E.R.hPl)}h, contadas ${fH(E.hLiq(E.R.hPl))}h (desconta ${fH(E.R.intervalo ?? 1)}h de almoço).</div>`;
  return ['Apontamentos RH - ' + ymTit(ymT), h];
}
function docDra(ymT) {
  const E = EQ(), ymP = Regras.addM(ymT, 1), L = E.listaCLT(ymT), A = E.listaAv(ymT), T = E.totMes(ymT), sem = L.filter(c => !E.linha(c, ymT).sal);
  let h = cabR('Pagamento dos colaboradores – ' + ymNomeE(ymP), `Referente a ${ymNomeE(ymT)} · emitido em ${fData(hojeISO())}`);
  h += `<div class="k"><div><small>Colaboradores CLT</small><b>${fMoeda(T.clt)}</b></div><div><small>Equipe multi, avulsos e PJ</small><b>${fMoeda(T.mu)}</b></div><div><small>Total a pagar</small><b>${fMoeda(T.tot)}</b></div></div>`;
  if (sem.length) h += `<div class="al">Atenção: ${sem.length} colaborador(es) ainda sem salário lançado (${esc(sem.map(c => curtoN(c.nome)).join(', '))}).</div>`;
  h += `<h2>Colaboradores CLT</h2><table><tr><th>Colaborador</th><th>PIX</th><th class="n">VT</th><th class="n">Desc.</th><th class="n">Adic.</th><th class="n">Cesta</th><th class="n">Salário</th><th class="n">Bônus</th><th class="n">Total</th></tr>`;
  for (const c of L) { const l = E.linha(c, ymT), o = l.obs || l.a.obsAuto; h += `<tr><td><b>${esc(nomeBonito(c.nome))}</b>${o ? `<div class="obs">${esc(o)}</div>` : ''}</td><td style="font-size:9.5px">${esc(c.pix || '—')}</td>${E.KS.map(k => `<td class="n">${nfmt(l[k])}</td>`).join('')}<td class="n"><b>${nfmt(l.total)}</b></td></tr>`; }
  h += `<tr class="t"><td colspan="2">Total CLT</td>${E.KS.map(k => `<td class="n">${nfmt(T.cat[k])}</td>`).join('')}<td class="n">${nfmt(T.clt)}</td></tr></table>`;
  h += `<h2>Equipe multi, avulsos e PJ</h2><table><tr><th>Profissional</th><th>PIX</th><th>Forma</th><th class="n">Dias</th><th class="n">Horas</th><th class="n">Valor</th></tr>`;
  for (const c of A) { const l = E.linhaAv(c, ymT); h += `<tr class="${l.valor ? '' : 'z'}"><td><b>${esc(nomeBonito(c.nome))}</b>${c.especialidade || c.tipo === 'PJ' ? `<div class="obs">${esc([c.especialidade, c.tipo === 'PJ' ? 'PJ' : ''].filter(Boolean).join(' · '))}</div>` : ''}${l.obs ? `<div class="obs">${esc(l.obs)}</div>` : ''}</td><td style="font-size:9.5px">${esc(c.pix || '—')}</td><td>${c.regra_pagamento === 'hora' ? fMoeda(c.valor_regra) + '/hora' : c.regra_pagamento === 'dia' ? fMoeda(c.valor_regra) + '/dia' : fMoeda(c.valor_regra) + '/mês'}</td><td class="n">${l.dias || '—'}</td><td class="n">${l.horas || '—'}</td><td class="n"><b>${nfmt(l.valor)}</b></td></tr>`; }
  h += `<tr class="t"><td colspan="5">Total equipe multi</td><td class="n">${nfmt(T.mu)}</td></tr></table>`;
  h += `<h2>Resumo por categoria</h2><table style="width:55%"><tr><th>Categoria</th><th class="n">Valor</th></tr>${E.KS.map(k => `<tr><td>${KN[k]}</td><td class="n">${fMoeda(T.cat[k])}</td></tr>`).join('')}<tr><td>Equipe multi</td><td class="n">${fMoeda(T.mu)}</td></tr><tr class="t"><td>Total geral</td><td class="n">${fMoeda(T.tot)}</td></tr></table>`;
  const pd = [];
  for (const c of L) { const s = E.stats(c, ymT), vd = c.sem_vt ? 0 : (+c.vt_dia || E.R.vtDia);
    for (const [d, k] of s.pend) { const x = E.info(c, ymT, d), ef = [];
      if (k !== 'AT') { ef.push(x.nd ? 'hoje: sem desconto (se descontar: ' + fMoeda(vd) + ')' : 'hoje: desconta ' + fMoeda(vd)); ef.push(x.nb ? 'hoje: mantém bônus' : 'hoje: perde bônus de ' + fMoeda(E.R.bonus)); }
      else ef.push(x.h != null ? (x.nd ? 'hoje: horas não descontadas' : 'hoje: desconta ' + fH(x.h) + 'h na folha') : 'horas a informar');
      pd.push([d, c.nome, NOMES_AP[k], x.h != null ? fH(x.h) + 'h' : '—', x.mot || '', ef.join(' · ')]); } }
  if (pd.length) { pd.sort((a, b) => a[0] - b[0]); h += `<h2>⚖ Para a doutora decidir</h2><table><tr><th>Data</th><th>Colaborador</th><th>Ocorrência</th><th class="n">Horas</th><th>O que aconteceu</th><th>Como está no cálculo</th></tr>${pd.map(([d, nm, t, hr, m, ef]) => `<tr><td>${String(d).padStart(2, '0')}/${ymT.slice(5)}</td><td>${esc(nomeBonito(nm))}</td><td>${t}</td><td class="n">${hr}</td><td>${esc(m) || '—'}</td><td>${esc(ef)}</td></tr>`).join('')}</table>`; }
  h += `<div class="ass"><div>Gestora da unidade</div><div>Aprovado por</div></div><div class="ft">Gerado pelo sistema da Terça da Serra. Valores calculados a partir da escala e dos apontamentos de ${ymNomeE(ymT)} e conferidos pela gestão.</div>`;
  return ['Pagamento colaboradores - ' + ymTit(ymP), h];
}
function abreJanela(tit, body, css, land) {
  const w = window.open('', '_blank'); if (!w) { aviso('O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo.', true); return; }
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(tit)}</title><style>${css}${land ? '@page{size:A4 landscape}' : ''}</style></head><body>${body}<script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close();
}
function csvEquipe(ymT) {
  const E = EQ(), ymP = Regras.addM(ymT, 1), q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"', n = v => nfmt(v).replace(/\./g, '');
  let t = ['COLABORADOR', 'Data de Registro CLT', 'NUMERO DO PIX', 'VALOR TRANSP', 'DESCONTOS', 'ADICIONAIS', 'CESTA BAS', 'SALÁRIO', 'BONUS', 'TOTAL', 'OBSERVAÇÕES'].map(q).join(';') + '\n';
  for (const c of E.listaCLT(ymT)) { const l = E.linha(c, ymT); t += [q(c.nome), q(fData(c.admissao)), q(c.pix), n(l.vt), n(l.desc), n(l.adic), n(l.cesta), n(l.sal), n(l.bonus), n(l.total), q(l.obs || l.a.obsAuto)].join(';') + '\n'; }
  t += '\n' + ['Colaborador', 'NUMERO DO PIX', 'DIAS', 'Horas', 'VALOR', 'OBS'].map(q).join(';') + '\n';
  for (const c of E.listaAv(ymT)) { const l = E.linhaAv(c, ymT); t += [q(c.nome), q(c.pix), l.dias, l.horas, n(l.valor), q(l.obs)].join(';') + '\n'; }
  baixaArquivo(new Blob(['﻿' + t], { type: 'text/csv;charset=utf-8' }), 'Pagamento colaboradores ' + ymNomeE(ymP) + '.csv');
}
// ---------- recibos ----------
function extenso(v) {
  const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'],
    Dz = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'], Cc = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const ate999 = n => { if (n === 100) return 'cem'; const c = Math.floor(n / 100), r = n % 100, p = []; if (c) p.push(Cc[c]); if (r < 20) { if (r) p.push(U[r]); } else p.push(Dz[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : '')); return p.join(' e '); };
  const inteiro = n => { if (!n) return 'zero'; const m = Math.floor(n / 1e6), k = Math.floor(n % 1e6 / 1000), x = n % 1000, p = []; if (m) p.push(m === 1 ? 'um milhão' : ate999(m) + ' milhões'); if (k) p.push(k === 1 ? 'mil' : ate999(k) + ' mil'); let s = p.join(' '); if (x) s += (s ? ((x < 100 || x % 100 === 0) ? ' e ' : ' ') : '') + ate999(x); return s; };
  v = Math.round(Math.abs(v) * 100); const re = Math.floor(v / 100), ce = v % 100; let s = '';
  if (re) s = inteiro(re) + (re === 1 ? ' real' : (re % 1e6 === 0 ? ' de reais' : ' reais')); if (ce) s += (re ? ' e ' : '') + ate999(ce) + (ce === 1 ? ' centavo' : ' centavos'); return s || 'zero real';
}
function itensRecibo(c, ymT) {
  const E = EQ(), ymP = Regras.addM(ymT, 1), l = E.linha(c, ymT), a = l.a, s = a.s, vd = c.sem_vt ? 0 : (+c.vt_dia || E.R.vtDia), it = [];
  const dl = arr => arr.map(d => String(d).padStart(2, '0') + '/' + ymT.slice(5)).join(', ');
  if (l.vt) it.push([`Vale-transporte de ${ymNomeE(ymP)}` + (!l.vtM && a.vtTxt.includes('dias') ? ` (${a.vtTxt.replace(' na escala de ' + ymNomeE(ymP), '')})` : ''), l.vt]);
  const fixo = +c.adicional_fixo || 0, ext = vd * s.E;
  if (l.adic) { let resto = l.adic;
    if (s.E && ext && resto >= ext - 0.005) { it.push([`Vale-transporte de ${s.E} dia${s.E > 1 ? 's' : ''} trabalhado${s.E > 1 ? 's' : ''} além da escala em ${ymNomeE(ymT)} (${dl(s.dEall)})`, ext]); resto = Regras.r2(resto - ext); }
    if (fixo && resto >= fixo - 0.005) { it.push(['Ajuda de custo', fixo]); resto = Regras.r2(resto - fixo); }
    if (Math.abs(resto) > 0.005) it.push(['Outros valores', resto]); }
  if (l.cesta) it.push([`Cesta básica (benefício alimentação) – ${ymNomeE(ymT)}`, l.cesta]);
  if (l.bonus) it.push([`Prêmio por assiduidade – ${ymNomeE(ymT)}`, l.bonus]);
  if (l.desc) { let resto = l.desc; const fal = s.dF.filter(x => x[1] !== 'AT'), dv = -vd * fal.length;
    if (fal.length && dv && resto <= dv + 0.005) { it.push([`Desconto de vale-transporte por falta (${dl(fal.map(x => x[0]))})`, dv]); resto = Regras.r2(resto - dv); } }
  return it;
}
function htmlRecibo(c, ymT) {
  const E = EQ(), ymP = Regras.addM(ymT, 1), l = E.linha(c, ymT);
  const it = c.tipo === 'CLT' ? itensRecibo(c, ymT) : (() => { const m = E.linhaAv(c, ymT); const ds = c.cobre_setor ? Array.from({ length: Regras.diasMes(ymT) }, (_, i) => i + 1).filter(d => Regras.trabalha(E.codigo(c, ymT, d))) : [];
    return [[`Serviços prestados em ${ymNomeE(ymT)}` + (m.horas ? ` (${String(m.horas).replace('.', ',')} h)` : m.dias ? ` (${m.dias} ${m.dias == 1 ? 'dia' : 'dias'}${ds.length ? ': ' + ds.join(', ') + '/' + ymT.slice(5) : ''})` : ''), m.valor]]; })();
  const tot = Regras.r2(it.reduce((s, x) => s + x[1], 0));
  const dPag = (c.tipo === 'CLT' ? l.pagoEm : E.linhaAv(c, ymT).pagoEm) || hojeISO(); const [a, m, d] = dPag.split('-');
  const via = n => `<div class="rec"><div class="rh"><div><b>RECIBO</b><span>${n}</span></div><div class="rv">${fMoeda(tot)}</div></div>
    <p>Recebi de <b>${EMPRESA}</b> (Terça da Serra – São José dos Campos) a importância de <b>${fMoeda(tot)}</b> (${extenso(tot)}), referente aos valores abaixo, relativos a ${ymNomeE(ymT)}${c.tipo === 'CLT' ? ' e ' + ymNomeE(ymP) : ''}, pagos por PIX.</p>
    <table><tr><th>Descrição</th><th class="n">Valor</th></tr>${it.map(([t, v]) => `<tr><td>${esc(t)}</td><td class="n">${v < 0 ? '- ' : ''}${fMoeda(Math.abs(v))}</td></tr>`).join('')}<tr class="t"><td>Total recebido</td><td class="n">${fMoeda(tot)}</td></tr></table>
    <p class="lc">São José dos Campos, ${+d} de ${MESES[+m - 1]} de ${a}.</p><div class="as"><div>${esc(nomeBonito(c.nome))}${c.cpf ? '<br>CPF ' + esc(c.cpf) : ''}</div></div></div>`;
  return { html: via('1ª via – empresa') + '<div class="cut">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</div>' + via('2ª via – colaborador'), tot };
}
function abreRecibos(ids, ymT) {
  const ok = ids.map(id => ({ c: C(id), r: htmlRecibo(C(id), ymT) })).filter(x => x.r.tot > 0.004);
  if (!ok.length) { aviso('Não há valores fora da folha para gerar recibo.', true); return; }
  const tit = ok.length === 1 ? 'Recibo ' + nomeBonito(ok[0].c.nome) + ' - ' + ymTit(Regras.addM(ymT, 1)) : 'Recibos colaboradores - ' + ymTit(Regras.addM(ymT, 1));
  abreJanela(tit, ok.map((x, i) => x.r.html + (i < ok.length - 1 ? '<div class="pb"></div>' : '')).join(''), RECCSS);
}
function vRelEquipe(ymParam) {
  const ymT = ymOk(ymParam), ymP = Regras.addM(ymT, 1), E = EQ(), [, rh] = docRH(ymT), [, dr] = docDra(ymT);
  const pagos = E.listaCLT(ymT).filter(c => E.linha(c, ymT).pago).map(c => c.id).concat(E.listaAv(ymT).filter(c => E.linhaAv(c, ymT).pago).map(c => c.id));
  tela(`<div class="cabeca"><div><h1>Relatórios da equipe</h1><p>Mês trabalhado: <b>${ymNomeE(ymT)}</b> · pagamento em <b>${ymNomeE(ymP)}</b></p></div>
    <div class="acoes"><a class="btn" href="#/relatorios/${Regras.addM(ymT, -1)}">← ${MESES[+Regras.addM(ymT, -1).slice(5) - 1]}</a><a class="btn" href="#/relatorios/${Regras.addM(ymT, 1)}">${MESES[+Regras.addM(ymT, 1).slice(5) - 1]} →</a><a class="btn" href="#/fechamento/${ymT}">Voltar ao fechamento</a></div></div>
  <div class="alerta-box" style="background:var(--ol3);border-color:var(--line)">Clique em <b>Gerar PDF</b>: abre o relatório pronto e a janela de impressão. Em "Destino", escolha <b>Salvar como PDF</b>. Depois é só enviar por e-mail ou WhatsApp.</div>
  <div class="grade g2"><div class="cartao"><h3>Para o RH / contabilidade</h3><p class="dica" style="margin-top:-6px">Apontamentos de ${ymNomeE(ymT)}: horas extras, faltas, atestados, férias e afastamentos de cada funcionário.</p>
      <div class="acoes" style="margin:8px 0"><button class="btn principal" id="g-rh">Gerar PDF – Apontamentos do mês</button></div><div class="prev-rel">${rh}</div></div>
    <div class="cartao"><h3>Para a Dra. Rebeca</h3><p class="dica" style="margin-top:-6px">Pagamento de ${ymNomeE(ymP)} (referente a ${ymNomeE(ymT)}), com PIX, detalhamento e totais.</p>
      <div class="acoes" style="margin:8px 0"><button class="btn principal" id="g-dr">Gerar PDF – Pagamento do mês</button><button class="btn" id="g-csv">Baixar para Excel</button></div><div class="prev-rel">${dr}</div></div></div>`);
  $('#g-rh').onclick = () => { const [t, b] = docRH(ymT); abreJanela(t, b, RCSS, true); };
  $('#g-dr').onclick = () => { const [t, b] = docDra(ymT); abreJanela(t, b, RCSS); };
  $('#g-csv').onclick = () => csvEquipe(ymT);
}
