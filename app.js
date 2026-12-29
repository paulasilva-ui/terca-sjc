'use strict';
/* Terça da Serra SJC · sistema de gestão (fase 1: hóspedes, mapa, mensalidades, pedidos) */

const sb = window.supabase.createClient(CONFIG.url, CONFIG.chave);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- estado ----------
const S = { perfil: null, hosp: [], quartos: [], leitos: [], ocup: [], resp: [], hr: [], ctr: [], vals: [], reaj: [], esp: [], lanc: [], pedidos: [],
  colab: [], setores: [], escala: [], apont: [], feriados: [], param: [], escMes: [], fech: [], multi: [], fechMeses: [], trocas: [], docs: [], contas: [] };
const TABELAS = { hosp: 'hospedes', quartos: 'quartos', leitos: 'leitos', ocup: 'ocupacoes', resp: 'responsaveis', hr: 'hospede_responsaveis',
  ctr: 'contratos', vals: 'valores_mensalidade', reaj: 'reajustes', esp: 'valores_especiais', lanc: 'lancamentos', pedidos: 'pedidos',
  colab: 'colaboradores', setores: 'setores', escala: 'escala_dias', apont: 'apontamentos', feriados: 'feriados', param: 'parametros',
  escMes: 'escala_mes', fech: 'fechamentos', multi: 'pagamentos_multi', fechMeses: 'fechamento_meses', trocas: 'trocas', docs: 'documentos', contas: 'contas_pagar' };

// ---------- formatação ----------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mesAtual = () => hojeISO().slice(0, 7) + '-01';
const fData = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
const fMes = iso => iso ? `${MESES[+iso.slice(5, 7) - 1]} de ${iso.slice(0, 4)}` : '—';
const fMesCurto = iso => iso ? `${MESES[+iso.slice(5, 7) - 1].slice(0, 3)}/${iso.slice(2, 4)}` : '—';
const fMoeda = v => v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const idade = iso => { if (!iso) return null; const n = new Date(iso + 'T12:00'), h = new Date(); let a = h.getFullYear() - n.getFullYear(); if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) a--; return a; };
const nomeBonito = n => String(n || '').toLowerCase().replace(/(^|\s|\(|')(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, s => s.toLowerCase());
const iniciais = n => nomeBonito(n).split(/\s+/).filter(p => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const addMes = (iso, n) => { const d = new Date(iso.slice(0, 7) + '-01T12:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7) + '-01'; };

const GRAUS = ['Independente', 'Parcialmente dependente', 'Totalmente dependente', 'Sem registro'];
const grauCls = g => ({ 'Independente': 'ind', 'Parcialmente dependente': 'par', 'Totalmente dependente': 'tot' }[g] || 'sem');
const grauSelo = g => `<span class="selo g-${grauCls(g)}">${esc(g || 'Sem registro')}</span>`;
const avatar = (h, grande) => `<span class="av${grande ? ' grande' : ''}">${h.foto ? `<img src="${esc(h.foto)}" alt="">` : esc(iniciais(h.nome))}</span>`;

// ---------- consultas no estado ----------
const H = id => S.hosp.find(h => h.id === id);
const ocupAtual = hid => S.ocup.find(o => o.hospede_id === hid && !o.ate);
const leitoDe = hid => ocupAtual(hid)?.leito_id || null;
const quemNoLeito = lid => { const o = S.ocup.find(o => o.leito_id === lid && !o.ate); return o ? H(o.hospede_id) : null; };
const ativos = () => S.hosp.filter(h => h.status === 'ativo');
const respsDe = hid => S.hr.filter(x => x.hospede_id === hid).map(x => ({ ...x, r: S.resp.find(r => r.id === x.responsavel_id) })).filter(x => x.r)
  .sort((a, b) => (b.principal - a.principal) || a.r.nome.localeCompare(b.r.nome));
const respPrincipal = hid => respsDe(hid)[0]?.r || null;
const contratoDe = hid => S.ctr.filter(c => c.hospede_id === hid).sort((a, b) => (b.ativo - a.ativo))[0] || null;
const valoresDe = hid => S.vals.filter(v => v.hospede_id === hid).sort((a, b) => a.desde.localeCompare(b.desde));
function mensalidade(hid, mes = mesAtual()) {
  const e = S.esp.find(x => x.hospede_id === hid && x.mes === mes); if (e) return { valor: +e.valor, especial: true };
  const v = valoresDe(hid).filter(v => v.desde <= mes).pop(); return v ? { valor: +v.valor, especial: false } : null;
}
const lancDe = hid => S.lanc.filter(l => l.hospede_id === hid).sort((a, b) => (b.referencia || '').localeCompare(a.referencia || '') || (b.data_pagamento || '').localeCompare(a.data_pagamento || ''));

// ---------- avisos e diálogo ----------
let tAviso;
function aviso(txt, erro) { const a = $('#aviso'); a.textContent = txt; a.className = 'aviso on' + (erro ? ' erro' : ''); clearTimeout(tAviso); tAviso = setTimeout(() => a.className = 'aviso', 3200); }
function erroBanco(e) { console.error(e); aviso('Não foi possível salvar: ' + (e?.message || e), true); }

function abreDialogo(html, aoConfirmar) {
  const d = $('#dlg'), f = $('#dlg-form'); f.innerHTML = html; d.showModal();
  const foco = $('input,select,textarea', f); if (foco) setTimeout(() => foco.focus(), 30);
  $$('[data-fechar]', f).forEach(b => b.onclick = e => { e.preventDefault(); d.close(); });
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', f); if (btn) btn.disabled = true;
    try { const ok = await aoConfirmar(leForm(f)); if (ok !== false) d.close(); }
    catch (err) { erroBanco(err); }
    finally { if (btn) btn.disabled = false; }
  };
}
function leForm(el) {
  const o = {};
  $$('[name]', el).forEach(i => { if (i.type === 'radio') { if (i.checked) o[i.name] = i.value; return; } let v = i.type === 'checkbox' ? i.checked : i.value; if (typeof v === 'string') { v = v.trim(); if (v === '') v = null; } o[i.name] = v; });
  return o;
}
const campo = (rotulo, nome, valor, { tipo = 'text', cls = 'c3', opcoes = null, obrig = false, extra = '' } = {}) => {
  let inp;
  if (opcoes) inp = `<select name="${nome}" id="f_${nome}" ${obrig ? 'required' : ''}>${opcoes.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(valor ?? '') ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
  else if (tipo === 'area') inp = `<textarea name="${nome}" id="f_${nome}" ${extra}>${esc(valor ?? '')}</textarea>`;
  else inp = `<input type="${tipo}" name="${nome}" id="f_${nome}" value="${esc(valor ?? '')}" ${obrig ? 'required' : ''} ${extra}>`;
  return `<div class="${cls}"><label for="f_${nome}">${rotulo}</label>${inp}</div>`;
};

// ---------- banco ----------
async function carregaTudo() {
  const entradas = Object.entries(TABELAS);
  // o banco entrega no máximo 1000 linhas por vez: busca em páginas
  const tudo = async t => { let out = [], de = 0; for (;;) { const { data, error } = await sb.from(t).select('*').range(de, de + 999); if (error) throw error; out = out.concat(data || []); if (!data || data.length < 1000) return out; de += 1000; } };
  const res = await Promise.all(entradas.map(([, t]) => tudo(t)));
  res.forEach((r, i) => { S[entradas[i][0]] = r; });
  _E = null;
  S.leitos.sort((a, b) => a.id.localeCompare(b.id)); S.quartos.sort((a, b) => a.id.localeCompare(b.id));
  atualizaContador();
}
async function grava(chave, op, dados, filtro) {
  const t = TABELAS[chave]; let q; _E = null;
  if (op === 'insert') q = sb.from(t).insert(dados).select();
  else if (op === 'update') { q = sb.from(t).update(dados); for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v); q = q.select(); }
  else if (op === 'delete') { q = sb.from(t).delete(); for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v); }
  const { data, error } = await q; if (error) throw error;
  if (op === 'insert') S[chave].push(...data);
  if (op === 'update') data.forEach(n => { const pk = pkDe(chave); const i = S[chave].findIndex(x => pk.every(k => x[k] === n[k])); if (i >= 0) S[chave][i] = n; });
  if (op === 'delete') S[chave] = S[chave].filter(x => !Object.entries(filtro).every(([k, v]) => x[k] === v));
  return data;
}
const pkDe = c => ({ hr: ['hospede_id', 'responsavel_id'], esp: ['hospede_id', 'mes'], escMes: ['mes', 'colaborador_id'], fech: ['mes', 'colaborador_id'], multi: ['mes', 'colaborador_id'],
  fechMeses: ['mes'], feriados: ['data'], param: ['chave'] }[c] || ['id']);
const ehGestao = () => S.perfil?.papel === 'gestao';
function atualizaContador() { if (!ehGestao()) return; const n = S.pedidos.filter(p => !p.feito).length; const b = $('#n-pedidos'); b.textContent = n; b.classList.toggle('hide', !n); }

// ---------- login ----------
async function iniciar() {
  const { data } = await sb.auth.getSession();
  if (data?.session) await entrou(data.session.user); else mostraLogin();
}
function mostraLogin() { $('#tela-app').classList.add('hide'); $('#tela-login').classList.remove('hide'); $('#l-usuario').focus(); }
$('#form-login').onsubmit = async e => {
  e.preventDefault(); $('#l-erro').textContent = '';
  const u = $('#l-usuario').value.trim().toLowerCase(), s = $('#l-senha').value;
  const btn = $('#form-login button'); btn.disabled = true; btn.textContent = 'Entrando…';
  const { data, error } = await sb.auth.signInWithPassword({ email: u.includes('@') ? u : u + CONFIG.dominio, password: s });
  btn.disabled = false; btn.textContent = 'Entrar';
  if (error) { $('#l-erro').textContent = 'Usuário ou senha incorretos.'; return; }
  $('#l-senha').value = ''; await entrou(data.user);
};
async function entrou(user) {
  $('#tela-login').classList.add('hide'); $('#tela-app').classList.remove('hide');
  $('#conteudo').innerHTML = '<div class="carregando">Carregando…</div>';
  const { data: p } = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
  if (!p) { await sb.auth.signOut(); mostraLogin(); $('#l-erro').textContent = 'Este usuário não tem acesso ao sistema.'; return; }
  S.perfil = p; $('#u-nome').textContent = p.nome;
  $('.pedidos-topo').classList.toggle('hide', p.papel !== 'gestao');
  try { await carregaTudo(); } catch (e) { $('#conteudo').innerHTML = `<div class="cartao">Erro ao carregar os dados: ${esc(e.message)}</div>`; return; }
  rota();
}
$('#btn-sair').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };

// ---------- rotas ----------
window.addEventListener('hashchange', () => S.perfil && rota());
let areaAtual = 'hosp';
// ---------- MÊS ÚNICO (vale para todas as abas) ----------
// O mês escolhido na caixa da barra de abas vale para Mensalidades, Relatório, Escala, Apontamentos, Fechamento, Relatórios e Contas do mês.
const ROTAS_MES = ['financeiro', 'relatorio', 'escala', 'apontamentos', 'fechamento', 'relatorios', 'contas-mes', 'pagamentos-equipe'];
const ymValido = v => /^\d{4}-\d{2}$/.test(v || '');
let MES_SEL = (() => { try { const v = localStorage.getItem('mes_sel'); if (ymValido(v)) return v; } catch (e) { } return hojeISO().slice(0, 7); })();
function setMesSel(ym) { MES_SEL = ym; try { localStorage.setItem('mes_sel', ym); } catch (e) { } }
function mesOpcoes() {
  const hj = hojeISO().slice(0, 7), L = []; let [a, m] = [2026, 1];
  const [fa, fm] = (() => { let [y, mm] = hj.split('-').map(Number); mm += 6; while (mm > 12) { mm -= 12; y++; } return [y, mm]; })();
  while (a < fa || (a === fa && m <= fm)) { L.push(a + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; a++; } }
  if (!L.includes(MES_SEL)) L.push(MES_SEL);
  return L.sort().reverse();
}
function montaMesGlobal(r) {
  const menu = $('#menu'); if (!menu) return;
  let el = $('#mes-global'); if (!el) { el = document.createElement('div'); el.id = 'mes-global'; menu.appendChild(el); }
  const [a, m] = MES_SEL.split('-'), usa = ROTAS_MES.includes(r), hj = hojeISO().slice(0, 7);
  el.className = usa ? '' : 'mes-off';
  el.innerHTML = `<label for="mes-sel">Mês:</label><select id="mes-sel" aria-label="Mês exibido">${mesOpcoes().map(v => `<option value="${v}" ${v === MES_SEL ? 'selected' : ''}>${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}${v === hj ? ' (atual)' : ''}</option>`).join('')}</select>
    <b class="mes-grande" title="${usa ? 'Mês que está sendo exibido' : 'Esta tela não depende do mês'}">${MESES[+m - 1].toUpperCase()} ${a}</b>${MES_SEL !== hj ? '<span class="mes-aviso">não é o mês atual</span>' : ''}`;
  $('#mes-sel').onchange = e => {
    setMesSel(e.target.value);
    const [rr, , bb] = location.hash.replace(/^#\/?/, '').split('/');
    if (ROTAS_MES.includes(rr)) location.hash = `#/${rr}/${MES_SEL}${rr === 'escala' && bb ? '/' + bb : ''}`; else montaMesGlobal(rr);
  };
}
function tiraSetasDeMes() {
  // os botões "← mês" e "mês →" de cada tela foram substituídos pela caixa única de mês
  $$('#conteudo .cabeca .acoes a.btn').forEach(x => { const h = x.getAttribute('href') || '';
    if (/^#\/(financeiro|relatorio|escala|apontamentos|fechamento|relatorios|contas-mes)\/\d{4}-\d{2}/.test(h) && /[←→]/.test(x.textContent)) x.remove(); });
}
function rota() {
  let [r = 'inicio', a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (ROTAS_MES.includes(r)) {
    if (ymValido(a)) setMesSel(a);
    else { a = MES_SEL; history.replaceState(null, '', `#/${r}/${a}${b ? '/' + b : ''}`); }
  }
  if (r === 'pedidos' && !ehGestao()) r = 'inicio';
  const COLAB = ['colaboradores', 'equipe', 'colaborador', 'escala', 'apontamentos', 'fechamento', 'relatorios', 'prestadores', 'prestador', 'pagamentos-equipe', 'documentos-franquia'];
  const gC = $('#menu .grupo[data-area="colab"]');
  if (gC && !gC.querySelector('[data-r="prestadores"]')) { const eq = gC.querySelector('[data-r="equipe"]'); eq.insertAdjacentHTML('afterend', '<a href="#/prestadores" data-r="prestadores">Prestadores</a><a href="#/pagamentos-equipe" data-r="pagamentos-equipe">Pagamentos</a>'); }
  if (gC && !gC.querySelector('[data-r="documentos-franquia"]')) gC.insertAdjacentHTML('beforeend', '<a href="#/documentos-franquia" data-r="documentos-franquia">Documentos da franquia</a>');
  const CONTAS = ['contas', 'contas-mes', 'contas-forn'];
  if (r !== 'pedidos') areaAtual = COLAB.includes(r) ? 'colab' : CONTAS.includes(r) ? 'contas' : 'hosp';
  const sub = { hospede: 'hospedes', colaborador: (typeof ehPrest === 'function' && ehPrest(C(a))) ? 'prestadores' : 'equipe', prestador: 'prestadores', relatorio: 'financeiro', contratos: 'financeiro', contrato: 'financeiro' }[r] || r;
  $$('.areas a').forEach(x => x.classList.toggle('ativo', x.dataset.area === areaAtual && r !== 'pedidos'));
  $$('#menu .grupo').forEach(g => g.classList.toggle('hide', g.dataset.area !== areaAtual));
  $$('#menu a').forEach(x => x.classList.toggle('ativo', x.dataset.r === sub));
  $('.pedidos-topo').classList.toggle('ativo', r === 'pedidos');
  const V = { inicio: vInicio, colaboradores: vPainelEquipe, hospedes: vHospedes, hospede: () => vFicha(a, b || 'resumo'), mapa: () => vMapa(a), financeiro: () => vFinanceiro(a), pedidos: vPedidos,
    relatorio: () => vRelatorio(a), contratos: vContratos, contrato: () => vContrato(a), relatorios: () => vRelEquipe(a),
    equipe: vEquipe, colaborador: () => vColaborador(a), escala: () => vEscala(a, b), apontamentos: () => vApontamentos(a), fechamento: () => vFechamento(a),
    contas: vContas, 'contas-mes': () => vContasMes(a), 'contas-forn': vContasForn,
    prestadores: vPrestadores, prestador: () => vPrestador(a), 'pagamentos-equipe': () => vPagEquipe(a), 'documentos-franquia': vDocsFranquia };
  (V[r] || vInicio)();
  tiraSetasDeMes(); montaMesGlobal(r);
  window.scrollTo(0, 0);
}
const tela = html => { $('#conteudo').innerHTML = html; };

// ---------- INÍCIO ----------
function vInicio() {
  const at = ativos(), mes = mesAtual();
  const ocupados = S.leitos.filter(l => l.ativo && quemNoLeito(l.id)).length, totL = S.leitos.filter(l => l.ativo).length;
  const sit = at.map(h => ({ h, s: situacaoMes(h) })).filter(x => x.s);
  const abertos = sit.filter(x => x.s.st === 'atr'), pagos = sit.filter(x => x.s.st === 'ok');
  const mm = +mes.slice(5, 7);
  const aniv = at.filter(h => h.nascimento && +h.nascimento.slice(5, 7) === mm).sort((a, b) => a.nascimento.slice(8).localeCompare(b.nascimento.slice(8)));
  const reaj = at.filter(h => contratoDe(h.id)?.mes_reajuste === mm);
  const semLeito = at.filter(h => !leitoDe(h.id));
  const ped = ehGestao() ? S.pedidos.filter(p => !p.feito) : [];
  const ola = new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite';
  tela(`
  <div class="cabeca"><div><h1>${ola}, ${esc(S.perfil.nome)}</h1><p>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div></div>
  <div class="grade g4" style="margin-bottom:16px">
    <a class="kpi" href="#/hospedes"><b>${at.length}</b><span>hóspedes na casa</span></a>
    <a class="kpi" href="#/mapa"><b>${ocupados}/${totL}</b><span>leitos ocupados · ${totL - ocupados} vago(s)</span></a>
    <a class="kpi" href="#/financeiro"><b>${pagos.length}/${sit.length}</b><span>mensalidades de ${MESES[mm - 1]} recebidas</span></a>
    <a class="kpi ${abertos.length ? 'alerta' : ''}" href="#/financeiro"><b>${abertos.length}</b><span>mensalidade(s) em aberto</span></a>
  </div>
  <div class="grade g3">
    <div class="cartao"><h3>Mensalidades em aberto</h3>${abertos.length ? `<ul class="lista">${abertos.map(({ h, s }) => `<li>${avatar(h)}<a href="#/hospede/${h.id}/pagamentos">${esc(nomeBonito(h.nome))}</a><span class="dir">venceu ${fData(s.venc)}<br>${fMoeda(mensalidade(h.id)?.valor)}</span></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma mensalidade em aberto. 🎉</p>'}</div>
    <div class="cartao"><h3>Aniversariantes de ${MESES[mm - 1]}</h3>${aniv.length ? `<ul class="lista">${aniv.map(h => `<li>${avatar(h)}<a href="#/hospede/${h.id}">${esc(nomeBonito(h.nome))}</a><span class="dir">dia ${h.nascimento.slice(8)}<br>${idade(h.nascimento) + (h.nascimento.slice(5) >= hojeISO().slice(5) ? 1 : 0)} anos</span></li>`).join('')}</ul>` : '<p class="vazio">Nenhum aniversariante este mês.</p>'}</div>
    <div class="cartao"><h3>Para ficar de olho</h3><ul class="lista">
      ${reaj.map(h => `<li>📈 <a href="#/hospede/${h.id}/contrato">${esc(nomeBonito(h.nome))}</a><span class="dir">reajuste em ${MESES[mm - 1]}</span></li>`).join('')}
      ${semLeito.map(h => `<li>🛏️ <a href="#/hospede/${h.id}/quarto">${esc(nomeBonito(h.nome))}</a><span class="dir">sem leito definido</span></li>`).join('')}
      ${ped.length ? `<li>✎ <a href="#/pedidos">${ped.length} pedido(s) de alteração em aberto</a></li>` : ''}
      ${!reaj.length && !semLeito.length && !ped.length ? '<li class="vazio">Nada pendente.</li>' : ''}
    </ul></div>
  </div>
`);
}

function cartaoApontMes() {
  const ym = hojeISO().slice(0, 7), L = S.apont.filter(a => a.data.slice(0, 7) === ym), c = {}; L.forEach(a => c[a.tipo] = (c[a.tipo] || 0) + 1);
  const dec = S.apont.filter(a => a.extras?.dec);
  return `<div class="cartao"><h3>Apontamentos de ${MESES[+ym.slice(5) - 1]}</h3><div class="dados">${[['FI', 'Faltas sem atestado'], ['FJ', 'Faltas com atestado'], ['AT', 'Atrasos'], ['AB', 'Abandonos'], ['E', 'Plantões extras']].map(([k, t]) => `<div><span>${t}</span><b>${c[k] || 0}</b></div>`).join('')}</div>
    ${dec.length ? `<p class="dica">⚖ ${dec.length} caso(s) esperando a decisão da doutora.</p>` : ''}<p style="margin:8px 0 0"><a href="#/apontamentos/${ym}">Ver apontamentos →</a> · <a href="#/fechamento/${ym}">Fechamento →</a></p></div>`;
}

// ---------- LISTA DE HÓSPEDES ----------
let filtroH = { busca: '', status: 'ativo', grau: '' };
function vHospedes() {
  tela(`
  <div class="cabeca"><div><h1>Hóspedes</h1><p>${ativos().length} na casa · ${S.hosp.length - ativos().length} que já saíram</p></div>
    <div class="acoes"><button class="btn principal" id="b-novo">+ Novo hóspede</button></div></div>
  <div class="filtros">
    <input type="search" id="h-busca" placeholder="Buscar por nome, leito ou responsável" value="${esc(filtroH.busca)}" aria-label="Buscar">
    <div class="chips" id="h-status">${[['ativo', 'Na casa'], ['saiu', 'Saíram'], ['', 'Todos']].map(([v, t]) => `<button class="chip ${filtroH.status === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>
    <select id="h-grau" aria-label="Grau de dependência"><option value="">Todos os graus</option>${GRAUS.map(g => `<option ${filtroH.grau === g ? 'selected' : ''}>${g}</option>`).join('')}</select>
  </div>
  <div class="hcards" id="h-lista"></div>`);
  const desenha = () => {
    const b = filtroH.busca.toLowerCase();
    const L = S.hosp.filter(h => (!filtroH.status || h.status === filtroH.status) && (!filtroH.grau || (h.grau_dependencia || 'Sem registro') === filtroH.grau))
      .filter(h => !b || [h.nome, leitoDe(h.id), respPrincipal(h.id)?.nome].join(' ').toLowerCase().includes(b))
      .sort((x, y) => (leitoDe(x.id) || 'ZZ').localeCompare(leitoDe(y.id) || 'ZZ') || x.nome.localeCompare(y.nome));
    $('#h-lista').innerHTML = L.length ? L.map(h => {
      const l = leitoDe(h.id), i = idade(h.nascimento);
      return `<a class="hcard b-${grauCls(h.grau_dependencia)}" href="#/hospede/${h.id}">${avatar(h)}<div><div class="nome">${esc(nomeBonito(h.nome))}</div>
        <small>${l ? 'Leito ' + esc(l) : h.status === 'saiu' ? 'Saiu em ' + fData(h.saida_data) : 'Sem leito'}${i != null ? ' · ' + i + ' anos' : ''}${h.tipo !== 'Permanente' ? ' · ' + esc(h.tipo) : ''}</small>
        <small>${esc(h.grau_dependencia || 'Sem registro')}</small></div></a>`;
    }).join('') : '<p class="vazio">Nenhum hóspede encontrado.</p>';
  };
  desenha();
  $('#h-busca').oninput = e => { filtroH.busca = e.target.value; desenha(); };
  $('#h-grau').onchange = e => { filtroH.grau = e.target.value; desenha(); };
  $$('#h-status .chip').forEach(c => c.onclick = () => { filtroH.status = c.dataset.v; $$('#h-status .chip').forEach(x => x.classList.toggle('on', x === c)); desenha(); });
  $('#b-novo').onclick = () => novoHospede();
}

// ---------- NOVO HÓSPEDE ----------
function leitosVagos() { return S.leitos.filter(l => l.ativo && !quemNoLeito(l.id)); }
function novoHospede(leitoPre) {
  const vagos = leitosVagos();
  abreDialogo(`<h2>Novo hóspede</h2>
  <div class="form">
    ${campo('Nome completo', 'nome', '', { cls: 'c6', obrig: true })}
    ${campo('Nascimento', 'nascimento', '', { tipo: 'date', cls: 'c2' })}
    ${campo('Sexo', 'sexo', '', { cls: 'c2', opcoes: ['', 'Feminino', 'Masculino'] })}
    ${campo('Tipo', 'tipo', 'Permanente', { cls: 'c2', opcoes: ['Permanente', 'Temporária', 'Day Care'] })}
    ${campo('Grau de dependência', 'grau_dependencia', '', { cls: 'c3', opcoes: ['', ...GRAUS] })}
    ${campo('Data de entrada', 'admissao', hojeISO(), { tipo: 'date', cls: 'c3' })}
    <div class="c3" id="nh-fim" style="display:none">${campo('Fim do período (temporária)', 'fim', '', { tipo: 'date', cls: 'c6' })}</div>
    ${campo('Leito', 'leito', leitoPre || '', { cls: 'c3', opcoes: [['', 'Sem leito por enquanto'], ...vagos.map(l => [l.id, 'Leito ' + l.id])] })}
    ${campo('Mensalidade (R$)', 'valor', '', { tipo: 'number', cls: 'c3', extra: 'step="0.01" min="0"' })}
    ${campo('Dia do vencimento', 'dia_vencimento', '5', { tipo: 'number', cls: 'c2', extra: 'min="1" max="31"' })}
    ${campo('13ª mensalidade', 'forma_13', 'diluida', { cls: 'c4', opcoes: [['diluida', 'Diluída nas mensalidades (12 parcelas)'], ['dezembro', 'De uma vez em dezembro (13 parcelas)'], ['nao', 'Não paga 13ª']] })}
    ${campo('Responsável', 'r_nome', '', { cls: 'c4' })}
    ${campo('Parentesco', 'parentesco', '', { cls: 'c2' })}
    ${campo('Telefone do responsável', 'r_tel', '', { cls: 'c3' })}
  </div>
  <p class="dica">O restante (saúde, documentos, contrato) você completa depois na ficha.</p>
  <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Cadastrar</button></div>`, async f => {
    const [h] = await grava('hosp', 'insert', { nome: f.nome.toUpperCase(), nascimento: f.nascimento, sexo: f.sexo, tipo: f.tipo, grau_dependencia: f.grau_dependencia, admissao: f.admissao, status: 'ativo' });
    if (f.leito) await grava('ocup', 'insert', { hospede_id: h.id, leito_id: f.leito, desde: f.admissao || hojeISO() });
    let rid = null;
    if (f.r_nome) { const [r] = await grava('resp', 'insert', { nome: f.r_nome, telefone: f.r_tel }); rid = r.id; await grava('hr', 'insert', { hospede_id: h.id, responsavel_id: r.id, papel: 'financeiro', parentesco: f.parentesco, principal: true }); }
    const temp = f.tipo === 'Temporária'; if (temp) f.forma_13 = 'nao';
    await grava('ctr', 'insert', { hospede_id: h.id, responsavel_id: rid, inicio: f.admissao, dia_vencimento: f.dia_vencimento ? +f.dia_vencimento : null, forma_13: f.forma_13, ativo: true, ...(temp && f.fim ? { dados: { fim: f.fim, prazo: 'Hospedagem temporária' } } : {}) });
    if (f.valor) await grava('vals', 'insert', { hospede_id: h.id, desde: (f.admissao || hojeISO()).slice(0, 7) + '-01', valor: +f.valor, diluida: f.forma_13 === 'diluida', motivo: 'Valor de entrada' });
    aviso('Hóspede cadastrado.'); location.hash = `#/hospede/${h.id}`;
  });
  // hospedagem temporária: sem 13ª e com data de fim do período
  const fm = $('#dlg-form'), tp = $('#f_tipo', fm);
  tp.onchange = () => { const t = tp.value === 'Temporária'; $('#nh-fim', fm).style.display = t ? '' : 'none'; if (t) $('#f_forma_13', fm).value = 'nao'; };
}

// ---------- FICHA ----------
const ABAS = [['resumo', 'Resumo'], ['dados', 'Dados pessoais'], ['saude', 'Saúde'], ['responsaveis', 'Responsáveis'], ['contrato', 'Contrato e valores'], ['pagamentos', 'Pagamentos'], ['quarto', 'Quarto e histórico'], ['documentos', 'Documentos']];
function vFicha(id, aba) {
  const h = H(id); if (!h) { tela('<div class="cartao">Hóspede não encontrado. <a href="#/hospedes">Voltar</a></div>'); return; }
  const l = leitoDe(h.id), i = idade(h.nascimento), m = mensalidade(h.id), s = situacaoMes(h);
  tela(`
  <p style="margin:0 0 10px"><a href="#/hospedes">← Hóspedes</a></p>
  <div class="ficha-topo">${avatar(h, true)}
    <div class="info"><h1>${esc(nomeBonito(h.nome))}</h1>
      <div class="linha">${grauSelo(h.grau_dependencia)}${h.status === 'saiu' ? '<span class="selo s-cinza">Saiu</span>' : ''}${h.tipo !== 'Permanente' ? `<span class="selo s-cinza">${esc(h.tipo)}</span>` : ''}
        ${i != null ? `<span>${i} anos</span>` : ''}${l ? `<span>· <a href="#/mapa/${encodeURIComponent(l)}">Leito ${esc(l)}</a></span>` : ''}
        ${m ? `<span>· ${fMoeda(m.valor)}/mês</span>` : ''}${s ? `<span class="selo s-${s.st}">${fMesCurto(mesAtual())}: ${s.txt}</span>` : ''}</div></div>
    <div class="acoes"><label class="btn peq" style="margin:0">📷 Foto<input type="file" accept="image/*" id="b-foto" hidden></label></div>
  </div>
  <nav class="abas">${ABAS.map(([k, t]) => `<a href="#/hospede/${h.id}/${k}" class="${aba === k ? 'on' : ''}">${t}</a>`).join('')}</nav>
  <div id="aba"></div>`);
  $('#b-foto').onchange = e => trocaFoto(h, e.target.files[0]);
  ({ resumo: abaResumo, dados: abaDados, saude: abaSaude, responsaveis: abaResp, contrato: abaContrato, pagamentos: abaPagamentos, quarto: abaQuarto, documentos: abaDocumentos }[aba] || abaResumo)(h);
}
const area = html => { $('#aba').innerHTML = html; };
const item = (rot, v) => `<div><span>${rot}</span><b>${v == null || v === '' ? '—' : esc(v)}</b></div>`;

function trocaFoto(h, arq) {
  if (!arq) return;
  const r = new FileReader();
  r.onload = () => { const img = new Image(); img.onload = async () => {
    const lado = 320, c = document.createElement('canvas'), k = Math.min(1, lado / Math.max(img.width, img.height));
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    try { await grava('hosp', 'update', { foto: c.toDataURL('image/jpeg', 0.82) }, { id: h.id }); aviso('Foto atualizada.'); rota(); } catch (e) { erroBanco(e); }
  }; img.src = r.result; }; r.readAsDataURL(arq);
}

function miniQuarto(lid) {
  if (!lid) return '<p class="vazio">Sem leito definido.</p>';
  const q = lid.slice(0, 2), ls = S.leitos.filter(l => l.quarto_id === q);
  return `<div class="quarto"><h3>Quarto ${esc(q)}<small>${ls.length} leito(s)</small></h3>${ls.map(l => leitoHTML(l, l.id === lid)).join('')}</div>`;
}
function abaResumo(h) {
  const r = respsDe(h.id), c = contratoDe(h.id), m = mensalidade(h.id), l = leitoDe(h.id);
  area(`
  ${h.alertas?.length ? `<div class="alerta-box"><b>⚠ Atenção</b><ul>${h.alertas.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
  <div class="grade g3">
    <div class="cartao"><h3>Quarto</h3>${miniQuarto(l)}<p style="margin:10px 0 0"><a href="#/hospede/${h.id}/quarto">Mudar de quarto ou ver histórico →</a></p></div>
    <div class="cartao"><h3>Responsáveis</h3>${r.length ? `<ul class="lista">${r.map(x => `<li><div><b>${esc(x.r.nome)}</b>${x.parentesco ? ` <small>(${esc(x.parentesco)})</small>` : ''}<br><small>${esc(x.r.telefone || 'sem telefone')}</small></div><span class="dir">${x.principal ? 'principal' : esc(x.papel)}</span></li>`).join('')}</ul>` : '<p class="vazio">Nenhum responsável cadastrado.</p>'}
      ${h.contato_emergencia ? `<p class="dica"><b>Emergência:</b> ${esc(h.contato_emergencia)}</p>` : ''}</div>
    <div class="cartao"><h3>Financeiro</h3><div class="dados">
      ${item('Mensalidade atual', m ? fMoeda(m.valor) + (m.especial ? ' (valor especial do mês)' : '') : null)}
      ${item('Vencimento', c?.dia_vencimento ? 'dia ' + c.dia_vencimento : null)}
      ${item('Reajuste', c?.indice_reajuste ? `${c.indice_reajuste}${c.mes_reajuste ? ' em ' + MESES[c.mes_reajuste - 1] : ''}` : null)}
      ${item('Forma · conta', [c?.forma_pagamento, c?.conta].filter(Boolean).join(' · '))}</div></div>
  </div>
  <div class="cartao" style="margin-top:16px"><h3>Saúde em resumo</h3><div class="dados">
    ${item('Diagnósticos', h.diagnosticos)}${item('Alergias', h.alergias)}${item('Convênio', h.convenio)}${item('Tipo sanguíneo', h.tipo_sanguineo)}</div></div>`);
}

function formAba(h, campos, titulo) {
  area(`<form class="cartao" id="f-aba"><h3>${titulo}</h3><div class="form">${campos}</div>
    <div class="rodape-form"><button class="btn principal" type="submit">Salvar alterações</button></div></form>`);
  $('#f-aba').onsubmit = async e => { e.preventDefault(); const f = leForm(e.target);
    if ('alertas' in f) f.alertas = (f.alertas || '').split('\n').map(s => s.trim()).filter(Boolean);
    try { await grava('hosp', 'update', f, { id: h.id }); aviso('Salvo.'); rota(); } catch (err) { erroBanco(err); } };
}
function abaDados(h) {
  formAba(h, `
    ${campo('Nome completo', 'nome', h.nome, { cls: 'c4', obrig: true })}${campo('Tipo', 'tipo', h.tipo, { cls: 'c2', opcoes: ['Permanente', 'Temporária', 'Day Care'] })}
    ${campo('Nascimento', 'nascimento', h.nascimento, { tipo: 'date', cls: 'c2' })}${campo('Sexo', 'sexo', h.sexo, { cls: 'c2', opcoes: ['', 'Feminino', 'Masculino'] })}
    ${campo('Grau de dependência', 'grau_dependencia', h.grau_dependencia, { cls: 'c2', opcoes: ['', ...GRAUS] })}
    ${campo('CPF', 'cpf', h.cpf, { cls: 'c2' })}${campo('RG', 'rg', h.rg, { cls: 'c2' })}${campo('Estado civil', 'estado_civil', h.estado_civil, { cls: 'c2' })}
    ${campo('Nacionalidade', 'nacionalidade', h.nacionalidade, { cls: 'c2' })}${campo('Profissão', 'profissao', h.profissao, { cls: 'c2' })}${campo('Escolaridade', 'escolaridade', h.escolaridade, { cls: 'c2' })}
    ${campo('Aposentadoria', 'aposentadoria', h.aposentadoria, { cls: 'c2' })}${campo('Data de entrada', 'admissao', h.admissao, { tipo: 'date', cls: 'c2' })}
    ${campo('Informações do IW', 'iw_info', h.iw_info, { cls: 'c2' })}${campo('Observações', 'obs', h.obs, { tipo: 'area', cls: 'c6' })}`, 'Dados pessoais');
}
function abaSaude(h) {
  formAba(h, `
    ${campo('Diagnósticos', 'diagnosticos', h.diagnosticos, { tipo: 'area', cls: 'c6' })}
    ${campo('Alergias', 'alergias', h.alergias, { cls: 'c3' })}${campo('Tipo sanguíneo', 'tipo_sanguineo', h.tipo_sanguineo, { cls: 'c3' })}
    ${campo('Convênio', 'convenio', h.convenio, { cls: 'c3' })}${campo('Contato de emergência', 'contato_emergencia', h.contato_emergencia, { cls: 'c3' })}
    ${campo('Pode sair? (restrição de saída)', 'restricao_saida', h.restricao_saida, { cls: 'c3' })}${campo('Visitas (restrição)', 'restricao_visita', h.restricao_visita, { cls: 'c3' })}
    ${campo('Procedimentos', 'procedimentos', h.procedimentos, { tipo: 'area', cls: 'c6' })}
    ${campo('Observações de saúde', 'obs_saude', h.obs_saude, { tipo: 'area', cls: 'c6' })}
    ${campo('Alertas (um por linha — aparecem em destaque no resumo)', 'alertas', (h.alertas || []).join('\n'), { tipo: 'area', cls: 'c6' })}`, 'Saúde');
}

// --- responsáveis ---
const CAMPOS_RESP = r => `
  ${campo('Nome', 'nome', r.nome, { cls: 'c4', obrig: true })}${campo('Telefone', 'telefone', r.telefone, { cls: 'c2' })}
  ${campo('CPF', 'cpf', r.cpf, { cls: 'c2' })}${campo('RG', 'rg', r.rg, { cls: 'c2' })}${campo('E-mail', 'email', r.email, { cls: 'c2' })}
  ${campo('Profissão', 'profissao', r.profissao, { cls: 'c2' })}${campo('Estado civil', 'estado_civil', r.estado_civil, { cls: 'c2' })}${campo('Nascimento', 'nascimento', r.nascimento, { tipo: 'date', cls: 'c2' })}
  ${campo('Endereço', 'endereco', r.endereco, { cls: 'c4' })}${campo('Número', 'numero', r.numero, { cls: 'c2' })}
  ${campo('Bairro', 'bairro', r.bairro, { cls: 'c2' })}${campo('Cidade', 'municipio', r.municipio, { cls: 'c2' })}${campo('UF', 'uf', r.uf, { cls: 'c1' })}${campo('CEP', 'cep', r.cep, { cls: 'c1' })}`;
function abaResp(h) {
  const L = respsDe(h.id);
  area(`<div class="acoes" style="margin-bottom:12px"><button class="btn principal" id="r-novo">+ Adicionar responsável</button><button class="btn" id="r-ligar">Ligar responsável já cadastrado</button></div>
  <div class="grade g2">${L.map(x => {
    const outros = S.hr.filter(y => y.responsavel_id === x.r.id && y.hospede_id !== h.id).map(y => H(y.hospede_id)).filter(Boolean);
    return `<div class="cartao"><h3>${esc(x.r.nome)} ${x.principal ? '<span class="selo s-ok">Principal</span>' : ''}</h3>
      <div class="dados">${item('Parentesco', x.parentesco)}${item('Papel', x.papel)}${item('Telefone', x.r.telefone)}${item('E-mail', x.r.email)}${item('CPF', x.r.cpf)}
      ${item('Endereço', [x.r.endereco, x.r.numero, x.r.bairro, x.r.municipio, x.r.uf].filter(Boolean).join(', '))}</div>
      ${outros.length ? `<p class="dica">Também responsável por: ${outros.map(o => `<a href="#/hospede/${o.id}/responsaveis">${esc(nomeBonito(o.nome))}</a>`).join(', ')}</p>` : ''}
      <div class="rodape-form"><button class="btn peq perigo" data-tira="${x.r.id}">Desligar</button><button class="btn peq" data-edita="${x.r.id}">Editar</button></div></div>`;
  }).join('') || '<p class="vazio">Nenhum responsável cadastrado.</p>'}</div>`);
  $('#r-novo').onclick = () => editaResp(h, null);
  $('#r-ligar').onclick = () => ligaResp(h);
  $$('[data-edita]').forEach(b => b.onclick = () => editaResp(h, L.find(x => x.r.id === b.dataset.edita)));
  $$('[data-tira]').forEach(b => b.onclick = async () => {
    const x = L.find(y => y.r.id === b.dataset.tira);
    if (!confirm(`Desligar ${x.r.nome} de ${nomeBonito(h.nome)}? O cadastro do responsável continua guardado.`)) return;
    try { await grava('hr', 'delete', null, { hospede_id: h.id, responsavel_id: x.r.id }); aviso('Responsável desligado.'); rota(); } catch (e) { erroBanco(e); }
  });
}
function editaResp(h, x) {
  const r = x?.r || {};
  abreDialogo(`<h2>${x ? 'Editar responsável' : 'Novo responsável'}</h2><div class="form">${CAMPOS_RESP(r)}
    ${campo('Parentesco', 'parentesco', x?.parentesco, { cls: 'c2' })}${campo('Papel', 'papel', x?.papel || 'financeiro', { cls: 'c2', opcoes: [['financeiro', 'Financeiro'], ['adicional', 'Adicional'], ['contato', 'Só contato']] })}
    <div class="c2"><label><input type="checkbox" name="principal" ${x?.principal || !respsDe(h.id).length ? 'checked' : ''} style="width:auto"> Responsável principal</label></div></div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const { parentesco, papel, principal, ...dados } = f;
    let rid = r.id;
    if (rid) await grava('resp', 'update', dados, { id: rid }); else rid = (await grava('resp', 'insert', dados))[0].id;
    if (principal) for (const y of S.hr.filter(y => y.hospede_id === h.id && y.principal && y.responsavel_id !== rid)) await grava('hr', 'update', { principal: false }, { hospede_id: h.id, responsavel_id: y.responsavel_id });
    if (x) await grava('hr', 'update', { parentesco, papel, principal }, { hospede_id: h.id, responsavel_id: rid });
    else await grava('hr', 'insert', { hospede_id: h.id, responsavel_id: rid, parentesco, papel, principal });
    aviso('Responsável salvo.'); rota();
  });
}
function ligaResp(h) {
  const ja = new Set(S.hr.filter(x => x.hospede_id === h.id).map(x => x.responsavel_id));
  const op = S.resp.filter(r => !ja.has(r.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  abreDialogo(`<h2>Ligar responsável já cadastrado</h2><p class="dica" style="margin-bottom:10px">Use quando a mesma pessoa responde por mais de um hóspede.</p>
    <div class="form">${campo('Responsável', 'rid', '', { cls: 'c4', obrig: true, opcoes: [['', 'Escolha…'], ...op.map(r => [r.id, r.nome])] })}${campo('Parentesco', 'parentesco', '', { cls: 'c2' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Ligar</button></div>`, async f => {
    await grava('hr', 'insert', { hospede_id: h.id, responsavel_id: f.rid, parentesco: f.parentesco, papel: 'financeiro', principal: !ja.size });
    aviso('Responsável ligado.'); rota();
  });
}

// --- contrato e valores ---
function abaContrato(h) {
  const c = contratoDe(h.id) || {}, V = valoresDe(h.id), R = S.reaj.filter(r => r.hospede_id === h.id), E = S.esp.filter(e => e.hospede_id === h.id);
  const rs = respsDe(h.id);
  area(`<div class="grade g2">
  <form class="cartao" id="f-ctr"><h3>Contrato</h3><div class="form">
    ${campo('Responsável financeiro', 'responsavel_id', c.responsavel_id, { cls: 'c6', opcoes: [['', '—'], ...rs.map(x => [x.r.id, x.r.nome])] })}
    ${campo('Início', 'inicio', c.inicio, { tipo: 'date', cls: 'c3' })}${campo('Dia do vencimento', 'dia_vencimento', c.dia_vencimento, { tipo: 'number', cls: 'c3', extra: 'min="1" max="31"' })}
    ${campo('Índice de reajuste', 'indice_reajuste', c.indice_reajuste, { cls: 'c3', opcoes: ['', 'IPCA', 'IGP-M', 'INPC', 'Outro'] })}
    ${campo('Mês do reajuste', 'mes_reajuste', c.mes_reajuste, { cls: 'c3', opcoes: [['', '—'], ...MESES.map((m, i) => [i + 1, m])] })}
    ${campo('Forma de pagamento', 'forma_pagamento', c.forma_pagamento, { cls: 'c2', opcoes: ['', 'Pix', 'Boleto', 'Transferência', 'Dinheiro'] })}
    ${campo('Conta', 'conta', c.conta, { cls: 'c2', opcoes: ['', 'PF', 'PJ'] })}${campo('Documento fiscal', 'documento_fiscal', c.documento_fiscal, { cls: 'c2', opcoes: ['', 'Nota fiscal', 'Recibo'] })}
    ${campo('13ª mensalidade', 'forma_13', c.forma_13 || (c.decimo_terceiro ? 'diluida' : ''), { cls: 'c6', opcoes: [['', '—'], ['diluida', 'Diluída nas mensalidades (12 parcelas)'], ['dezembro', 'De uma vez em dezembro (13 parcelas)'], ['nao', 'Não paga 13ª']] })}
    ${h.tipo === 'Temporária' ? campo('Fim do período (hospedagem temporária)', 'fim', c.dados?.fim || '', { tipo: 'date', cls: 'c6' }) : ''}</div>
    <p class="dica">Contrato vigente: ${(() => { const v = contratoVig(h); return v ? `${fData(v.ini)} a ${fData(v.fim)}${v.estimado ? ' (estimado pela entrada e mês do reajuste)' : ''} ${ctrTag(v)}` : '—'; })()}</p>
    <div class="rodape-form"><a class="btn" href="#/contrato/${h.id}" style="margin-right:auto">📄 Gerar contrato em PDF</a><button class="btn" id="b-renov">🔄 Renovar contrato</button><button class="btn principal" type="submit">Salvar contrato</button></div></form>
  <div class="cartao"><h3>Valores da mensalidade</h3>
    <table class="tab"><thead><tr><th>A partir de</th><th class="num">Valor</th><th>Motivo</th></tr></thead><tbody>
    ${V.slice().reverse().map(v => `<tr><td>${v.desde <= '2001-01-01' ? 'início' : fMes(v.desde)}</td><td class="num">${fMoeda(v.valor)}${v.diluida != null ? `<small class="d">${v.diluida ? '13ª diluída' : '13ª em dezembro'}</small>` : ''}</td><td>${esc(v.motivo || '')}</td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Sem valor cadastrado.</td></tr>'}
    </tbody></table>
    ${E.length ? `<p class="dica">Valores especiais: ${E.map(e => `${fMesCurto(e.mes)} ${fMoeda(e.valor)}`).join(' · ')}</p>` : ''}
    ${R.length ? `<p class="dica">Reajustes registrados: ${R.map(r => `${fData(r.registrado_em)} · ${esc(r.indice || '')} ${r.percentual ?? ''}% · ${fMoeda(r.valor_de)} → ${fMoeda(r.valor_para)}${r.forma ? ' · ' + esc(r.forma) : ''}`).join('<br>')}</p>` : ''}
    <div class="rodape-form"><button class="btn" id="b-esp">Valor especial de um mês</button><button class="btn principal" id="b-val">+ Novo valor / reajuste</button></div></div>
  </div>`);
  $('#b-renov').onclick = e => { e.preventDefault(); dlgRenov(h); };
  $('#f-ctr').onsubmit = async e => { e.preventDefault(); const f = leForm(e.target);
    f.dia_vencimento = f.dia_vencimento ? +f.dia_vencimento : null; f.mes_reajuste = f.mes_reajuste ? +f.mes_reajuste : null;
    if ('fim' in f) { const { fim: _f, prazo: _p, ...resto } = c.dados || {}; f.dados = f.fim ? { ...resto, fim: f.fim, prazo: 'Hospedagem temporária' } : resto; delete f.fim; }
    try { if (c.id) await grava('ctr', 'update', f, { id: c.id }); else await grava('ctr', 'insert', { ...f, hospede_id: h.id, ativo: true }); aviso('Contrato salvo.'); rota(); } catch (err) { erroBanco(err); } };
  $('#b-val').onclick = () => {
    const atual = mensalidade(h.id)?.valor;
    abreDialogo(`<h2>Novo valor da mensalidade</h2><div class="form">
      ${campo('Vale a partir de (mês)', 'mes', addMes(mesAtual(), 1).slice(0, 7), { tipo: 'month', cls: 'c3', obrig: true })}
      ${campo('Novo valor (R$)', 'valor', '', { tipo: 'number', cls: 'c3', obrig: true, extra: 'step="0.01" min="0"' })}
      ${campo('Motivo', 'motivo', 'Reajuste anual', { cls: 'c3' })}${campo('Índice / %', 'pct', '', { cls: 'c3', extra: 'placeholder="ex.: 4,63"' })}</div>
      <p class="dica">Valor atual: ${fMoeda(atual)}. O histórico fica guardado.</p>
      <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
      const desde = f.mes + '-01', v = +f.valor;
      const ja = S.vals.find(x => x.hospede_id === h.id && x.desde === desde);
      if (ja) await grava('vals', 'update', { valor: v, motivo: f.motivo }, { id: ja.id }); else await grava('vals', 'insert', { hospede_id: h.id, desde, valor: v, motivo: f.motivo });
      if (/reajuste/i.test(f.motivo || '')) await grava('reaj', 'insert', { hospede_id: h.id, registrado_em: hojeISO(), inicio: desde, indice: c.indice_reajuste, percentual: f.pct ? +String(f.pct).replace(',', '.').replace('%', '') || null : (atual ? Math.round((v / atual - 1) * 10000) / 100 : null), valor_de: atual, valor_para: v });
      aviso('Novo valor salvo.'); rota();
    });
  };
  $('#b-esp').onclick = () => abreDialogo(`<h2>Valor especial de um mês</h2><p class="dica" style="margin-bottom:10px">Para um mês com valor diferente (entrada no meio do mês, desconto combinado…).</p><div class="form">
      ${campo('Mês', 'mes', mesAtual().slice(0, 7), { tipo: 'month', cls: 'c3', obrig: true })}${campo('Valor (R$)', 'valor', '', { tipo: 'number', cls: 'c3', obrig: true, extra: 'step="0.01"' })}
      ${campo('Observação', 'obs', '', { cls: 'c6' })}</div>
      <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const mes = f.mes + '-01';
    if (S.esp.find(x => x.hospede_id === h.id && x.mes === mes)) await grava('esp', 'update', { valor: +f.valor, obs: f.obs }, { hospede_id: h.id, mes });
    else await grava('esp', 'insert', { hospede_id: h.id, mes, valor: +f.valor, obs: f.obs });
    aviso('Valor especial salvo.'); rota();
  });
}

// --- pagamentos ---
const TIPOS_L = ['Mensalidade', 'Almoço familiares', 'Day Care', 'Multa/Juros', 'Reserva de vaga', 'Outro'];
function editaLanc(h, l) {
  const m = mensalidade(h.id), c = contratoDe(h.id);
  abreDialogo(`<h2>${l ? 'Editar pagamento' : 'Registrar pagamento'}</h2>
<div class="form">
    ${campo('Hóspede', 'hospede_id', l?.hospede_id || h?.id, { cls: 'c6', obrig: true, opcoes: [['', 'Escolha…'], ...S.hosp.filter(x => x.status === 'ativo' || x.id === (l?.hospede_id || h?.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map(x => [x.id, nomeBonito(x.nome)])] })}
    ${campo('Tipo', 'tipo', l?.tipo || 'Mensalidade', { cls: 'c3', opcoes: TIPOS_L })}${campo('Mês de referência', 'ref', (l?.referencia || mesAtual()).slice(0, 7), { tipo: 'month', cls: 'c3', obrig: true })}
    ${campo('Data do pagamento', 'data_pagamento', l ? l.data_pagamento : hojeISO(), { tipo: 'date', cls: 'c3' })}${campo('Valor (R$)', 'valor', l?.valor ?? (h ? m?.valor : ''), { tipo: 'number', cls: 'c3', obrig: true, extra: 'step="0.01"' })}
    ${campo('Forma', 'forma', l?.forma ?? c?.forma_pagamento, { cls: 'c2', opcoes: ['', 'Pix', 'Boleto', 'Transferência', 'Dinheiro'] })}${campo('Conta', 'conta', l?.conta ?? c?.conta, { cls: 'c2', opcoes: ['', 'PF', 'PJ'] })}
    ${campo('Nº nota/recibo', 'numero_documento', l?.numero_documento, { cls: 'c2' })}${campo('Observação', 'obs', l?.obs, { cls: 'c6' })}</div>
    <div class="rodape-form">${l ? '<button class="btn perigo" id="l-apaga" style="margin-right:auto">Apagar</button>' : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Salvar</button></div>`, async f => {
    const d = { hospede_id: f.hospede_id, tipo: f.tipo, referencia: f.ref + '-01', data_pagamento: f.data_pagamento, valor: +f.valor, forma: f.forma, conta: f.conta, numero_documento: f.numero_documento, obs: f.obs };
    if (l) await grava('lanc', 'update', d, { id: l.id }); else await grava('lanc', 'insert', d);
    aviso('Pagamento salvo.'); rota();
  });
  if (l) $('#l-apaga').onclick = async e => { e.preventDefault(); if (!confirm('Apagar este pagamento?')) return;
    try { await grava('lanc', 'delete', null, { id: l.id }); $('#dlg').close(); aviso('Pagamento apagado.'); rota(); } catch (err) { erroBanco(err); } };
}
function abaPagamentos(h) {
  const L = lancDe(h.id);
  const total = L.reduce((s, l) => s + (+l.valor || 0), 0);
  area(`<div class="cartao"><div class="cabeca" style="margin-bottom:8px"><h3 style="margin:0">Pagamentos</h3><button class="btn principal" id="l-novo">+ Registrar pagamento</button></div>
    <div class="rolagem"><table class="tab"><thead><tr><th>Referência</th><th>Tipo</th><th>Pago em</th><th class="num">Valor</th><th>Forma</th><th>Conta</th><th>Obs.</th></tr></thead><tbody>
    ${L.map(l => `<tr class="click" data-l="${l.id}"><td>${fMesCurto(l.referencia)}</td><td>${esc(l.tipo)}</td><td>${fData(l.data_pagamento)}</td><td class="num">${fMoeda(l.valor)}</td><td>${esc(l.forma || '')}</td><td>${esc(l.conta || '')}</td><td>${esc(l.obs || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhum pagamento registrado.</td></tr>'}
    </tbody></table></div><p class="dica">${L.length} lançamento(s) · total ${fMoeda(total)} · clique numa linha para corrigir.</p></div>`);
  $('#l-novo').onclick = () => editaLanc(h, null);
  $$('tr[data-l]').forEach(tr => tr.onclick = () => editaLanc(h, S.lanc.find(l => l.id === tr.dataset.l)));
}

// --- quarto e histórico ---
function abaQuarto(h) {
  const O = S.ocup.filter(o => o.hospede_id === h.id).sort((a, b) => (b.desde || '').localeCompare(a.desde || '')), l = leitoDe(h.id);
  area(`<div class="grade g2"><div class="cartao"><h3>Leito atual</h3>${miniQuarto(l)}
    <div class="rodape-form">${h.status === 'ativo' ? `<button class="btn perigo" id="q-saida" style="margin-right:auto">Registrar saída</button><button class="btn principal" id="q-muda">${l ? 'Mudar de quarto' : 'Escolher leito'}</button>` : `<button class="btn" id="q-volta">Registrar retorno</button>`}</div></div>
    <div class="cartao"><h3>Histórico de quartos</h3><ul class="lista">${O.map(o => `<li>🛏️ <b>Leito ${esc(o.leito_id)}</b><span class="dir">${o.desde ? 'de ' + fData(o.desde) : ''} ${o.ate ? 'até ' + fData(o.ate) : '· atual'}${o.obs ? '<br>' + esc(o.obs) : ''}</span></li>`).join('') || '<li class="vazio">Sem histórico.</li>'}</ul>
    ${h.status === 'saiu' ? `<p class="dica"><b>Saída:</b> ${fData(h.saida_data)} · ${esc(h.saida_motivo || '')} ${esc(h.saida_obs || '')}</p>` : ''}</div></div>`);
  if ($('#q-muda')) $('#q-muda').onclick = () => mudaLeito(h);
  if ($('#q-saida')) $('#q-saida').onclick = () => registraSaida(h);
  if ($('#q-volta')) $('#q-volta').onclick = async () => { if (!confirm('Marcar que este hóspede voltou para a casa?')) return;
    try { await grava('hosp', 'update', { status: 'ativo', saida_data: null, saida_motivo: null, saida_obs: null }, { id: h.id }); aviso('Retorno registrado. Escolha o leito.'); rota(); } catch (e) { erroBanco(e); } };
}
function mudaLeito(h, leitoPre) {
  const atual = leitoDe(h.id), vagos = leitosVagos();
  // ocupados por outro hóspede: só dá para trocar se este hóspede já tem leito (o outro vai para o leito dele)
  const ocupados = atual ? S.leitos.filter(l => l.ativo && l.id !== atual && quemNoLeito(l.id)) : [];
  if (!vagos.length && !ocupados.length) { aviso('Não há leito vago. Cadastre um leito no mapa primeiro.', true); return; }
  const opcoes = [['', 'Escolha…'],
    ...vagos.map(l => [l.id, 'Leito ' + l.id + ' · vago']),
    ...ocupados.map(l => [l.id, 'Leito ' + l.id + ' · trocar com ' + nomeBonito(quemNoLeito(l.id).nome)])];
  abreDialogo(`<h2>${atual ? 'Mudar de quarto' : 'Escolher leito'} · ${esc(nomeBonito(h.nome))}</h2><div class="form">
    ${campo('Novo leito', 'leito', leitoPre || '', { cls: 'c6', obrig: true, opcoes })}
    ${campo('A partir de', 'data', hojeISO(), { tipo: 'date', cls: 'c3', obrig: true })}${campo('Motivo (opcional)', 'obs', '', { cls: 'c3' })}</div>
    <p class="dica" id="ml-dica">${atual ? `Sai do leito ${esc(atual)}. O histórico fica guardado.` : ''}${atual ? ' Para trocar com outro hóspede, escolha o leito dele: os dois trocam de lugar.' : ''}</p>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Confirmar</button></div>`, async f => {
    const outro = quemNoLeito(f.leito);
    const o = ocupAtual(h.id);
    if (outro && outro.id !== h.id) {
      if (!o) { aviso('Este hóspede não tem leito para trocar. Escolha um leito vago.', true); return false; }
      const o2 = ocupAtual(outro.id), motivo = f.obs || ('Troca de leito com ' + nomeBonito(h.nome));
      // fecha as duas ocupações antes de abrir as novas (cada leito só pode ter um hóspede ao mesmo tempo)
      await grava('ocup', 'update', { ate: f.data }, { id: o.id });
      await grava('ocup', 'update', { ate: f.data }, { id: o2.id });
      await grava('ocup', 'insert', { hospede_id: h.id, leito_id: f.leito, desde: f.data, obs: f.obs || ('Troca de leito com ' + nomeBonito(outro.nome)) });
      await grava('ocup', 'insert', { hospede_id: outro.id, leito_id: o.leito_id, desde: f.data, obs: motivo });
      aviso(`Troca feita: ${nomeBonito(h.nome)} no leito ${f.leito} e ${nomeBonito(outro.nome)} no leito ${o.leito_id}.`); rota(); return;
    }
    if (o) await grava('ocup', 'update', { ate: f.data }, { id: o.id });
    await grava('ocup', 'insert', { hospede_id: h.id, leito_id: f.leito, desde: f.data, obs: f.obs });
    aviso(`${nomeBonito(h.nome)} agora está no leito ${f.leito}.`); rota();
  });
  const sel = $('#f_leito'), dica = $('#ml-dica');
  if (sel && dica) sel.onchange = () => { const q = quemNoLeito(sel.value);
    dica.innerHTML = q && atual ? `<b>Troca:</b> ${esc(nomeBonito(h.nome))} vai para o leito ${esc(sel.value)} e ${esc(nomeBonito(q.nome))} vem para o leito ${esc(atual)}. O histórico dos dois fica guardado.`
      : (atual ? `Sai do leito ${esc(atual)}. O histórico fica guardado.` : ''); };
}
function registraSaida(h) {
  abreDialogo(`<h2>Registrar saída · ${esc(nomeBonito(h.nome))}</h2><div class="form">
    ${campo('Data da saída', 'data', hojeISO(), { tipo: 'date', cls: 'c3', obrig: true })}${campo('Motivo', 'motivo', '', { cls: 'c3', obrig: true, opcoes: ['', 'Saída para outro local', 'Retorno para a família', 'Internação hospitalar', 'Falecimento', 'Fim do Day Care', 'Outro'] })}
    ${campo('Observação', 'obs', '', { tipo: 'area', cls: 'c6' })}</div>
    <p class="dica">O leito fica vago no mapa. A ficha, os pagamentos e o histórico continuam guardados.</p>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" type="submit">Registrar saída</button></div>`, async f => {
    const o = ocupAtual(h.id); if (o) await grava('ocup', 'update', { ate: f.data }, { id: o.id });
    const c = contratoDe(h.id); if (c?.id) await grava('ctr', 'update', { ativo: false }, { id: c.id });
    await grava('hosp', 'update', { status: 'saiu', saida_data: f.data, saida_motivo: f.motivo, saida_obs: f.obs }, { id: h.id });
    aviso('Saída registrada.'); rota();
  });
}

// ---------- MAPA ----------
function leitoHTML(l, atual) {
  const h = quemNoLeito(l.id);
  if (!h) return `<button class="leito vago" data-vago="${esc(l.id)}"><span class="barra" style="background:transparent"></span><span class="lt">${esc(l.id.slice(2) || l.id)}</span><span class="n">Vago<small>clique para colocar alguém</small></span></button>`;
  const cor = { ind: 'var(--ind)', par: 'var(--par)', tot: 'var(--tot)', sem: 'var(--sem)' }[grauCls(h.grau_dependencia)];
  return `<a class="leito ${atual ? 'atual' : ''}" href="#/hospede/${h.id}"><span class="barra" style="background:${cor}"></span><span class="lt">${esc(l.id.slice(2) || l.id)}</span>
    <span class="n">${esc(nomeBonito(h.nome))}<small>${esc(h.grau_dependencia || 'Sem registro')}${h.nascimento ? ' · ' + idade(h.nascimento) + ' anos' : ''}</small></span></a>`;
}
function vMapa(destaque) {
  const ls = S.leitos.filter(l => l.ativo), oc = ls.filter(l => quemNoLeito(l.id)).length;
  tela(`<div class="cabeca"><div><h1>Mapa dos quartos</h1><p>${oc} ocupados · ${ls.length - oc} vagos · ${ls.length} leitos em ${S.quartos.length} quartos</p></div>
    <div class="acoes"><input type="search" id="m-busca" placeholder="Achar hóspede no mapa" style="width:230px" aria-label="Achar hóspede"><button class="btn" id="m-quarto">+ Quarto</button><button class="btn" onclick="print()">Imprimir</button></div></div>
  <div class="legenda" style="margin-bottom:14px"><span><i style="background:var(--ind)"></i>Independente</span><span><i style="background:var(--par)"></i>Parcialmente dependente</span><span><i style="background:var(--tot)"></i>Totalmente dependente</span><span><i style="background:#bbb"></i>Vago</span></div>
  <div class="mapa">${S.quartos.map(q => { const L = S.leitos.filter(l => l.quarto_id === q.id && l.ativo);
    return `<section class="quarto" data-q="${esc(q.id)}"><h3>Quarto ${esc(q.id)}<small>${L.filter(l => quemNoLeito(l.id)).length}/${L.length} ocupados</small></h3>${L.map(l => leitoHTML(l, destaque === l.id)).join('')}<button class="add-leito" data-addl="${esc(q.id)}">+ leito</button></section>`; }).join('')}</div>`);
  ligaVagos();
  $$('[data-addl]').forEach(b => b.onclick = () => novoLeito(b.dataset.addl));
  $('#m-quarto').onclick = () => abreDialogo(`<h2>Novo quarto</h2><div class="form">${campo('Número do quarto', 'id', '', { cls: 'c2', obrig: true, extra: 'placeholder="15" maxlength="2"' })}${campo('Quantos leitos', 'n', '2', { tipo: 'number', cls: 'c2', extra: 'min="1" max="4"' })}</div>
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Criar</button></div>`, async f => {
    const id = String(f.id).padStart(2, '0'); if (S.quartos.find(q => q.id === id)) { aviso('Esse quarto já existe.', true); return false; }
    await grava('quartos', 'insert', { id, descricao: 'Quarto ' + id });
    for (let i = 0; i < Math.max(1, Math.min(4, +f.n || 1)); i++) await grava('leitos', 'insert', { id: id + 'ABCD'[i], quarto_id: id, ativo: true });
    S.quartos.sort((a, b) => a.id.localeCompare(b.id)); S.leitos.sort((a, b) => a.id.localeCompare(b.id)); aviso('Quarto criado.'); rota();
  });
  $('#m-busca').oninput = e => { const b = e.target.value.toLowerCase().trim(); $$('.quarto').forEach(q => q.classList.toggle('destaque', !!b && q.textContent.toLowerCase().includes(b))); const p = $('.quarto.destaque'); if (p) p.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  if (destaque) { const el = $(`[data-q="${CSS.escape(destaque.slice(0, 2))}"]`); if (el) { el.classList.add('destaque'); el.scrollIntoView({ block: 'center' }); } }
}
function ligaVagos() {
  $$('[data-vago]').forEach(b => b.onclick = () => {
    const lid = b.dataset.vago, sem = ativos().filter(h => !leitoDe(h.id));
    abreDialogo(`<h2>Leito ${esc(lid)} vago</h2><p>O que você quer fazer?</p>
      ${sem.length ? `<div class="form">${campo('Colocar hóspede que está sem leito', 'hid', '', { cls: 'c6', opcoes: [['', 'Escolha…'], ...sem.map(h => [h.id, nomeBonito(h.nome)])] })}</div>` : '<p class="dica">Todos os hóspedes da casa já têm leito. Para trocar alguém de quarto, abra a ficha dele.</p>'}
      <div class="rodape-form"><button class="btn" id="v-novo" style="margin-right:auto">Cadastrar hóspede novo aqui</button><button class="btn" data-fechar>Fechar</button>${sem.length ? '<button class="btn principal" type="submit">Colocar no leito</button>' : ''}</div>`, async f => {
      if (!f.hid) { aviso('Escolha o hóspede.', true); return false; }
      await grava('ocup', 'insert', { hospede_id: f.hid, leito_id: lid, desde: hojeISO() }); aviso('Leito ocupado.'); rota();
    });
    $('#v-novo').onclick = e => { e.preventDefault(); $('#dlg').close(); novoHospede(lid); };
  });
}
function novoLeito(q) {
  const usados = S.leitos.filter(l => l.quarto_id === q).map(l => l.id.slice(2));
  const prox = 'ABCDEFGH'.split('').find(x => !usados.includes(x));
  if (!confirm(`Criar o leito ${q}${prox} no quarto ${q}?`)) return;
  grava('leitos', 'insert', { id: q + prox, quarto_id: q, ativo: true }).then(() => { S.leitos.sort((a, b) => a.id.localeCompare(b.id)); aviso('Leito criado.'); rota(); }).catch(erroBanco);
}

// ---------- PEDIDOS ----------
function vPedidos() {
  const ab = S.pedidos.filter(p => !p.feito).sort((a, b) => (b.criado_em || '').localeCompare(a.criado_em || ''));
  const ok = S.pedidos.filter(p => p.feito).sort((a, b) => (b.feito_em || '').localeCompare(a.feito_em || ''));
  const linha = p => `<li><div style="flex:1"><div style="${p.feito ? 'text-decoration:line-through;color:var(--soft)' : ''}">${esc(p.texto)}</div>
    <small style="color:var(--soft)">${p.autor ? '<b>' + esc(p.autor) + '</b> · ' : ''}${p.criado_em ? new Date(p.criado_em).toLocaleString('pt-BR') : ''} · ${esc(p.painel)}${p.aba ? ' › ' + esc(p.aba) : ''}${p.detalhe ? ' · ' + esc(p.detalhe) : ''}${p.nota ? ' · ' + esc(p.nota) : ''}</small></div>
    <button class="btn peq" data-p="${p.id}">${p.feito ? 'Reabrir' : 'Marcar resolvido'}</button></li>`;
  tela(`<div class="cabeca"><div><h1>Pedidos de alteração</h1><p>O que você quer que mude no sistema. O Claude confere esta lista sempre que for mexer.</p></div>
    <div class="acoes"><button class="btn principal" id="p-novo">+ Novo pedido</button></div></div>
  <div class="grade g2"><div class="cartao"><h3>Em aberto (${ab.length})</h3><ul class="lista">${ab.map(linha).join('') || '<li class="vazio">Nenhum pedido em aberto.</li>'}</ul></div>
  <div class="cartao"><h3>Resolvidos (${ok.length})</h3><ul class="lista">${ok.map(linha).join('') || '<li class="vazio">Nenhum ainda.</li>'}</ul></div></div>`);
  $('#p-novo').onclick = () => pedeAlteracao();
  $$('[data-p]').forEach(b => b.onclick = async () => { const p = S.pedidos.find(x => x.id === b.dataset.p);
    try { await grava('pedidos', 'update', { feito: !p.feito, feito_em: p.feito ? null : new Date().toISOString(), por: p.feito ? null : S.perfil.nome }, { id: p.id }); atualizaContador(); rota(); } catch (e) { erroBanco(e); } });
}
function pedeAlteracao() {
  const r = location.hash.replace(/^#\/?/, '') || 'inicio';
  const telaAtual = $('#conteudo h1')?.textContent || r;
  const abaAtual = $('.abas a.on')?.textContent || '';
  const meus = S.pedidos.filter(p => !p.feito && p.autor === S.perfil.nome).sort((a, b) => (b.criado_em || '').localeCompare(a.criado_em || ''));
  abreDialogo(`<h2>Pedir alteração</h2><p class="dica" style="margin-bottom:10px">Descreva o que você quer mudar, do seu jeito. A tela em que você está vai junto automaticamente.</p>
    <div class="form">${campo('O que você quer?', 'texto', '', { tipo: 'area', cls: 'c6', extra: 'required rows="5"' })}</div>
    <p class="dica">Tela: <b>${esc(telaAtual)}</b>${abaAtual ? ' › ' + esc(abaAtual) : ''}</p>
    ${!ehGestao() && meus.length ? `<div class="alerta-box" style="background:var(--ol3);border-color:var(--line);margin-top:12px"><b>Seus pedidos em aberto (${meus.length})</b><ul style="margin:6px 0 0;padding-left:18px">${meus.map(p => `<li>${esc(p.texto)} <small style="color:var(--soft)">· ${p.criado_em ? new Date(p.criado_em).toLocaleDateString('pt-BR') : ''}</small></li>`).join('')}</ul></div>` : ''}
    <div class="rodape-form"><button class="btn" data-fechar>Cancelar</button><button class="btn principal" type="submit">Enviar pedido</button></div>`, async f => {
    if (!f.texto) return false;
    await grava('pedidos', 'insert', { painel: 'sistema', tipo: 'Alteração', texto: f.texto, aba: abaAtual || telaAtual, detalhe: `${telaAtual} (#/${r})`, autor: S.perfil.nome, feito: false });
    atualizaContador(); aviso('Pedido anotado. Obrigado!');
  });
}
$('#btn-pedido').onclick = () => pedeAlteracao();

window.addEventListener('DOMContentLoaded', iniciar);
