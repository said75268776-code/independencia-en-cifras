"""
Establecimientos de salud (IPRESS) del distrito de Independencia (Huaraz).

De dónde salen:
  Conjunto "MINSA - IPRESS" de la Plataforma Nacional de Datos Abiertos
  (información proporcionada por SUSALUD):
    https://www.datosabiertos.gob.pe/dataset/minsa-ipress
    https://www.datosabiertos.gob.pe/sites/default/files/recursos/2017/09/IPRESS.csv

Las columnas se detectan por nombre y el log muestra la cabecera para revisar.
Se filtra por ubigeo 020105 o por Áncash/Huaraz/Independencia (hay otras
Independencias en Lima, Ica y Ayacucho).
"""
from __future__ import annotations

import csv
import io
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fuente_mef import _norm  # noqa: E402

URL = "https://www.datosabiertos.gob.pe/sites/default/files/recursos/2017/09/IPRESS.csv"
UBIGEO = "020105"
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}

PATRONES = {
    "nombre": [r"NOMBRE.*ESTABLECIMIENTO", r"NOMBRE.*IPRESS", r"^NOMBRE$", r"NOMBRE"],
    "codigo": [r"CODIGO.*UNICO", r"COD.*IPRESS", r"RENAES", r"^CODIGO"],
    "institucion": [r"INSTITUCION", r"SUBSECTOR", r"SECTOR"],
    "clasificacion": [r"CLASIFICACION"],
    "tipo": [r"^TIPO$", r"TIPO"],
    "categoria": [r"CATEGORIA"],
    "departamento": [r"DEPARTAMENTO"],
    "provincia": [r"PROVINCIA"],
    "distrito": [r"DISTRITO"],
    "ubigeo": [r"UBIGEO"],
    "direccion": [r"DIRECCION"],
    "estado": [r"^ESTADO$", r"CONDICION", r"ESTADO"],
    "lat": [r"LATITUD", r"^NORTE$", r"NORTE"],
    "lon": [r"LONGITUD", r"^ESTE$", r"ESTE"],
}


def _sin_tildes(s: str) -> str:
    return _norm(s).replace(" ", "_")


def elegir(cabecera: list[str]) -> dict:
    cab = [_sin_tildes(c) for c in cabecera]
    usadas, res = set(), {}
    for dato, pats in PATRONES.items():
        res[dato] = None
        for p in pats:
            for i, c in enumerate(cab):
                if i not in usadas and re.search(p, c):
                    res[dato] = cabecera[i]
                    usadas.add(i)
                    break
            if res[dato]:
                break
    return res


def _coord(v) -> float | None:
    try:
        x = float(str(v).strip().replace(",", "."))
    except ValueError:
        return None
    return x if x != 0 else None


def _texto(b: bytes) -> str:
    for enc in ("utf-8-sig", "latin-1"):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            continue
    return b.decode("utf-8", errors="replace")


def leer(texto: str, log=print) -> list[dict]:
    primera = texto.split("\n", 1)[0]
    sep = max([";", ",", "|", "\t"], key=primera.count)
    filas = csv.reader(io.StringIO(texto), delimiter=sep)
    cabecera = [c.strip() for c in next(filas)]
    col = elegir(cabecera)
    log(f"  cabecera ({len(cabecera)} columnas, '{sep}'): {', '.join(cabecera)}")
    log("  columnas elegidas: " + ", ".join(f"{k}={v}" for k, v in col.items()))
    idx = {k: cabecera.index(v) for k, v in col.items() if v}
    g = lambda fila, k: fila[idx[k]].strip() if k in idx and idx[k] < len(fila) else ""  # noqa: E731

    items, estados = [], Counter()
    for fila in filas:
        ubi = re.sub(r"\D", "", g(fila, "ubigeo")).zfill(6) if g(fila, "ubigeo") else ""
        ok = ubi == UBIGEO or (
            "INDEPENDENCIA" in _norm(g(fila, "distrito")) and "HUARAZ" in _norm(g(fila, "provincia"))
            and "ANCASH" in _norm(g(fila, "departamento")))
        if not ok:
            continue
        estado = _norm(g(fila, "estado"))
        estados[estado or "(vacío)"] += 1
        if estado and any(x in estado for x in ("CANCEL", "CIERRE", "CERRAD", "INACTIV", "BAJA")):
            continue
        lat, lon = _coord(g(fila, "lat")), _coord(g(fila, "lon"))
        if lat is not None and lon is not None and not (-19 < lat < 0 and -82 < lon < -68):
            lat, lon = lon, lat  # columnas invertidas
        if lat is None or lon is None or not (-19 < lat < 0 and -82 < lon < -68):
            lat = lon = None
        cat = _norm(g(fila, "categoria")).replace(" ", "")
        items.append({
            "codigo": g(fila, "codigo"),
            "nombre": re.sub(r"\s+", " ", g(fila, "nombre")).strip(),
            "institucion": g(fila, "institucion").title(),
            "clasificacion": g(fila, "clasificacion").capitalize(),
            "tipo": g(fila, "tipo").capitalize(),
            "categoria": cat if cat and cat not in ("SINCATEGORIA", "-") else "",
            "direccion": re.sub(r"\s+", " ", g(fila, "direccion")).strip().title(),
            "lat": round(lat, 6) if lat else None,
            "lon": round(lon, 6) if lon else None,
        })
    log(f"  estados encontrados en Independencia: {dict(estados)}")
    log(f"  {len(items)} establecimientos tomados; con coordenadas: {sum(1 for i in items if i['lat'])}")
    return items


def sincronizar(log=print) -> dict:
    import requests
    log(f"  leyendo {URL}")
    r = requests.get(URL, headers=UA, timeout=(30, 300))
    r.raise_for_status()
    items = leer(_texto(r.content), log)
    if not items:
        raise RuntimeError("No se encontraron establecimientos de Independencia (Huaraz); revisar el log")
    items.sort(key=lambda x: (x["categoria"] or "Z", x["nombre"]))
    return {"tipo": "real", "fuente": "MINSA – IPRESS (SUSALUD), datos abiertos", "items": items}
