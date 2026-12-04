"""
Presupuesto (PIA, PIM, devengado) de la Municipalidad Distrital de Independencia
(Huaraz, Áncash) desde los datos abiertos del MEF.

De dónde salen:
  Conjunto "Presupuesto y Ejecución de Gasto" (Consulta Amigable) en la
  Plataforma Nacional de Datos Abiertos. Un CSV por año con todas las
  unidades ejecutoras del país:
    https://fs.datosabiertos.mef.gob.pe/datastorefiles/2024-Gasto.csv
    https://fs.datosabiertos.mef.gob.pe/datastorefiles/2026-Gasto-Diario.csv
  Columnas usadas (ver Gastos_Diccionario.csv): ANO_EJE, MES_EJE,
  NIVEL_GOBIERNO_NOMBRE, EJECUTORA_NOMBRE, FUNCION_NOMBRE, DEPARTAMENTO_EJECUTORA_NOMBRE,
  PROVINCIA_EJECUTORA_NOMBRE, DISTRITO_EJECUTORA_NOMBRE, GENERICA_NOMBRE,
  MONTO_PIA, MONTO_PIM, MONTO_DEVENGADO.

Los archivos pesan varios cientos de MB: se leen en streaming y solo se
interpretan las líneas que contienen "INDEPENDENCIA".

Prueba manual:  python scripts/fuente_mef.py 2024
"""
from __future__ import annotations

import csv
import io
import json
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import date
from pathlib import Path

BASE = "https://fs.datosabiertos.mef.gob.pe/datastorefiles/"
DESDE = 2018
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}
GENERICAS_ORDEN = [
    "PERSONAL Y OBLIGACIONES SOCIALES", "PENSIONES Y OTRAS PRESTACIONES SOCIALES", "BIENES Y SERVICIOS",
    "DONACIONES Y TRANSFERENCIAS", "OTROS GASTOS", "ADQUISICION DE ACTIVOS NO FINANCIEROS",
    "ADQUISICION DE ACTIVOS FINANCIEROS", "SERVICIO DE LA DEUDA PUBLICA",
]


def _norm(s) -> str:
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).upper().strip()


def _num(s) -> float:
    s = str(s or "").strip().replace(",", "")
    try:
        return float(s)
    except ValueError:
        return 0.0


def _bonito(generica: str) -> str:
    g = _norm(generica).capitalize()
    return g.replace("Adquisicion", "Adquisición").replace("Publica", "Pública")


def archivos_candidatos(anio: int) -> list[str]:
    if anio >= date.today().year - 1:
        return [f"{anio}-Gasto-Diario.csv", f"{anio}-Gasto-Mensual.csv", f"{anio}-Gasto.csv"]
    return [f"{anio}-Gasto.csv", f"{anio}-Gasto-Mensual.csv", f"{anio}-Gasto-Diario.csv"]


def es_independencia(fila: dict) -> bool:
    return (
        "INDEPENDENCIA" in _norm(fila.get("DISTRITO_EJECUTORA_NOMBRE"))
        and "HUARAZ" in _norm(fila.get("PROVINCIA_EJECUTORA_NOMBRE"))
        and "ANCASH" in _norm(fila.get("DEPARTAMENTO_EJECUTORA_NOMBRE"))
        and "MUNICIPALIDAD" in _norm(fila.get("EJECUTORA_NOMBRE"))
    )


def leer_lineas(lineas, log=print) -> dict:
    """Recibe un iterable de líneas de texto (la primera es la cabecera)."""
    it = iter(lineas)
    cabecera = next(it).lstrip("﻿")
    sep = ";" if cabecera.count(";") > cabecera.count(",") else ","
    columnas = next(csv.reader([cabecera], delimiter=sep))
    columnas = [c.strip().upper() for c in columnas]

    filas_ok = 0
    ejecutoras = defaultdict(int)
    pia_mes, pim_mes = defaultdict(float), defaultdict(float)
    dev_mes = defaultdict(float)
    gen_pim, gen_dev = defaultdict(float), defaultdict(float)
    fun_pim, fun_dev = defaultdict(float), defaultdict(float)
    if "FUNCION_NOMBRE" not in columnas:
        log(f"  OJO: no hay columna FUNCION_NOMBRE; columnas: {', '.join(columnas)}")
    for linea in it:
        if "INDEPENDENCIA" not in linea.upper():
            continue
        valores = next(csv.reader([linea], delimiter=sep))
        fila = dict(zip(columnas, valores))
        if not es_independencia(fila):
            continue
        filas_ok += 1
        ejecutoras[fila.get("EJECUTORA_NOMBRE", "").strip()] += 1
        mes = int(_num(fila.get("MES_EJE")))
        pia, pim, dev = _num(fila.get("MONTO_PIA")), _num(fila.get("MONTO_PIM")), _num(fila.get("MONTO_DEVENGADO"))
        pia_mes[mes] += pia
        pim_mes[mes] += pim
        dev_mes[mes] += dev
        g = _norm(fila.get("GENERICA_NOMBRE"))
        gen_pim[(g, mes)] += pim
        gen_dev[g] += dev
        f = _norm(fila.get("FUNCION_NOMBRE")) or "SIN FUNCION"
        fun_pim[(f, mes)] += pim
        fun_dev[f] += dev

    if not filas_ok:
        return {"filas": 0, "ejecutoras": dict(ejecutoras)}

    # PIA/PIM: según el archivo pueden venir una sola vez o repetidos en cada mes.
    # Si aparecen en varios meses con totales casi iguales, están repetidos: se toma el último mes.
    meses_con_pim = sorted(m for m, v in pim_mes.items() if v)
    repetido = len(meses_con_pim) > 1 and max(pim_mes[m] for m in meses_con_pim) <= 1.5 * min(pim_mes[m] for m in meses_con_pim)
    if repetido:
        ref = meses_con_pim[-1]
        pia, pim = pia_mes[ref], pim_mes[ref]
        gen_pim_tot = {g: v for (g, m), v in gen_pim.items() if m == ref}
        fun_pim_tot = {f: v for (f, m), v in fun_pim.items() if m == ref}
    else:
        pia, pim = sum(pia_mes.values()), sum(pim_mes.values())
        gen_pim_tot = defaultdict(float)
        for (g, _m), v in gen_pim.items():
            gen_pim_tot[g] += v
        fun_pim_tot = defaultdict(float)
        for (f, _m), v in fun_pim.items():
            fun_pim_tot[f] += v

    ultimo_mes = max([m for m, v in dev_mes.items() if v and 1 <= m <= 12] or [0])
    meses = [round(dev_mes.get(m, 0.0), 2) for m in range(1, ultimo_mes + 1)]
    gens = sorted(set(gen_pim_tot) | set(gen_dev), key=lambda g: GENERICAS_ORDEN.index(g) if g in GENERICAS_ORDEN else 99)
    por_generica = [{"nombre": _bonito(g), "pim": round(gen_pim_tot.get(g, 0.0), 2), "devengado": round(gen_dev.get(g, 0.0), 2)}
                    for g in gens if gen_pim_tot.get(g) or gen_dev.get(g)]
    por_funcion = sorted(
        [{"nombre": f.capitalize(), "pim": round(fun_pim_tot.get(f, 0.0), 2), "devengado": round(fun_dev.get(f, 0.0), 2)}
         for f in set(fun_pim_tot) | set(fun_dev) if fun_pim_tot.get(f) or fun_dev.get(f)],
        key=lambda x: -x["pim"])
    return {
        "porFuncion": por_funcion,
        "filas": filas_ok, "ejecutoras": dict(ejecutoras), "pimRepetidoPorMes": repetido,
        "pia": round(pia, 2), "pim": round(pim, 2), "devengado": round(sum(meses), 2),
        "meses": meses, "porGenerica": por_generica,
    }


def leer_anio(anio: int, log=print) -> dict:
    import requests
    ultimo_error = None
    for nombre in archivos_candidatos(anio):
        url = BASE + nombre
        try:
            with requests.get(url, headers=UA, stream=True, timeout=(30, 900)) as r:
                if r.status_code == 404:
                    ultimo_error = f"{nombre}: 404"
                    continue
                r.raise_for_status()
                log(f"  leyendo {url}")
                bruto = io.TextIOWrapper(_Flujo(r.iter_content(1 << 20)), encoding="utf-8", errors="replace", newline="")
                res = leer_lineas(bruto, log)
                res["archivo"] = nombre
                return res
        except Exception as e:  # noqa: BLE001
            ultimo_error = f"{nombre}: {e}"
    raise RuntimeError(ultimo_error or "sin archivo")


class _Flujo(io.RawIOBase):
    """Convierte iter_content de requests en un archivo legible."""
    def __init__(self, trozos):
        self._it, self._resto = iter(trozos), b""

    def readable(self):
        return True

    def readinto(self, b):
        while not self._resto:
            try:
                self._resto = next(self._it)
            except StopIteration:
                return 0
        n = min(len(b), len(self._resto))
        b[:n], self._resto = self._resto[:n], self._resto[n:]
        return n


def sincronizar(data_dir: Path, log=print) -> dict:
    cache = data_dir / "fuentes"
    cache.mkdir(exist_ok=True)
    hoy = date.today()
    anios = {}
    for anio in range(DESDE, hoy.year + 1):
        archivo = cache / f"mef_{anio}.json"
        if archivo.exists() and anio < hoy.year - 1:
            guardado = json.loads(archivo.read_text(encoding="utf-8"))
            if "porFuncion" in guardado:  # cachés antiguas sin función se vuelven a leer una vez
                anios[str(anio)] = guardado
                continue
        try:
            res = leer_anio(anio, log)
        except Exception as e:  # noqa: BLE001
            log(f"  {anio}: no se pudo leer ({e}); se conserva lo anterior")
            if archivo.exists():
                anios[str(anio)] = json.loads(archivo.read_text(encoding="utf-8"))
            continue
        log(f"  {anio}: {res['filas']} filas · PIA {res.get('pia', 0):,.0f} · PIM {res.get('pim', 0):,.0f} · "
            f"devengado {res.get('devengado', 0):,.0f} · PIM repetido por mes: {res.get('pimRepetidoPorMes')}")
        for nombre, n in res["ejecutoras"].items():
            log(f"      ejecutora tomada: {nombre} ({n} filas)")
        salud = next((f for f in res.get("porFuncion", []) if _norm(f["nombre"]) == "SALUD"), None)
        log(f"      función Salud: {salud}  ·  funciones: {len(res.get('porFuncion', []))}")
        if not res["filas"]:
            continue
        datos = {k: res[k] for k in ("pia", "pim", "devengado", "meses", "porGenerica", "porFuncion")}
        archivo.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
        anios[str(anio)] = datos
    if not anios:
        raise RuntimeError("No se encontró presupuesto de Independencia (Huaraz)")
    return {"tipo": "real", "fuente": "MEF – Consulta Amigable (datos abiertos)", "anios": anios}


if __name__ == "__main__":
    anio = int(sys.argv[1]) if len(sys.argv) > 1 else date.today().year - 1
    print(json.dumps(leer_anio(anio), ensure_ascii=False, indent=1))
