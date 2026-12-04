"""
Nutrición infantil en Independencia (Huaraz) – INS, SIEN-HIS.

De dónde sale:
  INS / CENAN publica cada mes en gob.pe el Excel "Indicadores Niños – <mes> <año>
  (Base de Datos HIS-Minsa)", dentro de "Informes de Vigilancia del Sistema de
  Información del Estado Nutricional (SIEN) en establecimientos de salud".
  Hojas usadas (por distrito del establecimiento, con UBIGEO):
    EN 0-59m x DISTRITO, EN 0-35m x DISTRITO, Anemia 6-35m x DISTRITO, Anemia 6-59m x DISTRITO
  y las de región para comparar (Áncash y total MINSA).

Uso (cuando el INS publique un mes nuevo):
  python scripts/fuente_sien.py ruta/al/archivo.xlsx
  -> escribe data/fuentes/sien_<AAAA>.json (se sube a GitHub; el Excel no)
  sync.py junta esos archivos en data/nutricion.json.
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
UBIGEO, VECINO = 20105, 20101  # Independencia y, para comparar, Huaraz


def _n(s):
    return unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper().strip()


def _hoja(wb, *palabras):
    for ws in wb.worksheets:
        t = _n(ws.title)
        if all(_n(p) in t for p in palabras):
            return ws
    raise KeyError(f"No se encontró la hoja con {palabras}; hojas: {[ws.title for ws in wb.worksheets]}")


def _filas(ws):
    """Devuelve (fila_encabezado_valores, filas_de_datos). Las columnas de datos empiezan después de UBIGEO o REGION."""
    filas = [list(r) for r in ws.iter_rows(values_only=True)]
    return filas


def _en(r, base):
    """Estado nutricional: base = índice de 'N° de evaluados' talla/edad."""
    g = lambda k: r[base + k] if base + k < len(r) else None  # noqa: E731
    return {"evaluados": g(0), "dc": g(3), "dcPct": g(4), "evaluadosPT": g(13), "aguda": g(16), "agudaPct": g(17),
            "sobrepeso": g(21), "sobrepesoPct": g(22), "obesidad": g(23), "obesidadPct": g(24)}


def _an(r, base):
    g = lambda k: r[base + k] if base + k < len(r) else None  # noqa: E731
    return {"evaluados": g(0), "anemia": g(1), "anemiaPct": g(2), "leve": g(5), "moderada": g(7), "severa": g(9)}


def _redondear(d):
    return {k: (round(v, 2) if isinstance(v, float) else v) for k, v in d.items()}


def leer(ruta: str, log=print) -> dict:
    import openpyxl
    wb = openpyxl.load_workbook(ruta, read_only=True, data_only=True)
    texto = " ".join(str(c) for r in wb.worksheets[0].iter_rows(values_only=True) for c in r if c)
    m = re.search(r"PERIODO:\s*([A-ZÁÉÍÓÚ ]+?)\s*-\s*(\d{4})", _n(texto) and texto.upper())
    periodo, anio = (m.group(1).strip().capitalize(), int(m.group(2))) if m else ("", None)
    log(f"  periodo: {periodo} {anio}")

    def distrito(ws, fn):
        out = {}
        for r in _filas(ws):
            for i, c in enumerate(r[:6]):
                if c in (UBIGEO, VECINO) or str(c).lstrip("0") in (str(UBIGEO), str(VECINO)):
                    out[int(str(c))] = _redondear(fn(r, i + 1))
                    break
        return out

    def region(ws, fn):
        out = {}
        for r in _filas(ws):
            for i, c in enumerate(r[:3]):
                if _n(c) in ("ANCASH", "MINSA"):
                    out[_n(c).lower()] = _redondear(fn(r, i + 1))
                    break
        return out

    res = {"periodo": periodo, "anio": anio}
    for clave, hoja, fn in [("en5", ("EN 0-59", "DISTRITO"), _en), ("en3", ("EN 0-35", "DISTRITO"), _en),
                            ("an3", ("ANEMIA 6-35", "DISTRITO"), _an), ("an5", ("ANEMIA 6-59", "DISTRITO"), _an)]:
        d = distrito(_hoja(wb, *hoja), fn)
        r = region(_hoja(wb, hoja[0], "REG"), fn) if True else {}
        if UBIGEO not in d:
            raise RuntimeError(f"No está Independencia ({UBIGEO}) en la hoja {hoja}")
        res[clave] = {"independencia": d[UBIGEO], "huaraz": d.get(VECINO), "ancash": r.get("ancash"), "peru": r.get("minsa")}
        log(f"  {clave}: {res[clave]['independencia']}")
    return res


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    datos = leer(sys.argv[1])
    datos["archivo"] = Path(sys.argv[1]).name
    destino = RAIZ / "data" / "fuentes" / f"sien_{datos['anio']}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"guardado {destino}")
