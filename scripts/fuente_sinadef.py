"""
Defunciones de vecinos de Independencia (Huaraz) – MINSA, SINADEF.

De dónde sale:
  https://www.datosabiertos.gob.pe/dataset/información-de-fallecidos-del-sistema-informático-nacional-de-defunciones-sinadef-ministerio
  Descarga: https://drive.minsa.gob.pe/s/PigmdwnCGEdyqos/download (todo el país, 2017 en adelante).
  Puede venir como CSV o como ZIP con un CSV. Se toman las defunciones cuyo DOMICILIO
  es el distrito de Independencia, provincia de Huaraz (no el lugar donde ocurrió).

Como no conocemos de antemano el formato exacto, el script busca la fila de cabecera,
detecta separador y columnas por nombre, y deja todo en el log para revisar.
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fuente_mef import _norm  # noqa: E402

URL = "https://drive.minsa.gob.pe/s/PigmdwnCGEdyqos/download"
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}
CACHE = Path(__file__).resolve().parent.parent / "data" / "fuentes" / "sinadef.json"
DESDE = 2018
GRUPOS = [("Menores de 1 año", 0, 0), ("1 a 4 años", 1, 4), ("5 a 14 años", 5, 14), ("15 a 29 años", 15, 29),
          ("30 a 59 años", 30, 59), ("60 a 79 años", 60, 79), ("80 años a más", 80, 200)]


def _col(cols, *patrones, evitar=()):
    for p in patrones:
        for i, c in enumerate(cols):
            if re.search(p, c) and not any(re.search(e, c) for e in evitar):
                return i
    return None


def _edad_anios(edad, unidad):
    try:
        e = float(str(edad).replace(",", "."))
    except ValueError:
        return None
    u = _norm(unidad)
    if not u or "ANO" in u:
        return e
    return 0.0  # meses, días, horas, minutos -> menor de 1 año


def leer_lineas(lineas, log=print) -> dict:
    it = iter(lineas)
    cab = None
    for _ in range(20):
        linea = next(it).lstrip("﻿")
        if "DOMICILIO" in _norm(linea):
            cab = linea
            break
    if cab is None:
        raise RuntimeError("No se encontró la cabecera (columna con 'DOMICILIO')")
    sep = max([";", ",", "|", "\t"], key=cab.count)
    cols = [_norm(c) for c in next(csv.reader([cab], delimiter=sep))]
    log(f"  cabecera ({len(cols)} columnas, separador {sep!r}): {', '.join(cols)}")
    ix = {
        "ubigeo": _col(cols, r"UBIGEO.*DOMICILIO", r"DOMICILIO.*UBIGEO"),
        "dep": _col(cols, r"DEPARTAMENTO.*DOMICILIO"),
        "prov": _col(cols, r"PROVINCIA.*DOMICILIO"),
        "dist": _col(cols, r"DISTRITO.*DOMICILIO"),
        "anio": _col(cols, r"^ANO$", r"^ANIO$", r"ANO"),
        "mes": _col(cols, r"^MES$"),
        "fecha": _col(cols, r"^FECHA$", r"FECHA"),
        "sexo": _col(cols, r"^SEXO$", r"SEXO"),
        "edad": _col(cols, r"^EDAD$", r"EDAD", evitar=(r"TIEMPO", r"UNIDAD")),
        "unidad": _col(cols, r"TIEMPO.*EDAD", r"UNIDAD.*EDAD"),
        "violenta": _col(cols, r"MUERTE VIOLENTA", r"VIOLENTA"),
        "lugar": _col(cols, r"TIPO.*LUGAR"),
    }
    log("  columnas elegidas: " + ", ".join(f"{k}={cols[v] if v is not None else None}" for k, v in ix.items()))
    total = defaultdict(int)
    sexo = defaultdict(Counter)
    edad = defaultdict(Counter)
    violenta = defaultdict(int)
    lugar = defaultdict(Counter)
    meses = defaultdict(Counter)
    vistos = Counter()
    tipos_v = Counter()
    for linea in it:
        if "INDEPENDENCIA" not in linea.upper():
            continue
        f = next(csv.reader([linea], delimiter=sep))
        g = lambda k: f[ix[k]] if ix[k] is not None and ix[k] < len(f) else ""  # noqa: E731
        ubi = re.sub(r"\D", "", g("ubigeo")).zfill(6) if ix["ubigeo"] is not None else ""
        ok = ubi == "020105" or ("INDEPENDENCIA" in _norm(g("dist")) and "HUARAZ" in _norm(g("prov")))
        vistos[(_norm(g("dep")), _norm(g("prov")), _norm(g("dist")), ok)] += 1
        if not ok:
            continue
        anio = re.search(r"(20\d\d)", g("anio") or g("fecha"))
        if not anio or int(anio.group(1)) < DESDE:
            continue
        a = int(anio.group(1))
        total[a] += 1
        s = _norm(g("sexo"))
        sexo[a]["Mujer" if s.startswith("F") or "MUJER" in s else "Hombre" if s.startswith("M") or "HOMBRE" in s else "Sin dato"] += 1
        e = _edad_anios(g("edad"), g("unidad"))
        edad[a][next((n for n, lo, hi in GRUPOS if e is not None and lo <= e <= hi), "Sin dato")] += 1
        v = _norm(g("violenta"))
        if v and not v.startswith(("SIN", "NO", "NATURAL", "IGNORADO", "DESCONOCID")):
            violenta[a] += 1
        tipos_v[v or "VACIO"] += 1
        lugar[a][(_norm(g("lugar")) or "SIN DATO").capitalize()] += 1
        m = g("mes")
        if not m.isdigit():
            mm = re.search(r"\d{4}-(\d{2})", g("fecha")) or re.search(r"\d{1,2}/(\d{1,2})/\d{4}", g("fecha"))
            m = mm.group(1) if mm else ""
        if m.isdigit():
            meses[a][int(m)] += 1
    log("  Distritos llamados INDEPENDENCIA (dep, prov, dist, ¿se tomó?):")
    for (d, p, di, ok), n in vistos.most_common(8):
        log(f"    {'SI' if ok else 'no'} {n:6d}  {d} / {p} / {di}")
    log(f"  valores de muerte violenta: {dict(tipos_v.most_common(8))}")
    anios = {}
    for a in sorted(total):
        anios[str(a)] = {"total": total[a], "sexo": dict(sexo[a]), "edad": {n: edad[a].get(n, 0) for n, _, _ in GRUPOS} | ({"Sin dato": edad[a]["Sin dato"]} if edad[a].get("Sin dato") else {}),
                         "violentas": violenta[a], "lugar": dict(lugar[a].most_common(4)), "meses": [meses[a].get(i, 0) for i in range(1, 13)]}
        log(f"    {a}: {total[a]} defunciones · {dict(sexo[a])} · violentas {violenta[a]}")
    return anios


def leer_archivo(ruta, log=print) -> dict:
    """Lee el archivo del SINADEF (CSV o ZIP con CSV) ya descargado."""
    es_zip = zipfile.is_zipfile(ruta)
    nombres = []
    if es_zip:
        z = zipfile.ZipFile(ruta)
        log(f"  ZIP con: {z.namelist()[:10]}")
        nombres = [n for n in z.namelist() if n.lower().endswith((".csv", ".txt"))]
        if not nombres:
            raise RuntimeError("El ZIP no trae CSV")
    abrir = (lambda: zipfile.ZipFile(ruta).open(nombres[0])) if es_zip else (lambda: open(ruta, "rb"))
    with abrir() as crudo:
        muestra = crudo.read(200000)
    try:
        muestra.decode("utf-8")
        cod = "utf-8"
    except UnicodeDecodeError:
        cod = "latin-1"
    with abrir() as crudo:
        return leer_lineas(io.TextIOWrapper(crudo, encoding=cod, errors="replace", newline=""), log)


def _paquete(anios, origen):
    return {"tipo": "real", "fuente": "MINSA – SINADEF (datos abiertos)", "url": URL, "origen": origen,
            "nota": "Defunciones de personas con domicilio en el distrito de Independencia (Huaraz).", "anios": anios}


def sincronizar(log=print) -> dict:
    """Intenta la descarga directa; si el MINSA la rechaza, usa data/fuentes/sinadef.json (procesado a mano)."""
    import requests
    log(f"  descargando {URL}")
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
    tmp.close()
    try:
        with requests.get(URL, headers=UA, stream=True, timeout=(30, 1800)) as r:
            log(f"  respuesta: HTTP {r.status_code} · {r.headers.get('Content-Type')}")
            if r.status_code == 200:
                with open(tmp.name, "wb") as f:
                    for trozo in r.iter_content(1 << 20):
                        f.write(trozo)
                log(f"  {os.path.getsize(tmp.name) / 1e6:.0f} MB descargados")
                anios = leer_archivo(tmp.name, log)
                if anios:
                    datos = _paquete(anios, "descarga automática")
                    CACHE.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
                    return datos
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass
    if CACHE.exists():
        log("  No se pudo descargar desde GitHub; se usa data/fuentes/sinadef.json (procesado a mano)")
        return json.loads(CACHE.read_text(encoding="utf-8"))
    raise RuntimeError("El MINSA no permitió la descarga y aún no existe data/fuentes/sinadef.json. "
                       "Descarga el archivo en tu PC y corre: python scripts/fuente_sinadef.py ruta/al/archivo")


if __name__ == "__main__":
    # Uso manual: python scripts/fuente_sinadef.py ruta/al/archivo(.csv o .zip)
    if len(sys.argv) > 1:
        datos = _paquete(leer_archivo(sys.argv[1]), f"procesado a mano: {Path(sys.argv[1]).name}")
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"guardado {CACHE}")
    else:
        print(json.dumps(sincronizar(), ensure_ascii=False)[:3000])
