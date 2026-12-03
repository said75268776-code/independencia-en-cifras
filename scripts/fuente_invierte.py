"""
Proyectos de inversión (Invierte.pe / Banco de Inversiones) de la
Municipalidad Distrital de Independencia (Huaraz) desde datos abiertos del MEF.

De dónde salen:
  Conjunto "Información de inversiones públicas, 2001–2026 [MEF]" de la
  Plataforma Nacional de Datos Abiertos:
    https://fs.datosabiertos.mef.gob.pe/datastorefiles/DETALLE_INVERSIONES.csv
  Un archivo con todas las inversiones del país (se lee en streaming).

Las columnas se detectan por nombre (el MEF a veces las cambia). El log
muestra la cabecera, las columnas elegidas y los valores de estado/situación
encontrados, para revisar el mapeo.

Prueba manual:  python scripts/fuente_invierte.py
"""
from __future__ import annotations

import csv
import io
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fuente_mef import _Flujo, _num, _norm  # noqa: E402

URL = "https://fs.datosabiertos.mef.gob.pe/datastorefiles/DETALLE_INVERSIONES.csv"
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}

# Para cada dato: lista de patrones (en orden de preferencia) que debe contener el nombre de columna
PATRONES = {
    "cui": [r"^CODIGO_UNICO$", r"CODIGO_UNICO", r"^CUI$", r"COD.*UNICO"],
    "nombre": [r"^NOMBRE_INVERSION$", r"NOMBRE_INVERSION", r"NOMBRE_PROYECTO", r"^NOMBRE$"],
    "entidad": [r"ENTIDAD", r"NOMBRE_UEI", r"^UEI", r"NOMBRE_OPMI", r"^OPMI", r"NOMBRE_UF", r"^UF"],
    "departamento": [r"^DEPARTAMENTO$", r"DEPARTAMENTO"],
    "provincia": [r"^PROVINCIA$", r"PROVINCIA"],
    "distrito": [r"^DISTRITO$", r"DISTRITO"],
    "nivel": [r"^NIVEL$", r"NIVEL"],
    "estado": [r"^ESTADO$", r"ESTADO_INVERSION", r"^ESTADO"],
    "situacion": [r"^SITUACION$", r"SITUACION"],
    "marco": [r"^MARCO$", r"MARCO"],
    "fase": [r"^FASE$", r"FASE"],
    "funcion": [r"^FUNCION$", r"FUNCION"],
    "tipo": [r"TIPO_INVERSION", r"^TIPO"],
    "costo": [r"COSTO_ACTUALIZADO", r"MONTO_ACTUALIZADO", r"COSTO", r"MONTO_VIABLE", r"MONTO"],
    "devengado": [r"DEVEN.*ACUM", r"DEVENGADO_ACUMULADO", r"DEVENGADO"],
    "expediente": [r"EXPEDIENTE", r"ET_?REGISTRADO", r"TIENE_ET"],
    "fecha": [r"FECHA_REGISTRO", r"FEC.*REG", r"FECHA_VIABILIDAD", r"FEC.*VIAB", r"FECHA"],
}


def elegir_columnas(cabecera: list[str]) -> dict[str, str | None]:
    usadas, elegidas = set(), {}
    for dato, patrones in PATRONES.items():
        elegidas[dato] = None
        for pat in patrones:
            for col in cabecera:
                if col not in usadas and re.search(pat, col):
                    elegidas[dato] = col
                    usadas.add(col)
                    break
            if elegidas[dato]:
                break
    return elegidas


def _anio(texto: str) -> int | None:
    m = re.search(r"(19|20)\d{2}", str(texto or ""))
    return int(m.group(0)) if m else None


def _funcion_bonita(f: str) -> str:
    f = _norm(f).capitalize()
    for a, b in [("Educacion", "Educación"), ("Proteccion", "Protección"), ("Prevision", "Previsión"),
                 ("Planeamiento, gestion", "Planeamiento, gestión"), ("Gestion", "Gestión"),
                 ("Vivienda y desarrollo urbano", "Vivienda y desarrollo urbano"), ("Energia", "Energía"),
                 ("Comunicaciones", "Comunicaciones"), ("Orden publico", "Orden público"), ("Mineria", "Minería")]:
        f = f.replace(a, b)
    return f or "Sin función"


def fase_de(fila: dict, col: dict, costo: float, dev: float) -> str:
    """Traduce los datos del MEF a las 3 fases que entiende la página."""
    txt = " ".join(_norm(fila.get(col[k]) or "") for k in ("fase", "estado", "situacion") if col.get(k))
    if "CERRAD" in txt or "FUNCIONAMIENTO" in txt or "CULMINAD" in txt or "TERMINAD" in txt:
        return "Funcionamiento"
    if "EJECUCION" in txt or (dev > 0 and costo and dev / costo < 0.95):
        return "Ejecución"
    if dev > 0 and costo and dev / costo >= 0.95:
        return "Funcionamiento"
    return "Formulación y evaluación"


def es_independencia(fila: dict, col: dict) -> bool:
    entidad = _norm(fila.get(col["entidad"]) if col.get("entidad") else "")
    if "INDEPENDENCIA" not in entidad:
        return False
    # De las 4 Independencias del país, solo la de Huaraz (Áncash)
    ubic = " ".join(_norm(fila.get(col[k]) or "") for k in ("departamento", "provincia") if col.get(k))
    return "HUARAZ" in entidad or "ANCASH" in entidad or "ANCASH" in ubic or "HUARAZ" in ubic


def leer_lineas(lineas, log=print) -> dict:
    it = iter(lineas)
    cab_txt = next(it).lstrip("﻿")
    sep = max([";", ",", "|", "\t"], key=cab_txt.count)
    cabecera = [c.strip().upper() for c in next(csv.reader([cab_txt], delimiter=sep))]
    col = elegir_columnas(cabecera)
    log(f"  cabecera ({len(cabecera)} columnas, separador '{sep}'): {', '.join(cabecera)}")
    log("  columnas elegidas: " + ", ".join(f"{k}={v}" for k, v in col.items()))
    if not col["entidad"] or not col["cui"]:
        raise RuntimeError("No se encontraron las columnas de entidad o código único; revisar la cabecera en el log")

    items, entidades, valores_estado, descartados = [], Counter(), Counter(), Counter()
    for linea in it:
        if "INDEPENDENCIA" not in linea.upper():
            continue
        fila = dict(zip(cabecera, next(csv.reader([linea], delimiter=sep))))
        ent = _norm(fila.get(col["entidad"]))
        if "INDEPENDENCIA" in ent:
            entidades[(ent, es_independencia(fila, col))] += 1
        if not es_independencia(fila, col):
            continue
        estado_txt = " | ".join(f"{k}={_norm(fila.get(col[k]))}" for k in ("fase", "estado", "situacion") if col.get(k))
        valores_estado[estado_txt] += 1
        if "DESACTIVAD" in estado_txt or "ANULAD" in estado_txt:
            descartados["desactivada/anulada"] += 1
            continue
        costo = _num(fila.get(col["costo"])) if col.get("costo") else 0.0
        dev = _num(fila.get(col["devengado"])) if col.get("devengado") else 0.0
        anio = _anio(fila.get(col["fecha"])) if col.get("fecha") else None
        if not anio:
            descartados["sin fecha"] += 1
            continue
        items.append({
            "cui": str(fila.get(col["cui"], "")).strip(),
            "nombre": re.sub(r"\s+", " ", str(fila.get(col["nombre"], "") if col.get("nombre") else "")).strip()[:300],
            "funcion": _funcion_bonita(fila.get(col["funcion"])) if col.get("funcion") else "Sin función",
            "anio": anio,
            "fase": fase_de(fila, col, costo, dev),
            "costo": round(costo, 2),
            "devengadoAcum": round(dev, 2),
            "avanceFinanciero": round(min(100.0, dev / costo * 100), 1) if costo else 0.0,
            "tipo": _norm(fila.get(col["tipo"])).capitalize() if col.get("tipo") else "",
        })

    log("  Entidades con 'INDEPENDENCIA' (nombre, ¿se tomó?):")
    for (n, ok), c in entidades.most_common(15):
        log(f"    {'SI' if ok else 'no'} {c:5d}  {n}")
    log("  Estados encontrados en las inversiones tomadas:")
    for v, c in valores_estado.most_common(20):
        log(f"    {c:5d}  {v}")
    if descartados:
        log(f"  Descartadas: {dict(descartados)}")
    return {"items": items}


def sincronizar(data_dir: Path, log=print) -> dict:
    import requests
    log(f"  leyendo {URL}")
    with requests.get(URL, headers=UA, stream=True, timeout=(30, 900)) as r:
        r.raise_for_status()
        bruto = io.TextIOWrapper(_Flujo(r.iter_content(1 << 20)), encoding="utf-8", errors="replace", newline="")
        res = leer_lineas(bruto, log)
    items = res["items"]
    if not items:
        raise RuntimeError("No se encontraron inversiones de Independencia (Huaraz); revisar el log")
    # sin duplicados por CUI (se queda el de mayor costo)
    por_cui = {}
    for it in items:
        if it["cui"] not in por_cui or it["costo"] > por_cui[it["cui"]]["costo"]:
            por_cui[it["cui"]] = it
    items = sorted(por_cui.values(), key=lambda x: (x["anio"], x["costo"]), reverse=True)
    log(f"  {len(items)} inversiones de Independencia (Huaraz); fases: {dict(Counter(i['fase'] for i in items))}")
    return {"tipo": "real", "fuente": "MEF – Banco de Inversiones (datos abiertos)", "items": items}


if __name__ == "__main__":
    print(len(sincronizar(Path("data"))["items"]))
