'use strict';

/* ============================================================
   Mis Trenes · Trenes Argentinos (AMBA)
   Horarios programados, datos en vivo, favoritos y alertas.
   Todo se guarda en el dispositivo (localStorage).
   ============================================================ */

const CLAVE = 'mis-trenes.v3';
const CLAVE_V2 = 'mis-trenes.v2';
// Para migrar favoritos de la versión sólo-Mitre (índice viejo / slug viejo -> id de Trenes Argentinos)
const MITRE_V2_IDX = ["1", "5", "29", "273", "34", "35", "37", "32", "55", "61", "65", "79", "90", "91", "118", "119", "128", "130", "141", "147", "150", "190", "200", "204", "212", "229", "243", "236", "240", "249", "253", "262", "263", "264", "271", "272", "287", "291", "294", "296", "318", "332", "337", "335", "346", "353", "355", "357", "360", "389", "408", "409", "412", "428", "436", "434"];
const MITRE_V2_SLUG = {"3-de-febrero": "1", "acassuso": "5", "bancalari": "29", "bartolome-mitre": "273", "belgrano-c": "34", "belgrano-r": "35", "benavidez": "37", "beccar": "32", "campana": "55", "capilla-del-senor": "61", "carupa": "65", "chilavert": "79", "coghlan": "90", "colegiales": "91", "dr-albert-schweitzer": "118", "dr-cetrangolo": "119", "el-talar": "128", "escobar": "130", "florida": "141", "garin": "147", "general-urquiza": "150", "jose-leon-suarez": "190", "juan-b-justo": "200", "kilometro-83": "204", "la-lucila": "212", "lisandro-de-la-torre": "229", "los-cardales": "243", "luis-maria-drago": "236", "lopez-camelo": "240", "malaver": "249", "maquinista-savio": "253", "martinez": "262", "maschwitz": "263", "matheu": "264", "miguelete": "271", "ministro-carranza": "272", "nunez": "287", "olivos": "291", "otamendi": "294", "pacheco": "296", "pueyrredon": "318", "retiro": "332", "rivadavia": "337", "rio-lujan": "335", "saavedra": "346", "san-andres": "353", "san-fernando": "355", "san-isidro": "357", "san-martin": "360", "tigre": "389", "vicente-lopez": "408", "victoria": "409", "villa-ballester": "412", "virreyes": "428", "zelaya": "436", "zarate": "434"};
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_ICS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const TIPOS = { habil: 'Día hábil', sabado: 'Sábado', domingo: 'Domingo / feriado' };
const URL_NOVEDADES = 'https://www.argentina.gob.ar/modificaciones-en-el-servicio-y-novedades';

let D = null;          // datos de la línea
let porId = {};        // id de estación -> índice
let est = null;         // se carga cuando están los datos

/* ---------- Estado persistente ----------
   En localStorage las estaciones se guardan por su id de Trenes Argentinos;
   en memoria se usan índices de D.estaciones. */
const VACIO = () => ({ tramos: [], estaciones: [], alertas: [], tipoDia: null, ultimaBusqueda: null });
function leerJSON(clave) { try { return JSON.parse(localStorage.getItem(clave)); } catch (_) { return null; } }

function cargarEstado() {
  let e = leerJSON(CLAVE), aId;
  const esV3 = !!e;
  if (e) aId = x => x;
  else if ((e = leerJSON(CLAVE_V2))) {           // migración desde la versión sólo-Mitre
    aId = x => typeof x === 'number' ? MITRE_V2_IDX[x] : (MITRE_V2_SLUG[x] || x);
  } else return VACIO();
  const idx = x => porId[aId(x)];
  const ok = x => x != null;
  const r = Object.assign(VACIO(), e);
  r.tramos = (e.tramos || []).map(t => ({ o: idx(t.o), d: idx(t.d) })).filter(t => ok(t.o) && ok(t.d));
  r.estaciones = (e.estaciones || []).map(aId).filter(x => porId[x] != null);
  r.alertas = (e.alertas || []).map(a => ({ ...a, o: idx(a.o), d: idx(a.d) })).filter(a => ok(a.o) && ok(a.d));
  const ub = e.ultimaBusqueda;
  r.ultimaBusqueda = esV3 && ub && porId[ub.o] != null && porId[ub.d] != null
    ? { o: String(porId[ub.o]), d: String(porId[ub.d]) } : null;
  return r;
}
function guardar() {
  const id = i => D.estaciones[i].id;
  localStorage.setItem(CLAVE, JSON.stringify({
    ...est,
    tramos: est.tramos.map(t => ({ o: id(t.o), d: id(t.d) })),
    alertas: est.alertas.map(a => ({ ...a, o: id(a.o), d: id(a.d) })),
    ultimaBusqueda: est.ultimaBusqueda && est.ultimaBusqueda.o !== '' && est.ultimaBusqueda.d !== ''
      ? { o: id(Number(est.ultimaBusqueda.o)), d: id(Number(est.ultimaBusqueda.d)) } : null,
  }));
}

/* ---------- Utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nombre = i => D.estaciones[i].nombre;
const hhmm = m => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const aMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const minAhora = (d = new Date()) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
const claveFecha = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function falta(min) {
  if (min < 0) return 'salió';
  if (min < 1) return 'ahora';
  if (min < 60) return `en ${Math.floor(min)} min`;
  return `en ${Math.floor(min / 60)} h ${Math.floor(min % 60)} min`;
}

function toast(txt) {
  const t = $('#toast');
  t.textContent = txt;
  t.classList.add('ver');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('ver'), 2600);
}

/* ---------- Tipo de día ---------- */
function tipoAuto(fecha) {
  const d = fecha.getDay();
  return d === 0 ? 'domingo' : d === 6 ? 'sabado' : 'habil';
}
// La elección manual (p. ej. "feriado") vale solo para el día en que se hizo.
function tipoDe(fecha) {
  if (est.tipoDia && est.tipoDia.fecha === claveFecha(fecha)) return est.tipoDia.tipo;
  return tipoAuto(fecha);
}

/* ---------- Consultas de horarios ---------- */
// Todas las salidas de un tipo de día entre origen y destino (mismo tren).
function viajesTramo(o, d, tipo) {
  const res = [];
  for (const v of D.viajes) {
    if (v.s !== tipo) continue;
    let io = -1, id = -1;
    for (let k = 0; k < v.p.length; k++) {
      if (v.p[k][0] === o) io = k;
      else if (v.p[k][0] === d && io >= 0) { id = k; break; }
    }
    if (io >= 0 && id > io) res.push({ v, sale: v.p[io][1], llega: v.p[id][1] });
  }
  return res.sort((a, b) => a.sale - b.sale);
}

// Próximos trenes desde "fecha": incluye los del día anterior que pasan la medianoche.
function proximosTramo(o, d, fecha = new Date(), cant = 3) {
  const ahora = minAhora(fecha);
  const ayer = new Date(fecha); ayer.setDate(ayer.getDate() - 1);
  const lista = [
    ...viajesTramo(o, d, tipoDe(ayer)).filter(x => x.sale >= 1440).map(x => ({ ...x, sale: x.sale - 1440, llega: x.llega - 1440 })),
    ...viajesTramo(o, d, tipoDe(fecha)),
  ].filter(x => x.sale >= ahora - 0.5).sort((a, b) => a.sale - b.sale);
  return lista.slice(0, cant);
}

// Salidas desde una estación agrupadas por sentido (destino final del tren).
function salidasEstacion(e, tipo) {
  const grupos = {};
  for (const v of D.viajes) {
    if (v.s !== tipo) continue;
    const k = v.p.findIndex(p => p[0] === e);
    if (k < 0 || k === v.p.length - 1) continue;
    const r = D.ramales[v.r];
    const clave = `${v.r}-${v.d}`;
    const g = grupos[clave] || (grupos[clave] = { ramal: r, d: v.d, hacia: nombre(v.p[v.p.length - 1][0]), salidas: [] });
    // El sentido se nombra por la cabecera habitual del ramal
    const cab = v.d === 0 ? r.estaciones[r.estaciones.length - 1] : r.estaciones[0];
    g.hacia = nombre(cab);
    g.salidas.push({ v, sale: v.p[k][1] });
  }
  return Object.values(grupos).map(g => (g.salidas.sort((a, b) => a.sale - b.sale), g))
    .sort((a, b) => a.ramal.id - b.ramal.id || a.d - b.d);
}

function chipRamal(v) {
  const r = D.ramales[v.r];
  return `<span class="ramal" style="background:${r.color}" title="Línea ${esc(D.lineas[r.linea].nombre)}">${esc(D.lineas[r.linea].nombre)} · ${esc(r.nombre)}</span>`;
}

/* ---------- Favoritos ---------- */
const esTramoFav = (o, d) => est.tramos.some(t => t.o === o && t.d === d);
function toggleTramo(o, d) {
  if (esTramoFav(o, d)) est.tramos = est.tramos.filter(t => !(t.o === o && t.d === d));
  else est.tramos.push({ o, d });
  guardar();
  toast(esTramoFav(o, d) ? '★ Tramo guardado en favoritos' : 'Tramo quitado de favoritos');
}
const esEstFav = id => est.estaciones.includes(id);
function toggleEst(id) {
  est.estaciones = esEstFav(id) ? est.estaciones.filter(x => x !== id) : [...est.estaciones, id];
  guardar();
  toast(esEstFav(id) ? '★ Estación guardada en favoritos' : 'Estación quitada de favoritos');
}

/* ---------- Vistas ---------- */
const rutas = {
  '': vistaInicio,
  buscar: vistaBuscar,
  estaciones: vistaEstaciones,
  estacion: vistaEstacion,
  alertas: vistaAlertas,
  'nueva-alerta': vistaNuevaAlerta,
};

function render() {
  const [ruta, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const fn = rutas[ruta] || vistaInicio;
  const tab = ruta === 'estacion' ? 'estaciones' : ruta === 'nueva-alerta' ? 'alertas' : (ruta || 'inicio');
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('activo', a.dataset.tab === tab));
  $('#vista').innerHTML = fn(...args.map(decodeURIComponent));
  if (fn.despues) fn.despues(...args.map(decodeURIComponent));
  cargarVivos();
}

function avisoDatos() {
  const f = s => s ? s.split('-').reverse().join('/') : '¿?';
  return `<div class="aviso">🟢 <b>En vivo</b>: API interna de Trenes Argentinos (no oficial, puede fallar).
  El resto son horarios programados del mismo sistema, descargados el ${f(D.fuente.generado)}.
  Ante cambios de último momento, mirá las <a href="${URL_NOVEDADES}" target="_blank" rel="noopener">novedades del servicio</a>.</div>`;
}

function filasTrenes(lista, opciones = {}) {
  const ahora = minAhora();
  return `<ul class="trenes">${lista.map(x => {
    const m = x.sale - ahora;
    const btn = opciones.o != null
      ? `<button class="icono" title="Avisarme antes de este tren" data-unico="${opciones.o},${opciones.d},${x.sale}">🔔</button>` : '';
    const llega = x.llega != null ? ` → <b>${hhmm(x.llega)}</b> · ${x.llega - x.sale} min` : '';
    return `<li class="tren ${opciones.dia && m < 0 ? 'pasado' : ''}">
      <div><div class="hora">${hhmm(x.sale)}</div>${opciones.dia && m < -1 ? '' : `<div class="falta ${m < 5 ? 'ya' : ''}">${falta(m)}</div>`}</div>
      <div class="detalle">${chipRamal(x.v)} a <b>${esc(x.v.h)}</b><br>Tren ${esc(x.v.n)}${llega}</div>
      <div>${btn}</div>
    </li>`;
  }).join('')}</ul>`;
}

/* Inicio: favoritos */
function vistaInicio() {
  let h = `<h2>Mis tramos</h2>`;
  if (!est.tramos.length) {
    h += `<div class="tarjeta vacio">Todavía no guardaste tramos.<div class="fila-btn" style="justify-content:center"><a class="btn pri" href="#/buscar">Buscar un tramo</a></div></div>`;
  }
  for (const t of est.tramos) {
    const prox = proximosTramo(t.o, t.d);
    h += `<div class="tarjeta">
      <div class="tarjeta-cab">
        <a href="#/buscar/${t.o}/${t.d}"><h3>${esc(nombre(t.o))} → ${esc(nombre(t.d))}</h3><div class="sub">Próximos trenes</div></a>
        <button class="icono on" data-fav-tramo="${t.o},${t.d}" title="Quitar de favoritos">★</button>
      </div>
      <div data-vivo="${t.o}|${t.d}" data-cant="3">${prox.length ? filasTrenes(prox, { o: t.o, d: t.d }) : '<div class="sub">No hay más trenes programados por hoy.</div>'}</div>
    </div>`;
  }
  h += `<h2>Mis estaciones</h2>`;
  if (!est.estaciones.length) {
    h += `<div class="tarjeta vacio">Guardá estaciones para ver sus próximas salidas.<div class="fila-btn" style="justify-content:center"><a class="btn" href="#/estaciones">Ver estaciones</a></div></div>`;
  }
  const fecha = new Date(), ahora = minAhora(fecha);
  for (const id of est.estaciones) {
    const i = porId[id];
    if (i == null) continue;
    const grupos = salidasEstacion(i, tipoDe(fecha));
    h += `<div class="tarjeta">
      <div class="tarjeta-cab">
        <a href="#/estacion/${id}"><h3>${esc(nombre(i))}</h3></a>
        <button class="icono on" data-fav-est="${id}" title="Quitar de favoritos">★</button>
      </div>
      <div data-vivo="${i}|" data-cant="6">${grupos.map(g => {
        const prox = g.salidas.filter(s => s.sale >= ahora - 0.5).slice(0, 2);
        return `<div class="direccion"><h3>Hacia ${esc(g.hacia)}</h3>${prox.length ? filasTrenes(prox) : '<div class="sub">Sin más salidas hoy</div>'}</div>`;
      }).join('')}</div>
    </div>`;
  }
  const lineasFav = new Set([
    ...est.tramos.flatMap(t => [t.o, t.d]), ...est.estaciones.map(id => porId[id]),
  ].flatMap(i => D.estaciones[i].ramales.map(r => D.ramales[r].linea)));
  if (lineasFav.size) h += `<div data-avisos="${[...lineasFav].join(',')}"></div>`;
  const activas = est.alertas.filter(a => a.activa).length;
  h += `<div class="aviso">🔔 ${activas ? `Tenés ${activas} alerta${activas > 1 ? 's' : ''} activa${activas > 1 ? 's' : ''}.` : 'No tenés alertas activas.'} <a href="#/alertas">Gestionar alertas</a></div>`;
  h += avisoDatos();
  return h;
}

/* Buscador de estación: se escribe parte del nombre y se elige de la lista */
function selectEstacion(nombreCampo, valor) {
  const v = valor !== '' && valor != null && D.estaciones[Number(valor)] ? Number(valor) : '';
  return `<div class="picker">
    <input type="search" class="picker-txt" placeholder="Escribí una estación…" autocomplete="off" value="${v === '' ? '' : esc(nombre(v))}">
    <input type="hidden" name="${nombreCampo}" value="${v}">
    <ul class="sugerencias" hidden></ul>
  </div>`;
}
function puntosLineas(e) {
  const ls = [...new Set(e.ramales.map(r => D.ramales[r].linea))];
  return ls.map(l => `<i style="background:${D.lineas[l].color}" title="${esc(D.lineas[l].nombre)}"></i>`).join('');
}
function activarPickers(raiz) {
  raiz.querySelectorAll('.picker').forEach(p => {
    const txt = p.querySelector('.picker-txt'), oculto = p.querySelector('input[type=hidden]'), ul = p.querySelector('.sugerencias');
    const mostrar = () => {
      const q = norm(txt.value.trim());
      const lista = D.estaciones.map((e, i) => ({ e, i, pos: norm(e.nombre).indexOf(q) }))
        .filter(x => q && x.pos >= 0).sort((a, b) => (a.pos > 0) - (b.pos > 0) || a.e.nombre.localeCompare(b.e.nombre)).slice(0, 8);
      ul.innerHTML = lista.map(x => `<li data-i="${x.i}"><span>${esc(x.e.nombre)}</span><span class="puntos">${puntosLineas(x.e)}</span></li>`).join('')
        || (q ? '<li class="sin">Sin resultados</li>' : '');
      ul.hidden = !ul.innerHTML;
    };
    txt.addEventListener('input', () => { oculto.value = ''; mostrar(); });
    txt.addEventListener('focus', () => { txt.select(); mostrar(); });
    txt.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; if (oculto.value !== '') txt.value = nombre(Number(oculto.value)); }, 150));
    ul.addEventListener('mousedown', e => {
      const li = e.target.closest('li[data-i]');
      if (!li) return;
      e.preventDefault();
      oculto.value = li.dataset.i; txt.value = nombre(Number(li.dataset.i)); ul.hidden = true;
      oculto.dispatchEvent(new Event('input', { bubbles: true }));
      const sig = raiz.querySelectorAll('.picker-txt')[[...raiz.querySelectorAll('.picker')].indexOf(p) + 1];
      if (sig && !sig.closest('.picker').querySelector('input[type=hidden]').value) sig.focus(); else txt.blur();
    });
  });
}
function invertirPickers(f) {
  const [a, b] = f.querySelectorAll('.picker');
  const ta = a.querySelector('.picker-txt'), tb = b.querySelector('.picker-txt');
  const ha = a.querySelector('input[type=hidden]'), hb = b.querySelector('input[type=hidden]');
  [ta.value, tb.value] = [tb.value, ta.value];
  [ha.value, hb.value] = [hb.value, ha.value];
}

/* Buscar tramo */
function vistaBuscar(o, d, tipo) {
  if (o == null && est.ultimaBusqueda) ({ o, d } = est.ultimaBusqueda);
  const fecha = new Date();
  tipo = tipo || tipoDe(fecha);
  let h = `<h2>Buscar tramo</h2>
  <form class="tarjeta form" id="fBuscar">
    <div class="od">
      <div class="pila">
        <label class="campo"><span>Desde</span>${selectEstacion('o', o)}</label>
        <label class="campo"><span>Hasta</span>${selectEstacion('d', d)}</label>
      </div>
      <button type="button" class="btn swap" id="swap" title="Invertir">⇅</button>
    </div>
    <label class="campo"><span>Horarios de</span>
      <select name="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </label>
    <button class="btn pri">Ver horarios</button>
  </form>`;
  if (o != null && d != null && o !== '' && d !== '') {
    o = Number(o); d = Number(d);
    const lista = viajesTramo(o, d, tipo);
    const esHoy = tipo === tipoDe(fecha);
    if (esHoy) h += `<div class="tarjeta"><div class="tarjeta-cab"><h3>🟢 En vivo</h3></div><div data-vivo="${o}|${d}" data-cant="4"><div class="sub">Consultando a Trenes Argentinos…</div></div></div>`;
    h += `<div class="tarjeta">
      <div class="tarjeta-cab">
        <div><h3>${esc(nombre(o))} → ${esc(nombre(d))}</h3><div class="sub">${TIPOS[tipo]} · ${lista.length} trenes directos</div></div>
        <button class="icono ${esTramoFav(o, d) ? 'on' : ''}" data-fav-tramo="${o},${d}" title="Favorito">${esTramoFav(o, d) ? '★' : '☆'}</button>
      </div>
      <div class="fila-btn" style="margin:0 0 6px">
        <a class="btn chico" href="#/nueva-alerta/${o}/${d}">🔔 Crear alerta para este tramo</a>
        ${lista.length ? `<button class="btn chico" id="irAhora">Ir a la hora actual</button>` : ''}
      </div>
      ${lista.length ? filasTrenes(lista, esHoy ? { o, d, dia: true } : {})
        : `<div class="vacio">No hay trenes directos entre estas estaciones. Puede requerir combinación con otro ramal o línea.</div>`}
    </div>`;
  }
  return h + avisoDatos();
}
vistaBuscar.despues = () => {
  const f = $('#fBuscar');
  f.addEventListener('submit', e => {
    e.preventDefault();
    const { o, d, tipo } = Object.fromEntries(new FormData(f));
    if (o === '' || d === '') return toast('Elegí las dos estaciones de la lista');
    if (o === d) return toast('Elegí estaciones distintas');
    est.ultimaBusqueda = { o, d }; guardar();
    location.hash = `#/buscar/${o}/${d}/${tipo}`;
  });
  activarPickers(f);
  $('#swap').addEventListener('click', () => invertirPickers(f));
  const ir = $('#irAhora');
  if (ir) ir.addEventListener('click', () => {
    const prox = document.querySelector('.tren:not(.pasado)');
    if (prox) prox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  const prox = document.querySelector('.tren:not(.pasado)');
  if (prox && document.querySelector('.tren.pasado')) prox.scrollIntoView({ block: 'center' });
};

/* Lista de estaciones */
function vistaEstaciones() {
  return `<h2>Estaciones</h2>
  <input type="search" id="buscarEst" placeholder="Buscar estación…" autocomplete="off">
  <div id="listaEst">${listaEstaciones('')}</div>` + avisoDatos();
}
function listaEstaciones(q) {
  q = norm(q);
  if (q) {
    const r = D.estaciones.filter(e => norm(e.nombre).includes(q));
    return `<div class="tarjeta"><ul class="lista-est">${r.map(itemEst).join('') || '<li class="vacio">Sin resultados</li>'}</ul></div>`;
  }
  return D.lineas.map(l => `<details class="tarjeta linea" ${est.estaciones.some(id => D.estaciones[porId[id]].ramales.some(r => D.ramales[r].linea === l.id)) ? 'open' : ''}>
    <summary><h3><span class="bolita" style="background:${l.color}"></span>${esc(l.nombre)}</h3></summary>
    ${D.ramales.filter(r => r.linea === l.id).map(r => `<h4>${esc(r.nombre)}</h4>
      <ul class="lista-est">${r.estaciones.map(i => itemEst(D.estaciones[i])).join('')}</ul>`).join('')}
  </details>`).join('');
}
function itemEst(e) {
  return `<li><a href="#/estacion/${e.id}"><span>${esEstFav(e.id) ? '★ ' : ''}${esc(e.nombre)}</span>
    <span class="puntos">${puntosLineas(e)}</span></a></li>`;
}
vistaEstaciones.despues = () => {
  $('#buscarEst').addEventListener('input', e => { $('#listaEst').innerHTML = listaEstaciones(e.target.value); });
};

/* Detalle de estación */
function vistaEstacion(id, tipo) {
  const i = porId[id];
  if (i == null) return `<div class="vacio">Estación no encontrada</div>`;
  const fecha = new Date(), ahora = minAhora(fecha);
  tipo = tipo || tipoDe(fecha);
  const esHoy = tipo === tipoDe(fecha);
  const e = D.estaciones[i];
  const grupos = salidasEstacion(i, tipo);
  return `<div class="tarjeta">
    <div class="tarjeta-cab">
      <div><h2 style="margin:0">${esc(e.nombre)}</h2>
      <div class="sub">${e.ramales.map(r => `<span class="ramal" style="background:${D.ramales[r].color}">${esc(D.ramales[r].nombre)}</span>`).join(' ')}</div></div>
      <button class="icono ${esEstFav(id) ? 'on' : ''}" data-fav-est="${id}" title="Favorito">${esEstFav(id) ? '★' : '☆'}</button>
    </div>
    <div class="chips">${Object.entries(TIPOS).map(([k, v]) => `<a class="chip" style="text-decoration:none;color:inherit;${k === tipo ? 'background:var(--pri);color:#fff;border-color:var(--pri)' : ''}" href="#/estacion/${id}/${k}">${v}</a>`).join('')}</div>
    <div class="fila-btn"><a class="btn chico" href="https://www.google.com/maps?q=${e.lat},${e.lon}" target="_blank" rel="noopener">📍 Ver en el mapa</a></div>
  </div>
  <div data-avisos="${[...new Set(e.ramales.map(r => D.ramales[r].linea))].join(',')}"></div>
  ${esHoy ? `<div class="tarjeta"><div class="tarjeta-cab"><h3>🟢 En vivo</h3></div><div data-vivo="${i}|" data-cant="8"><div class="sub">Consultando a Trenes Argentinos…</div></div></div>` : ''}
  ${grupos.map(g => {
    const lista = esHoy ? g.salidas.filter(s => s.sale >= ahora - 0.5) : g.salidas;
    return `<div class="tarjeta"><div class="tarjeta-cab"><h3>${chipRamal({ r: g.ramal.id })} Hacia ${esc(g.hacia)}</h3>
      <span class="sub">${lista.length} ${esHoy ? 'restantes' : 'salidas'}</span></div>
      ${lista.length ? filasTrenes(esHoy ? lista.slice(0, 6) : lista) : '<div class="sub">Sin más salidas hoy.</div>'}
      ${esHoy && lista.length > 6 ? `<details><summary class="sub" style="cursor:pointer;margin-top:6px">Ver todas</summary>${filasTrenes(lista.slice(6))}</details>` : ''}
    </div>`;
  }).join('')}` + avisoDatos();
}

/* ---------- Alertas ---------- */
/*
  Alerta recurrente: { id, tipo:'recurrente', o, d, dias:[0..6], desde:'HH:MM', antes:min, activa, ultima:{fecha:'YYYY-MM-DD'} }
    -> avisa "antes" minutos antes del primer tren que sale de o hacia d a partir de "desde".
  Alerta única: { id, tipo:'unica', o, d, fecha:'YYYY-MM-DD', sale:min, antes, activa }
*/
function trenDeAlerta(a, fecha) {
  if (a.tipo === 'unica') {
    const t = viajesTramo(a.o, a.d, tipoDe(fecha)).find(x => Math.round(x.sale) === Math.round(a.sale));
    return t || { sale: a.sale, v: null };
  }
  const desde = aMin(a.desde);
  return viajesTramo(a.o, a.d, tipoDe(fecha)).find(x => x.sale >= desde) || null;
}

function descAlerta(a) {
  const tramo = `${nombre(a.o)} → ${nombre(a.d)}`;
  if (a.tipo === 'unica') {
    const [y, m, d] = a.fecha.split('-');
    return { titulo: tramo, sub: `Tren de las ${hhmm(a.sale)} del ${d}/${m} · aviso ${a.antes} min antes` };
  }
  const dias = a.dias.length === 7 ? 'Todos los días'
    : a.dias.join() === '1,2,3,4,5' ? 'Lunes a viernes'
    : [1, 2, 3, 4, 5, 6, 0].filter(x => a.dias.includes(x)).map(x => DIAS[x]).join(', ');
  return { titulo: tramo, sub: `${dias} · primer tren desde las ${a.desde} · aviso ${a.antes} min antes` };
}

function vistaAlertas() {
  const perm = 'Notification' in window ? Notification.permission : 'no-soportado';
  let h = `<h2>Alertas</h2>`;
  if (perm !== 'granted') {
    h += `<div class="aviso fuerte">${perm === 'no-soportado'
      ? 'Este navegador no soporta notificaciones: las alertas se mostrarán dentro de la app.'
      : perm === 'denied'
        ? 'Las notificaciones están bloqueadas para este sitio. Habilitalas desde la configuración del navegador.'
        : 'Activá las notificaciones para recibir los avisos.'}
      ${perm === 'default' ? '<div class="fila-btn"><button class="btn pri" id="permiso">Activar notificaciones</button></div>' : ''}</div>`;
  }
  h += `<div class="fila-btn" style="margin-bottom:12px"><a class="btn pri" href="#/nueva-alerta">＋ Nueva alerta</a>
    ${perm === 'granted' ? '<button class="btn" id="probar">Probar notificación</button>' : ''}</div>`;
  if (!est.alertas.length) h += `<div class="tarjeta vacio">No tenés alertas. Creá una para que te avisemos antes de que salga tu tren.</div>`;
  const hoy = new Date();
  for (const a of est.alertas) {
    const { titulo, sub } = descAlerta(a);
    let prox = '';
    if (a.tipo === 'recurrente' && a.dias.includes(hoy.getDay())) {
      const t = trenDeAlerta(a, hoy);
      prox = t ? `Hoy: tren de las <b>${hhmm(t.sale)}</b> → aviso a las ${hhmm(t.sale - a.antes)}` : 'Hoy no hay tren que cumpla la condición.';
    }
    h += `<div class="tarjeta alerta-item">
      <div><h3>${a.tipo === 'unica' ? '⏰' : '🔁'} ${esc(titulo)}</h3><div class="sub">${esc(sub)}</div>
        ${prox ? `<div class="sub" style="margin-top:4px">${prox}</div>` : ''}
        <div class="fila-btn">
          ${a.tipo === 'recurrente' ? `<a class="btn chico" href="#/nueva-alerta/${a.o}/${a.d}/${a.id}">Editar</a>` : ''}
          <button class="btn chico" data-ics="${a.id}">📅 Agregar al calendario</button>
          <button class="btn chico peligro" data-borrar="${a.id}">Borrar</button>
        </div>
      </div>
      <label class="switch" title="Activar/desactivar"><input type="checkbox" data-activa="${a.id}" ${a.activa ? 'checked' : ''}><span></span></label>
    </div>`;
  }
  h += `<div class="aviso">ℹ️ Las alertas se disparan mientras la app esté abierta o en segundo plano en el navegador.
    Para recibir el aviso aunque el teléfono esté bloqueado o la app cerrada, usá <b>📅 Agregar al calendario</b>: se descarga un evento con recordatorio que tu calendario te avisa siempre.</div>`;
  return h;
}
vistaAlertas.despues = () => {
  const p = $('#permiso');
  if (p) p.addEventListener('click', pedirPermiso);
  const pr = $('#probar');
  if (pr) pr.addEventListener('click', () => notificar('🚆 Mis Trenes', 'Así se verán tus alertas de tren 🔔', 'prueba'));
};

function vistaNuevaAlerta(o, d, idEditar) {
  const a = est.alertas.find(x => x.id === idEditar) || { o, d, dias: [1, 2, 3, 4, 5], desde: '07:30', antes: 10 };
  return `<h2>${idEditar ? 'Editar' : 'Nueva'} alerta</h2>
  <form class="tarjeta form" id="fAlerta">
    <div class="od">
      <div class="pila">
        <label class="campo"><span>Sale de</span>${selectEstacion('o', a.o)}</label>
        <label class="campo"><span>Hacia</span>${selectEstacion('d', a.d)}</label>
      </div>
      <button type="button" class="btn swap" id="swap" title="Invertir">⇅</button>
    </div>
    <div class="campo"><span>Días</span>
      <div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(x => `<label class="chip"><input type="checkbox" name="dias" value="${x}" ${a.dias.includes(x) ? 'checked' : ''}>${DIAS[x]}</label>`).join('')}</div>
    </div>
    <div class="dos">
      <label class="campo"><span>Primer tren desde las</span><input type="time" name="desde" value="${a.desde}" required></label>
      <label class="campo"><span>Avisarme antes</span>
        <select name="antes">${[2, 5, 10, 15, 20, 30, 45, 60].map(m => `<option value="${m}" ${m === a.antes ? 'selected' : ''}>${m} min</option>`).join('')}</select>
      </label>
    </div>
    <div class="sub" id="previa"></div>
    <div class="fila-btn"><button class="btn pri">Guardar alerta</button><a class="btn" href="#/alertas">Cancelar</a></div>
  </form>`;
}
vistaNuevaAlerta.despues = (o, d, idEditar) => {
  const f = $('#fAlerta');
  const leer = () => {
    const fd = new FormData(f);
    return { o: fd.get('o'), d: fd.get('d'), dias: fd.getAll('dias').map(Number), desde: fd.get('desde'), antes: Number(fd.get('antes')) };
  };
  const previa = () => {
    const x = leer();
    if (x.o === '' || x.d === '' || !x.desde) { $('#previa').textContent = ''; return; }
    const ej = [];
    for (const tipo of ['habil', 'sabado', 'domingo']) {
      const dias = x.dias.filter(dd => (dd === 0 ? 'domingo' : dd === 6 ? 'sabado' : 'habil') === tipo);
      if (!dias.length) continue;
      const t = viajesTramo(Number(x.o), Number(x.d), tipo).find(v => v.sale >= aMin(x.desde));
      ej.push(`${TIPOS[tipo]}: ${t ? `tren de las ${hhmm(t.sale)} (aviso ${hhmm(t.sale - x.antes)})` : 'sin trenes directos'}`);
    }
    $('#previa').innerHTML = ej.length ? '🔎 ' + ej.map(esc).join('<br>') : '';
  };
  f.addEventListener('input', previa);
  activarPickers(f);
  $('#swap').addEventListener('click', () => { invertirPickers(f); previa(); });
  previa();
  f.addEventListener('submit', e => {
    e.preventDefault();
    const x = leer();
    if (x.o === '' || x.d === '') return toast('Elegí las dos estaciones de la lista');
    if (x.o === x.d) return toast('Elegí estaciones distintas');
    if (!x.dias.length) return toast('Elegí al menos un día');
    const datos = { tipo: 'recurrente', o: Number(x.o), d: Number(x.d), dias: x.dias, desde: x.desde, antes: x.antes, activa: true, ultima: null };
    const prev = est.alertas.find(a => a.id === idEditar);
    if (prev) Object.assign(prev, datos);
    else est.alertas.push({ id: uid(), ...datos });
    guardar();
    toast('🔔 Alerta guardada');
    if ('Notification' in window && Notification.permission === 'default') pedirPermiso();
    location.hash = '#/alertas';
  });
};

function crearAlertaUnica(o, d, sale) {
  const fecha = new Date();
  // Si el horario ya pasó y es de madrugada, corresponde al día siguiente
  if (sale >= 1440) sale -= 1440;
  const ya = est.alertas.find(a => a.tipo === 'unica' && a.o === o && a.d === d && a.sale === sale && a.fecha === claveFecha(fecha));
  if (ya) return toast('Ya tenés una alerta para este tren');
  est.alertas.push({ id: uid(), tipo: 'unica', o, d, fecha: claveFecha(fecha), sale, antes: 10, activa: true });
  guardar();
  toast(`⏰ Te avisamos 10 min antes del tren de las ${hhmm(sale)}`);
  if ('Notification' in window && Notification.permission === 'default') pedirPermiso();
}

async function pedirPermiso() {
  if (!('Notification' in window)) return;
  const r = await Notification.requestPermission();
  toast(r === 'granted' ? '✅ Notificaciones activadas' : 'No se activaron las notificaciones');
  if (location.hash.startsWith('#/alertas')) render();
}

async function notificar(titulo, cuerpo, tag) {
  toast(`${titulo}: ${cuerpo}`);
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body: cuerpo, tag, icon: 'icons/icon.svg', badge: 'icons/icon.svg', requireInteraction: true };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return reg.showNotification(titulo, opts);
  } catch (_) { /* se usa la API directa */ }
  new Notification(titulo, opts);
}

// Revisa las alertas cada 20 segundos y al volver a la app.
function revisarAlertas() {
  if (!D) return;
  const ahora = new Date(), min = minAhora(ahora), hoy = claveFecha(ahora);
  let cambios = false;
  for (const a of est.alertas) {
    if (!a.activa) continue;
    if (a.tipo === 'unica') {
      if (a.fecha !== hoy) { if (a.fecha < hoy) { a.activa = false; cambios = true; } continue; }
      if (min >= a.sale - a.antes && min <= a.sale + 1) {
        notificarConVivo(`🚆 ${nombre(a.o)} → ${nombre(a.d)}`, `Tu tren de las ${hhmm(a.sale)} sale ${falta(a.sale - min)}.`, a.id, a.o, a.d, a.sale);
        a.activa = false; cambios = true;
      } else if (min > a.sale + 1) { a.activa = false; cambios = true; }
      continue;
    }
    if (!a.dias.includes(ahora.getDay()) || (a.ultima && a.ultima.fecha === hoy)) continue;
    const t = trenDeAlerta(a, ahora);
    if (!t) continue;
    if (min >= t.sale - a.antes && min <= t.sale + 1) {
      const sig = viajesTramo(a.o, a.d, tipoDe(ahora)).find(x => x.sale > t.sale);
      notificarConVivo(`🚆 ${nombre(a.o)} → ${nombre(a.d)}`,
        `El tren de las ${hhmm(t.sale)} a ${t.v.h} sale ${falta(t.sale - min)}.` + (sig ? ` Siguiente programado: ${hhmm(sig.sale)}.` : ''), a.id, a.o, a.d, t.sale);
      a.ultima = { fecha: hoy }; cambios = true;
    }
  }
  if (cambios) { guardar(); if (location.hash.startsWith('#/alertas')) render(); }
}

/* ---------- Datos en vivo (API de Trenes Argentinos vía puente en Vercel) ---------- */
const API_VIVO = 'https://trenes-proxy.vercel.app/api/trenes';
let RAMAL_SOFSE = {};   // id de ramal en la API -> índice en D.ramales
const vivoCache = {};

async function pedirVivo(o, d, cant) {
  const clave = `${o}|${d}|${cant}`;
  const c = vivoCache[clave];
  if (c && Date.now() - c.t < 25000) return c.datos;
  const params = new URLSearchParams({ p: `/arribos/estacion/${D.estaciones[o].id}`, cantidad: cant });
  if (d !== '' && d != null) params.set('hasta', D.estaciones[d].id);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`${API_VIVO}?${params}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(r.status);
    const datos = (await r.json()).results || [];
    vivoCache[clave] = { t: Date.now(), datos };
    return datos;
  } finally { clearTimeout(timer); }
}

const limpiarNombre = n => String(n || '').replace(/\s*\((LGM|LM)\)/, '');
const aLocalMin = iso => { const f = new Date(iso); return f.getHours() * 60 + f.getMinutes() + f.getSeconds() / 60; };

// Convierte un resultado de la API en un objeto simple
function leerArribo(r, d) {
  const a = r.arribo || {}, s = r.servicio || {};
  const punto = (a.salida && a.salida.programada) ? a.salida : (a.llegada || {});
  const prog = punto.programada ? aLocalMin(punto.programada) : null;
  const estim = punto.estimada ? aLocalMin(punto.estimada) : null;
  let llega = null;
  if (d !== '' && d != null) {
    const dest = (s.estaciones || []).find(e => String(e.idElemento) === String(D.estaciones[d].id));
    const l = dest && (dest.llegada || {});
    const iso = l && (l.estimada || l.programada) || (dest && dest.salida && (dest.salida.estimada || dest.salida.programada));
    if (iso) llega = aLocalMin(iso);
  }
  return {
    numero: s.numero, ramal: RAMAL_SOFSE[s.ramal && s.ramal.id],
    hacia: limpiarNombre(s.hasta && s.hasta.estacion && s.hasta.estacion.nombre),
    prog, estim, salio: !!punto.real, llega,
    demora: prog != null && estim != null ? Math.round(estim - prog) : null,
    cancelado: !!s.cancelacion, leyenda: s.leyenda ? String(s.leyenda) : '',
    anden: a.anden && a.anden.nombre,
  };
}

function estadoVivo(x) {
  if (x.cancelado) return '<span class="estado mal">Cancelado</span>';
  if (x.salio) return '<span class="estado gris">Ya salió</span>';
  if (x.demora == null) return '<span class="estado gris">Sin GPS</span>';
  if (x.demora >= 2) return `<span class="estado demora">Demora ${x.demora} min</span>`;
  if (x.demora <= -2) return `<span class="estado ok">Adelantado ${-x.demora} min</span>`;
  return '<span class="estado ok">A horario</span>';
}

function filasVivo(lista, o, d) {
  const ahora = minAhora();
  return `<ul class="trenes">${lista.map(x => {
    const hora = x.estim ?? x.prog;
    const m = hora - ahora;
    const r = x.ramal != null ? D.ramales[x.ramal] : null;
    const chip = x.ramal != null ? chipRamal({ r: x.ramal }) : '';
    const btn = d !== '' && d != null && x.prog != null && !x.cancelado
      ? `<button class="icono" title="Avisarme antes de este tren" data-unico="${o},${d},${Math.round(x.prog)}">🔔</button>` : '';
    return `<li class="tren ${x.cancelado ? 'pasado' : ''}">
      <div><div class="hora">${hhmm(hora)}</div>
        ${x.salio || x.cancelado ? '' : `<div class="falta ${m < 5 ? 'ya' : ''}">${falta(m)}</div>`}
        ${x.estim != null && hhmm(x.estim) !== hhmm(x.prog) ? `<div class="sub"><s>${hhmm(x.prog)}</s></div>` : ''}</div>
      <div class="detalle">${estadoVivo(x)} ${chip}<br>a <b>${esc(x.hacia)}</b> · Tren ${esc(x.numero)}${x.anden ? ` · Andén ${esc(x.anden)}` : ''}
        ${x.llega != null ? ` · llega ${hhmm(x.llega)}` : ''}${x.leyenda ? `<br><i>${esc(x.leyenda)}</i>` : ''}</div>
      <div>${btn}</div>
    </li>`;
  }).join('')}</ul>`;
}

// Avisos que Trenes Argentinos publica por línea (obras, cronogramas especiales, etc.)
let avisosCache = null;
async function pedirAvisos() {
  if (avisosCache && Date.now() - avisosCache.t < 5 * 60000) return avisosCache.datos;
  const r = await fetch(`${API_VIVO}?p=/infraestructura/gerencias`);
  if (!r.ok) throw new Error(r.status);
  const ahora = new Date();
  const fecha = s => s ? new Date(s.replace(' ', 'T') + '-03:00') : null;
  const datos = {};
  for (const g of await r.json()) {
    const l = D.lineas.findIndex(x => x.sofse === g.id);
    if (l < 0) continue;
    datos[l] = (g.alerta || []).filter(a => a.habilitado && (!fecha(a.vigencia_desde) || fecha(a.vigencia_desde) <= ahora)
      && (!fecha(a.vigencia_hasta) || fecha(a.vigencia_hasta) >= ahora));
  }
  avisosCache = { t: Date.now(), datos };
  return datos;
}
function cargarAvisos() {
  document.querySelectorAll('[data-avisos]').forEach(async el => {
    try {
      const datos = await pedirAvisos();
      if (!el.isConnected) return;
      el.innerHTML = el.dataset.avisos.split(',').map(Number).map(l => {
        const lista = datos[l] || [];
        if (!lista.length) return '';
        return `<details class="tarjeta avisos-linea"><summary><span class="bolita" style="background:${D.lineas[l].color}"></span>
          ⚠️ Avisos de la línea ${esc(D.lineas[l].nombre)} (${lista.length})</summary>
          ${lista.map(a => `<p class="aviso-item" style="background:${esc(a.criticidad_color_fondo || 'transparent')};color:${esc(a.criticidad_color_texto || 'inherit')}">${esc(a.contenido)}</p>`).join('')}
        </details>`;
      }).join('');
    } catch (_) { /* sin avisos si la API no responde */ }
  });
}

// Completa los bloques [data-vivo] de la vista actual
function cargarVivos() {
  if (!D) return;
  cargarAvisos();
  document.querySelectorAll('[data-vivo]').forEach(async el => {
    const [o, d] = el.dataset.vivo.split('|');
    const cant = Number(el.dataset.cant || 4);
    if (!el.dataset.original) el.dataset.original = el.innerHTML;
    try {
      const datos = await pedirVivo(Number(o), d === '' ? '' : Number(d), cant);
      if (!el.isConnected) return;
      const lista = datos.map(r => leerArribo(r, d === '' ? '' : Number(d))).filter(x => x.prog != null);
      el.innerHTML = (lista.length ? filasVivo(lista, o, d) : '<div class="sub">Trenes Argentinos no informa trenes próximos.</div>')
        + `<div class="vivo-pie">🟢 En vivo · ${hhmm(minAhora())}</div>`;
    } catch (_) {
      if (!el.isConnected) return;
      el.innerHTML = el.dataset.original + '<div class="vivo-pie">⚪ Sin datos en vivo: horario programado</div>';
    }
  });
}

// Agrega a la notificación el estado en vivo del tren (demora o cancelación)
async function notificarConVivo(titulo, cuerpo, tag, o, d, sale) {
  try {
    const datos = await pedirVivo(o, d, 6);
    const x = datos.map(r => leerArribo(r, d)).find(v => v.prog != null && Math.abs(v.prog - sale) <= 1);
    if (x) {
      if (x.cancelado) { titulo = `⚠️ CANCELADO · ${titulo}`; cuerpo = `El tren de las ${hhmm(sale)} figura cancelado.` + (x.leyenda ? ` ${x.leyenda}` : ''); }
      else if (x.demora >= 2) cuerpo += ` ⏱️ Viene con ${x.demora} min de demora (sale ${hhmm(x.estim)}).`;
      else if (x.estim != null) cuerpo += ' ✅ Viene a horario.';
      if (x.anden && !x.cancelado) cuerpo += ` Andén ${x.anden}.`;
    }
  } catch (_) { /* sin datos en vivo: se avisa igual con el horario programado */ }
  notificar(titulo, cuerpo, tag);
}

/* Exportar a calendario (.ics) con recordatorio */
function exportarICS(id) {
  const a = est.alertas.find(x => x.id === id);
  if (!a) return;
  const pad = n => String(n).padStart(2, '0');
  const fmt = (f, m) => `${f.getFullYear()}${pad(f.getMonth() + 1)}${pad(f.getDate())}T${pad(Math.floor(m / 60) % 24)}${pad(Math.floor(m % 60))}00`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const tz = 'America/Argentina/Buenos_Aires';
  const eventos = [];
  const evento = (uidEv, inicio, m, dur, titulo, desc, rrule) => [
    'BEGIN:VEVENT', `UID:${uidEv}@mis-trenes`, `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${tz}:${fmt(inicio, m)}`, `DURATION:PT${Math.max(1, Math.round(dur))}M`,
    ...(rrule ? [rrule] : []),
    `SUMMARY:${titulo}`, `DESCRIPTION:${desc}`, `LOCATION:Estación ${nombre(a.o)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${titulo}`, `TRIGGER:-PT${a.antes}M`, 'END:VALARM',
    'END:VEVENT'];
  const titulo = `🚆 Tren ${nombre(a.o)} → ${nombre(a.d)}`;
  if (a.tipo === 'unica') {
    const t = trenDeAlerta(a, new Date());
    const [y, m, d] = a.fecha.split('-').map(Number);
    eventos.push(...evento(a.id, new Date(y, m - 1, d), a.sale, t && t.llega ? t.llega - t.sale : 30, titulo,
      `Tren de las ${hhmm(a.sale)}`, null));
  } else {
    // Un evento por tipo de día, porque el horario del tren cambia entre hábiles, sábados y domingos.
    for (const tipo of ['habil', 'sabado', 'domingo']) {
      const dias = a.dias.filter(dd => (dd === 0 ? 'domingo' : dd === 6 ? 'sabado' : 'habil') === tipo);
      if (!dias.length) continue;
      const t = viajesTramo(a.o, a.d, tipo).find(x => x.sale >= aMin(a.desde));
      if (!t) continue;
      const inicio = new Date();
      while (!dias.includes(inicio.getDay())) inicio.setDate(inicio.getDate() + 1);
      eventos.push(...evento(`${a.id}-${tipo}`, inicio, t.sale, t.llega - t.sale, titulo,
        `Tren ${t.v.n} a ${t.v.h} (${TIPOS[tipo]}). Horario programado: verificá novedades del servicio.`,
        `RRULE:FREQ=WEEKLY;BYDAY=${dias.map(x => DIAS_ICS[x]).join(',')}`));
    }
  }
  if (!eventos.length) return toast('No hay trenes para exportar');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mis Trenes//AMBA//ES', 'CALSCALE:GREGORIAN', ...eventos, 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `alerta-tren-${a.id}.ics` });
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('📅 Evento descargado: abrilo para agregarlo a tu calendario');
}

/* ---------- Eventos globales ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fav-tramo],[data-fav-est],[data-unico],[data-borrar],[data-ics]');
  if (!b) return;
  e.preventDefault();
  if (b.dataset.favTramo) { const [o, d] = b.dataset.favTramo.split(',').map(Number); toggleTramo(o, d); render(); }
  else if (b.dataset.favEst) { toggleEst(b.dataset.favEst); render(); }
  else if (b.dataset.unico) { const [o, d, s] = b.dataset.unico.split(',').map(Number); crearAlertaUnica(o, d, s); }
  else if (b.dataset.borrar) {
    if (confirm('¿Borrar esta alerta?')) { est.alertas = est.alertas.filter(a => a.id !== b.dataset.borrar); guardar(); render(); }
  } else if (b.dataset.ics) exportarICS(b.dataset.ics);
});
document.addEventListener('change', e => {
  const id = e.target.dataset?.activa;
  if (!id) return;
  const a = est.alertas.find(x => x.id === id);
  if (a) { a.activa = e.target.checked; guardar(); toast(a.activa ? '🔔 Alerta activada' : 'Alerta pausada'); }
});

$('#tipoDia').addEventListener('change', e => {
  const v = e.target.value;
  est.tipoDia = v === 'auto' ? null : { fecha: claveFecha(new Date()), tipo: v };
  guardar(); render();
});

function tic() {
  const ahora = new Date();
  $('#reloj').textContent = hhmm(minAhora(ahora));
  const sel = $('#tipoDia');
  const manual = est.tipoDia && est.tipoDia.fecha === claveFecha(ahora);
  sel.value = manual ? est.tipoDia.tipo : 'auto';
  sel.options[0].textContent = `Auto (${TIPOS[tipoAuto(ahora)]})`;
}

/* ---------- Inicio ---------- */
async function iniciar() {
  try {
    D = await (await fetch('data/lineas.json')).json();
  } catch (err) {
    $('#vista').innerHTML = `<div class="vacio">No se pudieron cargar los horarios. Revisá tu conexión y recargá.</div>`;
    return;
  }
  D.estaciones.forEach((e, i) => { porId[e.id] = i; });
  D.ramales.forEach((r, i) => { r.color = D.lineas[r.linea].color; RAMAL_SOFSE[r.sofse] = i; });
  est = cargarEstado();
  guardar();
  window.addEventListener('hashchange', render);
  render();
  tic();
  revisarAlertas();
  setInterval(() => {
    tic();
    revisarAlertas();
    // Refresca los contadores de Inicio sin perder el scroll en otras vistas
    if (!location.hash || location.hash === '#/') render();
    else cargarVivos();
  }, 20000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    tic(); revisarAlertas();
    if (!location.hash || location.hash === '#/') render();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
iniciar();
