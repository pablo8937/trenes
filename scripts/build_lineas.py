#!/usr/bin/env python3
"""Genera data/lineas.json con estaciones, ramales y horarios programados de las líneas
metropolitanas de Trenes Argentinos, tomados de su API interna (la misma que usa la app oficial).

Uso:
  python3 scripts/build_lineas.py [AAAA-MM-DD_habil AAAA-MM-DD_sabado AAAA-MM-DD_domingo]

Si no se pasan fechas, usa el próximo miércoles, sábado y domingo. Conviene elegir días que no
sean feriado. La autenticación replica la del proyecto no oficial github.com/ariedro/api-trenes.
"""
import base64, datetime, json, os, re, sys, unicodedata, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://api-servicios.sofse.gob.ar/v1"
TZ = datetime.timezone(datetime.timedelta(hours=-3))

# id de gerencia -> nombre y color de la línea
LINEAS = {
    5: ("Mitre", "#0e7c86"),
    1: ("Sarmiento", "#2e8b57"),
    11: ("Roca", "#1f6fd1"),
    31: ("San Martín", "#d1495b"),
    21: ("Belgrano Sur", "#d97706"),
    41: ("Tren de la Costa", "#8e44ad"),
}

# Nombres más legibles (abreviaturas de la API)
NOMBRES = {
    "J.L. Suárez": "José León Suárez", "L.M.Drago": "Luis María Drago", "3 de febrero": "3 de Febrero",
    "Bmé. Mitre": "Bartolomé Mitre", "Nuñez": "Núñez", "Beccar": "Béccar", "San Isidro C": "San Isidro",
    "San Fernando C": "San Fernando", "Gral. Pacheco": "Pacheco", "Ing. Maschwitz": "Maschwitz",
    "Dr. Schweitzer": "Dr. Albert Schweitzer", "Maq. Savio": "Maquinista Savio",
    "San Fernando R": "San Fernando (Costa)", "San Isidro R": "San Isidro (Costa)", "Junin": "Junín",
}
RAMALES_NOMBRES = {
    "Retiro - J.L. Suárez": "Retiro - J. L. Suárez", "Retiro - Mitre": "Retiro - Bartolomé Mitre",
    "Constitución - Bosques - Q": "Constitución - Bosques (vía Quilmes)",
    "Constitución - Bosques - T": "Constitución - Bosques (vía Temperley)",
    "Constitución - Chascomus": "Constitución - Chascomús",
    "Buenos Aires - Gonzalez Catán": "Buenos Aires - González Catán",
    "Buenos Aires - M.C.G. Belgrano": "Buenos Aires - Marinos C. G. Belgrano",
    "González Catan - Navarro": "González Catán - Navarro",
    "La Plata - Htal. San Juan de Dios": "La Plata - Hospital San Juan de Dios",
}


def nombre_ramal(n):
    n = re.sub(r"\s*-\s*", " - ", re.sub(r"(Bosques)-([QT])", r"\1 - \2", n)).strip()
    n = re.sub(r"\s+", " ", n)
    return RAMALES_NOMBRES.get(n, n)

CIFRADO = [("a", "#t", "#j"), ("e", "#x", "#p"), ("i", "#f", "#w"), ("o", "#l", "#8"), ("u", "#7", "#0"), ("=", "#g", "#v")]
token = None


def b64(s):
    return base64.b64encode(s.encode()).decode()


def cifrar(s, paso):
    for c in CIFRADO:
        s = s.replace(c[0], c[paso + 1])
    return s


def autenticar():
    global token
    hoy = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")
    user = b64(f"{hoy}sofse")
    pwd = urllib.parse.quote(cifrar(b64(cifrar(b64(user), 0)[::-1]), 1)[::-1], safe="")
    req = urllib.request.Request(BASE + "/auth/authorize", method="POST",
                                 data=json.dumps({"username": user, "password": pwd}).encode(),
                                 headers={"Content-Type": "application/json"})
    token = json.load(urllib.request.urlopen(req, timeout=60))["token"]


def api(ruta, **q):
    url = BASE + ruta + ("?" + urllib.parse.urlencode(q) if q else "")
    for intento in range(4):
        try:
            req = urllib.request.Request(url, headers={"Authorization": token})
            return json.load(urllib.request.urlopen(req, timeout=120))
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                autenticar()
            elif intento == 3:
                raise
        except Exception:
            if intento == 3:
                raise


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"-+", "-", "".join(c if c.isalnum() else "-" for c in s)).strip("-")


def limpiar(n):
    n = re.sub(r"\s+", " ", re.sub(r"\s*\((LGM|LM|LSM|LS|LR|LBS)\)\s*$", "", n.strip()))
    return NOMBRES.get(n, n)


def proximas_fechas():
    hoy = datetime.date.today()
    def prox(wd):
        d = hoy + datetime.timedelta(days=1)
        while d.weekday() != wd:
            d += datetime.timedelta(days=1)
        return d.isoformat()
    return {"habil": prox(2), "sabado": prox(5), "domingo": prox(6)}


def main():
    fechas = proximas_fechas()
    if len(sys.argv) == 4:
        fechas = dict(zip(["habil", "sabado", "domingo"], sys.argv[1:]))
    print("Fechas:", fechas)
    autenticar()

    # Infraestructura
    ramales, est_api = [], {}
    for gid in LINEAS:
        for r in api("/infraestructura/ramales", idGerencia=gid):
            if not r.get("publico", True):
                continue
            ests = sorted(api("/infraestructura/estaciones", idRamal=r["id"]), key=lambda e: int(e["orden"]))
            for e in ests:
                est_api[e["id_estacion"]] = e
            ramales.append({"sofse": r["id"], "linea": gid, "nombre": nombre_ramal(r["nombre"]),
                            "estaciones": [e["id_estacion"] for e in ests]})
    print(f"{len(ramales)} ramales, {len(est_api)} estaciones")

    # Horarios: se consultan las salidas de cada cabecera y, de forma iterativa, de cada estación
    # donde empieza o termina algún servicio (para no perder los trenes que salen de mitad de recorrido).
    viajes = {}
    for tipo, fecha in fechas.items():
        base_dia = datetime.datetime.fromisoformat(fecha).replace(tzinfo=TZ)
        consultadas, pendientes = set(), set()
        for r in ramales:
            if r["estaciones"]:
                pendientes |= {r["estaciones"][0], r["estaciones"][-1]}
        while pendientes:
            lote = sorted(pendientes - consultadas)
            pendientes = set()
            if not lote:
                break
            consultadas |= set(lote)
            with ThreadPoolExecutor(6) as ex:
                resultados = list(ex.map(lambda e: api(f"/arribos/estacion/{e}", fecha=fecha, hora="00:00", cantidad=400), lote))
            for res in resultados:
                for item in res.get("results", []):
                    s = item["servicio"]
                    if s.get("gerencia", {}).get("id") not in LINEAS or s.get("oculto"):
                        continue
                    paradas = []
                    for e in s.get("estaciones", []):
                        if e.get("parada") is False:
                            continue
                        t = (e.get("salida") or {}).get("programada") or (e.get("llegada") or {}).get("programada")
                        eid = str(e.get("idElemento"))
                        if not t or eid not in est_api:
                            continue
                        m = (datetime.datetime.fromisoformat(t.replace("Z", "+00:00")) - base_dia).total_seconds() / 60
                        paradas.append([eid, int(round(m))])
                    if len(paradas) < 2:
                        continue
                    clave = (tipo, s["numero"], paradas[0][0], paradas[0][1])
                    if clave in viajes:
                        continue
                    viajes[clave] = {"n": str(s["numero"]), "rs": s["ramal"]["id"], "s": tipo,
                                     "d": 0 if s.get("sentido") == 1 else 1, "p": paradas}
                    for extremo in (paradas[0][0], paradas[-1][0]):
                        if extremo not in consultadas:
                            pendientes.add(extremo)
            print(f"  {tipo}: {len(consultadas)} estaciones consultadas, {sum(1 for k in viajes if k[0] == tipo)} viajes")

    # Se descartan los ramales sin servicios (p. ej. sin trenes en las fechas consultadas)
    con_viajes = {v["rs"] for v in viajes.values()}
    ramales = [r for r in ramales if r["sofse"] in con_viajes]

    # Estaciones: id estable = id de la API. Se desambiguan nombres repetidos con la línea.
    usadas = {e for r in ramales for e in r["estaciones"]}
    lineas_de = {}
    for r in ramales:
        for e in r["estaciones"]:
            lineas_de.setdefault(e, [])
            if r["linea"] not in lineas_de[e]:
                lineas_de[e].append(r["linea"])
    nombres = {e: limpiar(est_api[e]["nombre"]) for e in usadas}
    repetidos = {n for n in nombres.values() if list(nombres.values()).count(n) > 1}
    estaciones = []
    for e in sorted(usadas, key=lambda x: slug(nombres[x])):
        n = nombres[e]
        if n in repetidos:
            n = f"{n} ({' / '.join(LINEAS[l][0] for l in lineas_de[e])})"
        a = est_api[e]
        estaciones.append({"id": e, "nombre": n, "lat": round(float(a["latitud"]), 5) if a.get("latitud") else None,
                           "lon": round(float(a["longitud"]), 5) if a.get("longitud") else None})
    idx = {e["id"]: i for i, e in enumerate(estaciones)}
    ramal_idx = {r["sofse"]: i for i, r in enumerate(ramales)}
    for e in estaciones:
        e["ramales"] = [i for i, r in enumerate(ramales) if e["id"] in r["estaciones"]]

    lista = []
    for v in viajes.values():
        if v["rs"] not in ramal_idx:
            continue
        p = [[idx[eid], m] for eid, m in v["p"]]
        lista.append({"n": v["n"], "r": ramal_idx[v["rs"]], "s": v["s"], "d": v["d"], "h": estaciones[p[-1][0]]["nombre"], "p": p})
    lista.sort(key=lambda v: (v["r"], v["s"], v["p"][0][1]))

    out = {
        "fuente": {
            "nombre": "Horarios programados del sistema de Trenes Argentinos (API interna, no oficial)",
            "fechas": fechas,
            "generado": datetime.date.today().isoformat(),
        },
        "lineas": [{"id": i, "sofse": gid, "nombre": n, "color": c} for i, (gid, (n, c)) in enumerate(LINEAS.items())],
        "ramales": [{"id": i, "sofse": r["sofse"], "linea": list(LINEAS).index(r["linea"]), "nombre": r["nombre"],
                     "estaciones": [idx[e] for e in r["estaciones"]]} for i, r in enumerate(ramales)],
        "estaciones": estaciones,
        "viajes": lista,
    }
    dest = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "data", "lineas.json"))
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(estaciones)} estaciones, {len(lista)} viajes -> {dest} ({os.path.getsize(dest) // 1024} KB)")


if __name__ == "__main__":
    main()
