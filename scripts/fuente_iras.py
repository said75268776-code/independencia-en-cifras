"""
Vigilancia epidemiológica de infecciones respiratorias agudas (IRA) en el
distrito de Independencia (Huaraz) – MINSA / CDC Perú.

De dónde sale:
  https://www.datosabiertos.gob.pe/dataset/vigilancia-epidemiologica-de-infecciones-respiratorias-agudas-ira
  Archivo único (todo el país, 2000 en adelante, ~2,3 millones de filas).
  Columnas: departamento, provincia, distrito, ano, semana, sub_reg_nt, ubigeo,
  ira_no_neumonia, neumonias_men5, neumonias_60mas, hospitalizados_men5,
  hospitalizados_60mas, defunciones_men5, defunciones_60mas
  El distrito/ubigeo es el "lugar probable de infección" notificado.

Si el MINSA cambia el nombre del archivo, se busca el recurso CSV en la API
CKAN del conjunto de datos.
"""
from __future__ import annotations

import csv
import io
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fuente_mef import _Flujo, _norm, _num  # noqa: E402

DATASET = "vigilancia-epidemiologica-de-infecciones-respiratorias-agudas-ira"
URL = "https://www.datosabiertos.gob.pe/sites/default/files/datos_abiertos_vigilancia_iras_2000_2025.csv"
UBIGEO = "020105"
DESDE = 2018
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}
CAMPOS = ["ira_no_neumonia", "neumonias_men5", "neumonias_60mas", "hospitalizados_men5",
          "hospitalizados_60mas", "defunciones_men5", "defunciones_60mas"]


def url_actual(log=print) -> str:
    import requests
    try:
        r = requests.get("https://www.datosabiertos.gob.pe/api/3/action/package_show",
                         params={"id": DATASET}, headers=UA, timeout=60)
        r.raise_for_status()
        res = r.json()["result"]
        res = res[0] if isinstance(res, list) else res  # DKAN devuelve una lista
        csvs = [x["url"] for x in res.get("resources", []) if "csv" in (x.get("format", "") + x.get("url", "")).lower()]
        if csvs:
            return sorted(csvs)[-1]
    except Exception as e:  # noqa: BLE001
        log(f"  API de datos abiertos no respondió ({e}); se usa la URL conocida")
    return URL


def leer_lineas(lineas, log=print) -> dict:
    it = iter(lineas)
    cab = next(it).lstrip("﻿")
    sep = max([";", ",", "|"], key=cab.count)
    columnas = [c.strip().lower() for c in next(csv.reader([cab], delimiter=sep))]
    log(f"  cabecera: {', '.join(columnas)}")
    por_anio = defaultdict(lambda: defaultdict(float))
    semanas = defaultdict(lambda: defaultdict(float))
    filas = 0
    for linea in it:
        if "20105" not in linea and "INDEPENDENCIA" not in linea.upper():
            continue
        fila = dict(zip(columnas, next(csv.reader([linea], delimiter=sep))))
        ubi = re.sub(r"\D", "", fila.get("ubigeo", "")).zfill(6)
        ok = ubi == UBIGEO or ("INDEPENDENCIA" in _norm(fila.get("distrito")) and "HUARAZ" in _norm(fila.get("provincia")))
        if not ok:
            continue
        anio, sem = int(_num(fila.get("ano"))), int(_num(fila.get("semana")))
        if anio < DESDE:
            continue
        filas += 1
        for c in CAMPOS:
            por_anio[anio][c] += _num(fila.get(c))
        semanas[anio][sem] += _num(fila.get("ira_no_neumonia"))
    log(f"  {filas} filas de Independencia (Huaraz) desde {DESDE}")
    if not filas:
        return {}
    anios = {}
    for a in sorted(por_anio):
        d = {c: int(round(v)) for c, v in por_anio[a].items()}
        ult = max(semanas[a])
        d["semanas"] = [int(round(semanas[a].get(s, 0))) for s in range(1, ult + 1)]
        anios[str(a)] = d
        log(f"    {a}: IRA {d['ira_no_neumonia']:,} · neumonías <5 {d['neumonias_men5']} · 60+ {d['neumonias_60mas']} · semanas {ult}")
    return anios


def sincronizar(log=print) -> dict:
    import requests
    url = url_actual(log)
    log(f"  leyendo {url}")
    with requests.get(url, headers=UA, stream=True, timeout=(30, 900)) as r:
        r.raise_for_status()
        bruto = io.TextIOWrapper(_Flujo(r.iter_content(1 << 20)), encoding="utf-8", errors="replace", newline="")
        anios = leer_lineas(bruto, log)
    if not anios:
        raise RuntimeError("No se encontraron filas de Independencia (Huaraz) en la vigilancia de IRA")
    ult = max(anios, key=int)
    corte = f"{ult}-12-31" if len(anios[ult]["semanas"]) >= 52 else None
    return {"tipo": "real", "fuente": "MINSA – CDC Perú, vigilancia de IRA (datos abiertos)", "url": url,
            "nota": "Distrito = lugar probable de infección notificado.", "anios": anios, "corte": corte,
            "ultimaSemana": {"anio": int(ult), "semana": len(anios[ult]["semanas"])}}


if __name__ == "__main__":
    import json
    print(json.dumps(sincronizar(), ensure_ascii=False)[:2000])
