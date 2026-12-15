#!/usr/bin/env python3
"""Genera data/mitre.json a partir de los PDF oficiales de horarios de Trenes Argentinos.

Fuente: https://www.argentina.gob.ar/transporte/trenes-argentinos/horarios-tarifas-y-recorridos/areametropolitana/lineamitre

Uso:
  python3 scripts/build_mitre.py                 # descarga los PDF de PDFS
  python3 scripts/build_mitre.py carpeta_local/  # usa PDFs ya descargados (mismo nombre de archivo)

Requiere `pdftotext` (poppler-utils). Cuando Trenes Argentinos publique un cronograma nuevo,
actualizar la URL en PDFS y volver a correr el script.
"""
import datetime, json, os, re, subprocess, sys, tempfile, unicodedata, urllib.request

BASE = "https://www.argentina.gob.ar/sites/default/files/"

# Columnas de cada PDF, en el orden en que aparecen en la tabla "desde la cabecera".
# En las tablas de regreso el orden es el inverso.
TIGRE = ["Retiro", "Lisandro de la Torre", "Belgrano C", "Núñez", "Rivadavia", "Vicente López", "Olivos",
         "La Lucila", "Martínez", "Acassuso", "San Isidro", "Béccar", "Victoria", "Virreyes", "San Fernando",
         "Carupá", "Tigre"]
TRONCO_RS = ["Retiro", "3 de Febrero", "Ministro Carranza", "Colegiales", "Belgrano R"]
RAMA_MITRE = ["Coghlan", "Saavedra", "Juan B. Justo", "Florida", "Dr. Cetrángolo", "Bartolomé Mitre"]
RAMA_SUAREZ = ["Luis María Drago", "General Urquiza", "Pueyrredón", "Miguelete", "San Martín", "San Andrés",
               "Malaver", "Villa Ballester", "Chilavert", "José León Suárez"]
ZARATE = ["Villa Ballester", "Bancalari", "Pacheco", "Benavídez", "Maschwitz", "Escobar", "Río Luján",
          "Otamendi", "Campana", "Kilómetro 83", "Zárate"]
CAPILLA = ["Victoria", "Dr. Albert Schweitzer", "El Talar", "López Camelo", "Garín", "Maquinista Savio",
           "Matheu", "Zelaya", "Los Cardales", "Capilla del Señor"]

RAMALES = [
    {"nombre": "Retiro - Tigre", "color": "#0e7c86", "estaciones": TIGRE},
    {"nombre": "Retiro - Bartolomé Mitre", "color": "#4f6bd8", "estaciones": TRONCO_RS + RAMA_MITRE},
    {"nombre": "Retiro - J. L. Suárez", "color": "#c2410c", "estaciones": TRONCO_RS + RAMA_SUAREZ},
    {"nombre": "Villa Ballester - Zárate", "color": "#7c3aed", "estaciones": ZARATE},
    {"nombre": "Victoria - Capilla del Señor", "color": "#15803d", "estaciones": CAPILLA},
]

PDFS = [
    {"archivo": "retiro_-_tigre_2026-03-12_-_web.pdf", "tipo": "tigre", "ramales": [0]},
    {"archivo": "_261026_retiro_-_mitre_-_suarez_-_horarios_2026-10-26_-_web.pdf", "tipo": "mitre_suarez", "ramales": [1, 2]},
    {"archivo": "vf_10926_villa_ballester_-_zarate_2026-09-14_-_web_2.pdf", "tipo": "zarate", "ramales": [3]},
    {"archivo": "victoria_-_capilla_del_senor_2025-12-22_-_web.pdf", "tipo": "capilla", "ramales": [4]},
]

# Coordenadas aproximadas (GTFS de Trenes Argentinos), sólo para el link al mapa.
COORD = {
    '3 de Febrero': [-34.57175, -58.42498], 'Acassuso': [-34.48007, -58.50384], 'Bancalari': [-34.47967, -58.60293],
    'Bartolomé Mitre': [-34.51547, -58.48961], 'Belgrano C': [-34.5588, -58.44894], 'Belgrano R': [-34.56805, -58.46181],
    'Benavídez': [-34.40917, -58.68476], 'Béccar': [-34.4608, -58.52654], 'Campana': [-34.15658, -58.961],
    'Capilla del Señor': [-34.28662, -59.10219], 'Carupá': [-34.43754, -58.56744], 'Chilavert': [-34.54223, -58.56692],
    'Coghlan': [-34.56526, -58.47535], 'Colegiales': [-34.57297, -58.44825], 'Dr. Albert Schweitzer': [-34.4721, -58.57445],
    'Dr. Cetrángolo': [-34.52309, -58.49413], 'El Talar': [-34.46279, -58.646], 'Escobar': [-34.34942, -58.79536],
    'Florida': [-34.53047, -58.49446], 'Garín': [-34.42162, -58.73654], 'General Urquiza': [-34.57471, -58.48784],
    'José León Suárez': [-34.53471, -58.57598], 'Juan B. Justo': [-34.54255, -58.49466], 'Kilómetro 83': [-34.16022, -58.97717],
    'La Lucila': [-34.4976, -58.48845], 'Lisandro de la Torre': [-34.56253, -58.43671], 'Los Cardales': [-34.33098, -58.9872],
    'Luis María Drago': [-34.56842, -58.47899], 'López Camelo': [-34.4469, -58.67739], 'Malaver': [-34.55737, -58.54793],
    'Maquinista Savio': [-34.40675, -58.77232], 'Martínez': [-34.48853, -58.49658], 'Maschwitz': [-34.38302, -58.73627],
    'Matheu': [-34.38286, -58.82965], 'Miguelete': [-34.58107, -58.51708], 'Ministro Carranza': [-34.5757, -58.4354],
    'Núñez': [-34.54829, -58.46285], 'Olivos': [-34.50771, -58.48066], 'Otamendi': [-34.22221, -58.89655],
    'Pacheco': [-34.45583, -58.62012], 'Pueyrredón': [-34.5805, -58.5019], 'Retiro': [-34.58998, -58.37613],
    'Rivadavia': [-34.53652, -58.46803], 'Río Luján': [-34.27786, -58.89033], 'Saavedra': [-34.55407, -58.48706],
    'San Andrés': [-34.56356, -58.54066], 'San Fernando': [-34.44434, -58.55874], 'San Isidro': [-34.47221, -58.51338],
    'San Martín': [-34.57342, -58.53196], 'Tigre': [-34.42357, -58.58173], 'Vicente López': [-34.52472, -58.47281],
    'Victoria': [-34.45615, -58.54113], 'Villa Ballester': [-34.55016, -58.55708], 'Virreyes': [-34.45068, -58.5507],
    'Zelaya': [-34.37035, -58.86831], 'Zárate': [-34.09791, -59.03783],
}

# id_estacion de la API de Trenes Argentinos (SOFSE), para los arribos en vivo.
SOFSE = {"3 de Febrero": "1", "Acassuso": "5", "Bancalari": "29", "Bartolomé Mitre": "273", "Belgrano C": "34", "Belgrano R": "35", "Benavídez": "37", "Béccar": "32", "Campana": "55", "Capilla del Señor": "61", "Carupá": "65", "Chilavert": "79", "Coghlan": "90", "Colegiales": "91", "Dr. Albert Schweitzer": "118", "Dr. Cetrángolo": "119", "El Talar": "128", "Escobar": "130", "Florida": "141", "Garín": "147", "General Urquiza": "150", "José León Suárez": "190", "Juan B. Justo": "200", "Kilómetro 83": "204", "La Lucila": "212", "Lisandro de la Torre": "229", "Los Cardales": "243", "Luis María Drago": "236", "López Camelo": "240", "Malaver": "249", "Maquinista Savio": "253", "Martínez": "262", "Maschwitz": "263", "Matheu": "264", "Miguelete": "271", "Ministro Carranza": "272", "Núñez": "287", "Olivos": "291", "Otamendi": "294", "Pacheco": "296", "Pueyrredón": "318", "Retiro": "332", "Rivadavia": "337", "Río Luján": "335", "Saavedra": "346", "San Andrés": "353", "San Fernando": "355", "San Isidro": "357", "San Martín": "360", "Tigre": "389", "Vicente López": "408", "Victoria": "409", "Villa Ballester": "412", "Virreyes": "428", "Zelaya": "436", "Zárate": "434"}

HORA = re.compile(r"^(\d{1,2})[:.](\d{2})$")
CELDA = re.compile(r"^(\d{1,2}[:.]\d{2}|-{3,}|>{3})$")


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"-+", "-", "".join(c if c.isalnum() else "-" for c in s)).strip("-")


def dias_de(linea):
    l = linea.lower()
    if "lunes a viernes" in l:
        return ["habil"]
    if "todos los d" in l:
        return ["habil", "sabado", "domingo"]
    if "sábados, domingos" in l or "sabados, domingos" in l:
        return ["sabado", "domingo"]
    if "sábado" in l or "sabado" in l:
        return ["sabado"]
    if "domingos" in l:
        return ["domingo"]
    return None


def secciones(texto):
    """Devuelve (dias, sentido_ida, [(tren, celdas)]) por cada tabla del PDF."""
    out, actual = [], None
    for linea in texto.splitlines():
        d = dias_de(linea)
        if d and "Trenes a" in linea:
            destino = linea.split("Trenes a", 1)[1].strip()
            actual = {"dias": d, "destino": destino, "filas": []}
            out.append(actual)
            continue
        if actual is None:
            continue
        t = linea.split()
        # El número de tren es el primer token de 4 dígitos seguido de celdas de la tabla
        for i, tok in enumerate(t):
            if re.fullmatch(r"\d{4}", tok) and len(t) - i > 5 and all(CELDA.match(x) for x in t[i + 1:]):
                actual["filas"].append((tok, t[i + 1:]))
                break
    return out


def minutos(celda):
    m = HORA.match(celda)
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def armar_viaje(tren, cols, celdas, ramal, sentido, dia):
    paradas = [[cols[k], minutos(c)] for k, c in enumerate(celdas) if minutos(c) is not None]
    if len(paradas) < 2:
        return None
    for i in range(1, len(paradas)):  # viajes que cruzan la medianoche
        while paradas[i][1] < paradas[i - 1][1]:
            paradas[i][1] += 1440
    return {"n": tren, "r": ramal, "s": dia, "d": sentido, "h": paradas[-1][0], "p": paradas}


def procesar(pdf, texto):
    viajes = []
    for sec in secciones(texto):
        a_cabecera = sec["destino"].startswith("Retiro") or sec["destino"].startswith("Villa Ballester") \
            or sec["destino"].startswith("Victoria")
        sentido = 1 if a_cabecera else 0
        for tren, celdas in sec["filas"]:
            if pdf["tipo"] == "tigre":
                cols, ramal = TIGRE, 0
            elif pdf["tipo"] == "mitre_suarez":
                cols = TRONCO_RS + RAMA_MITRE + RAMA_SUAREZ
                if a_cabecera:
                    cols = list(reversed(RAMA_SUAREZ)) + list(reversed(RAMA_MITRE)) + list(reversed(TRONCO_RS))
                celdas = celdas[:21]
                mitre = [celdas[cols.index(e)] for e in RAMA_MITRE]
                ramal = 1 if any(minutos(c) is not None for c in mitre) else 2
            elif pdf["tipo"] == "zarate":
                cols, ramal, celdas = ZARATE, 3, celdas[:11]
            else:
                cols, ramal = CAPILLA, 4
            if pdf["tipo"] != "mitre_suarez" and a_cabecera:
                cols = list(reversed(cols))
            if len(celdas) != len(cols):
                raise SystemExit(f"{pdf['archivo']}: tren {tren} tiene {len(celdas)} celdas y se esperaban {len(cols)}")
            for dia in sec["dias"]:
                v = armar_viaje(tren, cols, celdas, ramal, sentido, dia)
                if v:
                    viajes.append(v)
    return viajes


def vigencia(texto):
    m = re.search(r"Vigente desde el (\d{2})/(\d{2})/(\d{2})", texto)
    return f"20{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None


def main():
    carpeta = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    viajes, fuentes = [], []
    for pdf in PDFS:
        ruta = os.path.join(carpeta, pdf["archivo"])
        if not os.path.exists(ruta):
            print("Descargando", BASE + pdf["archivo"])
            req = urllib.request.Request(BASE + pdf["archivo"], headers={"User-Agent": "Mozilla/5.0"})
            with open(ruta, "wb") as f:
                f.write(urllib.request.urlopen(req, timeout=120).read())
        texto = subprocess.run(["pdftotext", "-layout", ruta, "-"], capture_output=True, text=True, check=True).stdout
        vs = procesar(pdf, texto)
        viajes += vs
        fuentes.append({"ramales": pdf["ramales"], "url": BASE + pdf["archivo"], "vigente": vigencia(texto),
                        "especial": "DIAGRAMA ESPECIAL" in texto})
        print(f"{pdf['archivo']}: {len(vs)} viajes")

    nombres = sorted({p[0] for v in viajes for p in v["p"]} | {e for r in RAMALES for e in r["estaciones"]})
    estaciones = []
    for n in nombres:
        lat, lon = COORD.get(n, [None, None])
        estaciones.append({"id": slug(n), "nombre": n, "lat": lat, "lon": lon, "sofse": SOFSE.get(n),
                           "ramales": [i for i, r in enumerate(RAMALES) if n in r["estaciones"]]})
    idx = {e["nombre"]: i for i, e in enumerate(estaciones)}
    for v in viajes:
        v["p"] = [[idx[n], m] for n, m in v["p"]]
    viajes.sort(key=lambda v: (v["r"], v["s"], v["p"][0][1]))

    out = {
        "linea": "Mitre",
        "fuente": {
            "nombre": "Trenes Argentinos – cronogramas oficiales (PDF)",
            "url": "https://www.argentina.gob.ar/transporte/trenes-argentinos/horarios-tarifas-y-recorridos/areametropolitana/lineamitre",
            "pdfs": fuentes,
            "generado": datetime.date.today().isoformat(),
        },
        "ramales": [{"id": i, "nombre": r["nombre"], "color": r["color"],
                     "estaciones": [idx[e] for e in r["estaciones"]]} for i, r in enumerate(RAMALES)],
        "estaciones": estaciones,
        "viajes": viajes,
    }
    dest = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "data", "mitre.json"))
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(estaciones)} estaciones, {len(viajes)} viajes -> {dest}")


if __name__ == "__main__":
    main()
