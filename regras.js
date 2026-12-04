'use strict';
/* Regras da equipe: padrão de escala, apontamentos e cálculo do fechamento.
Mesmas regras do Painel dos Colaboradores (versão local), agora com ESCALA (planejado) e APONTAMENTOS (o que aconteceu) separados.
Plantão/dia extra é um APONTAMENTO (tipo E), não uma marcação na escala. Marcações antigas de extra na escala continuam valendo para os meses antigos.
Arquivo sem tela: roda no navegador e nos testes. */
(function (raiz) {
const pad2 = n => String(n).padStart(2, '0');
const diasMes = ym => { const [a, m] = ym.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const addM = (s, n) => { let [a, m] = s.slice(0, 7).split('-').map(Number); m += n; while (m > 12) { m -= 12; a++; } while (m < 1) { m += 12; a--; } return a + '-' + pad2(m); };
const dataDe = (ym, d) => ym + '-' + pad2(d);
const utc = iso => { const [a, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(a, m - 1, d); };
const diaSemana = (ym, d) => new Date(utc(dataDe(ym, d))).getUTCDay();
const r2 = v => Math.round(v * 100) / 100;
const ORD = ['Enfermeira', 'Gestão', 'Cuidador', 'Folguista', 'Ferista', 'Cuidador Diurno', 'Cuidador Noturno', 'Cozinha', 'Limpeza'];
const CAT_ESC = ['Folguista', 'Ferista']; // categorias de cuidador (a escala é lançada mês a mês)
const PLANO = ['P', 'E', 'X', 'FE', 'AF']; // o que a escala guarda ('E' só em meses antigos)
const APONT_DIA = ['FI', 'FJ', 'AT', 'AB']; // apontamentos que mudam o dia no fechamento
const Regras_CAT_CUID = c => c.setor_id === 'Cuidadores';
const trabalha = k => k === 'P' || k === 'Pp' || k === 'E' || k === 'AT';

function cria(base) {
const E = { R: Object.assign({ vtDia: 13, cesta: 0, bonus: 0, hPl: 12, intervalo: 1, ferSemExtra: ['Limpeza e Lavanderia'] }, base.R || {}) };
E.colab = base.colab || [];
E.C = id => E.colab.find(c => c.id === id);
E.esc = new Map(); (base.escala || []).forEach(r => E.esc.set(r.colaborador_id + '|' + r.data, r));
E.ap = new Map(); (base.apont || []).forEach(a => { const k = a.colaborador_id + '|' + a.data; if (!E.ap.has(k)) E.ap.set(k, []); E.ap.get(k).push(a); });
E.fer = new Map(); (base.feriados || []).forEach(f => E.fer.set(f.data, f));
E.tm = new Map(); (base.escalaMes || []).forEach(t => E.tm.set(t.mes.slice(0, 7) + '|' + t.colaborador_id, t));
E.fech = new Map(); (base.fech || []).forEach(f => E.fech.set(f.mes.slice(0, 7) + '|' + f.colaborador_id, f));
E.multi = new Map(); (base.multi || []).forEach(f => E.multi.set(f.mes.slice(0, 7) + '|' + f.colaborador_id, f));
E.fechado = new Set((base.fechMeses || []).filter(m => m.fechado).map(m => m.mes.slice(0, 7)));

const row = (c, ym, d) => E.esc.get(c.id + '|' + dataDe(ym, d)) || null;
const aps = (c, ym, d) => E.ap.get(c.id + '|' + dataDe(ym, d)) || [];
const apDia = (c, ym, d) => aps(c, ym, d).find(a => APONT_DIA.includes(a.tipo)) || null;
const extrasAp = (c, ym, d) => aps(c, ym, d).filter(a => a.tipo === 'E'); // plantões/dias extras lançados como apontamento
const feriado = (ym, d) => E.fer.get(dataDe(ym, d)) || null;

function previsto(c, ym, d) {
if (!c.padrao) return false;
if (c.folga_feriado) { const f = feriado(ym, d); if (f && f.tipo !== 'PF') return false; }
const t = utc(dataDe(ym, d));
if (c.padrao_desde && t < utc(c.padrao_desde)) return false;
const ref = utc(c.padrao_ref || '2026-11-30'), df = Math.round((t - ref) / 864e5), n = c.padrao.length;
return c.padrao[((df % n) + n) % n] === '1';
}
function codPlanoGuardado(c, ym, d) { const x = row(c, ym, d); return x && PLANO.includes(x.codigo) ? x.codigo : ''; }
function cobertos(c, ym, d) {
return E.colab.filter(k => k.ativo && k.id !== c.id && !k.cobre_setor && k.setor_id === c.setor_id &&
['X', 'FE', 'AF'].includes(codPlanoGuardado(k, ym, d)) && !row(k, ym, d)?.troca_id && previsto(k, ym, d));
}
// PLANEJADO (escala): P plantão · Pp plantão pelo padrão · X folga · FE férias · AF afastamento · '' não trabalha (E extra só em meses antigos)
function plano(c, ym, d) {
const g = codPlanoGuardado(c, ym, d); if (g) return g;
if (c.cobre_setor) return cobertos(c, ym, d).length ? 'Pp' : '';
return previsto(c, ym, d) ? 'Pp' : '';
}
// REAL do dia (escala + faltas/atrasos), sem os extras lançados como apontamento
function codigoBase(c, ym, d) {
const a = apDia(c, ym, d); if (a) return a.tipo;
const p = plano(c, ym, d);
if (p === 'E' && aps(c, ym, d).some(a => a.tipo === 'NE')) return '';
return p;
}
// REAL (escala + apontamentos): num dia sem plantão, um extra lançado em Apontamentos conta como dia trabalhado
function codigo(c, ym, d) {
const k = codigoBase(c, ym, d);
if (!trabalha(k) && !APONT_DIA.includes(k) && extrasAp(c, ym, d).length) return 'E';
return k;
}
function info(c, ym, d) {
const x = row(c, ym, d) || {}, a = apDia(c, ym, d);
const o = Object.assign({}, x.extras || {}, { h: x.horas, t: x.turno, mot: x.motivo, lug: x.no_lugar_de, tr: x.troca_id });
if (a) Object.assign(o, a.extras || {}, { h: a.horas, mot: a.motivo, quem: a.quem });
return o;
}
const turnoMes = (c, ym) => E.tm.get(ym + '|' + c.id)?.turno || c.turno || '';
const turnoDia = (c, ym, d) => row(c, ym, d)?.turno || (c.extras?.tSem && c.extras.tSem[diaSemana(ym, d)]) || turnoMes(c, ym);
function durTurno(t) { const m = /^(\d{1,2})h(\d{0,2})\s*[–-]\s*(\d{1,2})h(\d{0,2})/.exec(t || ''); if (!m) return null; const a = (+m[1]) * 60 + (+m[2] || 0); let b = (+m[3]) * 60 + (+m[4] || 0); if (b <= a) b += 1440; return (b - a) / 60; }
function horasTrab(t) { const b = durTurno(t); if (b == null) return null; const iv = E.R.intervalo ?? 1; return b > 6 ? Math.max(0, b - iv) : b; }
// horas de um plantão extra já descontado o almoço (plantão de 12h = 11h)
function hLiq(h) { h = +(h ?? E.R.hPl); const iv = E.R.intervalo ?? 1; return h > 6 ? Math.max(0, h - iv) : h; }
// horas que contam de um extra lançado em Apontamentos (liq = já vieram líquidas, ex.: antigo "ajuste de horas")
const hExtraAp = a => a.extras?.liq ? +(a.horas ?? 0) : hLiq(a.horas);
function ferExtra(c, ym, d) {
if ((E.R.ferSemExtra || []).includes(c.setor_id)) return false;
if (c.tipo !== 'CLT' || c.padrao === '10' || c.cobre_setor) return false;
if (!c.padrao && Regras_CAT_CUID(c)) return false; // cuidadores (escala do mês, plantões de 12h): feriado trabalhado não vira extra, igual ao 12x36
if (row(c, ym, d)?.extras?.fc) return false;
const f = feriado(ym, d); return !!f && f.tipo !== 'PF';
}
function stats(c, ym) {
const s = { fB: 0, fD: 0, fC: 0, pend: [], hAT: 0, semH: 0, P: 0, E: 0, hE: 0, hX: 0, dX: [], xE: [], dEall: [], FJ: 0, FI: 0, AB: 0, AT: 0, FE: 0, AF: 0, dE: [], dF: [] };
for (let d = 1; d <= diasMes(ym); d++) {
const k = codigoBase(c, ym, d), xo = info(c, ym, d);
if (k === 'Pp' || k === 'P') s.P++; else if (s[k] != null) s[k]++;
if (k === 'E') { const h = hLiq(xo.h); s.hE += h; s.dE.push(d); s.dEall.push(d); } // extra antigo, marcado na escala
else if ((k === 'P' || k === 'Pp' || k === 'AT') && ferExtra(c, ym, d)) { s.E++; s.hE += horasTrab(turnoDia(c, ym, d)) ?? E.R.hPl; s.dE.push(d); s.dEall.push(d); }
if (APONT_DIA.includes(k)) s.dF.push([d, k]);
if (['FJ', 'FI', 'AB'].includes(k)) { if (!xo.nb) s.fB++; if (!xo.nd) s.fD++; if (k !== 'FJ' && !xo.nb) s.fC++; }
if (APONT_DIA.includes(k) && xo.dec) s.pend.push([d, k]);
if (k === 'AT' || k === 'AB') { if (xo.h != null) { if (!xo.nd) s.hAT += +xo.h; } else s.semH++; }
// plantões/dias extras lançados em Apontamentos
for (const a of extrasAp(c, ym, d)) { const h = hExtraAp(a); s.E++; s.hE += h; s.xE.push([d, h, a.motivo || '', a.extras?.lug || null]); s.dEall.push(d); }
// horas extras lançadas como ajuste (modelo antigo) — já em horas líquidas
for (const a of aps(c, ym, d)) if (a.tipo === 'HX' && a.horas != null) { s.hE += +a.horas; s.hX += +a.horas; s.dX.push([d, +a.horas, a.motivo || '']); }
}
s.dEall = [...new Set(s.dEall)].sort((a, b) => a - b);
return s;
}
function novato(c, ymT) { if (!c.admissao) return false; const a = utc(c.admissao) + 30 * 864e5; return a > utc(dataDe(ymT, diasMes(ymT))); }
const saiu = (c, ymT) => !c.ativo && (!c.demissao || c.demissao < ymT + '-01');
// escala do mês lançada (dias guardados) — quem não tem padrão fixo (cuidadores) só tem escala quando o mês é lançado
const escLanc = new Set(); (base.escala || []).forEach(r => { if (PLANO.includes(r.codigo)) escLanc.add(r.colaborador_id + '|' + r.data.slice(0, 7)); });
const temEscMes = (c, ym) => escLanc.has(c.id + '|' + ym);
const temPad = (c, ym) => (!!c.padrao && (!c.padrao_desde || c.padrao_desde <= dataDe(ym, diasMes(ym)))) || temEscMes(c, ym);
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ymNome = ym => MES[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4);
const hhmm = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + ':' + pad2(m % 60); };

function auto(c, ymT) {
const R = E.R, s = stats(c, ymT), nv = novato(c, ymT), faltas = s.fB;
const vd = c.sem_vt ? 0 : (+c.vt_dia || R.vtDia), ymP = addM(ymT, 1);
let vt = 0, vtTxt = c.sem_vt ? 'não recebe vale-transporte' : 'sem escala lançada para ' + ymNome(ymP) + ' (fica zero até a escala entrar)';
if (!c.sem_vt && temPad(c, ymP)) { let n = 0; for (let d = 1; d <= diasMes(ymP); d++) if (trabalha(codigoBase(c, ymP, d))) n++; vt = r2(n * vd); vtTxt = n + ' dias de trabalho na escala de ' + ymNome(ymP) + ' × ' + brl(vd); }
const a = { vt, vtTxt, desc: -vd * s.fD, adic: vd * s.E + (+c.adicional_fixo || 0), cesta: (nv || s.fC >= 2) ? 0 : R.cesta, sal: 0, bonus: (faltas > 0 || nv) ? 0 : R.bonus };
const ob = [];
if (s.E) ob.push(s.E + (s.E > 1 ? ' plantões extras' : ' plantão extra') + (s.hE ? ' (' + hhmm(s.hE).replace(':00', '') + 'h)' : ''));
if (s.hX) ob.push(hhmm(s.hX).replace(':00', '') + 'h extras de ajuste (' + s.dX.map(x => x[2] || 'sem motivo').join('; ').slice(0, 60) + ')');
if (s.FJ) ob.push(s.FJ + (s.FJ > 1 ? ' faltas justificadas' : ' falta justificada'));
if (s.FI) ob.push(s.FI + (s.FI > 1 ? ' faltas injustificadas' : ' falta injustificada'));
if (s.AB) ob.push(s.AB + ' abandono de plantão');
if (s.AT) ob.push(s.AT + (s.AT > 1 ? ' atrasos/saídas antecipadas' : ' atraso/saída antecipada'));
if (s.hAT) ob.push(hhmm(s.hAT) + 'h a descontar (atraso/abandono)');
if (s.semH) ob.push('⚠ ' + s.semH + ' ocorrência(s) sem horas informadas');
if (s.FE) ob.push('férias (' + s.FE + ' dias)'); if (s.AF) ob.push('afastamento (' + s.AF + ' dias)');
if (nv) ob.push('menos de 1 mês de registro');
if ((nv || s.fC >= 2) && R.cesta) ob.push('sem cesta');
if (s.FJ + s.FI + s.AB > s.fB) ob.push((s.FJ + s.FI + s.AB - s.fB) + ' falta(s) sem tirar bônus');
if (s.FJ + s.FI + s.AB > s.fD) ob.push((s.FJ + s.FI + s.AB - s.fD) + ' falta(s) sem desconto');
if (s.pend.length) ob.push('⚖ ' + s.pend.length + ' caso(s) para a doutora decidir');
if (+c.adicional_fixo) ob.push('inclui ' + brl(+c.adicional_fixo) + ' fixo fora da folha');
if ((faltas > 0 || nv) && R.bonus) ob.push('sem bônus');
a.obsAuto = ob.join(' · '); a.s = s; return a;
}
const CAMPOS = { vt: 'vt', desc: 'descontos', adic: 'adicionais', cesta: 'cesta', sal: 'salario', bonus: 'bonus' };
const KS = Object.keys(CAMPOS);
function linha(c, ymT) {
const ymP = addM(ymT, 1), f = E.fech.get(ymP + '|' + c.id) || {}, a = auto(c, ymT), v = {}; let tot = 0;
for (const k of KS) { const m = f[CAMPOS[k]]; v[k] = m != null ? +m : a[k]; v[k + 'M'] = m != null; tot += v[k]; }
v.total = r2(tot); v.a = a; v.obs = f.obs ?? ''; v.pago = !!f.pago; v.pagoEm = f.pago_em || null; return v;
}
function linhaAv(c, ymT) {
const ymP = addM(ymT, 1), m = E.multi.get(ymP + '|' + c.id) || {};
let dEsc = ''; if (c.cobre_setor) { dEsc = 0; for (let d = 1; d <= diasMes(ymT); d++) if (trabalha(codigo(c, ymT, d))) dEsc++; }
const dias = m.dias != null && m.dias !== '' ? m.dias : dEsc;
const au = c.regra_pagamento === 'hora' ? (+m.horas || 0) * (+c.valor_regra || 0) : c.regra_pagamento === 'dia' ? (+dias || 0) * (+c.valor_regra || 0) : (+c.valor_regra || 0);
return { dias, horas: m.horas ?? '', valor: m.valor != null && m.valor !== '' ? +m.valor : r2(au), man: m.valor != null && m.valor !== '', auto: r2(au), obs: m.obs || '', pago: !!m.pago, pagoEm: m.pago_em || null };
}
const ordem = (a, b) => { const x = ORD.indexOf(a.funcao), y = ORD.indexOf(b.funcao); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.nome.localeCompare(b.nome); };
function listaCLT(ymT) { const ymP = addM(ymT, 1), fe = E.fechado.has(ymP); return E.colab.filter(c => c.tipo === 'CLT' && (fe ? E.fech.has(ymP + '|' + c.id) : !saiu(c, ymT))).sort(ordem); }
function listaAv(ymT) { const ymP = addM(ymT, 1), fe = E.fechado.has(ymP); return E.colab.filter(c => c.tipo !== 'CLT' && (fe ? E.multi.has(ymP + '|' + c.id) : !saiu(c, ymT))).sort((a, b) => a.nome.localeCompare(b.nome)); }
function totMes(ymT) {
let clt = 0, mu = 0; const cat = { vt: 0, desc: 0, adic: 0, cesta: 0, sal: 0, bonus: 0 };
for (const c of listaCLT(ymT)) { const l = linha(c, ymT); clt += l.total; KS.forEach(k => cat[k] += l[k]); }
for (const c of listaAv(ymT)) mu += linhaAv(c, ymT).valor;
return { clt: r2(clt), mu: r2(mu), tot: r2(clt + mu), cat };
}
Object.assign(E, { temEscMes, durTurno, row, aps, apDia, extrasAp, hExtraAp, feriado, previsto, plano, codigo, codigoBase, info, turnoMes, turnoDia, horasTrab, hLiq, ferExtra, stats, novato, saiu, temPad, auto, linha, linhaAv, listaCLT, listaAv, totMes, ordem, CAMPOS, KS });
return E;
}
raiz.Regras = { cria, CAT_ESC, diasMes, addM, dataDe, diaSemana, r2, trabalha, ORD, PLANO, APONT_DIA, pad2 };
if (typeof module !== 'undefined') module.exports = raiz.Regras;
})(typeof window !== 'undefined' ? window : globalThis);
