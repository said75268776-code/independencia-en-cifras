"""
Sincronización automática de datos públicos -> data/*.json

La ejecuta GitHub Actions una vez por semana (.github/workflows/sync.yml).
Si una fuente falla, se CONSERVA el archivo anterior (no se borra nada) y la
página sigue mostrando la última fecha de corte buena de esa fuente.

Estado de cada fuente (ir completando y probando una por una):
  [x] contrataciones  OECE / SEACE – OCDS por año (scripts/fuente_oece.py)
  [x] presupuesto     MEF – Consulta Amigable, CSV de datos abiertos (scripts/fuente_mef.py)
  [x] proyectos       MEF – Banco de Inversiones, CSV de datos abiertos (scripts/fuente_invierte.py)
  [x] obras           MEF – Banco de Inversiones: avance físico y plazos (Infobras solo como enlace)
  [~] indicadores     KPI-01 real (presupuesto); KPI-02/03/04 pendientes (Programa de Incentivos)

Uso local:  python scripts/sync.py            (todas las fuentes)
            python scripts/sync.py presupuesto (solo una)
Requiere:   pip install requests beautifulsoup4
"""
from __future__ import annotations

import json
import sys
import traceback
from datetime import date, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
FRECUENCIA_DIAS = 7  # cambiar a 14 o 21 si se quiere cada 2 o 3 semanas (y ajustar el cron)

ENTIDAD = {
    "nombre": "Municipalidad Distrital de Independencia",
    "ubigeo": "020105",          # Áncash (02) · Huaraz (01) · Independencia (05) — verificar
    "departamento": "ANCASH",
    "provincia": "HUARAZ",
    "distrito": "INDEPENDENCIA",
}
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM; contacto en el repositorio)"}


def leer(nombre):
    p = DATA / f"{nombre}.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def guardar(nombre, obj):
    (DATA / f"{nombre}.json").write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------------------------------------------------------------- helpers
def ckan_buscar(texto: str, filas: int = 10):
    """Busca datasets en la Plataforma Nacional de Datos Abiertos (API CKAN)."""
    import requests
    r = requests.get(
        "https://www.datosabiertos.gob.pe/api/3/action/package_search",
        params={"q": texto, "rows": filas}, headers=UA, timeout=60,
    )
    r.raise_for_status()
    return r.json()["result"]["results"]


# ---------------------------------------------------------------- fuentes
def sync_contrataciones():
    """OECE (SEACE) en estándar OCDS, desde 2018. Ver scripts/fuente_oece.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_oece
    datos = fuente_oece.sincronizar(DATA)
    guardar("contrataciones", datos)
    return datos.get("corte")  # fecha del proceso más reciente = fecha real de corte


def sync_presupuesto():
    """MEF – Consulta Amigable (datos abiertos), desde 2018. Ver scripts/fuente_mef.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_mef
    guardar("presupuesto", fuente_mef.sincronizar(DATA))
    return {"desde": fuente_mef.DESDE}


def sync_proyectos():
    """MEF – Banco de Inversiones (Invierte.pe), datos abiertos. Ver scripts/fuente_invierte.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_invierte
    datos = fuente_invierte.sincronizar(DATA)
    obras = datos.pop("obras")
    guardar("proyectos", datos)
    if obras["items"]:
        guardar("obras", obras)
        RESULTADOS_EXTRA["obras"] = {"tipo": "real", "nombre": "MEF – Banco de Inversiones (avance físico)",
                                     "desde": min(o["anio"] for o in obras["items"])}
    return {"desde": min(i["anio"] for i in datos["items"])}


def sync_obras():
    """Las obras salen del mismo archivo del Banco de Inversiones (ver sync_proyectos).
    Infobras no tiene datos abiertos descargables: queda como enlace en "Verifícalo"."""
    if "obras" in RESULTADOS_EXTRA:
        return RESULTADOS_EXTRA["obras"]
    raise NotImplementedError("Las obras se generan junto con proyectos")


def sync_indicadores():
    """KPI-01 se recalcula con el presupuesto real. KPI-02/03/04 siguen de ejemplo
    hasta conectar los resultados del Programa de Incentivos."""
    pres = leer("presupuesto")
    ind = leer("indicadores")
    if not pres or pres.get("tipo") != "real" or not ind:
        raise NotImplementedError("KPI-01 espera presupuesto real")
    ultimo = max(pres["anios"], key=int)
    for k in ind["items"]:
        if k["id"] == "KPI-01":
            k["num"] = pres["anios"][ultimo]["devengado"]
            k["den"] = pres["anios"][ultimo]["pim"]
            k["tipo"] = "real"
            k["periodo"] = ultimo
    ind["tipo"] = "mixto" if any(k.get("tipo") != "real" for k in ind["items"]) else "real"
    guardar("indicadores", ind)
    return {"tipo": ind["tipo"]}


RESULTADOS_EXTRA: dict = {}

FUENTES = {
    "contrataciones": sync_contrataciones,
    "presupuesto": sync_presupuesto,
    "proyectos": sync_proyectos,
    "obras": sync_obras,
    "indicadores": sync_indicadores,  # al final: usa presupuesto
}


def main(solo: list[str]):
    hoy = date.today()
    meta = leer("meta")
    resumen = {}
    for nombre, fn in FUENTES.items():
        if solo and nombre not in solo:
            continue
        try:
            res = fn()
            f = meta["fuentes"][nombre]
            f["tipo"] = "real"
            f["corte"] = hoy.isoformat()
            if isinstance(res, str) and res:      # fecha de corte real
                f["corte"] = res
            elif isinstance(res, dict):           # otros datos (desde, tipo, corte)
                f.update(res)
            resumen[nombre] = "ok"
        except NotImplementedError as e:
            resumen[nombre] = f"pendiente: {e}"
        except Exception:
            resumen[nombre] = "ERROR (se conserva el archivo anterior)"
            traceback.print_exc()

    meta["ultimaActualizacion"] = hoy.isoformat()
    meta["frecuenciaDias"] = FRECUENCIA_DIAS
    meta["proximaActualizacion"] = (hoy + timedelta(days=FRECUENCIA_DIAS)).isoformat()
    guardar("meta", meta)
    for k, v in resumen.items():
        print(f"{k:15} {v}")


if __name__ == "__main__":
    main(sys.argv[1:])
