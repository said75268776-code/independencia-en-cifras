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


def _fecha(texto: str) -> str:
    """Devuelve AAAA-MM-DD a partir de 2026-03-15, 15/03/2026 o 20260315 (y con hora)."""
    t = str(texto or "").strip()
    m = re.search(r"((?:19|20)\d{2})[-/](\d{1,2})[-/](\d{1,2})", t)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    m = re.search(r"(\d{1,2})[-/](\d{1,2})[-/]((?:19|20)\d{2})", t)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    m = re.fullmatch(r"((?:19|20)\d{2})(\d{2})(\d{2})", t)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return ""


def _si(v) -> bool:
    return _norm(v) in ("SI", "S", "1", "TRUE", "X", "Y", "YES")


EXTRAS = ["DEV_ANIO_ACTUAL", "AVANCE_FISICO", "INFORME_CIERRE", "TIENE_F9", "EXPEDIENTE_TECNICO", "TIENE_F8",
          "TIENE_AVAN_FISICO", "FEC_INI_EJEC_FISICA", "FEC_FIN_EJEC_FISICA", "FEC_INI_EJECUCION", "FEC_FIN_EJECUCION",
          "NUM_HABITANTES_BENEF", "PIM_ANIO_ACTUAL", "DES_MODALIDAD", "PRIMER_DEVENGADO"]


def _funcion_bonita(f: str) -> str:
    f = _norm(f).capitalize()
    for a, b in [("Educacion", "Educación"), ("Proteccion", "Protección"), ("Prevision", "Previsión"),
                 ("Planeamiento, gestion", "Planeamiento, gestión"), ("Gestion", "Gestión"),
                 ("Vivienda y desarrollo urbano", "Vivienda y desarrollo urbano"), ("Energia", "Energía"),
                 ("Comunicaciones", "Comunicaciones"), ("Orden publico", "Orden público"), ("Mineria", "Minería")]:
        f = f.replace(a, b)
    return f or "Sin función"


def fase_de(fila: dict, col: dict, costo: float, dev: float) -> str:
    """Traduce los datos del MEF a las 3 fases que entiende la página.
    Terminada: tiene informe de cierre (Formato 9), avance físico 100 % o gastó ≥ 95 % del costo.
    En ejecución: ya tiene gasto, expediente técnico o Formato 8.
    En formulación: viable/aprobada pero sin gasto ni expediente."""
    txt = " ".join(_norm(fila.get(col[k]) or "") for k in ("fase", "estado", "situacion") if col.get(k))
    fisico = _num(fila.get("AVANCE_FISICO"))
    if ("CERRAD" in txt or _si(fila.get("INFORME_CIERRE")) or _si(fila.get("TIENE_F9")) or fisico >= 100
            or (costo and dev / costo >= 0.95)):
        return "Funcionamiento"
    if dev > 0 or _si(fila.get("EXPEDIENTE_TECNICO")) or _si(fila.get("TIENE_F8")) or "EJECUCION" in txt:
        return "Ejecución"
    return "Formulación y evaluación"


def obra_de(p: dict, fila: dict, hoy: str) -> dict | None:
    """Una inversión cuenta como obra si ya tiene ejecución física (avance o fechas de obra)."""
    fisico = _num(fila.get("AVANCE_FISICO"))
    ini = _fecha(fila.get("FEC_INI_EJEC_FISICA")) or _fecha(fila.get("FEC_INI_EJECUCION"))
    fin = _fecha(fila.get("FEC_FIN_EJEC_FISICA")) or _fecha(fila.get("FEC_FIN_EJECUCION"))
    # Las fechas de ejecución suelen ser PROGRAMADAS (hay inicios en 2027-2029), así que no bastan.
    # Cuenta como obra solo si reporta avance físico, o si ya terminó y empezó en el pasado.
    reporta_avance = fisico > 0 or _si(fila.get("TIENE_AVAN_FISICO"))
    termino = p["fase"] == "Funcionamiento" and ini and ini <= hoy
    if p["fase"] == "Formulación y evaluación" or not (reporta_avance or termino):
        return None
    if ini and ini > hoy:
        return None
    if p["fase"] == "Funcionamiento" or fisico >= 100:
        estado = "Culminada"
    elif fin and fin < hoy:
        estado = "Plazo vencido"
    else:
        estado = "En ejecución"
    return {
        "codigo": p["cui"], "cui": p["cui"], "nombre": p["nombre"],
        "anio": int(ini[:4]) if ini else p["anio"],
        "estado": estado,
        "modalidad": (re.sub(r"\s+", " ", str(fila.get("DES_MODALIDAD") or "")).strip().capitalize()
                      .replace("Administracion", "Administración").replace("ejecucion", "ejecución")) or "—",
        "monto": p["costo"], "avanceFisico": round(min(100.0, fisico), 1),
        "inicio": ini, "fin": fin,
    }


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

    from datetime import date
    hoy = date.today().isoformat()
    faltan = [c for c in EXTRAS if c not in cabecera]
    if faltan:
        log(f"  aviso: no están las columnas {faltan}")
    items, obras, entidades, valores_estado, descartados = [], [], Counter(), Counter(), Counter()
    banderas = Counter()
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
        dev = (_num(fila.get(col["devengado"])) if col.get("devengado") else 0.0) + _num(fila.get("DEV_ANIO_ACTUAL"))
        for c in ("EXPEDIENTE_TECNICO", "INFORME_CIERRE", "TIENE_F9", "TIENE_AVAN_FISICO"):
            banderas[f"{c}={_norm(fila.get(c))}"] += 1
        anio = _anio(fila.get(col["fecha"])) if col.get("fecha") else None
        if not anio:
            descartados["sin fecha"] += 1
            continue
        p = {
            "cui": str(fila.get(col["cui"], "")).strip(),
            "nombre": re.sub(r"\s+", " ", str(fila.get(col["nombre"], "") if col.get("nombre") else "")).strip()[:300],
            "funcion": _funcion_bonita(fila.get(col["funcion"])) if col.get("funcion") else "Sin función",
            "anio": anio,
            "fase": fase_de(fila, col, costo, dev),
            "costo": round(costo, 2),
            "devengadoAcum": round(dev, 2),
            "avanceFinanciero": round(min(100.0, dev / costo * 100), 1) if costo else 0.0,
            "tipo": _norm(fila.get(col["tipo"])).capitalize() if col.get("tipo") else "",
            "devengadoAnio": round(_num(fila.get("DEV_ANIO_ACTUAL")), 2),
            "beneficiarios": int(_num(fila.get("NUM_HABITANTES_BENEF"))),
        }
        items.append(p)
        o = obra_de(p, fila, hoy)
        if o:
            obras.append(o)

    log("  Entidades con 'INDEPENDENCIA' (nombre, ¿se tomó?):")
    for (n, ok), c in entidades.most_common(15):
        log(f"    {'SI' if ok else 'no'} {c:5d}  {n}")
    log("  Estados encontrados en las inversiones tomadas:")
    for v, c in valores_estado.most_common(20):
        log(f"    {c:5d}  {v}")
    log("  Valores de banderas: " + ", ".join(f"{k} ({v})" for k, v in sorted(banderas.items())))
    if descartados:
        log(f"  Descartadas: {dict(descartados)}")
    return {"items": items, "obras": obras}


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
    obras = {o["cui"]: o for o in res["obras"] if o["cui"] in por_cui}
    obras = sorted(obras.values(), key=lambda x: (x["anio"], x["monto"]), reverse=True)
    log(f"  {len(items)} inversiones de Independencia (Huaraz); fases: {dict(Counter(i['fase'] for i in items))}")
    log(f"  {len(obras)} con ejecución física (obras); estados: {dict(Counter(o['estado'] for o in obras))}")
    return {"tipo": "real", "fuente": "MEF – Banco de Inversiones (datos abiertos)", "items": items,
            "obras": {"tipo": "real", "fuente": "MEF – Banco de Inversiones (avance físico)", "items": obras}}


if __name__ == "__main__":
    print(len(sincronizar(Path("data"))["items"]))
