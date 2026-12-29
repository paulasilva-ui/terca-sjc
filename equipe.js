'use strict';
/* Equipe: cadastro, escala do mês (planejado), apontamentos (o que aconteceu) e fechamento. Usa regras.js. */

const SIG = {
  P: ['Plantão', 'c-P'], Pp: ['Plantão (padrão)', 'c-Pp'], E: ['Plantão / dia extra', 'c-E'], X: ['Folga', 'c-X'], FE: ['Férias', 'c-FE'], AF: ['Afastamento', 'c-AF'],
  FI: ['Falta injustificada', 'c-FI'], FJ: ['Falta com atestado', 'c-FJ'], AT: ['Atraso / saiu antes', 'c-AT'], AB: ['Abandono de plantão', 'c-AB'],
  NE: ['Não foi no extra', 'c-NE'], HX: ['Horas extras (ajuste)', 'c-E'], OB: ['Observação', 'c-OB']
};
const TIPOS_AP = ['E', 'FI', 'FJ', 'AT', 'AB', 'OB']; // NE e HX são do modelo antigo (só aparecem nos registros antigos)
const QUEM = ['Carol (enfermeira)', 'Paula', 'Dra. Rebeca', 'Outro'];
const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const yms = iso => iso.slice(0, 7);
const ymHoje = () => hojeISO().slice(0, 7);
const ymOk = s => (s && /^\d{4}-\d{2}$/.test(s)) ? s : ymHoje();
const ymNomeE = ym => `${MESES[+ym.slice(5, 7) - 1]} de ${ym.slice(0, 4)}`;
const nome1 = c => nomeBonito(c?.nome || '').split(' ')[0];
const novoUUID = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const parseH = v => { if (v == null || v === '') return null; const s = String(v).trim().replace(',', '.'); const m = /^(\d{1,2}):(\d{2})$/.exec(s); if (m) return +m[1] + (+m[2]) / 60; const n = parseFloat(s); return isNaN(n) ? null : n; };
const fH = h => { if (h == null || h === '') return ''; const m = Math.round(h * 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const padraoTxt = p => !p ? 'escala do mês' : p === '10' ? '12x36' : p === '1111100' ? '5x2 (seg a sex)' : p.length === 14 ? 'escala de 14 dias' : p.length === 7 ? 'semanal' : `ciclo de ${p.length} dias`;

// ---------- motor de regras ----------
let _E = null;
function EQ() {
  if (_E) return _E;
  _E = Regras.cria({ R: S.param.find(p => p.chave === 'regras_pagamento')?.valor || {}, colab: S.colab, escala: S.escala, apont: S.apont, feriados: S.feriados,
    escalaMes: S.escMes, fech: S.fech, multi: S.multi, fechMeses: S.fechMeses });
  return _E;
}
const C = id => S.colab.find(c => c.id === id);

// grava sem duplicar: acha por chave (ex.: colaborador+data) e atualiza; senão insere
async function gravaChave(chave, filtro, dados) {
  const ex = S[chave].find(r => Object.entries(filtro).every(([k, v]) => r[k] === v));
  if (ex) { const pk = pkDe(chave); const f = {}; pk.forEach(k => f[k] = ex[k]); return (await grava(chave, 'update', dados, f))[0]; }
  return (await grava(chave, 'insert', { ...filtro, ...dados }))[0];
}

// ---------- ESCALA: gravação ----------
const escRow = (cid, data) => S.escala.find(r => r.colaborador_id === cid && r.data === data);
async function setPlano(cid, data, codigo, extra = {}) {
  const r = escRow(cid, data);
  if (!codigo) {
    if (r && r.turno) await grava('escala', 'update', { codigo: 'OBS', horas: null, motivo: null, no_lugar_de: null, troca_id: null, extras: {} }, { id: r.id });
    else if (r) await grava('escala', 'delete', null, { id: r.id });
    return;
  }
  const base = { codigo, horas: null, motivo: null, no_lugar_de: null, troca_id: null, extras: r?.extras?.fc ? { fc: 1 } : {} };
  await gravaChave('escala', { colaborador_id: cid, data }, { ...base, ...extra });
}
const ehCompensacao = t => S.trocas.some(x => x.compensada_por === t.id);
async function desfazTroca(id) {
  for (const r of S.escala.filter(r => r.troca_id === id)) {
    if (r.turno) await grava('escala', 'update', { codigo: 'OBS', troca_id: null, motivo: null, no_lugar_de: null }, { id: r.id });
    else await grava('escala', 'delete', null, { id: r.id });
  }
  for (const t of S.trocas.filter(t => t.compensada_por === id)) await grava('trocas', 'update', { compensada_por: null }, { id: t.id });
  if (S.trocas.find(t => t.id === id)) await grava('trocas', 'delete', null, { id });
}
async function fazTroca(sai, entra, data) {
  if (!sai || !entra || sai === entra) return null;
  for (const tid of [escRow(sai, data)?.troca_id, escRow(entra, data)?.troca_id].filter(Boolean)) await desfazTroca(tid);
  const id = novoUUID();
  const pend = S.trocas.filter(t => !t.compensada_por && !ehCompensacao(t) && t.sai_id === entra && t.entra_id === sai).sort((a, b) => a.data.localeCompare(b.data))[0];
  const [t] = await grava('trocas', 'insert', { id, setor: C(sai)?.setor_id || C(sai)?.cobre_setor, data, sai_id: sai, entra_id: entra, registrado_em: hojeISO() });
  await setPlano(sai, data, 'X', { troca_id: id, motivo: `Troca: ${nome1(C(entra))} trabalha no lugar` });
  await setPlano(entra, data, 'P', { troca_id: id, no_lugar_de: sai });
  if (pend) await grava('trocas', 'update', { compensada_por: id }, { id: pend.id });
  return { t, pend };
}

// ---------- ESCALA: tela ----------
let escSetor = null, escAp = false, escModo = (() => { try { return localStorage.getItem('esc_modo') || 'cal'; } catch (_) { return 'cal'; } })();
function setoresLista() { return S.setores.slice().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map(s => s.id).filter(id => id !== 'Gestão'); }
function pessoasDoSetor(setor, ym) {
  const E = EQ();
  return S.colab.filter(c => (c.setor_id === setor || c.cobre_setor === setor) && !E.saiu(c, ym) && (c.tipo === 'CLT' || c.cobre_setor || c.padrao) &&
    (c.ativo || Array.from({ length: Regras.diasMes(ym) }, (_, i) => E.plano(c, ym, i + 1)).some(Boolean))).sort(E.ordem);
}
function vEscala(ymP, setorP) {
  const ym = ymOk(ymP), E = EQ(), n = Regras.diasMes(ym), hj = hojeISO();
  const setores = [...setoresLista(), 'Todos']; escSetor = setorP ? decodeURIComponent(setorP) : (escSetor && setores.includes(escSetor) ? escSetor : setores[0]);
  if (escModo === 'cal') return vEscalaCal(ym, setores);
  if (escSetor === 'Todos') escSetor = setores[0];
  const P = pessoasDoSetor(escSetor, ym);
  const regra = S.setores.find(s => s.id === escSetor)?.regra;
  const dias = Array.from({ length: n }, (_, i) => i + 1);
  const cab = dias.map(d => { const dt = Regras.dataDe(ym, d), f = E.feriado(ym, d), w = Regras.diaSemana(ym, d);
    return `<th class="dia ${w === 0 || w === 6 ? 'fds' : ''} ${f ? 'fer' : ''} ${dt === hj ? 'hoje' : ''}" title="${f ? esc(f.nome) : ''}">${d}<small>${DSEM[w].slice(0, 1).toUpperCase()}</small></th>`; }).join('');
  const linhas = P.map(c => `<tr><th class="pessoa"><a href="#/colaborador/${c.id}">${esc(nomeBonito(c.nome).split(' ').slice(0, 2).join(' '))}</a><small>${esc(E.turnoMes(c, ym) || c.funcao || '')}${c.cobre_setor ? ' · folguista' : ''}</small></th>${dias.map(d => {
      const pl = E.plano(c, ym, d), aps = E.aps(c, ym, d), r = E.row(c, ym, d), dt = Regras.dataDe(ym, d), w = Regras.diaSemana(ym, d);
      const ap = aps[0]; const mostra = escAp && ap ? ap.tipo : pl;
      const cls = SIG[mostra]?.[1] || '';
      const tit = [SIG[pl]?.[0] || 'Não trabalha', r?.turno ? 'turno ' + r.turno : '', r?.motivo || '', r?.no_lugar_de ? 'no lugar de ' + nome1(C(r.no_lugar_de)) : '', ...aps.map(a => '⚑ ' + SIG[a.tipo][0] + (a.motivo ? ': ' + a.motivo : ''))].filter(Boolean).join(' · ');
      return `<td class="cel ${cls} ${w === 0 || w === 6 ? 'fds' : ''} ${E.feriado(ym, d) ? 'fer' : ''} ${dt === hj ? 'hoje' : ''}" data-c="${c.id}" data-d="${d}" title="${esc(tit)}">${mostra === 'Pp' ? 'P' : esc(mostra || '')}${r?.troca_id ? '<i class="mk tr">⇄</i>' : ''}${!escAp && aps.length ? '<i class="mk ap"></i>' : ''}</td>`;
    }).join('')}</tr>`).join('');
  const tot = dias.map(d => `<td class="tot">${P.filter(c => Regras.trabalha(E.plano(c, ym, d))).length || ''}</td>`).join('');
  const pend = S.trocas.filter(t => !t.compensada_por && !ehCompensacao(t) && (t.setor === escSetor || [C(t.sai_id)?.setor_id, C(t.entra_id)?.setor_id].includes(escSetor)));
  tela(`<div class="cabeca"><div><h1>Escala do mês</h1><p><b>${ymNomeE(ym)}</b> · o planejado. Faltas e atrasos ficam em <a href="#/apontamentos/${ym}">Apontamentos</a>.</p></div>
    <div class="acoes"><a class="btn" href="#/escala/${Regras.addM(ym, -1)}">← ${MESES[+Regras.addM(ym, -1).slice(5) - 1]}</a><a class="btn" href="#/escala/${Regras.addM(ym, 1)}">${MESES[+Regras.addM(ym, 1).slice(5) - 1]} →</a>
    <button class="btn" id="e-fer">Feriados</button><button class="btn" onclick="print()">Imprimir</button></div></div>
  ${modoEscHTML()}
  <div class="filtros"><div class="chips">${setores.filter(x => x !== 'Todos').map(s => `<a class="chip ${s === escSetor ? 'on' : ''}" href="#/escala/${ym}/${encodeURIComponent(s)}">${esc(s)}</a>`).join('')}</div>
    <label style="display:flex;gap:6px;align-items:center;margin:0;color:var(--ink)"><input type="checkbox" id="e-ap" ${escAp ? 'checked' : ''} style="width:auto"> Mostrar apontamentos na grade</label></div>
  ${regra ? `<p class="dica" style="margin:-4px 0 12px">📋 ${esc(regra)}</p>` : ''}
  <div class="cartao escala-box"><div class="escala-rola"><table class="escala"><thead><tr><th class="pessoa">Colaborador</th>${cab}</tr></thead><tbody>${linhas || `<tr><td colspan="${n + 1}" class="vazio">Ninguém neste setor.</td></tr>`}</tbody>
    <tfoot><tr><th class="pessoa">Trabalhando</th>${tot}</tr></tfoot></table></div>
    <div class="legenda" style="margin-top:10px">${['P', 'X', 'FE', 'AF'].map(k => `<span><i class="${SIG[k][1]}"></i>${k} ${SIG[k][0]}</span>`).join('')}<span><i class="mk-leg"></i>tem apontamento</span><span>⇄ troca</span></div>
    <p class="dica">Clique num dia para marcar plantão, extra, folga, férias, troca ou turno diferente.</p></div>
  ${pend.length ? `<div class="cartao" style="margin-top:14px"><h3>Trocas esperando compensação</h3><ul class="lista">${pend.map(t => `<li>⇄ <span><b>${fData(t.data)}</b>: ${esc(nome1(C(t.entra_id)))} trabalhou no lugar de ${esc(nome1(C(t.sai_id)))} — falta ${esc(nome1(C(t.sai_id)))} devolver um plantão.</span><button class="btn peq dir" data-comp="${t.id}">Compensar</button></li>`).join('')}</ul></div>` : ''}`);
  $('#e-ap').onchange = e => { escAp = e.target.checked; rota(); };
  $('#e-fer').onclick = () => dlgFeriados(ym); ligaModoEsc();
  $$('td.cel').forEach(td => td.onclick = () => dlgDia(C(td.dataset.c), ym, +td.dataset.d));
  $$('[data-comp]').forEach(b => b.onclick = () => dlgCompensa(S.trocas.find(t => t.id === b.dataset.comp)));
}

const modoEscHTML = () => `<div class="seg-modo" role="tablist" aria-label="Modo de ver a escala"><button class="${escModo === 'cal' ? 'on' : ''}" data-modo="cal">📅 Calendário</button><button class="${escModo === 'grade' ? 'on' : ''}" data-modo="grade">✏️ Editar dia a dia</button></div>`;
function ligaModoEsc() { $$('[data-modo]').forEach(b => b.onclick = () => { escModo = b.dataset.modo; try { localStorage.setItem('esc_modo', escModo); } catch (_) {} rota(); }); }

// ---------- ESCALA: modo CALENDÁRIO (igual ao painel antigo) ----------
const TCOR = { '7h–19h': '#c7861b', '19h–7h': '#33508f', '8h–17h': '#2f7d6b', '8h–18h': '#2f7d6b' };
const TPAL = ['#6b7f2c', '#7a4e9c', '#2f6f5e', '#a65d2f', '#3d6f99', '#8a5a7a'];
function corTurno(t) { if (!t) return '#5f6f34'; if (TCOR[t]) return TCOR[t]; if (/^(19|18|20)/.test(t)) return '#33508f'; const ts = [...new Set(S.colab.map(c => c.turno).filter(x => x && !TCOR[x]))].sort(); return TPAL[Math.max(0, ts.indexOf(t)) % TPAL.length]; }
const DLAB = { E: 'Extra', FJ: 'Atestado', FI: 'Falta', AB: 'Abandono', AT: 'Atraso', FE: 'Férias', AF: 'Afastado', X: 'Folga' };
const DCOR = { E: '#2e7d32', FJ: '#d9a02b', FI: '#b3261e', AB: '#e57368', AT: '#e88d84', FE: '#33608f', AF: '#6a4c93' };
const catEsc = c => Regras.CAT_ESC.includes(c?.funcao) ? c.funcao : (c?.cobre_setor ? 'Folguista' : '');
const TURNOS_CUID = ['7h–19h', '19h–7h', '7h–7h'];
const curtoNm = n => { const p = nomeBonito(n).split(' ').filter(x => !['de', 'da', 'do', 'dos', 'das'].includes(x.toLowerCase())); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : nomeBonito(n); };
function vEscalaCal(ym, setores) {
  const E = EQ(), n = Regras.diasMes(ym), hj = hojeISO();
  const L = escSetor === 'Todos' ? S.colab.filter(c => (c.setor_id || c.cobre_setor) && c.setor_id !== 'Gestão' && !E.saiu(c, ym) && (c.tipo === 'CLT' || c.cobre_setor || c.padrao)).sort(E.ordem) : pessoasDoSetor(escSetor, ym);
  const regra = S.setores.find(s => s.id === escSetor)?.regra;
  const K = (c, d) => { const r = E.codigo(c, ym, d); if (escAp) return r; return ['FJ', 'FI', 'AB'].includes(r) || r === 'AT' ? (E.plano(c, ym, d) || 'P') : E.plano(c, ym, d); };
  const noite = (c, d) => /^(19|18|20)/.test(E.turnoDia(c, ym, d) || '');
  const pl = (c, d, inner, cls = '') => `<div class="pl ${cls}" data-c="${c.id}" data-d="${d}">${inner}</div>`;
  const chipT = (c, d) => { const t = E.turnoDia(c, ym, d); return `<i class="ch" style="background:${corTurno(t)}">${esc(t || 'Trabalha')}</i>`; };
  const bol = (c, d, k) => { const a = E.aps(c, ym, d).find(x => x.tipo === k); const t = (SIG[k]?.[0] || k) + (a?.horas != null ? ' · ' + fH(a.horas) + 'h' : '') + (a?.motivo ? ' · ' + a.motivo : ''); return ` <span class="bol" style="background:${DCOR[k] || '#888'}" title="${esc(t)}">${k}</span>`; };
  function dia(d) {
    let h = '', pes = 0;
    const trab = L.filter(c => Regras.trabalha(K(c, d))), aus = L.filter(c => { const k = K(c, d); return ['FJ', 'FI', 'AB'].includes(k) || (k === 'X' && E.previsto(c, ym, d) && !(E.feriado(ym, d) && c.padrao !== '10')); }); // folga em feriado (quem não é 12x36) aparece junto das folgas do dia · férias e afastamentos ficam no quadro "Fora da escala", não dentro do dia
    const folga = L.filter(c => { const k = K(c, d); return (k === '' || k === 'X') && !aus.includes(c) && (c.padrao || E.row(c, ym, d)) && c.padrao !== '10' && !c.cobre_setor; }); // 12x36: o dia sem plantão não é folga, não aparece
    pes = trab.length;
    const linhaTrab = c => { const k = K(c, d), r = E.row(c, ym, d), lug = r?.no_lugar_de && C(r.no_lugar_de);
      const tag = k === 'E' ? `<i class="ch" style="background:${DCOR.E}" title="${esc(r?.motivo || '')}">Extra</i>` : r?.troca_id && lug ? `<i class="ch" style="background:#8a7a52">Troca</i>` : (catEsc(c) && escSetor !== 'Todos' ? `<i class="ch" style="background:#8a7a52">${esc(catEsc(c))}</i>` : chipT(c, d));
      return pl(c, d, `${tag}<span>${esc(escSetor === 'Todos' || L.length > 7 ? curtoNm(c.nome) : nome1(c))}${lug ? `<small class="lug"> no lugar de ${esc(nome1(lug))}</small>` : ''}</span>${escAp && k === 'AT' ? bol(c, d, 'AT') : ''}${!escAp && E.aps(c, ym, d).length ? '<i class="mk-leg" title="tem apontamento"></i>' : ''}`); };
    const linhaAus = c => { const k = K(c, d), r = E.row(c, ym, d), lab = k === 'X' ? (r?.troca_id ? 'Troca' : 'Folga') : DLAB[k], cor = k === 'X' ? (r?.troca_id ? '#8a7a52' : '#f6d24a') : DCOR[k], tc = k === 'X' && !r?.troca_id ? '#5a4300' : '#fff';
      return `<div class="aus">${pl(c, d, `<s>${esc(nome1(c))}</s> <i class="ch" style="background:${cor};color:${tc}" title="${esc(r?.motivo || '')}">${lab}</i>`, 'off')}</div>`; };
    if (escSetor === 'Cuidadores') {
      for (const [nt, tit, cor] of [[false, '☀ Diurno', corTurno('7h–19h')], [true, '☾ Noturno', corTurno('19h–7h')]]) {
        const T = trab.filter(c => noite(c, d) === nt).sort((a, b) => a.nome.localeCompare(b.nome)), A = aus.filter(c => noite(c, d) === nt);
        if (!T.length && !A.length) continue;
        h += `<div class="sc"><i class="ch" style="background:${cor}">${tit}</i></div>` + T.map(c => { const k = K(c, d), r = E.row(c, ym, d), lug = r?.no_lugar_de && C(r.no_lugar_de);
          return pl(c, d, `<span>${esc(nome1(c))}${lug ? `<small class="lug"> ↳ ${esc(nome1(lug))}</small>` : ''}</span>${E.durTurno(E.turnoDia(c, ym, d)) === 24 ? `<span class="bol" style="background:#7a4e9c;border-radius:5px;padding:0 5px" title="plantão dia + noite">24h</span>` : ''}${k === 'E' ? `<span class="bol" style="background:${DCOR.E};border-radius:5px;padding:0 5px">Extra</span>` : r?.troca_id ? `<span class="bol" style="background:#8a7a52;border-radius:5px;padding:0 5px">Troca</span>` : catEsc(c) ? `<span class="bol" style="background:#8a7a52;border-radius:5px;padding:0 5px">${esc(catEsc(c))}</span>` : ''}${escAp && k === 'AT' ? bol(c, d, 'AT') : ''}${!escAp && E.aps(c, ym, d).length ? '<i class="mk-leg" title="tem apontamento"></i>' : ''}`); }).join('') + A.map(linhaAus).join('');
      }
    } else if (escSetor === 'Cozinha') {
      const eq = c => E.tm.get(ym + '|' + c.id)?.equipe || c.equipe || '';
      const grupos = [...new Set(L.map(eq))].sort();
      for (const g of grupos) { const T = trab.filter(c => eq(c) === g), A = aus.filter(c => eq(c) === g); if (!T.length && !A.length) continue;
        h += `<div class="sc"><i class="ch" style="background:${g === 'A' ? '#2f6f5e' : g === 'B' ? '#7a4e9c' : '#5f6f34'}">${g ? 'Equipe ' + g : 'Cozinha'}</i></div>` + T.map(linhaTrab).join('') + A.map(linhaAus).join(''); }
    } else {
      const hIni = t => { const m = /^(\d{1,2})h(\d{0,2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2] || 0) : 9999; };
      const ORDS = ['Gestão', 'Enfermagem', 'Cuidadores', 'Cozinha', 'Limpeza e Lavanderia'], so = c => { const i = ORDS.indexOf(c.cobre_setor || c.setor_id); return i < 0 ? 9 : i; };
      const ordT = trab.slice().sort((a, b) => (escSetor === 'Todos' ? so(a) - so(b) || (noite(a, d) - noite(b, d)) : 0) || hIni(E.turnoDia(a, ym, d)) - hIni(E.turnoDia(b, ym, d)) || a.nome.localeCompare(b.nome));
      let ult = null; for (const c of ordT) { const g = escSetor === 'Todos' ? (c.cobre_setor || c.setor_id) : null; if (g && ult !== null && g !== ult) h += '<div class="gsep"></div>'; ult = g; h += linhaTrab(c); }
      if (aus.length) h += (escSetor === 'Todos' ? '<div class="gsep forte"></div>' : '') + aus.map(linhaAus).join('');
    }
    if (folga.length && escSetor !== 'Todos') h += `<div class="folga">Folga: ${esc(folga.map(c => nome1(c)).join(', '))}</div>`;
    return { h, pes };
  }
  // férias e afastamentos do mês, em períodos (aparecem fora do calendário)
  const periodos = [];
  for (const c of L) { let ini = null, tp = null; for (let d = 1; d <= n + 1; d++) { const k = d <= n ? E.plano(c, ym, d) : ''; const t = ['FE', 'AF'].includes(k) ? k : null; if (t !== tp) { if (tp) periodos.push({ c, tp, ini, fim: d - 1 }); tp = t; ini = d; } } }
  periodos.sort((a, b) => a.ini - b.ini || a.c.nome.localeCompare(b.c.nome));
  const foraDia = d => periodos.filter(p => p.ini <= d && d <= p.fim);
  const dm = d => String(d).padStart(2, '0') + '/' + ym.slice(5);
  const foraHTML = periodos.length ? `<div class="cartao fora-esc"><h3>Fora da escala em ${MESES[+ym.slice(5) - 1]} <small>férias e afastamentos — fazem parte do quadro, mas não aparecem nos dias do calendário</small></h3>
    <div class="fora-lista">${periodos.map(p => `<button type="button" class="fora ${p.tp}" data-fc="${p.c.id}" data-fd="${p.ini}" title="Clique para mudar">${p.tp === 'FE' ? '🏖' : '🩺'} <b>${esc(curtoNm(p.c.nome))}</b><span>${p.tp === 'FE' ? 'Férias' : 'Afastamento'} · ${p.ini === p.fim ? dm(p.ini) : dm(p.ini) + ' a ' + dm(p.fim)} (${p.fim - p.ini + 1} ${p.fim - p.ini ? 'dias' : 'dia'})</span></button>`).join('')}</div></div>` : '';
  const off = (Regras.diaSemana(ym, 1) + 6) % 7;
  let cal = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((x, i) => `<div class="cw ${i > 4 ? 'fds' : ''}">${x}</div>`).join('') + '<div class="cd vaz"></div>'.repeat(off);
  for (let d = 1; d <= n; d++) { const w = Regras.diaSemana(ym, d), f = E.feriado(ym, d), r = dia(d), dt = Regras.dataDe(ym, d);
    cal += `<div class="cd ${w === 0 || w === 6 ? 'fds' : ''} ${f ? (f.tipo === 'PF' ? 'pf' : 'fer') : ''} ${dt === hj ? 'hoje' : ''}"><div class="dn"><b>${d}</b>${f ? `<em title="${esc(f.nome)}">${esc(f.nome)}</em>` : ''}<span>${r.pes} ${r.pes === 1 ? 'pessoa' : 'pessoas'}</span></div>${r.h || '<div class="folga">—</div>'}${(() => { const fx = foraDia(d); return fx.length ? `<div class="fora-dia" title="${esc(fx.map(p => nome1(p.c) + (p.tp === 'FE' ? ' (férias)' : ' (afastamento)')).join(', '))}">${fx.some(p => p.tp === 'FE') ? '🏖 ' + fx.filter(p => p.tp === 'FE').length : ''}${fx.some(p => p.tp === 'AF') ? ' 🩺 ' + fx.filter(p => p.tp === 'AF').length : ''} fora</div>` : ''; })()}</div>`; }
  // resumo do mês
  const turnosMes = c => [...new Set(Array.from({ length: n }, (_, i) => Regras.trabalha(E.plano(c, ym, i + 1)) ? E.turnoDia(c, ym, i + 1) : '').filter(Boolean))];
  const res = L.map(c => { let tr = 0, fo = 0, dom = 0, ft = 0; for (let d = 1; d <= n; d++) { const k = E.codigo(c, ym, d), w = Regras.diaSemana(ym, d), f = E.feriado(ym, d);
    if (Regras.trabalha(k)) { tr++; if (f && f.tipo !== 'PF') ft++; } else if ((k === '' && c.padrao) || k === 'X') { fo++; if (w === 0) dom++; } } const s = E.stats(c, ym);
    return `<tr><td><a href="#/colaborador/${c.id}">${esc(curtoNm(c.nome))}</a><small class="d">${esc(catEsc(c) || padraoTxt(c.padrao))}</small></td><td>${(E.turnoMes(c, ym) ? [E.turnoMes(c, ym)] : turnosMes(c)).map(t => `<i class="ch" style="background:${corTurno(t)}">${esc(t)}</i>`).join(' ') || '—'}</td><td class="num">${tr || '—'}</td><td class="num">${c.padrao || E.temEscMes(c, ym) ? fo : '—'}</td><td class="num">${c.padrao || E.temEscMes(c, ym) ? dom : '—'}</td><td class="num">${ft || '—'}</td><td class="num">${s.E || '—'}</td><td class="num">${s.dF.length || '—'}</td></tr>`; }).join('');
  const fer = S.feriados.filter(f => f.data.startsWith(ym)).sort((a, b) => a.data.localeCompare(b.data));
  const semEsc = L.filter(c => c.ativo && c.tipo === 'CLT' && !c.padrao && !c.cobre_setor && !E.temEscMes(c, ym));
  const avisoEsc = semEsc.length ? `<div class="alerta-box esc-topo" style="margin:-4px 0 12px">⚠ Escala de <b>${ymNomeE(ym)}</b> ainda não lançada para: ${esc(semEsc.map(c => curtoNm(c.nome)).join(', '))}. A escala dos cuidadores muda todo mês — quando a Carol passar a planilha, mande para o Claude lançar. Enquanto isso, o vale-transporte deste mês fica zero no fechamento.</div>` : '';
  const pend = S.trocas.filter(t => !t.compensada_por && !ehCompensacao(t) && (escSetor === 'Todos' || t.setor === escSetor || [C(t.sai_id)?.setor_id, C(t.entra_id)?.setor_id].includes(escSetor)));
  tela(`<div class="cabeca"><div><h1>Escala do mês<span class="so-print-i"> · ${esc(escSetor)} · ${ymNomeE(ym)}</span></h1><p><b>${ymNomeE(ym)}</b> · o planejado. Faltas e atrasos ficam em <a href="#/apontamentos/${ym}">Apontamentos</a>.</p></div>
    <div class="acoes"><a class="btn" href="#/escala/${Regras.addM(ym, -1)}">← ${MESES[+Regras.addM(ym, -1).slice(5) - 1]}</a><a class="btn" href="#/escala/${Regras.addM(ym, 1)}">${MESES[+Regras.addM(ym, 1).slice(5) - 1]} →</a>
    <button class="btn" id="e-fer">Feriados</button><button class="btn" onclick="imprimeEsc()">Imprimir</button></div></div>
  ${modoEscHTML()}
  <div class="filtros"><div class="chips">${setores.map(x => `<a class="chip ${x === escSetor ? 'on' : ''}" href="#/escala/${ym}/${encodeURIComponent(x)}">${esc(x)}</a>`).join('')}</div>
    <label style="display:flex;gap:6px;align-items:center;margin:0;color:var(--ink)"><input type="checkbox" id="e-ap" ${escAp ? 'checked' : ''} style="width:auto"> Mostrar faltas e atrasos</label></div>
  ${regra && escSetor !== 'Todos' ? `<p class="dica esc-topo" style="margin:-4px 0 12px">📋 ${esc(regra)}</p>` : ''}
  ${avisoEsc}${foraHTML}<div class="cal">${cal}</div>
  <p class="dica esc-topo">Clique no nome de alguém num dia para mudar a escala daquele dia (plantão, folga, férias, troca…). Plantão extra, faltas e atrasos vão em Apontamentos.</p>
  ${pend.length ? `<div class="cartao esc-topo" style="margin-top:14px"><h3>Trocas esperando compensação</h3><ul class="lista">${pend.map(t => `<li>⇄ <span><b>${fData(t.data)}</b>: ${esc(nome1(C(t.entra_id)))} trabalhou no lugar de ${esc(nome1(C(t.sai_id)))} — falta ${esc(nome1(C(t.sai_id)))} devolver um plantão.</span><button class="btn peq dir" data-comp="${t.id}">Compensar</button></li>`).join('')}</ul></div>` : ''}
  <div class="cartao resumo-esc" style="margin-top:14px"><h3>Resumo do mês</h3><div class="rolagem"><table class="tab"><thead><tr><th>Colaborador</th><th>Turno</th><th class="num">Dias de trabalho</th><th class="num">Folgas</th><th class="num">Domingos de folga</th><th class="num">Feriados trab.</th><th class="num">Extras</th><th class="num">Faltas</th></tr></thead><tbody>${res}</tbody></table></div>
    ${fer.length ? `<p class="dica"><b>Feriados no mês:</b> ${fer.map(f => fData(f.data).slice(0, 5) + ' – ' + esc(f.nome) + (f.tipo === 'PF' ? ' (ponto facultativo: dia normal de trabalho)' : '')).join(' · ')}</p>` : ''}
    ${regra && escSetor !== 'Todos' ? `<p class="dica so-print">📋 ${esc(regra)}</p>` : ''}</div>`);
  $('#e-ap').onchange = e => { escAp = e.target.checked; rota(); };
  $('#e-fer').onclick = () => dlgFeriados(ym); ligaModoEsc();
  $$('.cal .pl[data-c]').forEach(el => el.onclick = () => dlgDia(C(el.dataset.c), ym, +el.dataset.d));
  $$('.fora[data-fc]').forEach(el => el.onclick = () => dlgDia(C(el.dataset.fc), ym, +el.dataset.fd));
  $$('[data-comp]').forEach(b => b.onclick = () => dlgCompensa(S.trocas.find(t => t.id === b.dataset.comp)));
}

function dlgDia(c, ym, d) {
  const E = EQ(), data = Regras.dataDe(ym, d), pl = E.plano(c, ym, d), r = E.row(c, ym, d), aps = E.aps(c, ym, d), w = Regras.diaSemana(ym, d), f = E.feriado(ym, d);
  const trab = Regras.trabalha(pl);
  const st = c.cobre_setor || c.setor_id;
  const colegas = S.colab.filter(k => k.ativo && k.id !== c.id && st && (k.setor_id === st || k.cobre_setor === st)).sort((a, b) => a.nome.localeCompare(b.nome));
  const op = (v, t, dica = '') => `<label class="opc"><input type="radio" name="acao" value="${v}"> <span><b>${t}</b>${dica ? `<small>${dica}</small>` : ''}</span></label>`;
  abreDialogo(`<h2>${esc(nomeBonito(c.nome))}</h2>
    <p class="dica" style="margin:-8px 0 12px">${DSEM[w]}, ${fData(data)}${f ? ` · <b>${esc(f.nome)}</b>` : ''} · hoje na escala: <b>${SIG[pl]?.[0] || 'não trabalha'}</b>${r?.turno ? ' · turno ' + esc(r.turno) : ''}${r?.troca_id ? ' · (troca)' : ''}</p>
    ${aps.length ? `<div class="alerta-box">⚑ Apontamentos neste dia: ${aps.map(a => `<b>${SIG[a.tipo][0]}</b>${a.motivo ? ' – ' + esc(a.motivo) : ''}`).join('; ')}</div>` : ''}
    <p class="dica" style="margin:-4px 0 10px">A escala é só o planejado (plantões, folgas, férias e trocas). <b>Plantão ou dia extra</b>, faltas e atrasos são lançados em <b>Apontamentos</b> (botão ⚑ abaixo).</p>
    <div class="opcoes">
      ${op('P', 'Plantão', 'marca que trabalha neste dia')}
      ${op('X', 'Folga', 'tira o plantão deste dia')}
      ${op('FE', 'Férias', 'pode repetir por vários dias')}
      ${op('AF', 'Afastamento', 'pode repetir por vários dias')}
      ${op('TR', trab ? 'Trocar plantão' : 'Cobrir plantão de alguém', trab ? 'outra pessoa trabalha no lugar' : 'esta pessoa trabalha no lugar de um colega')}
      ${op('T', 'Turno diferente neste dia', 'ex.: 7h–13h')}
      ${op('VOLTA', 'Voltar ao padrão', r?.troca_id ? 'desfaz a troca' : 'apaga a marcação deste dia')}
    </div>
    <div class="form" id="campos" style="margin-top:12px">
      <div class="c3 so-P">${campo('Turno', 'tp', r?.turno || E.turnoDia(c, ym, d) || '', { cls: 'c6', extra: 'list="turnos-dl" placeholder="7h–19h"' })}<datalist id="turnos-dl">${[...TURNOS_CUID, ...new Set(S.colab.map(k => k.turno).filter(Boolean))].filter((x, i, a) => a.indexOf(x) === i).map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
      <div class="c3 so-FE so-AF">${campo('Repetir pelos próximos dias', 'rep', '0', { tipo: 'number', cls: 'c6', extra: 'min="0" max="60"' })}</div>
      <div class="c6 so-TR">${campo(trab ? 'Quem vai trabalhar no lugar' : 'No lugar de quem', 'outro', '', { cls: 'c6', opcoes: [['', 'Escolha…'], ...colegas.map(k => [k.id, nomeBonito(k.nome) + (Regras.trabalha(E.plano(k, ym, d)) ? ' (trabalha neste dia)' : '')])] })}</div>
      <div class="c3 so-T">${campo('Turno', 'turno', r?.turno || '', { cls: 'c6', extra: 'placeholder="7h–19h"' })}</div>
      ${f && c.tipo === 'CLT' && c.padrao !== '10' ? `<div class="c6"><label><input type="checkbox" name="fc" ${r?.extras?.fc ? 'checked' : ''} style="width:auto"> Feriado trabalhado como dia comum (não conta como extra)</label></div>` : ''}
    </div>
    <div class="rodape-form"><a class="btn" href="#/apontamentos/${ym}" id="d-ap" style="margin-right:auto">⚑ ${trab ? 'Registrar apontamento' : 'Lançar plantão extra'}</a><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async fm => {
    const acao = fm.acao;
    const fc = fm.fc != null && fm.fc !== (r?.extras?.fc ? true : false);
    if (acao == null && fc) { await gravaChave('escala', { colaborador_id: c.id, data }, { codigo: r?.codigo || 'OBS', extras: { ...(r?.extras || {}), fc: fm.fc ? 1 : undefined } }); aviso('Salvo.'); rota(); return; }
    if (acao == null) { aviso('Escolha o que fazer neste dia.', true); return false; }
    if (acao === 'VOLTA') { if (r?.troca_id) await desfazTroca(r.troca_id); else await setPlano(c.id, data, ''); }
    else if (acao === 'P') await setPlano(c.id, data, 'P', { turno: fm.tp || r?.turno || null });
    else if (acao === 'T') { if (!fm.turno) { aviso('Informe o turno.', true); return false; } await gravaChave('escala', { colaborador_id: c.id, data }, { codigo: r?.codigo || 'OBS', turno: fm.turno }); }
    else if (acao === 'TR') {
      if (!fm.outro) { aviso('Escolha a pessoa da troca.', true); return false; }
      const res = trab ? await fazTroca(c.id, fm.outro, data) : await fazTroca(fm.outro, c.id, data);
      if (res?.pend) aviso('Troca salva — e ela compensou uma troca anterior entre as duas.'); else aviso('Troca salva. Ela fica esperando compensação.');
      _E = null; rota(); return;
    } else {
      const rep = ['FE', 'AF'].includes(acao) ? Math.max(0, Math.min(60, +fm.rep || 0)) : 0;
      let y = ym, dd = d;
      for (let i = 0; i <= rep; i++) { await setPlano(c.id, Regras.dataDe(y, dd), acao); dd++; if (dd > Regras.diasMes(y)) { dd = 1; y = Regras.addM(y, 1); } }
    }
    if (fm.fc != null && fc) { const r2 = escRow(c.id, data); if (r2) await grava('escala', 'update', { extras: { ...(r2.extras || {}), fc: fm.fc ? 1 : undefined } }, { id: r2.id }); }
    aviso('Escala atualizada.'); rota();
  });
  const f2 = $('#dlg-form');
  const mostra = () => { const v = f2.querySelector('input[name=acao]:checked')?.value; $$('#campos [class*="so-"]', f2).forEach(el => el.style.display = el.className.split(' ').some(k => k === 'so-' + v) ? '' : 'none'); };
  $$('input[name=acao]', f2).forEach(i => i.onchange = mostra); mostra();
  $('#d-ap').onclick = e => { e.preventDefault(); $('#dlg').close(); dlgApont(null, { colaborador_id: c.id, data, tipo: trab ? 'FI' : 'E' }); };
}
function dlgCompensa(t) {
  const E = EQ(), sai = C(t.sai_id), entra = C(t.entra_id), op = [];
  let y = yms(t.data);
  for (let m = 0; m < 3; m++, y = Regras.addM(y, 1)) for (let d = 1; d <= Regras.diasMes(y); d++) {
    const dt = Regras.dataDe(y, d); if (dt <= t.data || dt < hojeISO()) continue;
    if (Regras.trabalha(E.plano(entra, y, d)) && !Regras.trabalha(E.plano(sai, y, d))) op.push([dt, `${DSEM[Regras.diaSemana(y, d)]} ${fData(dt)} · plantão de ${nome1(entra)}`]);
  }
  abreDialogo(`<h2>Compensar troca</h2><p>${esc(nome1(entra))} trabalhou no lugar de ${esc(nome1(sai))} em ${fData(t.data)}. Escolha o dia em que <b>${esc(nome1(sai))}</b> trabalha no lugar de <b>${esc(nome1(entra))}</b>:</p>
    <div class="form">${campo('Dia', 'dia', '', { cls: 'c6', obrig: true, opcoes: [['', op.length ? 'Escolha…' : 'Nenhum plantão disponível nos próximos meses'], ...op] })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Compensar neste dia</button></div>`, async f => {
    if (!f.dia) return false; await fazTroca(entra.id, sai.id, f.dia); aviso('Troca compensada.'); rota();
  });
}
function dlgFeriados(ym) {
  const ano = ym.slice(0, 4), L = S.feriados.filter(f => f.data.startsWith(ano) || f.data.startsWith(String(+ano + 1))).sort((a, b) => a.data.localeCompare(b.data));
  abreDialogo(`<h2>Feriados e pontos facultativos</h2>
    <ul class="lista" style="max-height:300px;overflow:auto">${L.map(f => `<li><b>${fData(f.data)}</b> ${esc(f.nome)} <span class="selo ${f.tipo === 'PF' ? 's-cinza' : 's-av'}">${f.tipo === 'PF' ? 'ponto facultativo' : 'feriado'}</span><button class="btn peq perigo dir" data-tira="${f.data}">Tirar</button></li>`).join('') || '<li class="vazio">Nenhum.</li>'}</ul>
    <div class="form" style="margin-top:12px">${campo('Data', 'data', '', { tipo: 'date', cls: 'c2', obrig: true })}${campo('Nome', 'nome', '', { cls: 'c2', obrig: true })}${campo('Tipo', 'tipo', 'F', { cls: 'c2', opcoes: [['F', 'Feriado'], ['PF', 'Ponto facultativo']] })}</div>
    <p class="dica">Feriado trabalhado por quem é CLT e não faz 12x36 conta como plantão extra no fechamento.</p>
    <div class="rodape-form"><button class="btn" data-fechar>Fechar</button><button class="btn principal" type="submit">Adicionar</button></div>`, async f => {
    await gravaChave('feriados', { data: f.data }, { nome: f.nome, tipo: f.tipo }); aviso('Feriado salvo.'); rota();
  });
  $$('[data-tira]', $('#dlg')).forEach(b => b.onclick = async e => { e.preventDefault(); if (!confirm('Tirar este feriado?')) return;
    try { await grava('feriados', 'delete', null, { data: b.dataset.tira }); $('#dlg').close(); aviso('Feriado retirado.'); rota(); } catch (er) { erroBanco(er); } });
}

// ---------- APONTAMENTOS ----------
let apFiltro = { p: '', t: '' };
function vApontamentos(ymP) {
  const ym = ymOk(ymP), E = EQ();
  const L = S.apont.filter(a => yms(a.data) === ym && (!apFiltro.p || a.colaborador_id === apFiltro.p) && (!apFiltro.t || a.tipo === apFiltro.t))
    .sort((a, b) => a.data.localeCompare(b.data) || (C(a.colaborador_id)?.nome || '').localeCompare(C(b.colaborador_id)?.nome || ''));
  const extras = S.apont.filter(a => yms(a.data) === ym && a.tipo === 'E' && !ehPrest(C(a.colaborador_id)) && (!apFiltro.p || a.colaborador_id === apFiltro.p)).sort((a, b) => a.data.localeCompare(b.data));
  const hExtras = extras.reduce((t, a) => t + E.hExtraAp(a), 0);
  const cont = {}; S.apont.filter(a => yms(a.data) === ym && !ehPrest(C(a.colaborador_id))).forEach(a => cont[a.tipo] = (cont[a.tipo] || 0) + 1);
  const pessoas = S.colab.filter(c => c.ativo || S.apont.some(a => a.colaborador_id === c.id && yms(a.data) === ym)).sort((a, b) => a.nome.localeCompare(b.nome));
  tela(`<div class="cabeca"><div><h1>Apontamentos</h1><p><b>${ymNomeE(ym)}</b> · o que aconteceu de verdade: plantões e dias extras, faltas, atestados, atrasos e abandonos. Não mexe na escala.</p></div>
    <div class="acoes"><a class="btn" href="#/apontamentos/${Regras.addM(ym, -1)}">← ${MESES[+Regras.addM(ym, -1).slice(5) - 1]}</a><a class="btn" href="#/apontamentos/${Regras.addM(ym, 1)}">${MESES[+Regras.addM(ym, 1).slice(5) - 1]} →</a><button class="btn principal" id="a-novo">+ Novo apontamento</button></div></div>
  <div class="grade" style="margin-bottom:14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px"><div class="kpi"><b>${cont.E || 0}</b><span>Plantões / dias extras${hExtras ? ' · ' + fH(hExtras) + 'h' : ''}</span></div>${['FI', 'FJ', 'AT', 'AB'].map(k => `<div class="kpi ${k === 'FI' || k === 'AB' ? (cont[k] ? 'alerta' : '') : ''}"><b>${cont[k] || 0}</b><span>${SIG[k][0]}</span></div>`).join('')}</div>
  <div class="filtros"><select id="a-p" aria-label="Colaborador"><option value="">Todos os colaboradores</option>${pessoas.map(c => `<option value="${c.id}" ${apFiltro.p === c.id ? 'selected' : ''}>${esc(nomeBonito(c.nome))}</option>`).join('')}</select>
    <select id="a-t" aria-label="Tipo"><option value="">Todos os tipos</option>${TIPOS_AP.map(k => `<option value="${k}" ${apFiltro.t === k ? 'selected' : ''}>${SIG[k][0]}</option>`).join('')}</select></div>
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Dia</th><th>Colaborador</th><th>O quê</th><th class="num">Horas</th><th>Motivo</th><th>Quem anotou</th><th>Escala do dia</th></tr></thead><tbody>
  ${L.map(a => { const c = C(a.colaborador_id), d = +a.data.slice(8), x = a.extras || {};
    return `<tr class="click" data-a="${a.id}"><td>${DSEM[Regras.diaSemana(ym, d)]} ${fData(a.data).slice(0, 5)}</td><td>${esc(nomeBonito(c?.nome))}</td><td><span class="selo ${SIG[a.tipo][1]}">${SIG[a.tipo][0]}</span>${x.nd ? ' <small>não desconta</small>' : ''}${x.nb ? ' <small>mantém bônus</small>' : ''}${x.dec ? ' <small>⚖ doutora decide</small>' : ''}</td>
      <td class="num">${fH(a.horas)}${a.tipo === 'E' && a.horas != null && !x.liq ? `<small class="d">conta ${fH(E.hExtraAp(a))}h</small>` : ''}</td><td>${esc(a.motivo || '')}${a.tipo === 'E' && x.lug ? `<small class="d">no lugar de ${esc(nome1(C(x.lug)))}</small>` : ''}</td><td>${esc(a.quem || '')}</td><td>${c && a.tipo !== 'HX' ? (SIG[E.plano(c, ym, d)]?.[0] || 'não trabalharia') : '—'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="vazio">Nenhum apontamento neste mês.</td></tr>'}
  </tbody></table></div><p class="dica">Clique numa linha para corrigir ou apagar.</p></div>
  <div class="cartao" style="margin-top:14px"><h3>Plantões e dias extras do mês (${extras.length}${hExtras ? ' · ' + fH(hExtras) + 'h que contam' : ''})</h3>
    <p class="dica" style="margin-top:-6px">Lançados aqui em Apontamentos (tipo "Plantão / dia extra"). Plantão de 12h conta 11h (desconta 1h de almoço). Se a pessoa não foi, é só apagar o extra.</p>
    <ul class="lista">${extras.map(a => { const x = a.extras || {}; return `<li><b>${fData(a.data).slice(0, 5)}</b> ${esc(nomeBonito(C(a.colaborador_id)?.nome))}<span class="dir">${fH(a.horas ?? E.R.hPl)}h${x.liq ? '' : ` (conta ${fH(E.hExtraAp(a))}h)`}${a.motivo ? ' · ' + esc(a.motivo) : ''}${x.lug ? ' · no lugar de ' + esc(nome1(C(x.lug))) : ''}</span></li>`; }).join('') || '<li class="vazio">Nenhum.</li>'}</ul></div>`);
  $('#a-p').onchange = e => { apFiltro.p = e.target.value; rota(); };
  $('#a-t').onchange = e => { apFiltro.t = e.target.value; rota(); };
  $('#a-novo').onclick = () => dlgApont(null, { data: ym === ymHoje() ? hojeISO() : ym + '-01' });
  $$('tr[data-a]').forEach(tr => tr.onclick = () => dlgApont(S.apont.find(a => a.id === tr.dataset.a)));
}
function dlgApont(a, pre = {}) {
  const v = a || pre, x = a?.extras || {}, quemOutro = v.quem && !QUEM.includes(v.quem);
  const pessoas = S.colab.filter(c => c.ativo || c.id === v.colaborador_id).sort((p, q) => p.nome.localeCompare(q.nome));
  abreDialogo(`<h2>${a ? 'Corrigir apontamento' : 'Novo apontamento'}</h2><div class="form">
    ${campo('Colaborador', 'colaborador_id', v.colaborador_id, { cls: 'c4', obrig: true, opcoes: [['', 'Escolha…'], ...pessoas.map(c => [c.id, nomeBonito(c.nome)])] })}
    ${campo('Dia', 'data', v.data, { tipo: 'date', cls: 'c2', obrig: true })}
    ${campo('O que aconteceu', 'tipo', v.tipo || 'FI', { cls: 'c3', opcoes: [...TIPOS_AP, ...(v.tipo && !TIPOS_AP.includes(v.tipo) ? [v.tipo] : [])].map(k => [k, SIG[k][0]]) })}
    ${campo('Horas (atraso, abandono ou plantão extra)', 'h', fH(v.horas ?? (v.tipo === 'E' ? EQ().R.hPl : null)), { cls: 'c3', extra: 'placeholder="0:40 ou 12"' })}
    <div class="c3 so-tE">${campo('No lugar de (opcional)', 'lug', x.lug || pre.lug || '', { cls: 'c6', opcoes: [['', '—'], ...pessoas.filter(c => c.id !== v.colaborador_id).map(c => [c.id, nomeBonito(c.nome)])] })}</div>
    ${campo('Motivo', 'motivo', v.motivo, { cls: 'c6' })}
    ${campo('Quem anotou', 'quem', quemOutro ? 'Outro' : (v.quem || 'Paula'), { cls: 'c3', opcoes: QUEM })}
    ${campo('Nome (se outro)', 'quem2', quemOutro ? v.quem : '', { cls: 'c3' })}
    <div class="c6 chks so-tF"><label><input type="checkbox" name="nd" ${x.nd ? 'checked' : ''} style="width:auto"> Não descontar no pagamento</label>
      <label><input type="checkbox" name="nb" ${x.nb ? 'checked' : ''} style="width:auto"> Não tirar o bônus</label>
      <label><input type="checkbox" name="dec" ${x.dec ? 'checked' : ''} style="width:auto"> ⚖ Para a doutora decidir</label></div></div>
    <p class="dica" id="ap-aviso"></p>
    <div class="rodape-form">${a ? '<button class="btn perigo" id="ap-apaga" style="margin-right:auto">Apagar</button>' : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    let h = parseH(f.h);
    if (f.tipo === 'E' && h == null) h = EQ().R.hPl;
    if (['AT', 'AB', 'HX'].includes(f.tipo) && h == null) { aviso(f.tipo === 'HX' ? 'Informe as horas extras (ex.: 11:00).' : 'Informe quanto tempo (ex.: 0:40 ou 1:00).', true); return false; }
    const outro = S.apont.find(z => z.id !== a?.id && z.colaborador_id === f.colaborador_id && z.data === f.data && Regras.APONT_DIA.includes(z.tipo));
    if (outro && Regras.APONT_DIA.includes(f.tipo)) { aviso(`Já existe "${SIG[outro.tipo][0]}" para essa pessoa nesse dia. Corrija o que já existe.`, true); return false; }
    const ex = {}; if (f.tipo !== 'E') { if (f.nd) ex.nd = 1; if (f.nb && f.tipo !== 'AT') ex.nb = 1; if (f.dec) ex.dec = 1; } else if (f.lug) ex.lug = f.lug;
    const d = { colaborador_id: f.colaborador_id, data: f.data, tipo: f.tipo, horas: h, motivo: f.motivo, quem: f.quem === 'Outro' ? (f.quem2 || 'Outro') : f.quem, extras: { ...(a?.extras || {}), nd: undefined, nb: undefined, dec: undefined, lug: undefined, ...ex } };
    Object.keys(d.extras).forEach(k => d.extras[k] === undefined && delete d.extras[k]);
    if (a) await grava('apont', 'update', d, { id: a.id }); else await grava('apont', 'insert', { ...d, registrado_em: hojeISO() });
    aviso('Apontamento salvo.'); location.hash = `#/apontamentos/${yms(f.data)}`; rota();
  });
  const f2 = $('#dlg-form');
  const confere = () => { const cid = $('#f_colaborador_id', f2).value, dt = $('#f_data', f2).value, t = $('#f_tipo', f2).value, c = C(cid); let m = '';
    if (c && /^\d{4}-\d{2}-\d{2}$/.test(dt)) { const pl = EQ().plano(c, yms(dt), +dt.slice(8));
      if (['FI', 'FJ', 'AT', 'AB'].includes(t) && !Regras.trabalha(pl)) m = `⚠ Pela escala, ${nome1(c)} não trabalharia neste dia (${SIG[pl]?.[0] || 'sem plantão'}).`;
      if (t === 'E' && Regras.trabalha(pl)) m = `⚠ Pela escala, ${nome1(c)} já trabalha neste dia. Confirme que é um plantão a mais (ex.: dobra).`; }
    $('#ap-aviso', f2).textContent = m;
    $$('.so-tE', f2).forEach(x => x.style.display = t === 'E' ? '' : 'none'); $$('.so-tF', f2).forEach(x => x.style.display = t === 'E' ? 'none' : '');
    const hh = $('[name=h]', f2); if (hh && t === 'E' && !hh.value) hh.value = fH(EQ().R.hPl); };
  ['f_colaborador_id', 'f_data', 'f_tipo'].forEach(i => $('#' + i, f2).addEventListener('change', confere)); confere();
  if (a) $('#ap-apaga', f2).onclick = async e => { e.preventDefault(); if (!confirm('Apagar este apontamento?')) return;
    try { await grava('apont', 'delete', null, { id: a.id }); $('#dlg').close(); aviso('Apontamento apagado.'); rota(); } catch (er) { erroBanco(er); } };
}

// ---------- FECHAMENTO ----------
const KN = { vt: 'Vale-transp.', desc: 'Descontos', adic: 'Adicionais', cesta: 'Cesta', sal: 'Salário', bonus: 'Bônus' };
function vFechamento(ymP) {
  const ymT = ymOk(ymP), ymPg = Regras.addM(ymT, 1), E = EQ(), fech = E.fechado.has(ymPg);
  const L = E.listaCLT(ymT), A = E.listaAv(ymT), T = E.totMes(ymT);
  const cel = (c, l, k) => `<td class="num v ${l[k + 'M'] ? 'man' : ''}" data-c="${c.id}" data-k="${k}" title="${l[k + 'M'] ? 'Valor digitado (clique para mudar ou voltar ao automático)' : 'Automático (clique para mudar)'}">${l[k] ? fMoeda(l[k]) : '—'}</td>`;
  tela(`<div class="cabeca"><div><h1>Fechamento</h1><p>Mês trabalhado: <b>${ymNomeE(ymT)}</b> · pagamento em <b>${ymNomeE(ymPg)}</b>${fech ? ' · <span class="selo s-ok">mês fechado</span>' : ''}</p></div>
    <div class="acoes"><a class="btn" href="#/fechamento/${Regras.addM(ymT, -1)}">← ${MESES[+Regras.addM(ymT, -1).slice(5) - 1]}</a><a class="btn" href="#/fechamento/${Regras.addM(ymT, 1)}">${MESES[+Regras.addM(ymT, 1).slice(5) - 1]} →</a>
    <a class="btn" href="#/relatorios/${ymT}">📄 Relatórios</a><button class="btn" id="f-regras">Regras</button><button class="btn ${fech ? '' : 'principal'}" id="f-fecha">${fech ? 'Reabrir mês' : 'Fechar mês'}</button><button class="btn" onclick="print()">Imprimir</button></div></div>
  <div class="grade g4" style="margin-bottom:14px"><div class="kpi"><b>${fMoeda(T.clt)}</b><span>CLT (${L.length} pessoas)</span></div><div class="kpi"><b>${fMoeda(T.mu)}</b><span>avulsos, PJ e multi (${A.length})</span></div>
    <div class="kpi"><b>${fMoeda(T.tot)}</b><span>total a pagar em ${MESES[+ymPg.slice(5) - 1]}</span></div><div class="kpi"><b>${L.filter(c => E.linha(c, ymT).pago).length}/${L.length}</b><span>CLT marcados como pagos</span></div></div>
  <div class="cartao"><h3>Colaboradores CLT</h3><div class="rolagem"><table class="tab fech"><thead><tr><th>Colaborador</th>${E.KS.map(k => `<th class="num">${KN[k]}</th>`).join('')}<th class="num">Total</th><th>Observações</th><th>Pago</th></tr></thead><tbody>
  ${L.map(c => { const l = E.linha(c, ymT); return `<tr><td><a href="#/colaborador/${c.id}">${esc(nomeBonito(c.nome))}</a><small class="d">${esc(c.funcao || '')}</small></td>${E.KS.map(k => cel(c, l, k)).join('')}
    <td class="num"><b>${fMoeda(l.total)}</b></td><td class="obs" data-obs="${c.id}">${esc(l.a.obsAuto)}${l.obs ? `<div class="obs-m">✎ ${esc(l.obs)}</div>` : ''}</td>
    <td class="pago-cel"><input type="checkbox" data-pago="${c.id}" ${l.pago ? 'checked' : ''} style="width:auto" aria-label="Pago">${l.pago ? `<button class="btn peq" data-rec="${c.id}" title="Imprimir recibo">🧾 Recibo</button>` : ''}</td></tr>`; }).join('')}
  </tbody><tfoot><tr><th>Total</th>${E.KS.map(k => `<th class="num">${fMoeda(T.cat[k])}</th>`).join('')}<th class="num">${fMoeda(T.clt)}</th><th colspan="2"></th></tr></tfoot></table></div>
  <p class="dica">Valores em <b>negrito com fundo</b> foram digitados à mão; os outros são calculados pela escala e pelos apontamentos. Clique num valor para mudar.</p></div>
  <div class="cartao" style="margin-top:14px"><h3>Avulsos, PJ e equipe multi</h3><div class="rolagem"><table class="tab"><thead><tr><th>Nome</th><th>Regra</th><th class="num">Dias</th><th class="num">Horas</th><th class="num">Valor</th><th>Obs.</th><th>Pago</th></tr></thead><tbody>
  ${A.map(c => { const l = E.linhaAv(c, ymT); return `<tr class="click" data-av="${c.id}"><td>${esc(nomeBonito(c.nome))}<small class="d">${esc(c.tipo)}${c.cobre_setor ? ' · folguista ' + esc(c.cobre_setor) : ''}</small></td><td>${c.regra_pagamento ? `${fMoeda(c.valor_regra)} por ${c.regra_pagamento}` : '—'}</td>
    <td class="num">${l.dias ?? ''}</td><td class="num">${l.horas ?? ''}</td><td class="num ${l.man ? 'man' : ''}">${fMoeda(l.valor)}</td><td>${esc(l.obs)}</td><td class="pago-cel"><input type="checkbox" data-pagoav="${c.id}" ${l.pago ? 'checked' : ''} style="width:auto" aria-label="Pago">${l.pago ? `<button class="btn peq" data-rec="${c.id}" title="Imprimir recibo">🧾 Recibo</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="7" class="vazio">Ninguém.</td></tr>'}
  </tbody></table></div></div>`);
  $$('td.v').forEach(td => td.onclick = () => fech ? aviso('Mês fechado. Reabra para mudar.', true) : dlgValor(C(td.dataset.c), ymT, td.dataset.k));
  $$('td[data-obs]').forEach(td => td.onclick = () => fech ? aviso('Mês fechado. Reabra para mudar.', true) : dlgObs(C(td.dataset.obs), ymT));
  // ao marcar como pago, já abre o recibo para imprimir (igual ao painel antigo)
  $$('[data-pago]').forEach(i => i.onchange = async () => { if (i.checked) abreRecibos([i.dataset.pago], ymT);
    try { await gravaChave('fech', { mes: ymPg + '-01', colaborador_id: i.dataset.pago }, { pago: i.checked, pago_em: i.checked ? hojeISO() : null }); _E = null; aviso(i.checked ? 'Marcado como pago.' : 'Desmarcado.'); rota(); } catch (e) { erroBanco(e); } });
  $$('[data-rec]').forEach(b => b.onclick = e => { e.stopPropagation(); abreRecibos([b.dataset.rec], ymT); });
  $$('[data-pagoav]').forEach(i => { i.onclick = e => e.stopPropagation(); i.onchange = async () => { if (i.checked) abreRecibos([i.dataset.pagoav], ymT); try { await gravaChave('multi', { mes: ymPg + '-01', colaborador_id: i.dataset.pagoav }, { pago: i.checked, pago_em: i.checked ? hojeISO() : null }); aviso(i.checked ? 'Marcado como pago.' : 'Desmarcado.'); rota(); } catch (e) { erroBanco(e); } }; });
  $$('tr[data-av]').forEach(tr => tr.onclick = () => fech ? aviso('Mês fechado. Reabra para mudar.', true) : dlgAvulso(C(tr.dataset.av), ymT));
  $('#f-fecha').onclick = async () => { if (!confirm(fech ? 'Reabrir o mês para mudanças?' : `Fechar o pagamento de ${ymNomeE(ymPg)}? Os valores ficam guardados como estão.`)) return;
    try {
      if (!fech) for (const c of L) { const l = E.linha(c, ymT); const d = {}; E.KS.forEach(k => d[E.CAMPOS[k]] = l[k]); d.obs = l.obs || null; await gravaChave('fech', { mes: ymPg + '-01', colaborador_id: c.id }, d); }
      if (!fech) for (const c of A) { const l = E.linhaAv(c, ymT); await gravaChave('multi', { mes: ymPg + '-01', colaborador_id: c.id }, { dias: l.dias === '' ? null : +l.dias, horas: l.horas === '' ? null : +l.horas, valor: l.valor, obs: l.obs || null }); }
      await gravaChave('fechMeses', { mes: ymPg + '-01' }, { fechado: !fech }); aviso(fech ? 'Mês reaberto.' : 'Mês fechado.'); rota();
    } catch (e) { erroBanco(e); } };
  $('#f-regras').onclick = dlgRegras;
}
function dlgValor(c, ymT, k) {
  const E = EQ(), l = E.linha(c, ymT), a = l.a, ymPg = Regras.addM(ymT, 1);
  const expl = { vt: a.vtTxt, desc: `${a.s.fD} falta(s) que descontam × vale do dia`, adic: `${a.s.E} plantão(ões) extra(s) × vale do dia${+c.adicional_fixo ? ' + ' + fMoeda(c.adicional_fixo) + ' fixo' : ''}`, cesta: 'perde a cesta com 2 faltas sem atestado ou no 1º mês', sal: 'digitado a partir da folha', bonus: 'perde o bônus com qualquer falta ou no 1º mês' }[k];
  abreDialogo(`<h2>${KN[k]} · ${esc(nomeBonito(c.nome))}</h2><p class="dica" style="margin-top:-6px">Automático: <b>${fMoeda(a[k])}</b> — ${esc(expl)}</p>
    <div class="form">${campo('Valor (R$)', 'v', l[k + 'M'] ? l[k] : '', { tipo: 'number', cls: 'c3', extra: `step="0.01" placeholder="${a[k]}"` })}</div>
    <p class="dica">Deixe em branco para usar o automático.</p>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    await gravaChave('fech', { mes: ymPg + '-01', colaborador_id: c.id }, { [E.CAMPOS[k]]: f.v == null ? null : +f.v }); aviso('Valor salvo.'); rota();
  });
}
function dlgObs(c, ymT) {
  const E = EQ(), l = E.linha(c, ymT), ymPg = Regras.addM(ymT, 1);
  abreDialogo(`<h2>Observação · ${esc(nomeBonito(c.nome))}</h2><p class="dica">Automático: ${esc(l.a.obsAuto || '—')}</p>
    <div class="form">${campo('Sua observação', 'obs', l.obs, { tipo: 'area', cls: 'c6' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    await gravaChave('fech', { mes: ymPg + '-01', colaborador_id: c.id }, { obs: f.obs }); aviso('Observação salva.'); rota();
  });
}
function dlgAvulso(c, ymT) {
  const E = EQ(), l = E.linhaAv(c, ymT), ymPg = Regras.addM(ymT, 1);
  abreDialogo(`<h2>${esc(nomeBonito(c.nome))}</h2><p class="dica" style="margin-top:-6px">${c.regra_pagamento ? `Regra: ${fMoeda(c.valor_regra)} por ${c.regra_pagamento}. Automático: ${fMoeda(l.auto)}.` : 'Sem regra de pagamento cadastrada.'}</p>
    <div class="form">${campo('Dias', 'dias', l.dias, { tipo: 'number', cls: 'c2', extra: 'step="0.5"' })}${campo('Horas', 'horas', l.horas, { tipo: 'number', cls: 'c2', extra: 'step="0.25"' })}
    ${campo('Valor (vazio = automático)', 'valor', l.man ? l.valor : '', { tipo: 'number', cls: 'c2', extra: 'step="0.01"' })}${campo('Observação', 'obs', l.obs, { cls: 'c6' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    await gravaChave('multi', { mes: ymPg + '-01', colaborador_id: c.id }, { dias: f.dias == null ? null : +f.dias, horas: f.horas == null ? null : +f.horas, valor: f.valor == null ? null : +f.valor, obs: f.obs });
    aviso('Salvo.'); rota();
  });
}
function dlgRegras() {
  const R = EQ().R;
  abreDialogo(`<h2>Regras do fechamento</h2><div class="form">
    ${campo('Vale-transporte por dia (R$)', 'vtDia', R.vtDia, { tipo: 'number', cls: 'c3', extra: 'step="0.01"' })}${campo('Cesta básica (R$)', 'cesta', R.cesta, { tipo: 'number', cls: 'c3', extra: 'step="0.01"' })}
    ${campo('Bônus assiduidade (R$)', 'bonus', R.bonus, { tipo: 'number', cls: 'c3', extra: 'step="0.01"' })}${campo('Horas de um plantão extra', 'hPl', R.hPl, { tipo: 'number', cls: 'c3', extra: 'step="0.5"' })}</div>
    <p class="dica">Valem para todos os meses que ainda não foram fechados. Plantão extra conta as horas já sem 1h de almoço (12h = 11h). Feriado trabalhado pela Limpeza não vira extra — a contabilidade decide.</p>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const v = { ...(S.param.find(p => p.chave === 'regras_pagamento')?.valor || {}) }; ['vtDia', 'cesta', 'bonus', 'hPl'].forEach(k => { if (f[k] != null) v[k] = +f[k]; });
    await gravaChave('param', { chave: 'regras_pagamento' }, { valor: v }); aviso('Regras salvas.'); rota();
  });
}

// ---------- EQUIPE ----------
let eqFiltro = { ativo: true, busca: '' };
function vEquipe() {
  const E = EQ(), ym = ymHoje(), d = +hojeISO().slice(8);
  const L = S.colab.filter(c => !ehPrest(c) && (eqFiltro.ativo ? c.ativo : !c.ativo) && (!eqFiltro.busca || c.nome.toLowerCase().includes(eqFiltro.busca.toLowerCase())));
  const grupos = {}; L.forEach(c => { const g = c.tipo === 'CLT' ? (c.setor_id || 'Sem setor') : (c.cobre_setor ? c.cobre_setor : 'Avulsos, PJ e multi'); (grupos[g] = grupos[g] || []).push(c); });
  const ordemG = [...setoresLista(), 'Gestão', 'Avulsos, PJ e multi', 'Sem setor'];
  tela(`<div class="cabeca"><div><h1>Equipe</h1><p>${S.colab.filter(c => c.ativo && !ehPrest(c)).length} funcionários ativos · ${S.colab.filter(c => !c.ativo && !ehPrest(c)).length} desligados · prestadores ficam em <a href="#/prestadores">Prestadores</a></p></div>
    <div class="acoes"><button class="btn principal" id="c-novo">+ Novo colaborador</button></div></div>
  <div class="filtros"><input type="search" id="c-busca" placeholder="Buscar por nome" value="${esc(eqFiltro.busca)}" aria-label="Buscar"><div class="chips"><button class="chip ${eqFiltro.ativo ? 'on' : ''}" data-a="1">Ativos</button><button class="chip ${!eqFiltro.ativo ? 'on' : ''}" data-a="0">Desligados</button></div></div>
  ${Object.keys(grupos).sort((a, b) => (ordemG.indexOf(a) + 99) % 99 - (ordemG.indexOf(b) + 99) % 99 || a.localeCompare(b)).map(g => `<h2 style="margin:18px 0 10px">${esc(g)} <small style="color:var(--soft);font-weight:400">(${grupos[g].length})</small></h2>
    <div class="hcards">${grupos[g].sort(E.ordem).map(c => { const hoje = E.plano(c, ym, d);
      return `<a class="hcard" href="#/colaborador/${c.id}" style="border-left-color:${Regras.trabalha(hoje) ? 'var(--ok)' : 'var(--line)'}"><span class="av">${esc(iniciais(c.nome))}</span><div><div class="nome">${esc(nomeBonito(c.nome))}</div>
      <small>${esc(c.funcao || c.tipo)}${c.tipo !== 'CLT' ? ' · ' + esc(c.tipo) : ''}</small><small>${c.padrao ? esc(padraoTxt(c.padrao)) + (E.turnoMes(c, ym) ? ' · ' + esc(E.turnoMes(c, ym)) : '') : c.regra_pagamento ? fMoeda(c.valor_regra) + ' por ' + c.regra_pagamento : ''}${Regras.trabalha(hoje) ? ' · <b style="color:var(--ok)">trabalha hoje</b>' : ''}</small></div></a>`; }).join('')}</div>`).join('') || '<p class="vazio">Ninguém encontrado.</p>'}`);
  $('#c-busca').oninput = e => { eqFiltro.busca = e.target.value; const p = e.target.selectionStart; rota(); const i = $('#c-busca'); i.focus(); i.setSelectionRange(p, p); };
  $$('[data-a]').forEach(b => b.onclick = () => { eqFiltro.ativo = b.dataset.a === '1'; rota(); });
  $('#c-novo').onclick = () => dlgColab(null);
}
function vColaborador(id) {
  const c = C(id); if (!c) { tela('<div class="cartao">Colaborador não encontrado. <a href="#/equipe">Voltar</a></div>'); return; }
  if (ehPrest(c)) { vPrestador(id); return; }
  const E = EQ(), ym = ymHoje(), s = E.stats(c, ym), hj = hojeISO();
  const prox = Array.from({ length: 21 }, (_, i) => { const t = new Date(Date.UTC(+hj.slice(0, 4), +hj.slice(5, 7) - 1, +hj.slice(8) + i)); const y = t.toISOString().slice(0, 7), d = t.getUTCDate(); return { y, d, k: E.plano(c, y, d), w: t.getUTCDay() }; });
  const aps = S.apont.filter(a => a.colaborador_id === c.id).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 12);
  tela(`<p style="margin:0 0 10px"><a href="#/equipe">← Equipe</a></p>
  <div class="ficha-topo"><span class="av grande">${esc(iniciais(c.nome))}</span><div class="info"><h1>${esc(nomeBonito(c.nome))}</h1>
    <div class="linha"><span class="selo s-cinza">${esc(c.tipo)}</span>${c.ativo ? '' : '<span class="selo s-atr">Desligado</span>'}<span>${esc(c.funcao || '')}</span>${c.setor_id ? `<span>· ${esc(c.setor_id)}</span>` : ''}${c.admissao ? `<span>· desde ${fData(c.admissao)}</span>` : ''}</div></div>
    <div class="acoes"><button class="btn" id="c-termo">📄 Termo do Regimento Interno</button><button class="btn principal" id="c-edita">Editar cadastro</button></div></div>
  <div class="grade g2">
    <div class="cartao"><h3>Próximos 21 dias</h3><div class="mini-esc">${prox.map(p => `<span class="${SIG[p.k]?.[1] || ''}" title="${SIG[p.k]?.[0] || 'não trabalha'}"><small>${DSEM[p.w].slice(0, 3)}</small>${p.d}<b>${p.k === 'Pp' ? 'P' : (p.k || '·')}</b></span>`).join('')}</div>
      <p class="dica">${esc(padraoTxt(c.padrao))}${E.turnoMes(c, ym) ? ' · turno ' + esc(E.turnoMes(c, ym)) : ''} · <a href="#/escala/${ym}/${encodeURIComponent(c.setor_id || c.cobre_setor || '')}">abrir escala</a></p></div>
    <div class="cartao"><h3>${ymNomeE(ym)} até agora</h3><div class="dados">${[['Plantões', s.P], ['Extras', s.E], ['Faltas c/ atestado', s.FJ], ['Faltas s/ atestado', s.FI], ['Atrasos', s.AT], ['Abandonos', s.AB], ['Férias (dias)', s.FE], ['Afastamento (dias)', s.AF]].map(([t, v]) => `<div><span>${t}</span><b>${v}</b></div>`).join('')}</div></div>
    <div class="cartao"><h3>Cadastro</h3><div class="dados">${[['CPF', c.cpf], ['RG', c.rg], ['Nascimento', fData(c.nascimento)], ['Telefone', c.telefone], ['Pix', c.pix], ['Endereço', c.endereco], ['VT por dia', c.sem_vt ? 'não recebe' : fMoeda(c.vt_dia || EQ().R.vtDia)], ['Adicional fixo', +c.adicional_fixo ? fMoeda(c.adicional_fixo) : null], ['Pagamento', c.regra_pagamento ? fMoeda(c.valor_regra) + ' por ' + c.regra_pagamento : null], ['Observações', c.obs]].map(([t, v]) => item(t, v)).join('')}</div></div>
    <div class="cartao"><h3>Últimos apontamentos</h3><ul class="lista">${aps.map(a => `<li><span class="selo ${SIG[a.tipo][1]}">${SIG[a.tipo][0]}</span> ${fData(a.data)}<span class="dir">${esc(a.motivo || '')}</span></li>`).join('') || '<li class="vazio">Nenhum.</li>'}</ul></div>
    ${cartaoPagPessoa(c)}
  </div>`);
  $('#c-edita').onclick = () => dlgColab(c);
  $('#c-termo').onclick = () => abreDocFranquia('regimento-colab', c.id);
  ligaPagPessoa(c);
}
function dlgColab(c) {
  const v = c || { tipo: 'CLT', ativo: true }, PADS = [['', 'Sem padrão (escala lançada mês a mês)'], ['10', '12x36 (um dia sim, um dia não)'], ['1111100', '5x2 (segunda a sexta)'], ['outro', 'Outro (avançado)']];
  const padSel = !v.padrao ? '' : ['10', '1111100'].includes(v.padrao) ? v.padrao : 'outro';
  abreDialogo(`<h2>${c ? 'Editar cadastro' : 'Novo colaborador'}</h2><div class="form">
    ${campo('Nome completo', 'nome', v.nome, { cls: 'c4', obrig: true })}${campo('Vínculo', 'tipo', v.tipo, { cls: 'c2', opcoes: ['CLT', 'PJ', 'Avulso', 'Multi'] })}
    ${campo('Função', 'funcao', v.funcao, { cls: 'c3', opcoes: ['', ...Regras.ORD, 'Fisioterapeuta', 'Nutricionista', 'Psicóloga', 'Terapeuta ocupacional', 'Outra'].filter((x, i, a) => a.indexOf(x) === i).concat(v.funcao && !Regras.ORD.includes(v.funcao) ? [v.funcao] : []) })}
    ${campo('Setor', 'setor_id', v.setor_id, { cls: 'c3', opcoes: [['', '—'], ...S.setores.map(s => s.id)] })}
    ${campo('Padrão de escala', 'pad_sel', padSel, { cls: 'c3', opcoes: PADS })}${campo('Contando a partir de', 'padrao_ref', v.padrao_ref || hojeISO(), { tipo: 'date', cls: 'c3' })}
    <div class="c6 so-outro">${campo('Padrão (1 = trabalha, 0 = folga, um por dia)', 'padrao_txt', padSel === 'outro' ? v.padrao : '', { cls: 'c6', extra: 'placeholder="11110011101110"' })}</div>
    ${campo('Turno', 'turno', v.turno, { cls: 'c3', extra: 'placeholder="7h–19h"' })}${campo('Cobre folgas do setor (folguista)', 'cobre_setor', v.cobre_setor, { cls: 'c3', opcoes: [['', 'Não'], ...S.setores.map(s => s.id)] })}
    ${campo('Admissão', 'admissao', v.admissao, { tipo: 'date', cls: 'c2' })}${campo('CPF', 'cpf', v.cpf, { cls: 'c2' })}${campo('RG', 'rg', v.rg, { cls: 'c2' })}
    ${campo('Nascimento', 'nascimento', v.nascimento, { tipo: 'date', cls: 'c2' })}${campo('Telefone', 'telefone', v.telefone, { cls: 'c2' })}${campo('Pix', 'pix', v.pix, { cls: 'c2' })}
    ${campo('Endereço', 'endereco', v.endereco, { cls: 'c6' })}
    ${campo('VT por dia (vazio = padrão)', 'vt_dia', v.vt_dia, { tipo: 'number', cls: 'c2', extra: 'step="0.01"' })}${campo('Adicional fixo (R$)', 'adicional_fixo', v.adicional_fixo, { tipo: 'number', cls: 'c2', extra: 'step="0.01"' })}
    <div class="c2"><label>&nbsp;</label><label><input type="checkbox" name="sem_vt" ${v.sem_vt ? 'checked' : ''} style="width:auto"> Não recebe VT</label></div>
    ${campo('Pagamento (avulso/PJ)', 'regra_pagamento', v.regra_pagamento, { cls: 'c3', opcoes: [['', '—'], ['hora', 'por hora'], ['dia', 'por dia'], ['mes', 'por mês']] })}${campo('Valor da regra (R$)', 'valor_regra', v.valor_regra, { tipo: 'number', cls: 'c3', extra: 'step="0.01"' })}
    <div class="c3"><label><input type="checkbox" name="folga_feriado" ${v.folga_feriado ? 'checked' : ''} style="width:auto"> Folga nos feriados</label></div>
    <div class="c3"><label><input type="checkbox" name="ativo" ${v.ativo ? 'checked' : ''} style="width:auto"> Ativo</label></div>
    ${campo('Desligado em', 'demissao', v.demissao, { tipo: 'date', cls: 'c3' })}
    ${campo('Observações', 'obs', v.obs, { tipo: 'area', cls: 'c6' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    let padrao = f.pad_sel === 'outro' ? (f.padrao_txt || '').replace(/[^01]/g, '') : (f.pad_sel || '');
    if (f.pad_sel === 'outro' && !padrao) { aviso('Digite o padrão com 1 e 0.', true); return false; }
    let ref = f.padrao_ref;
    if (padrao === '1111100' && ref) { const t = new Date(ref + 'T12:00:00'); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); ref = t.toISOString().slice(0, 10); }
    const { pad_sel, padrao_txt, ...d } = f;
    Object.assign(d, { nome: d.nome.toUpperCase(), padrao: padrao || null, padrao_ref: padrao ? ref : null, vt_dia: d.vt_dia == null ? null : +d.vt_dia, adicional_fixo: d.adicional_fixo == null ? 0 : +d.adicional_fixo, valor_regra: d.valor_regra == null ? null : +d.valor_regra });
    if (!d.ativo && !d.demissao) d.demissao = hojeISO();
    if (d.ativo) d.demissao = null;
    if (c) await grava('colab', 'update', d, { id: c.id }); else { const [n] = await grava('colab', 'insert', d); location.hash = `#/colaborador/${n.id}`; }
    aviso('Cadastro salvo.'); rota();
  });
  const f2 = $('#dlg-form'); const m = () => { $('.so-outro', f2).style.display = $('#f_pad_sel', f2).value === 'outro' ? '' : 'none'; }; $('#f_pad_sel', f2).onchange = m; m();
}

// ---------- equipe no Início ----------
function cartaoEquipeHoje() {
  const E = EQ(), ym = ymHoje(), d = +hojeISO().slice(8);
  const L = S.colab.filter(c => c.ativo && Regras.trabalha(E.plano(c, ym, d)));
  const porSetor = {}; L.forEach(c => { const s = c.cobre_setor || c.setor_id || 'Outros'; (porSetor[s] = porSetor[s] || []).push(c); });
  const aps = S.apont.filter(a => a.data === hojeISO());
  return `<div class="cartao"><h3>Equipe hoje</h3>${Object.keys(porSetor).length ? `<ul class="lista">${Object.entries(porSetor).map(([s, cs]) => `<li><b style="min-width:110px">${esc(s)}</b><span>${cs.map(c => esc(nome1(c)) + (E.turnoDia(c, ym, d) ? ` <small style="color:var(--soft)">${esc(E.turnoDia(c, ym, d))}</small>` : '')).join(', ')}</span></li>`).join('')}</ul>` : '<p class="vazio">Ninguém escalado hoje.</p>'}
    ${aps.length ? `<p class="dica">⚑ Hoje: ${aps.map(a => `${esc(nome1(C(a.colaborador_id)))} – ${SIG[a.tipo][0]}`).join('; ')}</p>` : ''}<p style="margin:8px 0 0"><a href="#/escala/${ym}">Abrir escala →</a></p></div>`;
}

// ---------- visão geral dos colaboradores ----------
function vPainelEquipe() {
  const E = EQ(), ym = ymHoje(), d = +hojeISO().slice(8);
  const ativosC = S.colab.filter(c => c.ativo), hoje = ativosC.filter(c => Regras.trabalha(E.plano(c, ym, d)));
  const apM = S.apont.filter(a => yms(a.data) === ym), dec = S.apont.filter(a => a.extras?.dec);
  const pend = S.trocas.filter(t => !t.compensada_por && !ehCompensacao(t));
  const T = E.totMes(ym), ymPg = Regras.addM(ym, 1);
  const ola = new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite';
  const aniv = ativosC.filter(c => c.nascimento && +c.nascimento.slice(5, 7) === +ym.slice(5)).sort((a, b) => a.nascimento.slice(8).localeCompare(b.nascimento.slice(8)));
  tela(`<div class="cabeca"><div><h1>${ola}, ${esc(S.perfil.nome)}</h1><p>Colaboradores · ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div></div>
  <div class="grade g4" style="margin-bottom:16px">
    <a class="kpi" href="#/equipe"><b>${ativosC.length}</b><span>colaboradores ativos</span></a>
    <a class="kpi" href="#/escala/${ym}"><b>${hoje.length}</b><span>trabalhando hoje</span></a>
    <a class="kpi ${apM.some(a => ['FI', 'AB'].includes(a.tipo)) ? 'alerta' : ''}" href="#/apontamentos/${ym}"><b>${apM.length}</b><span>apontamentos em ${MESES[+ym.slice(5) - 1]}</span></a>
    <a class="kpi" href="#/fechamento/${ym}"><b>${fMoeda(T.tot)}</b><span>pagamento previsto em ${MESES[+ymPg.slice(5) - 1]}</span></a></div>
  <div class="grade g3">${cartaoEquipeHoje()}${cartaoApontMes()}
    <div class="cartao"><h3>Para ficar de olho</h3><ul class="lista">
      ${dec.length ? `<li>⚖ <a href="#/apontamentos/${ym}">${dec.length} caso(s) para a doutora decidir</a></li>` : ''}
      ${pend.map(t => `<li>⇄ <a href="#/escala/${yms(t.data)}">${esc(nome1(C(t.sai_id)))} deve um plantão a ${esc(nome1(C(t.entra_id)))}</a><span class="dir">${fData(t.data)}</span></li>`).join('')}
      ${aniv.map(c => `<li>🎂 <a href="#/colaborador/${c.id}">${esc(nomeBonito(c.nome))}</a><span class="dir">dia ${c.nascimento.slice(8)}</span></li>`).join('')}
      ${!dec.length && !pend.length && !aniv.length ? '<li class="vazio">Nada pendente.</li>' : ''}</ul></div></div>`);
}


// ---------- impressão da escala (calendário) ----------
// 1ª folha: só o calendário, do tamanho que couber · 2ª folha: resumo do mês, feriados e a explicação da escala
function prepImpEsc() {
  const cal = document.querySelector('.cal'); if (!cal || !document.querySelector('.resumo-esc')) return false;
  document.body.classList.add('imp-esc');
  if (!document.getElementById('pg-esc')) { const st = document.createElement('style'); st.id = 'pg-esc'; st.textContent = '@page{size:A4 landscape;margin:8mm}'; document.head.appendChild(st); }
  cal.style.zoom = ''; cal.style.width = '1060px';
  const h = cal.scrollHeight, w = cal.scrollWidth; cal.style.width = '';
  cal.style.zoom = Math.min(1, 610 / Math.max(h, 1), 1060 / Math.max(w, 1));
  return true;
}
function fimImpEsc() { document.body.classList.remove('imp-esc'); const c = document.querySelector('.cal'); if (c) c.style.zoom = ''; const st = document.getElementById('pg-esc'); if (st) st.remove(); }
function imprimeEsc() { prepImpEsc(); setTimeout(() => print(), 50); }
addEventListener('beforeprint', () => { if (!document.body.classList.contains('imp-esc')) prepImpEsc(); });
addEventListener('afterprint', fimImpEsc);

// ---------- prestadores de serviço e pagamentos da equipe ----------
// Prestador = todo cadastro que não é CLT (equipe multi, folguistas/diaristas, jardineiro, PJ).
// Pagamentos avulsos da equipe (13º, férias, rescisão, VT, diárias) ficam na tabela de contas, com categoria de pessoal (CP_FOLHA),
// e não aparecem em Contas a Pagar. A pessoa é ligada pelo nome.
const ehPrest = c => !!c && c.tipo !== 'CLT';
const PCAT_EQ = ['Folha – salários', 'Folha – 13º', 'Férias', 'Rescisões', 'Vale-transporte', 'Folguistas e diárias', 'Prestadores (equipe multi)', 'Outros pagamentos da equipe'];
const PCAT_NOME = { 'Folha – salários': 'Salário / folha', 'Folha – 13º': '13º salário', 'Férias': 'Férias', 'Rescisões': 'Rescisão', 'Vale-transporte': 'Vale-transporte', 'Folguistas e diárias': 'Diárias (folguista)', 'Prestadores (equipe multi)': 'Prestador de serviço', 'Outros pagamentos da equipe': 'Outro' };
const normN = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const mesmaPessoa = (nome, c) => { const a = normN(nome), b = normN(c?.nome); return !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a)); };
const pagEquipe = () => S.contas.filter(x => CP_FOLHA.includes(x.categoria));
const pagosPessoa = c => pagEquipe().filter(x => mesmaPessoa(x.fornecedor, c)).sort((a, b) => (b.pago_em || b.vencimento || '').localeCompare(a.pago_em || a.vencimento || ''));
const grupoPrest = c => c.funcao === 'Gestão' ? 'Gestão' : (c.cobre_setor || /folguista|diarista/i.test(c.funcao || '')) ? 'Folguistas e diaristas' : /multi/i.test(c.funcao || '') && !/jardin/i.test((c.especialidade || '') + (c.obs || '')) ? 'Equipe multi' : 'Outros serviços';
const ORD_GP = ['Equipe multi', 'Folguistas e diaristas', 'Outros serviços', 'Gestão'];
const regraTxt = c => c.regra_pagamento ? `${fMoeda(c.valor_regra)} por ${{ hora: 'hora', dia: 'dia', mes: 'mês' }[c.regra_pagamento] || c.regra_pagamento}` : '—';
function sitPrestMes(c, ymPg) {
  const m = S.multi.find(x => x.mes === ymPg + '-01' && x.colaborador_id === c.id);
  if (m?.pago) return { ok: true, txt: `pago em ${fData(m.pago_em).slice(0, 5)}`, valor: m.valor };
  const av = pagosPessoa(c).filter(x => x.pago && yms(x.pago_em || x.vencimento) === ymPg);
  if (av.length) return { ok: true, txt: `pago em ${fData(av[0].pago_em || av[0].vencimento).slice(0, 5)}`, valor: av.reduce((s, x) => s + (+x.valor_pago || +x.valor || 0), 0) };
  let prev = m?.valor; try { if (prev == null && EQ().listaAv(Regras.addM(ymPg, -1)).some(x => x.id === c.id)) prev = EQ().linhaAv(c, Regras.addM(ymPg, -1)).valor; } catch (_) {}
  return { ok: false, txt: 'em aberto', valor: prev };
}
let prFiltro = { ativo: true };
function vPrestadores() {
  const ymPg = ymHoje(), ymT = Regras.addM(ymPg, -1);
  const L = S.colab.filter(c => ehPrest(c) && (prFiltro.ativo ? c.ativo : !c.ativo));
  const g = {}; L.forEach(c => (g[grupoPrest(c)] = g[grupoPrest(c)] || []).push(c));
  const sits = L.filter(c => c.ativo).map(c => sitPrestMes(c, ymPg));
  tela(`<div class="cabeca"><div><h1>Prestadores de serviço</h1><p>${S.colab.filter(c => ehPrest(c) && c.ativo).length} ativos · pagamento de ${MESES[+ymPg.slice(5) - 1]} (serviços de ${MESES[+ymT.slice(5) - 1]})</p></div>
    <div class="acoes"><a class="btn" href="#/fechamento/${ymT}">Valores do mês (Fechamento)</a><button class="btn principal" id="p-novo">+ Novo prestador</button></div></div>
  <div class="grade g3" style="margin-bottom:14px"><div class="kpi"><b>${sits.filter(s => s.ok).length}/${sits.length}</b><span>já receberam em ${MESES[+ymPg.slice(5) - 1]}</span></div>
    <div class="kpi"><b>${fMoeda(sits.filter(s => s.ok).reduce((a, s) => a + (+s.valor || 0), 0))}</b><span>pago em ${MESES[+ymPg.slice(5) - 1]}</span></div>
    <div class="kpi ${sits.some(s => !s.ok && +s.valor) ? 'alerta' : ''}"><b>${fMoeda(sits.filter(s => !s.ok).reduce((a, s) => a + (+s.valor || 0), 0))}</b><span>ainda a pagar</span></div></div>
  <div class="filtros"><div class="chips"><button class="chip ${prFiltro.ativo ? 'on' : ''}" data-pa="1">Ativos</button><button class="chip ${!prFiltro.ativo ? 'on' : ''}" data-pa="0">Encerrados</button></div></div>
  ${Object.keys(g).sort((a, b) => (ORD_GP.indexOf(a) + 9) % 9 - (ORD_GP.indexOf(b) + 9) % 9).map(k => `<div class="cartao" style="margin-top:14px"><h3>${esc(k)} <small style="color:var(--soft);font-weight:400">(${g[k].length})</small></h3><div class="rolagem"><table class="tab">
    <thead><tr><th>Nome</th><th>O que faz</th><th>Valor</th><th>Recebe por</th><th>Contrato</th><th>Pix</th><th>${MESES[+ymPg.slice(5) - 1]}</th></tr></thead><tbody>
    ${g[k].sort((a, b) => a.nome.localeCompare(b.nome)).map(c => { const s = sitPrestMes(c, ymPg), x = c.extras || {};
      return `<tr class="click" data-p="${c.id}"><td><b>${esc(nomeBonito(c.nome))}</b></td><td>${esc(c.especialidade || c.funcao || '')}${x.horario ? `<small class="d">${esc(x.horario)}</small>` : ''}</td><td>${regraTxt(c)}</td><td>${esc(x.forma || '—')}</td><td>${esc(x.contrato || '—')}</td><td>${esc(c.pix || '—')}</td>
      <td>${s.ok ? `<span class="selo s-ok">✓ ${s.txt}</span>` : `<span class="selo s-cinza">${s.txt}</span>`}${+s.valor ? `<small class="d">${fMoeda(s.valor)}</small>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`).join('') || '<p class="vazio">Nenhum prestador.</p>'}
  <p class="dica">Os valores de cada mês (dias e horas trabalhados) são calculados em <a href="#/fechamento/${ymT}">Fechamento</a>. Lá você marca como pago e gera o recibo.</p>`);
  $$('[data-p]').forEach(tr => tr.onclick = () => location.hash = `#/prestador/${tr.dataset.p}`);
  $$('[data-pa]').forEach(b => b.onclick = () => { prFiltro.ativo = b.dataset.pa === '1'; rota(); });
  $('#p-novo').onclick = () => dlgPrest(null);
}
function vPrestador(id) {
  const c = C(id); if (!c) { tela('<div class="cartao">Prestador não encontrado. <a href="#/prestadores">Voltar</a></div>'); return; }
  const x = c.extras || {};
  const mul = S.multi.filter(m => m.colaborador_id === c.id && (+m.valor || m.pago)).sort((a, b) => b.mes.localeCompare(a.mes));
  const av = pagosPessoa(c);
  const linhas = [...mul.map(m => ({ d: m.pago_em || m.mes, desc: `Serviços de ${ymNomeE(Regras.addM(m.mes.slice(0, 7), -1))}` + (m.dias || m.horas ? ` (${[m.dias ? m.dias + ' dias' : '', m.horas ? m.horas + 'h' : ''].filter(Boolean).join(', ')})` : ''), v: m.valor, pago: m.pago, rec: Regras.addM(m.mes.slice(0, 7), -1) })),
    ...av.map(p => ({ d: p.pago_em || p.vencimento, desc: (PCAT_NOME[p.categoria] || p.categoria) + (p.descricao ? ' · ' + p.descricao : ''), v: p.valor_pago || p.valor, pago: p.pago, id: p.id }))].sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  tela(`<p style="margin:0 0 10px"><a href="#/prestadores">← Prestadores</a></p>
  <div class="ficha-topo"><span class="av grande">${esc(iniciais(c.nome))}</span><div class="info"><h1>${esc(nomeBonito(c.nome))}</h1>
    <div class="linha"><span class="selo s-cinza">Prestador · ${esc(c.tipo)}</span>${c.ativo ? '' : '<span class="selo s-atr">Encerrado</span>'}<span>${esc(c.especialidade || c.funcao || '')}</span>${c.admissao ? `<span>· desde ${fData(c.admissao)}</span>` : ''}</div></div>
    <div class="acoes"><button class="btn" id="p-pag">+ Lançar pagamento</button><button class="btn principal" id="p-edita">Editar cadastro</button></div></div>
  <div class="grade g2">
    <div class="cartao"><h3>Cadastro</h3><div class="dados">${[['O que faz', c.especialidade || c.funcao], ['CPF / CNPJ', c.cpf], ['Pix', c.pix], ['Telefone', c.telefone], ['Endereço', c.endereco], ['Dias e horário', x.horario], ['Valor', regraTxt(c)], ['Recebe por', x.forma], ['Contrato', x.contrato], ['Observações', c.obs]].map(([t, v]) => item(t, v)).join('')}</div></div>
    <div class="cartao"><h3>Pagamentos</h3><ul class="lista">${linhas.map(l => `<li ${l.id ? `class="click" data-pg="${l.id}"` : ''}><span>${fData(l.d)}</span><span>${esc(l.desc)}</span><span class="dir"><b>${fMoeda(l.v)}</b><br>${l.pago ? '<span class="selo s-ok">pago</span>' : '<span class="selo s-cinza">em aberto</span>'}${l.rec && l.pago ? ` <button class="btn peq" data-rec="${l.rec}">🧾 Recibo</button>` : ''}</span></li>`).join('') || '<li class="vazio">Nenhum pagamento lançado.</li>'}</ul></div>
  </div>`);
  $('#p-edita').onclick = () => dlgPrest(c);
  $('#p-pag').onclick = () => dlgPagEq(null, { pessoa: c.id, categoria: c.cobre_setor ? 'Folguistas e diárias' : 'Prestadores (equipe multi)' });
  $$('[data-pg]').forEach(li => li.onclick = () => dlgPagEq(S.contas.find(z => z.id === li.dataset.pg)));
  $$('[data-rec]').forEach(b => b.onclick = e => { e.stopPropagation(); abreRecibos([c.id], b.dataset.rec); });
}
function dlgPrest(c) {
  const v = c || { tipo: 'Avulso', ativo: true, funcao: 'Equipe multi', extras: {} }, x = v.extras || {};
  const FUN = ['Equipe multi', 'Serviços gerais', 'Gestão', ...S.setores.map(s => 'Folguista – ' + s.id)]; if (v.funcao && !FUN.includes(v.funcao)) FUN.push(v.funcao);
  abreDialogo(`<h2>${c ? 'Editar prestador' : 'Novo prestador de serviço'}</h2><div class="form">
    ${campo('Nome completo', 'nome', v.nome, { cls: 'c4', obrig: true })}${campo('Vínculo', 'tipo', v.tipo, { cls: 'c2', opcoes: [['Avulso', 'Autônomo (recibo)'], ['PJ', 'PJ / MEI (nota)'], ['Multi', 'Equipe multi']] })}
    ${campo('Grupo', 'funcao', v.funcao, { cls: 'c3', opcoes: FUN })}${campo('O que faz', 'especialidade', v.especialidade, { cls: 'c3', extra: 'placeholder="Nutricionista, jardineiro…"' })}
    ${campo('CPF ou CNPJ', 'cpf', v.cpf, { cls: 'c3' })}${campo('Pix', 'pix', v.pix, { cls: 'c3' })}
    ${campo('Telefone', 'telefone', v.telefone, { cls: 'c3' })}${campo('Início', 'admissao', v.admissao, { tipo: 'date', cls: 'c3' })}
    ${campo('Endereço', 'endereco', v.endereco, { cls: 'c6' })}
    ${campo('Dias e horário', 'horario', x.horario, { cls: 'c6', extra: 'placeholder="Quintas, das 8h às 13h"' })}
    ${campo('Recebe', 'regra_pagamento', v.regra_pagamento, { cls: 'c2', opcoes: [['', '—'], ['hora', 'por hora'], ['dia', 'por dia'], ['mes', 'por mês']] })}${campo('Valor (R$)', 'valor_regra', v.valor_regra, { tipo: 'number', cls: 'c2', extra: 'step="0.01"' })}
    ${campo('Recebe por', 'forma', x.forma, { cls: 'c2', opcoes: ['', 'Recibo', 'Nota fiscal', 'Outro'] })}
    ${campo('Contrato', 'contrato', x.contrato, { cls: 'c3', opcoes: ['', 'Assinado', 'Em elaboração', 'Não tem'] })}
    <div class="c3"><label>&nbsp;</label><label><input type="checkbox" name="ativo" ${v.ativo ? 'checked' : ''} style="width:auto"> Ativo</label></div>
    ${campo('Observações', 'obs', v.obs, { tipo: 'area', cls: 'c6' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const { horario, forma, contrato, ...d } = f;
    Object.assign(d, { nome: d.nome.toUpperCase(), valor_regra: d.valor_regra == null ? null : +d.valor_regra, extras: { ...(v.extras || {}), horario: horario || null, forma: forma || null, contrato: contrato || null } });
    if (/^Folguista – /.test(d.funcao)) d.cobre_setor = d.funcao.replace('Folguista – ', ''); else if (c?.cobre_setor && !/^Folguista/.test(d.funcao)) d.cobre_setor = null;
    if (!d.ativo && !v.demissao) d.demissao = hojeISO(); if (d.ativo) d.demissao = null;
    if (c) await grava('colab', 'update', d, { id: c.id }); else { const [n] = await grava('colab', 'insert', d); location.hash = `#/prestador/${n.id}`; }
    aviso('Cadastro salvo.'); rota();
  });
}
function dlgPagEq(p, pre = {}) {
  const pes = p ? (S.colab.find(c => mesmaPessoa(p.fornecedor, c))?.id || '') : (pre.pessoa || '');
  const v = p || { categoria: pre.categoria || 'Folha – 13º', vencimento: hojeISO(), pago: true };
  const ops = [['', '— Várias pessoas / folha toda —'], ...S.colab.slice().sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome)).map(c => [c.id, nomeBonito(c.nome) + (c.ativo ? '' : ' (desligado)')])];
  abreDialogo(`<h2>${p ? 'Pagamento da equipe' : 'Lançar pagamento da equipe'}</h2><p class="dica" style="margin-top:-6px">13º, férias, rescisão, vale-transporte, diárias e outros pagamentos de pessoal. Não aparecem em Contas a Pagar.</p><div class="form">
    ${campo('Pessoa', 'pessoa', pes, { cls: 'c4', opcoes: ops })}${campo('Tipo', 'categoria', v.categoria, { cls: 'c2', opcoes: PCAT_EQ.map(k => [k, PCAT_NOME[k]]) })}
    ${campo('Descrição', 'descricao', v.descricao, { cls: 'c6', extra: 'placeholder="Ex.: 2ª parcela do 13º, VT de 14/12 a 07/01"' })}
    ${campo('Data do pagamento', 'vencimento', v.pago_em || v.vencimento, { tipo: 'date', cls: 'c2', obrig: true })}${campo('Valor (R$)', 'valor', v.valor_pago || v.valor, { tipo: 'number', cls: 'c2', obrig: true, extra: 'step="0.01"' })}
    <div class="c2"><label>&nbsp;</label><label><input type="checkbox" name="pago" ${v.pago ? 'checked' : ''} style="width:auto"> Já foi pago</label></div>
    ${campo('Pago por / conta', 'conta', v.conta, { cls: 'c3', extra: 'placeholder="Dra. Rebeca, conta da empresa…"' })}${campo('Comprovante', 'comprovante', v.comprovante, { cls: 'c3', extra: 'placeholder="Onde está o comprovante"' })}
    ${campo('Observações', 'obs', v.obs, { tipo: 'area', cls: 'c6' })}</div>
    <div class="rodape-form">${p ? '<button class="btn perigo" id="pg-apaga" style="margin-right:auto">Apagar</button>' : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const c = C(f.pessoa); const val = +f.valor;
    const d = { fornecedor: c ? nomeBonito(c.nome) : (f.descricao || PCAT_NOME[f.categoria]), categoria: f.categoria, descricao: f.descricao || null, documento: 'Pix', competencia: f.vencimento.slice(0, 7) + '-01', vencimento: f.vencimento, valor: val,
      pago: !!f.pago, pago_em: f.pago ? f.vencimento : null, valor_pago: f.pago ? val : null, conta: f.conta || null, comprovante: f.comprovante || null, obs: f.obs || null };
    if (p) await grava('contas', 'update', d, { id: p.id }); else await grava('contas', 'insert', { ...d, recorrente: null });
    aviso('Pagamento salvo.'); rota();
  });
  if (p) $('#pg-apaga').onclick = async e => { e.preventDefault(); if (!confirm('Apagar este pagamento?')) return; try { await grava('contas', 'delete', null, { id: p.id }); $('#dlg').close(); aviso('Pagamento apagado.'); rota(); } catch (er) { erroBanco(er); } };
}
let pgFiltro = { cat: '' };
function vPagEquipe(ymP) {
  const ym = ymOk(ymP), E = EQ(), ymT = Regras.addM(ym, -1);
  const L = pagEquipe().filter(x => yms(x.pago_em || x.vencimento || '') === ym && (!pgFiltro.cat || x.categoria === pgFiltro.cat)).sort((a, b) => (a.pago_em || a.vencimento).localeCompare(b.pago_em || b.vencimento));
  const tot = {}; pagEquipe().filter(x => yms(x.pago_em || x.vencimento || '') === ym).forEach(x => tot[x.categoria] = (tot[x.categoria] || 0) + (+x.valor_pago || +x.valor || 0));
  let folha = 0; try { folha = E.totMes(ymT).tot; } catch (_) {}
  tela(`<div class="cabeca"><div><h1>Pagamentos da equipe</h1><p>${ymNomeE(ym)} · 13º, férias, rescisões, vale-transporte e diárias (o salário do mês fica em <a href="#/fechamento/${ymT}">Fechamento</a>)</p></div>
    <div class="acoes"><a class="btn" href="#/pagamentos-equipe/${Regras.addM(ym, -1)}">← ${MESES[+Regras.addM(ym, -1).slice(5) - 1]}</a><a class="btn" href="#/pagamentos-equipe/${Regras.addM(ym, 1)}">${MESES[+Regras.addM(ym, 1).slice(5) - 1]} →</a><button class="btn principal" id="pg-novo">+ Lançar pagamento</button></div></div>
  <div class="grade g4" style="margin-bottom:14px"><a class="kpi" href="#/fechamento/${ymT}"><b>${fMoeda(folha)}</b><span>salários e extras (Fechamento)</span></a>
    ${['Folha – 13º', 'Férias', 'Rescisões'].map(k => `<div class="kpi"><b>${fMoeda(tot[k] || 0)}</b><span>${PCAT_NOME[k]}</span></div>`).join('')}</div>
  <div class="filtros"><div class="chips"><button class="chip ${!pgFiltro.cat ? 'on' : ''}" data-pc="">Todos</button>${PCAT_EQ.filter(k => tot[k] || pgFiltro.cat === k).map(k => `<button class="chip ${pgFiltro.cat === k ? 'on' : ''}" data-pc="${k}">${PCAT_NOME[k]} · ${fMoeda(tot[k] || 0)}</button>`).join('')}</div></div>
  <div class="cartao"><div class="rolagem"><table class="tab"><thead><tr><th>Data</th><th>Pessoa</th><th>Tipo</th><th>Descrição</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>
  ${L.map(x => { const c = S.colab.find(z => mesmaPessoa(x.fornecedor, z)); return `<tr class="click" data-pg="${x.id}"><td>${fData(x.pago_em || x.vencimento)}</td><td>${c ? `<a href="#/colaborador/${c.id}">${esc(nomeBonito(c.nome))}</a>` : esc(x.fornecedor)}</td><td>${esc(PCAT_NOME[x.categoria] || x.categoria)}</td><td>${esc(x.descricao || '')}</td><td class="num"><b>${fMoeda(x.valor_pago || x.valor)}</b></td><td>${x.pago ? '<span class="selo s-ok">pago</span>' : '<span class="selo s-cinza">em aberto</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Nenhum pagamento lançado neste mês.</td></tr>'}
  </tbody><tfoot><tr><th colspan="4">Total</th><th class="num">${fMoeda(L.reduce((s, x) => s + (+x.valor_pago || +x.valor || 0), 0))}</th><th></th></tr></tfoot></table></div></div>`);
  $$('[data-pc]').forEach(b => b.onclick = () => { pgFiltro.cat = b.dataset.pc; rota(); });
  $$('tr[data-pg]').forEach(tr => tr.onclick = e => { if (e.target.closest('a')) return; dlgPagEq(S.contas.find(z => z.id === tr.dataset.pg)); });
  $('#pg-novo').onclick = () => dlgPagEq(null);
}
function cartaoPagPessoa(c) {
  const E = EQ(), hj = ymHoje();
  const meses = [0, 1, 2, 3].map(i => Regras.addM(hj, -1 - i)).map(ymT => { let l = null; try { l = E.linha(c, ymT); } catch (_) {} return { ymT, l }; }).filter(m => m.l && m.l.total > 0.004);
  const av = pagosPessoa(c);
  return `<div class="cartao"><h3>Pagamentos <button class="btn peq dir" id="c-pag" style="float:right">+ Lançar</button></h3><ul class="lista">
    ${meses.map(m => `<li><span>Salário de ${ymNomeE(m.ymT)}</span><span class="dir"><b>${fMoeda(m.l.total)}</b><br>${m.l.pago ? '<span class="selo s-ok">pago</span>' : `<a href="#/fechamento/${m.ymT}" class="selo s-cinza">em aberto</a>`}</span></li>`).join('')}
    ${av.map(p => `<li class="click" data-pg="${p.id}"><span>${fData(p.pago_em || p.vencimento)}</span><span>${esc(PCAT_NOME[p.categoria] || p.categoria)}${p.descricao ? ' · ' + esc(p.descricao) : ''}</span><span class="dir"><b>${fMoeda(p.valor_pago || p.valor)}</b><br>${p.pago ? '<span class="selo s-ok">pago</span>' : '<span class="selo s-cinza">em aberto</span>'}</span></li>`).join('')}
    ${!meses.length && !av.length ? '<li class="vazio">Nenhum pagamento.</li>' : ''}</ul>
    ${!c.ativo ? `<p class="dica">Desligado${c.demissao ? ' em ' + fData(c.demissao) : ''}. Lance a rescisão com "+ Lançar" (tipo Rescisão).</p>` : ''}</div>`;
}
function ligaPagPessoa(c) {
  const b = $('#c-pag'); if (b) b.onclick = () => dlgPagEq(null, { pessoa: c.id, categoria: c.ativo ? 'Folha – 13º' : 'Rescisões' });
  $$('li[data-pg]').forEach(li => li.onclick = () => dlgPagEq(S.contas.find(z => z.id === li.dataset.pg)));
}

// ---------- termo de recebimento do Regimento Interno (modelo da franquia, já preenchido) ----------
// O modelo (PDF com campos) fica em modelos/termo-regimento-colaborador.pdf. A parte da empresa sai com os dados da gestora cadastrada.
let _pdfLib = null;
async function carregaPdfLibDocs() {
  if (_pdfLib) return _pdfLib;
  try { _pdfLib = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm'); } catch (_) { throw new Error('Não consegui carregar o gerador de PDF. Confira a internet.'); }
  return _pdfLib;
}
// Documentos da franquia: cada modelo é um PDF com campos, guardado em modelos/. "empresa" preenche a parte da casa; "pessoa" preenche os dados do colaborador (opcional).
const fCPF = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : (v || ''); };
const UNID = 'São José dos Campos';
const hojeDoc = () => { const h = new Date(); return { d: String(h.getDate()), m: MESES[h.getMonth()], a: String(h.getFullYear()) }; };
const gestora = () => S.colab.find(x => x.ativo && x.funcao === 'Gestão') || {};
const DOCS_FRANQUIA = [
  { id: 'regimento-colab', titulo: 'Termo de recebimento do Regimento Interno – Colaborador', desc: 'Versão 2025/2026. O colaborador assina que recebeu o Regimento Interno; a casa assina que entregou.', arquivo: 'modelos/termo-regimento-colaborador.pdf',
    empresa: set => { const g = gestora(); set('Nome', nomeBonito(g.nome || '')); set('CPF', fCPF(g.cpf)); set('Função', 'Gestora da unidade'); set('Texto4', 'São José dos Campos'); const hj = new Date(); set('Texto5', String(hj.getDate())); set('Texto6', MESES[hj.getMonth()]); set('Texto7', String(hj.getFullYear())); },
    pessoa: (set, c) => { set('Texto1', nomeBonito(c.nome)); set('Texto2', c.rg); set('Texto3', fCPF(c.cpf)); },
    fonte: { Nome: 9, CPF: 9, 'Função': 9 } },
  { id: 'integracao-colab', titulo: 'Integração de colaboradores CLT – Termo de ciência', desc: 'Versão 2025/2026. Material da integração (11 páginas) com o termo de ciência na página 2, que o colaborador assina.', arquivo: 'modelos/integracao-colaboradores-clt.pdf',
    empresa: set => { const g = gestora(), hj = hojeDoc(); set('UNIDADE', UNID); set('Texto4', UNID); set('Texto5', UNID); set('Texto6', hj.d); set('Texto7', hj.m); set('Texto8', hj.a); set('Texto9', nomeBonito(g.nome || '')); set('Texto12', fCPF(g.cpf)); set('Texto13', 'Gestora da unidade'); },
    pessoa: (set, c) => { set('Texto1', nomeBonito(c.nome)); set('Texto2', c.rg); set('Texto3', fCPF(c.cpf)); },
    fonte: { Texto9: 9, Texto12: 9, Texto13: 9 } },
  { id: 'sigilo-colab', titulo: 'Termo de compromisso, sigilo e confidencialidade', desc: 'Dados da empresa (razão social, endereço e CNPJ) já preenchidos; o colaborador e a casa assinam na página 3.', arquivo: 'modelos/termo-sigilo-colaborador.pdf',
    empresa: set => { const g = gestora(), hj = hojeDoc(); set('Terça da Serra Unidade', UNID); set('Razão social 1', 'Galibert Aquino Instituição para Idosos LTDA'); set('Com sede no endereço', 'Avenida Barão do Rio Branco, 264 – Jardim Esplanada'); set('Razão social 2', 'São José dos Campos/SP – CEP 12242-800'); set('CNPJ', '45.875.136/0001-83');
      set('undefined_3', UNID); set('undefined_4', hj.d); set('de', hj.m); set('de_2', hj.a); set('Nome_2', nomeBonito(g.nome || '')); set('Função', 'Gestora da unidade'); },
    pessoa: (set, c) => { set('Nome', nomeBonito(c.nome)); set('RG', c.rg); set('CPF', fCPF(c.cpf)); const [a, m, d] = String(c.admissao || '').split('-'); if (a) { set('Data de Admissão', d); set('undefined', m); set('undefined_2', a); } },
    fonte: { 'Terça da Serra Unidade': 9, 'Razão social 1': 9, 'Razão social 2': 9, 'Com sede no endereço': 9, CNPJ: 9, Nome: 9, RG: 9, CPF: 9, 'Data de Admissão': 9, undefined: 9, undefined_2: 9, undefined_3: 9, undefined_4: 9, de: 9, de_2: 9, Nome_2: 9, 'Função': 9 } },
  { id: 'epi-colab', titulo: 'Ficha de controle de recebimento de EPIs', desc: 'Empresa e data já preenchidas; com o colaborador escolhido, sai também nome, admissão e função. Os EPIs entregues são anotados à mão na tabela.', arquivo: 'modelos/ficha-controle-epis.pdf',
    empresa: set => { const hj = hojeDoc(); set('EMPRESA', 'Terça da Serra SJC – Galibert Aquino Instituição para Idosos LTDA – CNPJ 45.875.136/0001-83'); set('Local  data', UNID); set('undefined', hj.d); set('de', hj.m); set('undefined_2', hj.a); },
    pessoa: (set, c) => { set('COLABORADOR', nomeBonito(c.nome)); set('DATA DE ADMISSÃO', c.admissao ? fData(c.admissao) : ''); set('FUNÇÃO', c.funcao || ''); },
    fonte: { EMPRESA: 9, COLABORADOR: 10, 'DATA DE ADMISSÃO': 10, 'FUNÇÃO': 10, 'Local  data': 10, undefined: 10, de: 10, undefined_2: 10 } },
  { id: 'uniforme-colab', titulo: 'Comprovante de recebimento de uniforme', desc: 'Unidade e data já preenchidas; com o colaborador escolhido, sai também o nome. Tamanhos e quantidades são marcados à mão.', arquivo: 'modelos/recibo-uniforme.pdf',
    // este modelo não tem campos: o texto é escrito por cima das linhas
    empresa: (set, txt) => { const hj = hojeDoc(); txt(UNID, 412, 742); txt(UNID, 143, 445); txt(hj.d, 308, 445); txt(hj.m, 356, 445); txt(hj.a, 492, 445); },
    pessoa: (set, c, txt) => { txt(nomeBonito(c.nome), 84, 757); } },
  { id: 'imagem-monitoramento', titulo: 'Termo de autorização de uso de imagem e dados pessoais', desc: 'Autorização para as câmeras do monitoramento. Dados da unidade franqueada e da representante já preenchidos; com o colaborador, sai também nome, RG, CPF e endereço.', arquivo: 'modelos/autorizacao-uso-imagem-colaborador.pdf',
    empresa: set => { const g = gestora(), hj = hojeDoc(); set('Nome Empresarial', 'Galibert Aquino Instituição para Idosos LTDA'); set('CNPJ', '45.875.136/0001-83'); set('Endereço_2', 'Avenida Barão do Rio Branco, 264 – Jardim Esplanada – CEP 12242-800'); set('CidadeUF_2', 'São José dos Campos/SP');
      set('Representante', nomeBonito(g.nome || '') + ' – Gestora da unidade'); set('RG_2', g.rg); set('CPF_2', fCPF(g.cpf)); set('undefined', UNID); set('de', hj.d); set('de_2', hj.m); set('undefined_2', hj.a); },
    pessoa: (set, c) => { set('Nome', nomeBonito(c.nome)); set('RG', c.rg); set('CPF', fCPF(c.cpf)); const e = partesEnd(c.endereco); set('Endereço', e.end); set('CidadeUF', e.cid); },
    fonte: { 'Endereço': 9, 'Endereço_2': 9 } },
  { id: 'imagem-marketing', titulo: 'Cessão de uso de imagem e dados pessoais para fins de marketing', desc: 'Para uso de fotos e vídeos do colaborador na divulgação da casa. Dados da empresa (cessionário) e data já preenchidos; com o colaborador, sai também nome, RG e CPF. Testemunhas assinam à mão.', arquivo: 'modelos/cessao-imagem-marketing-colaborador.pdf',
    empresa: set => { const hj = hojeDoc(); set('inscrito no CNPJ sob o', 'Galibert Aquino Instituição para Idosos LTDA (Terça da Serra SJC)'); set('com sede na', '45.875.136/0001-83'); set('undefined', 'Avenida Barão do Rio Branco, 264 –'); set('doravante denominado CESSIONÁRIO', 'Jardim Esplanada – São José dos Campos/SP');
      set('undefined_2', UNID); set('undefined_3', hj.d); set('de', hj.m); set('de_2', hj.a); },
    pessoa: (set, c) => { set('portadora do', nomeBonito(c.nome)); set('inscrito no CPF sob o n', c.rg); set('colaborador do Terça da Serra Residencial Sênior doravante', fCPF(c.cpf)); },
    fonte: { 'inscrito no CNPJ sob o': 9, 'com sede na': 9, undefined: 8, 'doravante denominado CESSIONÁRIO': 8, 'portadora do': 10, 'inscrito no CPF sob o n': 10, 'colaborador do Terça da Serra Residencial Sênior doravante': 10 } }
];
// separa "Rua X, 10 – Bairro – Cidade/UF – CEP" em endereço e cidade/UF
const partesEnd = t => { const p = String(t || '').split(/\s+[–-]\s+/), i = p.findIndex(x => /\/[A-Z]{2}$/.test(x.trim())); if (i < 0) return { end: t || '', cid: '' }; const cid = p.splice(i, 1)[0]; return { end: p.join(' – '), cid }; };
async function geraDocFranquia(doc, c) {
  const L = await carregaPdfLibDocs();
  const bytes = await (await fetch(doc.arquivo + '?v=1')).arrayBuffer();
  const pdf = await L.PDFDocument.load(bytes), form = pdf.getForm();
  const set = (k, v) => { try { const f = form.getTextField(k); f.setText(v || ''); if (doc.fonte && doc.fonte[k]) f.setFontSize(doc.fonte[k]); } catch (_) {} };
  const fonte = await pdf.embedFont(L.StandardFonts.Helvetica), pg = pdf.getPages()[0];
  const txt = (v, x, y, t = 10) => { if (v) pg.drawText(String(v), { x, y, size: t, font: fonte, color: L.rgb(0.1, 0.1, 0.35) }); };
  doc.empresa(set, txt); if (c && doc.pessoa) doc.pessoa(set, c, txt);
  return URL.createObjectURL(new Blob([await pdf.save()], { type: 'application/pdf' }));
}
async function abreDocFranquia(id, cid) {
  const doc = DOCS_FRANQUIA.find(d => d.id === id), c = cid ? C(cid) : null;
  abreDialogo(`<h2>${esc(doc.titulo)}</h2><p class="dica" style="margin-top:-6px">${c ? esc(nomeBonito(c.nome)) : 'Sem colaborador: só a parte da empresa preenchida'}</p><div id="doc-area" style="height:65vh;display:flex;align-items:center;justify-content:center">Gerando o documento…</div>
    <div class="rodape-form"><button class="btn" data-fechar>Fechar</button><a class="btn principal" id="doc-baixa" style="pointer-events:none;opacity:.5">⬇ Baixar PDF</a></div>`, () => {});
  $('#dlg').style.width = 'min(980px,96vw)'; const fecha = () => { $('#dlg').style.width = ''; $('#dlg').removeEventListener('close', fecha); }; $('#dlg').addEventListener('close', fecha);
  try {
    const url = await geraDocFranquia(doc, c);
    $('#doc-area').innerHTML = `<iframe src="${url}" style="width:100%;height:100%;border:1px solid var(--line);border-radius:8px"></iframe>`;
    const a = $('#doc-baixa'); a.href = url; a.download = doc.titulo.split('–')[0].trim() + (c ? ' - ' + nomeBonito(c.nome) : '') + '.pdf'; a.style.pointerEvents = ''; a.style.opacity = '';
    if (c && doc.pessoa && doc.pedeDoc !== false && !/uniforme|epi/.test(doc.id) && (!c.rg || !c.cpf)) aviso('Falta ' + [!c.rg ? 'RG' : '', !c.cpf ? 'CPF' : ''].filter(Boolean).join(' e ') + ' no cadastro de ' + nome1(c) + '. Dá para digitar direto no PDF antes de imprimir.', true);
  } catch (e) { $('#doc-area').textContent = 'Não foi possível gerar o documento: ' + e.message; }
}
function vDocsFranquia() {
  const L = S.colab.filter(c => c.ativo && !ehPrest(c)).sort((a, b) => a.nome.localeCompare(b.nome));
  tela(`<div class="cabeca"><div><h1>Documentos da franquia</h1><p>Documentos admissionais que a franquia exige. A parte da empresa já sai preenchida; escolha o colaborador se quiser os dados dele também.</p></div></div>
  <div class="grade g2">${DOCS_FRANQUIA.map(d => `<div class="cartao"><h3>📄 ${esc(d.titulo)}</h3><p class="dica" style="margin-top:-6px">${esc(d.desc)}</p>
    <div class="form" style="margin-top:8px">${campo('Colaborador (opcional)', 'p_' + d.id, '', { cls: 'c4', opcoes: [['', '— em branco —'], ...L.map(c => [c.id, nomeBonito(c.nome)])] })}
    <div class="c2"><label>&nbsp;</label><button class="btn principal" data-doc="${d.id}">Abrir preenchido</button></div></div></div>`).join('')}</div>
  <p class="dica">Os modelos são os da franquia (Yungas). Quando a franquia mudar a versão de algum documento, é só pedir para trocar o modelo aqui.</p>`);
  $$('[data-doc]').forEach(b => b.onclick = () => abreDocFranquia(b.dataset.doc, $('#f_p_' + b.dataset.doc)?.value || ''));
}
