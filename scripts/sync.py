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
  [x] establecimientos MINSA – IPRESS de SUSALUD (scripts/fuente_ipress.py)
  [~] vigilancia      MINSA – CDC, vigilancia de IRA por distrito (scripts/fuente_iras.py)
  [~] gasto en salud  sale de presupuesto (porFuncion → función Salud)
  [x] indicadores     KPI-01 presupuesto; KPI-02/03/04 Programa de Incentivos (data/fuentes/pi_AAAA.json, anual)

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


def aplicar_pi(ind: dict) -> None:
    """KPI-02/03/04 desde los resultados del Programa de Incentivos (data/fuentes/pi_AAAA.json).
    El MEF los publica una vez al año (en PDF): el archivo guarda los valores de Independencia
    copiados del anexo oficial, con su enlace. Próxima publicación (PI 2026): marzo-abril 2027."""
    archivos = sorted((DATA / "fuentes").glob("pi_*.json"))
    if not archivos:
        return
    pi = json.loads(archivos[-1].read_text(encoding="utf-8"))
    anio = archivos[-1].stem.split("_")[1]
    aplica = [x for x in pi["indicadores"] if x["resultado"] != "NO APLICA"]
    cumple = [x for x in aplica if x["resultado"] == "CUMPLE"]
    d11, d21 = pi["detalle_1_1"], pi["detalle_2_1"]
    base = {"tipo": "real", "periodo": f"PI {anio}", "estadoFuente": pi["estado"]}
    for k in ind["items"]:
        if k["id"] == "KPI-02":
            k.update(base, num=len(cumple), den=len(aplica), meta=100,
                     nombre=f"Metas cumplidas del Programa de Incentivos {anio}",
                     queMide="De los indicadores del Programa de Incentivos del MEF que le tocaban a la municipalidad, cuántos cumplió. Cumplirlos le da dinero extra.",
                     etiquetaNum="Indicadores cumplidos", etiquetaDen="Indicadores que le aplican",
                     fuente="MEF – Resultados del Programa de Incentivos", calculo="cumplidos ÷ aplicables × 100",
                     enlace=pi["fuentes"]["resumen"],
                     detalle=[{"codigo": x["codigo"], "nombre": x["nombre"], "resultado": x["resultado"]} for x in aplica])
        elif k["id"] == "KPI-03":
            k.update(base, num=d11["numerador"], den=d11["denominador"], meta=d11["metaMaxima"],
                     nombre="Niños de 6 a 12 meses sin anemia",
                     queMide="De los niños y niñas de 6 a 12 meses evaluados en el distrito, cuántos no tienen anemia. Es el indicador 1.1 del Programa de Incentivos (MINSA).",
                     etiquetaNum="Niños sin anemia", etiquetaDen="Niños evaluados",
                     fuente="MEF – PI, indicador 1.1 (MINSA)", calculo="niños sin anemia ÷ niños evaluados × 100",
                     enlace=pi["fuentes"]["indicador_1_1"], resultadoOficial=d11["resultado"])
        elif k["id"] == "KPI-04":
            k.update(base, num=d21["recaudacion"], den=d21["emision"] or 0, meta=d21["metaMaxima"],
                     nombre="Efectividad de recaudación del impuesto predial",
                     queMide="Qué parte del impuesto predial que se debía cobrar en el año se cobró. Es el indicador 2.1 del Programa de Incentivos.",
                     etiquetaNum="Recaudado (S/)", etiquetaDen="Por cobrar en el año (S/)",
                     fuente="MEF – PI, indicador 2.1", calculo="recaudado ÷ emisión del año × 100",
                     enlace=pi["fuentes"]["indicador_2_1"], resultadoOficial=d21["resultado"],
                     sinDato=d21["valor"] is None, nota=d21.get("observacion", ""))


def sync_indicadores():
    """KPI-01 con el presupuesto real; KPI-02/03/04 con el Programa de Incentivos."""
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
    aplicar_pi(ind)
    ind["tipo"] = "mixto" if any(k.get("tipo") != "real" for k in ind["items"]) else "real"
    guardar("indicadores", ind)
    return {"tipo": ind["tipo"]}


def sync_establecimientos():
    """MINSA – IPRESS (datos de SUSALUD): establecimientos de salud del distrito. Ver scripts/fuente_ipress.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_ipress
    guardar("establecimientos", fuente_ipress.sincronizar())
    return {"nombre": "MINSA – IPRESS (SUSALUD)", "desde": date.today().year}


def sync_vigilancia():
    """MINSA – CDC: infecciones respiratorias agudas notificadas en el distrito. Ver scripts/fuente_iras.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_iras
    datos = fuente_iras.sincronizar()
    guardar("vigilancia", datos)
    res = {"nombre": "MINSA – CDC, vigilancia de IRA", "desde": min(int(a) for a in datos["anios"])}
    if datos.get("corte"):
        res["corte"] = datos["corte"]
    return res


MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"]


def sync_nutricion():
    """INS – SIEN-HIS. Junta data/fuentes/sien_<AAAA>.json (creados con scripts/fuente_sien.py) en data/nutricion.json."""
    import calendar
    archivos = sorted((DATA / "fuentes").glob("sien_*.json"))
    if not archivos:
        return "No hay archivos sien_*.json; correr scripts/fuente_sien.py con el Excel del INS"
    anios = {}
    for a in archivos:
        d = json.loads(a.read_text(encoding="utf-8"))
        anios[str(d["anio"])] = d
    ult = anios[max(anios, key=int)]
    fin = ult["periodo"].upper().split(" A ")[-1].strip()
    mes = MESES.index(fin) + 1 if fin in MESES else 12
    corte = f"{ult['anio']}-{mes:02d}-{calendar.monthrange(ult['anio'], mes)[1]:02d}"
    guardar("nutricion", {"tipo": "real", "fuente": "INS – SIEN-HIS (Indicadores Niños, Base de Datos HIS-Minsa)",
                          "nota": "Niños atendidos en los establecimientos del MINSA ubicados en el distrito.", "anios": anios, "corte": corte})
    print(f"  nutrición: {len(anios)} año(s); último periodo {ult['periodo']} {ult['anio']} -> corte {corte}")
    return {"nombre": "INS – SIEN-HIS", "desde": min(int(a) for a in anios), "corte": corte}


def sync_defunciones():
    """MINSA – SINADEF: defunciones de personas con domicilio en el distrito. Ver scripts/fuente_sinadef.py."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fuente_sinadef
    datos = fuente_sinadef.sincronizar()
    guardar("defunciones", datos)
    return {"nombre": "MINSA – SINADEF", "desde": min(int(a) for a in datos["anios"])}


RESULTADOS_EXTRA: dict = {}

FUENTES = {
    "contrataciones": sync_contrataciones,
    "presupuesto": sync_presupuesto,
    "proyectos": sync_proyectos,
    "obras": sync_obras,
    "establecimientos": sync_establecimientos,
    "vigilancia": sync_vigilancia,
    "nutricion": sync_nutricion,
    "defunciones": sync_defunciones,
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
            f = meta["fuentes"].setdefault(nombre, {"nombre": nombre, "desde": hoy.year})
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
