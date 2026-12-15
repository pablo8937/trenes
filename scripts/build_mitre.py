#!/usr/bin/env python3
"""Genera data/mitre.json a partir del GTFS oficial de Trenes Argentinos.

Uso:
  python3 scripts/build_mitre.py [ruta_al_gtfs.zip]

Si no se pasa ruta, descarga el GTFS publicado en el portal de datos abiertos
de la Ciudad de Buenos Aires (dataset "trenes-gtfs").
"""
import csv, io, json, sys, urllib.request, zipfile, unicodedata, datetime, os

GTFS_URL = "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/trenes-gtfs/trenes-gtfs.zip"

# route_id del GTFS -> nombre del ramal y color
RAMALES = {
    "5":  ("Retiro - Tigre", "#0e7c86"),
    "7":  ("Retiro - Bartolomé Mitre", "#4f6bd8"),
    "9":  ("Retiro - J. L. Suárez", "#c2410c"),
    "35": ("Villa Ballester - Zárate", "#7c3aed"),
    "33": ("Victoria - Capilla del Señor", "#15803d"),
    "41": ("Tren de la Costa", "#b45309"),
}
SERVICIOS = {"1": "habil", "2": "sabado", "3": "domingo"}

# Nombres más legibles para algunas paradas del GTFS
NOMBRES = {
    "Retiro LM": "Retiro", "Retiro (LM)": "Retiro",
    "J. L. Suárez": "José León Suárez", "L. de la Torre": "Lisandro de la Torre",
    "L. M. Drago": "Luis María Drago", "Maq. Savio": "Maquinista Savio", "Mitre": "Bartolomé Mitre",
    "Rio Lujan": "Río Luján", "Kilometro 83": "Kilómetro 83",
    "Dr. A. Schweitzer": "Dr. Albert Schweitzer",
    "San Fernando C": "San Fernando (Mitre)", "San Isidro C": "San Isidro (Mitre)",
    "San Fernando R": "San Fernando (Costa)", "San Isidro R": "San Isidro (Costa)",
    "J.L. Suárez": "José León Suárez", "L.M.Drago": "Luis María Drago",
}


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return "".join(c if c.isalnum() else "-" for c in s).strip("-").replace("--", "-")


def minutos(hhmmss):
    h, m, _ = (int(x) for x in hhmmss.split(":"))
    return h * 60 + m


def leer(z, nombre):
    with z.open(nombre) as f:
        return list(csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig")))


def main():
    if len(sys.argv) > 1:
        data = open(sys.argv[1], "rb").read()
    else:
        print("Descargando", GTFS_URL)
        data = urllib.request.urlopen(GTFS_URL, timeout=120).read()
    z = zipfile.ZipFile(io.BytesIO(data))

    calendar = leer(z, "calendar.txt")
    stops = {s["stop_id"]: s for s in leer(z, "stops.txt")}
    trips = [t for t in leer(z, "trips.txt") if t["route_id"] in RAMALES and t["service_id"] in SERVICIOS]
    ids = {t["trip_id"] for t in trips}
    tiempos = {}
    for r in leer(z, "stop_times.txt"):
        if r["trip_id"] in ids:
            tiempos.setdefault(r["trip_id"], []).append(r)

    ramal_ids = list(RAMALES)
    estaciones = {}  # slug -> dict

    def estacion(stop_id, ramal):
        s = stops[stop_id]
        nombre = NOMBRES.get(s["stop_name"], s["stop_name"])
        k = slug(nombre)
        e = estaciones.setdefault(k, {"id": k, "nombre": nombre, "lat": round(float(s["stop_lat"]), 5),
                                      "lon": round(float(s["stop_lon"]), 5), "ramales": []})
        if ramal not in e["ramales"]:
            e["ramales"].append(ramal)
        return k

    viajes = []
    for t in trips:
        ramal = ramal_ids.index(t["route_id"])
        sts = sorted(tiempos.get(t["trip_id"], []), key=lambda r: int(r["stop_sequence"]))
        if len(sts) < 2:
            continue
        paradas = [[estacion(r["stop_id"], ramal), minutos(r["departure_time"] or r["arrival_time"])] for r in sts]
        # corrige viajes que cruzan medianoche
        for i in range(1, len(paradas)):
            while paradas[i][1] < paradas[i - 1][1]:
                paradas[i][1] += 24 * 60
        destino = NOMBRES.get(t["trip_headsign"], t["trip_headsign"]).replace("Retiro (LM)", "Retiro")
        viajes.append({"n": t["trip_short_name"], "r": ramal, "s": SERVICIOS[t["service_id"]],
                       "d": int(t["direction_id"]), "h": destino, "p": paradas})

    # índice numérico de estaciones para achicar el JSON
    lista = sorted(estaciones.values(), key=lambda e: e["nombre"])
    idx = {e["id"]: i for i, e in enumerate(lista)}
    for v in viajes:
        v["p"] = [[idx[k], m] for k, m in v["p"]]
    viajes.sort(key=lambda v: (v["r"], v["s"], v["p"][0][1]))

    # orden de estaciones de cada ramal (tomado del viaje más largo en dirección 0)
    ramales = []
    for i, rid in enumerate(ramal_ids):
        vs = [v for v in viajes if v["r"] == i and v["d"] == 0]
        largo = max(vs, key=lambda v: len(v["p"]))
        ramales.append({"id": i, "nombre": RAMALES[rid][0], "color": RAMALES[rid][1],
                        "estaciones": [p[0] for p in largo["p"]]})

    vig = calendar[0]
    out = {
        "linea": "Mitre",
        "fuente": {
            "nombre": "GTFS Trenes Argentinos (datos abiertos GCBA)",
            "url": "https://data.buenosaires.gob.ar/dataset/trenes-gtfs",
            "vigencia": [vig["start_date"], vig["end_date"]],
            "generado": datetime.date.today().isoformat(),
        },
        "ramales": ramales,
        "estaciones": lista,
        "viajes": viajes,
    }
    dest = os.path.join(os.path.dirname(__file__), "..", "data", "mitre.json")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(lista)} estaciones, {len(viajes)} viajes -> {os.path.normpath(dest)}")


if __name__ == "__main__":
    main()
