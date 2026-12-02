"""
Contrataciones de la Municipalidad Distrital de Independencia (Huaraz) desde
los datos abiertos del OECE en estándar OCDS.

De dónde salen:
  El OECE publica sus datos OCDS (CC BY 4.0). El Open Contracting Partnership
  (OCP) los descarga y los ofrece por año en un archivo .jsonl.gz, con un
  proceso de contratación por línea:
    https://data.open-contracting.org/en/publication/135
  Usamos esos archivos porque traen una línea por proceso: se pueden leer
  "en streaming" y filtrar sin cargar todo el país en memoria.
  Nota: el OCP los actualiza una vez al mes, así que el dato puede tener
  hasta ~1 mes de atraso respecto al SEACE.

Cuidado: existen DOS "Municipalidad Distrital de Independencia" (Huaraz-Áncash
y Lima). Se filtra por nombre Y por Áncash/Huaraz. El log muestra todas las
entidades parecidas encontradas para poder revisar el filtro.

Uso de prueba (sin tocar data/):
  python scripts/fuente_oece.py 2025          -> descarga y muestra un resumen
"""
from __future__ import annotations

import gzip
import json
import re
import sys
import tempfile
import unicodedata
from collections import Counter
from datetime import date
from pathlib import Path

URL_ANIO = "https://data.open-contracting.org/en/publication/135/download?name={anio}.jsonl.gz"
DESDE = 2018
UA = {"User-Agent": "Independencia-en-cifras/1.0 (demo academica UNASAM)"}

OBJETO = {"goods": "Bien", "services": "Servicio", "works": "Obra"}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).upper().strip()


def _texto_partes(rel: dict) -> str:
    """Todo el texto del comprador y su dirección, para decidir si es la de Huaraz."""
    buyer_id = (rel.get("buyer") or {}).get("id")
    trozos = [(rel.get("buyer") or {}).get("name", "")]
    for p in rel.get("parties") or []:
        if p.get("id") == buyer_id or "buyer" in (p.get("roles") or []) or "procuringEntity" in (p.get("roles") or []):
            trozos.append(p.get("name", ""))
            trozos.append(json.dumps(p.get("address") or {}, ensure_ascii=False))
            trozos.append(json.dumps(p.get("details") or {}, ensure_ascii=False))
    return _norm(" ".join(trozos))


def es_independencia_huaraz(rel: dict) -> tuple[bool, str]:
    nombre = _norm((rel.get("buyer") or {}).get("name", ""))
    if "INDEPENDENCIA" not in nombre or "MUNICIPALIDAD" not in nombre:
        return False, nombre
    txt = _texto_partes(rel)
    return ("ANCASH" in txt or "HUARAZ" in txt), nombre


def _release(obj: dict) -> dict | None:
    """Acepta registro (record), paquete o release suelto."""
    if "compiledRelease" in obj:
        return obj["compiledRelease"]
    if "records" in obj and obj["records"]:
        return obj["records"][0].get("compiledRelease")
    if "releases" in obj and obj["releases"]:
        return obj["releases"][-1]
    if "ocid" in obj:
        return obj
    return None


def _limpiar(txt: str) -> str:
    """El SEACE guarda las comillas como «¿»: si no hay «?», se cambian por comillas."""
    txt = re.sub(r"\s+", " ", txt or "").strip()
    if "¿" in txt and "?" not in txt:
        txt = txt.replace("¿", '"')
    return txt


def _monto(*valores) -> float:
    for v in valores:
        try:
            if v and v.get("amount") is not None:
                return float(v["amount"])
        except (AttributeError, TypeError, ValueError):
            pass
    return 0.0


def a_item(rel: dict) -> dict:
    t = rel.get("tender") or {}
    awards = rel.get("awards") or []
    contratos = rel.get("contracts") or []
    firmados = [c for c in contratos if c.get("dateSigned") or c.get("status") in ("active", "terminated")]

    if firmados:
        estado = "Contratado"
        monto = sum(_monto(c.get("value")) for c in firmados) or _monto(t.get("value"))
        fecha = (firmados[0].get("dateSigned") or rel.get("date") or "")[:10]
    elif awards:
        estado = "Adjudicado"
        monto = sum(_monto(a.get("value")) for a in awards) or _monto(t.get("value"))
        fecha = (awards[0].get("date") or rel.get("date") or "")[:10]
    elif t.get("status") in ("unsuccessful", "cancelled"):
        estado = "Desierto" if t.get("status") == "unsuccessful" else "Cancelado"
        monto, fecha = _monto(t.get("value")), (t.get("datePublished") or rel.get("date") or "")[:10]
    else:
        estado = "En convocatoria"
        monto, fecha = _monto(t.get("value")), (t.get("datePublished") or rel.get("date") or "")[:10]

    proveedores = sorted({s.get("name", "") for a in awards for s in (a.get("suppliers") or []) if s.get("name")})
    objeto = OBJETO.get(t.get("mainProcurementCategory"), "Servicio")
    detalle = _norm(t.get("procurementMethodDetails", "") + " " + " ".join(t.get("additionalProcurementCategories") or []))
    if "CONSULTORIA" in detalle and objeto != "Bien":
        objeto = "Consultoría de obra" if "OBRA" in detalle else objeto

    anio = int(fecha[:4]) if fecha[:4].isdigit() else None
    return {
        "id": rel.get("ocid", ""),
        "anio": anio,
        "fecha": fecha,
        "objeto": objeto,
        "descripcion": _limpiar(t.get("description") or t.get("title") or "")[:220],
        "monto": round(monto, 2),
        "proveedor": "; ".join(proveedores) if proveedores else "—",
        "estado": estado,
        "metodo": t.get("procurementMethodDetails", ""),
        "url": f"https://contratacionesabiertas.oece.gob.pe/proceso/{rel.get('ocid', '')}",
    }


def leer_archivo(ruta: Path, log=print) -> tuple[list[dict], Counter]:
    """Lee un .jsonl.gz y devuelve los procesos de Independencia (Huaraz)."""
    items, parecidas = [], Counter()
    with gzip.open(ruta, "rt", encoding="utf-8", errors="replace") as f:
        for linea in f:
            # filtro rápido por texto antes de interpretar el JSON
            if "INDEPENDENCIA" not in linea.upper():
                continue
            try:
                rel = _release(json.loads(linea))
            except json.JSONDecodeError:
                continue
            if not rel:
                continue
            ok, nombre = es_independencia_huaraz(rel)
            if "INDEPENDENCIA" in nombre and "MUNICIPALIDAD" in nombre:
                parecidas[(nombre, ok)] += 1
            if ok:
                items.append(a_item(rel))
    return items, parecidas


def descargar(anio: int, destino: Path, log=print) -> Path:
    import requests
    url = URL_ANIO.format(anio=anio)
    log(f"  descargando {url}")
    with requests.get(url, headers=UA, stream=True, timeout=(30, 600), allow_redirects=True) as r:
        r.raise_for_status()
        total = 0
        with open(destino, "wb") as out:
            for trozo in r.iter_content(1 << 20):
                out.write(trozo)
                total += len(trozo)
    log(f"  {total / 1e6:.0f} MB descargados")
    return destino


def sincronizar(data_dir: Path, log=print) -> dict:
    """Actualiza data/fuentes/oece_AAAA.json por año y arma data/contrataciones.json.
    Los años cerrados (más de 1 año atrás) se descargan una sola vez."""
    cache = data_dir / "fuentes"
    cache.mkdir(exist_ok=True)
    hoy = date.today()
    todos, revisar = [], Counter()
    for anio in range(DESDE, hoy.year + 1):
        archivo = cache / f"oece_{anio}.json"
        if archivo.exists() and anio < hoy.year - 1:
            todos += json.loads(archivo.read_text(encoding="utf-8"))
            continue
        with tempfile.TemporaryDirectory() as tmp:
            try:
                ruta = descargar(anio, Path(tmp) / f"{anio}.jsonl.gz", log)
            except Exception as e:
                log(f"  {anio}: no se pudo descargar ({e}); se conserva lo anterior")
                if archivo.exists():
                    todos += json.loads(archivo.read_text(encoding="utf-8"))
                continue
            items, parecidas = leer_archivo(ruta, log)
        revisar.update(parecidas)
        archivo.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
        log(f"  {anio}: {len(items)} procesos de Independencia (Huaraz)")
        todos += items

    log("  Entidades parecidas encontradas (nombre, ¿se tomó?): ")
    for (nombre, ok), n in revisar.most_common():
        log(f"    {'SI' if ok else 'no'}  {n:5d}  {nombre}")
    if not todos:
        raise RuntimeError("No se encontró ningún proceso de Independencia (Huaraz); revisar el filtro con el log")

    vistos, unicos = set(), []
    hace_6_meses = date(hoy.year, hoy.month, 1).toordinal() - 182
    for it in sorted(todos, key=lambda x: x["fecha"], reverse=True):
        if it["id"] in vistos or not it["anio"] or it["anio"] < DESDE:
            continue
        vistos.add(it["id"])
        it["descripcion"] = _limpiar(it["descripcion"])  # también para años ya guardados
        if it["estado"] == "En convocatoria" and it["fecha"] and date.fromisoformat(it["fecha"]).toordinal() < hace_6_meses:
            it["estado"] = "Sin resultado publicado"
        unicos.append(it)
    corte = max((it["fecha"] for it in unicos), default="")
    return {"tipo": "real", "fuente": "OECE – datos OCDS (vía Open Contracting Partnership)", "corte": corte, "items": unicos}


if __name__ == "__main__":
    anio = int(sys.argv[1]) if len(sys.argv) > 1 else date.today().year - 1
    with tempfile.TemporaryDirectory() as tmp:
        ruta = descargar(anio, Path(tmp) / "x.jsonl.gz")
        items, parecidas = leer_archivo(ruta)
    for (nombre, ok), n in parecidas.most_common():
        print(("SI " if ok else "no ") + f"{n:5d} {nombre}")
    print(f"{len(items)} procesos; ejemplo:")
    print(json.dumps(items[:2], ensure_ascii=False, indent=1))
