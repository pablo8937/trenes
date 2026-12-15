// Puente entre la app "Mis Trenes" y la API interna de Trenes Argentinos (SOFSE).
// Usa el mismo método de autenticación que documenta el proyecto no oficial
// https://github.com/ariedro/api-trenes. Uso personal: sólo lectura y con caché.

const BASE = 'https://api-servicios.sofse.gob.ar/v1';
const ORIGENES = ['https://pablo8937.github.io', 'http://localhost:8000', 'http://localhost:8765'];
const RUTAS = /^\/(arribos\/estacion\/\d{1,5}|infraestructura\/(estaciones|ramales|gerencias))$/;
const PARAMS = ['hasta', 'fecha', 'hora', 'cantidad', 'ramal', 'sentido', 'nombre', 'idRamal', 'idGerencia'];
const CIFRADO = [[/a/g, '#t', '#j'], [/e/g, '#x', '#p'], [/i/g, '#f', '#w'], [/o/g, '#l', '#8'], [/u/g, '#7', '#0'], [/=/g, '#g', '#v']];

let token = null;

const b64 = s => Buffer.from(s).toString('base64');
const cifrar = (s, paso) => CIFRADO.reduce((acc, c) => acc.replace(c[0], c[paso + 1]), s);
const invertir = s => s.split('').reverse().join('');

function credenciales() {
  const [y, m, d] = new Date().toISOString().split(/-|T/);
  const username = b64(`${y}${m}${d}sofse`);
  const password = encodeURIComponent(invertir(cifrar(b64(invertir(cifrar(b64(username), 0))), 1)));
  return { username, password };
}

function vencido(t) {
  try {
    const { exp } = JSON.parse(Buffer.from(t.split('.')[1], 'base64').toString());
    return Date.now() > exp * 1000 - 60000;
  } catch { return true; }
}

async function nuevoToken() {
  const r = await fetch(`${BASE}/auth/authorize`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credenciales()),
  });
  if (!r.ok) throw new Error(`auth ${r.status}`);
  token = (await r.json()).token;
}

async function consultar(url) {
  if (!token || vencido(token)) await nuevoToken();
  let r = await fetch(url, { headers: { Authorization: token } });
  if (r.status === 401 || r.status === 403) {
    await nuevoToken();
    r = await fetch(url, { headers: { Authorization: token } });
  }
  return r;
}

export default async function handler(req, res) {
  const origen = req.headers.origin;
  if (ORIGENES.includes(origen)) {
    res.setHeader('Access-Control-Allow-Origin', origen);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Sólo GET' });

  const ruta = String(req.query.p || '');
  if (!RUTAS.test(ruta)) return res.status(400).json({ error: 'Ruta no permitida' });

  const url = new URL(BASE + ruta);
  for (const k of PARAMS) if (req.query[k] != null) url.searchParams.set(k, String(req.query[k]).slice(0, 40));

  try {
    const r = await consultar(url);
    if (!r.ok) return res.status(502).json({ error: `Trenes Argentinos respondió ${r.status}` });
    // Caché corta en el borde de Vercel: evita repetir consultas idénticas.
    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=20');
    return res.status(200).json(await r.json());
  } catch (e) {
    return res.status(502).json({ error: 'No se pudo consultar a Trenes Argentinos' });
  }
}
