"""
Genera los archivos data/*.json con DATOS DE EJEMPLO (inventados).

Sirven para construir y probar la interfaz mientras la sincronización
real (scripts/sync.py) no esté lista. Cada archivo lleva "tipo": "ejemplo",
y la página lo muestra así. Cuando sync.py traiga datos reales, los
sobrescribe con "tipo": "real".

Uso:  python scripts/generar_ejemplo.py
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

random.seed(2026)
DATA = Path(__file__).resolve().parent.parent / "data"
DATA.mkdir(exist_ok=True)

HOY = date(2026, 11, 30)
FRECUENCIA_DIAS = 7


def guardar(nombre, obj):
    (DATA / nombre).write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------- meta: fechas de actualización ----------
guardar("meta.json", {
    "entidad": "Municipalidad Distrital de Independencia",
    "ubicacion": "Huaraz, Áncash",
    "ubigeo": "020105",
    "ultimaActualizacion": HOY.isoformat(),
    "frecuenciaDias": FRECUENCIA_DIAS,
    "proximaActualizacion": (HOY + timedelta(days=FRECUENCIA_DIAS)).isoformat(),
    "fuentes": {
        "presupuesto": {"nombre": "MEF – Consulta Amigable", "desde": 2012, "tipo": "ejemplo", "corte": HOY.isoformat()},
        "proyectos": {"nombre": "MEF – Invierte.pe (Banco de Inversiones)", "desde": 2017, "tipo": "ejemplo", "corte": HOY.isoformat()},
        "obras": {"nombre": "Contraloría – Infobras", "desde": 2012, "tipo": "ejemplo", "corte": HOY.isoformat()},
        "contrataciones": {"nombre": "OECE – SEACE (datos abiertos)", "desde": 2018, "tipo": "ejemplo", "corte": HOY.isoformat()},
        "indicadores": {"nombre": "Calculados con MEF (Consulta Amigable y Programa de Incentivos)", "desde": 2018, "tipo": "ejemplo", "corte": HOY.isoformat()},
    },
})

# ---------- presupuesto ----------
GENERICAS = [
    "Personal y obligaciones sociales",
    "Pensiones y otras prestaciones",
    "Bienes y servicios",
    "Donaciones y transferencias",
    "Otros gastos",
    "Adquisición de activos no financieros",
]
anios = {}
for anio in range(2012, 2027):
    pia = round(random.uniform(38, 62) * 1e6 * (1 + (anio - 2012) * 0.03))
    pim = round(pia * random.uniform(1.25, 1.7))
    meses_cerrados = 11 if anio == 2026 else 12
    tasa_final = random.uniform(0.58, 0.86) if anio < 2026 else 0.64
    devengado = round(pim * tasa_final)
    # reparto mensual con más gasto a fin de año
    pesos = [0.5, 0.6, 0.8, 0.8, 0.9, 0.9, 1.0, 1.0, 1.1, 1.2, 1.4, 2.4][:meses_cerrados]
    s = sum(pesos)
    meses = [round(devengado * p / s) for p in pesos]
    reparto = [0.28, 0.04, 0.26, 0.02, 0.03, 0.37]
    porGenerica = []
    for g, r in zip(GENERICAS, reparto):
        g_pim = round(pim * r)
        tasa = min(0.99, tasa_final * random.uniform(0.75, 1.3))
        if "activos" in g:
            tasa = tasa_final * 0.8
        porGenerica.append({"nombre": g, "pim": g_pim, "devengado": round(g_pim * tasa)})
    anios[str(anio)] = {"pia": pia, "pim": pim, "devengado": sum(meses), "meses": meses, "porGenerica": porGenerica}

guardar("presupuesto.json", {"tipo": "ejemplo", "anios": anios})

# ---------- proyectos (Invierte.pe) ----------
TIPOS = [
    ("Mejoramiento del servicio de transitabilidad vehicular y peatonal en el {lugar}", "Transporte"),
    ("Creación del servicio de agua potable y saneamiento en el {lugar}", "Saneamiento"),
    ("Mejoramiento del servicio educativo en la I.E. del {lugar}", "Educación"),
    ("Creación del servicio de espacios públicos recreativos en el {lugar}", "Cultura y deporte"),
    ("Mejoramiento del servicio de limpieza pública en el {lugar}", "Ambiente"),
    ("Creación de muro de contención en el {lugar}", "Orden público y seguridad"),
    ("Mejoramiento del canal de riego en el {lugar}", "Agropecuaria"),
    ("Renovación de pistas y veredas en el {lugar}", "Transporte"),
]
LUGARES = ["sector A (ejemplo)", "sector B (ejemplo)", "caserío C (ejemplo)", "barrio D (ejemplo)",
           "centro poblado E (ejemplo)", "sector F (ejemplo)", "barrio G (ejemplo)", "caserío H (ejemplo)"]
FASES = ["Formulación y evaluación", "Ejecución", "Funcionamiento"]
proyectos = []
for i in range(1, 49):
    plantilla, funcion = random.choice(TIPOS)
    anio = random.randint(2017, 2026)
    fase = random.choices(FASES, weights=[3, 4, 2] if anio > 2022 else [1, 3, 5])[0]
    costo = round(random.uniform(0.3, 14) * 1e6, -3)
    if fase == "Formulación y evaluación":
        avance = 0
    elif fase == "Ejecución":
        avance = round(random.uniform(5, 92), 1)
    else:
        avance = round(random.uniform(93, 100), 1)
    proyectos.append({
        "cui": f"EJ-{i:04d}",
        "nombre": plantilla.format(lugar=random.choice(LUGARES)),
        "funcion": funcion,
        "anio": anio,
        "fase": fase,
        "costo": costo,
        "devengadoAcum": round(costo * avance / 100, -2),
        "avanceFinanciero": avance,
    })
guardar("proyectos.json", {"tipo": "ejemplo", "items": proyectos})

# ---------- obras (Infobras) ----------
obras = []
for i, p in enumerate([p for p in proyectos if p["fase"] != "Formulación y evaluación"], 1):
    if p["fase"] == "Funcionamiento":
        estado, fisico = "Finalizada", 100
    else:
        estado = random.choices(["En ejecución", "Paralizada"], weights=[5, 1])[0]
        fisico = round(min(98, p["avanceFinanciero"] * random.uniform(0.8, 1.15)), 1)
    obras.append({
        "codigo": f"OB-EJ-{i:03d}",
        "cui": p["cui"],
        "nombre": p["nombre"],
        "anio": p["anio"],
        "estado": estado,
        "modalidad": random.choice(["Contrata", "Administración directa"]),
        "monto": p["costo"],
        "avanceFisico": fisico,
        "ultimoRegistro": (HOY - timedelta(days=random.randint(5, 200))).isoformat(),
    })
guardar("obras.json", {"tipo": "ejemplo", "items": obras})

# ---------- contrataciones (OECE / SEACE) ----------
OBJETOS = {
    "Bien": ["Adquisición de combustible", "Adquisición de cemento", "Adquisición de agregados",
             "Adquisición de útiles de oficina", "Adquisición de insumos para Vaso de Leche"],
    "Servicio": ["Servicio de alquiler de maquinaria", "Servicio de mantenimiento vehicular",
                 "Servicio de limpieza", "Servicio de seguridad"],
    "Obra": ["Ejecución de obra de pistas y veredas", "Ejecución de obra de saneamiento"],
    "Consultoría de obra": ["Supervisión de obra", "Elaboración de expediente técnico"],
}
PROVEEDORES = [f"Proveedor de ejemplo {c} S.A.C." for c in "ABCDEFGHIJKL"]
contrataciones = []
n = 0
for anio in range(2018, 2027):
    for _ in range(random.randint(18, 34)):
        n += 1
        objeto = random.choices(list(OBJETOS), weights=[5, 4, 1.4, 1.2])[0]
        base = {"Bien": 0.08, "Servicio": 0.12, "Obra": 2.5, "Consultoría de obra": 0.35}[objeto]
        mes = random.randint(1, 11 if anio == 2026 else 12)
        contrataciones.append({
            "id": f"CP-EJ-{n:04d}",
            "anio": anio,
            "fecha": date(anio, mes, random.randint(1, 28)).isoformat(),
            "objeto": objeto,
            "descripcion": random.choice(OBJETOS[objeto]) + " (ejemplo)",
            "monto": round(base * random.uniform(0.3, 2.2) * 1e6, -2),
            "proveedor": random.choice(PROVEEDORES),
            "estado": random.choices(["Contratado", "Adjudicado", "En convocatoria", "Desierto"], weights=[7, 2, 1, 1])[0],
        })
guardar("contrataciones.json", {"tipo": "ejemplo", "items": contrataciones})

# ---------- indicadores (solo los que tienen fuente pública) ----------
# "antes" = código en el tablero anterior; no se muestra en la página, sirve para el informe.
guardar("indicadores.json", {"tipo": "ejemplo", "items": [
    {
        "id": "KPI-01", "antes": "KPI-04", "area": "Gerencia Municipal y OGPP", "icono": "billetera",
        "nombre": "Ejecución del presupuesto",
        "queMide": "Cuánto del presupuesto del año ya se gastó en bienes, servicios u obras recibidos.",
        "num": anios["2026"]["devengado"], "den": anios["2026"]["pim"], "meta": 88, "unidad": "%",
        "etiquetaNum": "Devengado (S/)", "etiquetaDen": "PIM (S/)",
        "fuente": "MEF – Consulta Amigable", "calculo": "devengado ÷ PIM × 100",
    },
    {
        "id": "KPI-02", "antes": "KPI-05", "area": "Gerencia Municipal y OGPP", "icono": "check",
        "nombre": "Metas cumplidas del Programa de Incentivos (MEF)",
        "queMide": "De las metas que el MEF le pide cumplir a la municipalidad para recibir dinero extra, cuántas cumplió.",
        "num": 4, "den": 5, "meta": 100, "unidad": "%",
        "etiquetaNum": "Metas cumplidas", "etiquetaDen": "Metas evaluadas",
        "fuente": "MEF – Resultados del Programa de Incentivos (PI)", "calculo": "cumplidas ÷ evaluadas × 100",
    },
    {
        "id": "KPI-03", "antes": "KPI-23", "area": "Desarrollo Económico y Social", "icono": "corazon",
        "nombre": "Prevención de la anemia infantil",
        "queMide": "Cuántos niños y niñas de hasta 12 meses recibieron a tiempo las visitas a su casa para prevenir la anemia.",
        "num": 312, "den": 400, "meta": 94, "unidad": "%",
        "etiquetaNum": "Niños con visita oportuna", "etiquetaDen": "Niños programados",
        "fuente": "MEF – PI 2026, Compromiso 1 (MINSA)", "calculo": "visitados a tiempo ÷ programados × 100",
    },
    {
        "id": "KPI-04", "antes": "KPI-19 (reemplazado) / KPI-10", "area": "Administración Tributaria", "icono": "casa",
        "nombre": "Recaudación del impuesto predial",
        "queMide": "Qué parte del impuesto predial que se debía cobrar en el año ya se cobró.",
        "num": 1_640_000, "den": 2_150_000, "meta": 82, "unidad": "%",
        "etiquetaNum": "Recaudado (S/)", "etiquetaDen": "Por cobrar en el año (S/)",
        "fuente": "MEF – PI 2026, Compromiso 2 (recaudación predial)", "calculo": "recaudado ÷ por cobrar × 100",
    },
]})
print("Listo: data/*.json de ejemplo")
