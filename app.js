'use strict';
// Cada teléfono guarda una copia completa y la fusiona con las demás: por registro, gana el cambio más reciente.
// Lo que viaja va cifrado (AES-GCM) con la clave que está después del # del enlace; esa clave nunca llega al servidor.
const SERVIDORES = window.SERVIDORES || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt'];
const $ = id => document.getElementById(id), enc = new TextEncoder(), dec = new TextDecoder();
const PRUEBA = location.search === '?prueba'; // sin copia local ni contenido inicial: solo muestra lo que llega por la red
const leer = k => { if (PRUEBA) return null; try { return localStorage.getItem(k) } catch { return null } };
const guardar = (k, v) => { if (PRUEBA) return; try { localStorage.setItem(k, v) } catch {} };
const azar = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
let clave = location.hash.slice(1);
if (!/^[a-z0-9]{16,64}$/.test(clave)) { clave = leer('ultima') || azar(24); history.replaceState(null, '', '#' + clave); }
guardar('ultima', clave);
addEventListener('hashchange', () => location.reload());

let S = {}; // id -> registro {k:'i'|'g'|'n', t, ...}
let filtro = '', aes, tema, clientes = [], timer;
const gana = (a, b) => !b || a.t > b.t || (a.t === b.t && JSON.stringify(a) > JSON.stringify(b));
const valido = r => r && typeof r === 'object' && Number.isFinite(r.t) && r.t < Date.now() + 864e5 && ['i', 'g', 'n'].includes(r.k);
function fusionar(otro) { // devuelve [cambió lo mío, al otro le falta algo]
  let cambio = false, falta = false;
  for (const [id, r] of Object.entries(otro)) if (valido(r) && gana(r, S[id])) { S[id] = r; cambio = true; }
  for (const id in S) if (!otro[id] || gana(S[id], otro[id])) falta = true;
  return [cambio, falta];
}
const persistir = () => guardar('lista:' + clave, JSON.stringify(S));
function poner(id, campos) {
  const v = S[id];
  S[id] = { ...v, ...campos, t: Math.max(Date.now(), (v ? v.t : 0) + 1) };
  persistir(); pintar(); publicar(120);
}
async function cifrar(o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify(o))));
  const r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); return r;
}
async function descifrar(b) {
  b = new Uint8Array(b);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, aes, b.slice(12))));
}
function publicar(ms) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!Object.keys(S).length) return;
    const m = await cifrar(S);
    for (const c of clientes) if (c.connected) c.publish(tema, m, { retain: true, qos: 1 });
  }, ms);
}
function estado() {
  const n = clientes.filter(c => c.connected).length;
  $('estado').title = n + ' de ' + clientes.length + ' servidores';
  $('estado').textContent = n ? 'En línea, se actualiza sola' : navigator.onLine ? 'Conectando…' : 'Sin internet: tus cambios se envían al volver';
}
function conectar() {
  for (const url of SERVIDORES) {
    const c = mqtt.connect(url, { clientId: 'lista_' + azar(12), reconnectPeriod: 4000, connectTimeout: 10000, keepalive: 30, queueQoSZero: false });
    clientes.push(c);
    c.on('connect', () => { c.subscribe(tema, { qos: 1 }); estado(); publicar(1800); }); // espera primero lo que ya hay guardado
    c.on('close', estado); c.on('error', () => {});
    c.on('message', async (_, m) => {
      let o; try { o = await descifrar(m) } catch { return }
      const [cambio, falta] = fusionar(o);
      if (cambio) { persistir(); pintar(); }
      if (falta) publicar(400 + Math.random() * 1200);
    });
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const c of clientes) if (!c.connected) c.reconnect(); });
addEventListener('online', estado); addEventListener('offline', estado);
addEventListener('storage', e => { if (!PRUEBA && e.key === 'lista:' + clave && e.newValue) { fusionar(JSON.parse(e.newValue)); pintar(); } });

const $$ = n => '$' + Math.round(n).toLocaleString('es-CO');
const num = s => Math.min(+String(s).replace(/\D/g, '') || 0, 999999999);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const marcas = r => String(r.l || '').toUpperCase().split(/[\s,]+/).filter(Boolean);
const de = k => Object.entries(S).filter(([, r]) => r.k === k && !r.x).sort((a, b) => (a[1].o || 0) - (b[1].o || 0) || (a[0] < b[0] ? -1 : 1));
function fila([id, r]) {
  const li = el('li', r.d ? 'hecho' : ''), b = el('button', 'tacha'); b.type = 'button'; b.dataset.f = 't' + id;
  b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', !!r.d);
  const t = el('span', 'txt'); t.append(el('span', 'nom', r.n));
  if (r.u && !r.d) t.append(el('span', 'urg', 'Urgente'));
  if (marcas(r).length) t.append(el('span', 'marca', marcas(r).join(' ')));
  if (r.c) t.append(el('span', 'det', r.c));
  const caja = el('span', 'caja', r.d ? '✓' : ''); caja.setAttribute('aria-hidden', 'true');
  b.append(caja, t, el('span', 'val', r.p ? $$(r.p) : ''));
  b.onclick = () => poner(id, { d: !r.d });
  const m = el('button', 'mas', '⋯'); m.type = 'button'; m.dataset.f = 'e' + id; m.setAttribute('aria-label', 'Editar ' + r.n); m.onclick = () => editar(id);
  li.append(b, m); return li;
}
function pintar() {
  const foco = document.activeElement?.dataset?.f, items = de('i'), todas = [...new Set(items.flatMap(([, r]) => marcas(r)))].sort();
  if (filtro && !todas.includes(filtro)) filtro = '';
  $('filtros').hidden = !todas.length;
  $('filtros').replaceChildren(...['', ...todas].map(m => {
    const n = items.filter(([, r]) => !r.d && (!m || marcas(r).includes(m))).length;
    const b = el('button', '', (m || 'Todo') + ' (' + n + ')'); b.type = 'button'; b.dataset.f = 'f' + m; b.setAttribute('aria-pressed', filtro === m);
    b.onclick = () => { filtro = m; pintar(); }; return b;
  }));
  const vis = items.filter(([, r]) => !filtro || marcas(r).includes(filtro)), pend = vis.filter(([, r]) => !r.d), ok = vis.filter(([, r]) => r.d);
  pend.sort((a, b) => !!b[1].u - !!a[1].u);
  $('pend').replaceChildren(...pend.map(fila)); $('listos').replaceChildren(...ok.map(fila));
  $('tlistos').hidden = !ok.length; $('vacio').hidden = !!pend.length;
  $('vacio').textContent = items.length ? 'No falta nada por comprar aquí.' : 'La lista está vacía. Agrega el primer producto abajo.';
  const suma = a => a.reduce((s, [, r]) => s + (r.p || 0), 0), total = suma(items), listo = suma(items.filter(([, r]) => r.d));
  const gente = de('g'), n = gente.reduce((s, [, r]) => s + r.q, 0);
  const cu = [['Comprado', listo], ['Falta', total - listo], ['Total', total, 'g']]; if (n) cu.push(['Por persona (' + n + ')', total / n]);
  $('cuentas').replaceChildren(...cu.map(([a, v, g]) => { const d = el('div', g); d.append(el('dt', '', a), el('dd', '', $$(v))); return d; }));
  $('gente').replaceChildren(...gente.map(([id, r]) => {
    const li = el('li'), t = el('span', 'txt', r.n); if (n) t.append(el('small', '', 'Le corresponde ' + $$(total / n * r.q)));
    const bt = (s, q, a) => { const b = el('button', '', s); b.type = 'button'; b.dataset.f = a + id; b.setAttribute('aria-label', a + ' en ' + r.n); b.onclick = () => q < 1 ? borrar(id) : poner(id, { q }); return b; };
    li.append(t, bt('−', r.q - 1, 'Quitar uno'), el('b', '', r.q), bt('+', r.q + 1, 'Sumar uno')); return li;
  }));
  if (document.activeElement !== $('nota')) $('nota').value = S.nota?.n || '';
  if (foco) document.querySelector('[data-f="' + CSS.escape(foco) + '"]')?.focus({ preventScroll: true });
}
let tAviso;
function avisar(txt, deshacer) {
  $('aviso').firstChild.textContent = txt; const b = $('aviso').lastChild; b.hidden = !deshacer; b.onclick = () => { $('aviso').hidden = true; deshacer(); };
  $('aviso').hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => $('aviso').hidden = true, 6000);
}
function borrar(id) { const n = S[id].n; poner(id, { x: 1 }); avisar('Borraste ' + n, () => poner(id, { x: 0 })); }
function editar(id) {
  const r = S[id], d = $('editor');
  $('enombre').value = r.n; $('eprecio').value = r.p ? r.p.toLocaleString('es-CO') : ''; $('emarca').value = r.l || ''; $('edetalle').value = r.c || ''; $('eurg').checked = !!r.u;
  d.returnValue = 'no'; d.showModal();
  d.onclose = () => {
    if (d.returnValue === 'borrar') borrar(id);
    if (d.returnValue === 'ok') poner(id, { n: $('enombre').value.trim() || r.n, p: num($('eprecio').value), l: $('emarca').value.trim(), c: $('edetalle').value.trim(), u: $('eurg').checked });
  };
}
$('editor').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('editor').close('ok'); } });
for (const id of ['precio', 'eprecio']) $(id).oninput = e => { const n = num(e.target.value); e.target.value = n ? n.toLocaleString('es-CO') : ''; };
$('nuevo').onsubmit = e => {
  e.preventDefault(); const n = $('nombre').value.trim(); if (!n) return $('nombre').focus();
  poner('i' + azar(10), { k: 'i', n, p: num($('precio').value), l: filtro, o: Date.now() });
  $('nombre').value = $('precio').value = ''; $('nombre').focus(); avisar('Agregaste ' + n);
};
$('fgente').onsubmit = e => { e.preventDefault(); const n = $('gnombre').value.trim(); if (n) { poner('g' + azar(10), { k: 'g', n, q: 1, o: Date.now() }); $('gnombre').value = ''; } };
let tNota; const salvarNota = () => { clearTimeout(tNota); if ((S.nota?.n || '') !== $('nota').value) poner('nota', { k: 'n', n: $('nota').value }); };
$('nota').oninput = () => { clearTimeout(tNota); tNota = setTimeout(salvarNota, 700); }; $('nota').onblur = salvarNota;
$('compartir').onclick = async () => {
  if (navigator.share) { try { await navigator.share({ title: 'Lista de compras', text: 'Nuestra lista: tacha lo que compres y agrega lo que falte.', url: location.href }); } catch {} return; }
  try { await navigator.clipboard.writeText(location.href); avisar('Enlace copiado'); } catch { prompt('Copia este enlace:', location.href); }
};
(async () => {
  try { S = JSON.parse(leer('lista:' + clave)) || {} } catch {}
  pintar();
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  aes = await crypto.subtle.importKey('raw', await h('cifrado:' + clave), 'AES-GCM', false, ['encrypt', 'decrypt']);
  tema = 'lista-compartida/' + Array.from(await h('tema:' + clave), b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
  if (!PRUEBA) try { const r = await fetch('inicio.bin'); if (r.ok) { fusionar(await descifrar(await r.arrayBuffer())); persistir(); pintar(); } } catch {} // solo abre con la clave correcta
  estado(); conectar();
})();
