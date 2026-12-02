# Independencia en cifras (demo académica)

Página pública que resume, en lenguaje simple, el presupuesto, los proyectos, las obras y las contrataciones de la Municipalidad Distrital de Independencia (Huaraz, Áncash), con datos de portales públicos del Estado. **No es un sitio oficial.**

## Cómo funciona

```
Portales públicos (MEF, OECE, Contraloría)
        │  una vez por semana, automático (GitHub Actions)
        ▼
scripts/sync.py ──► data/*.json ──► git push ──► Vercel publica la página
```

- La página **no tiene botón "actualizar"**: muestra "Datos al …" y "Próxima actualización: …" (lo lee de `data/meta.json`).
- Si una fuente falla, se conserva su último archivo bueno y su fecha de corte.
- Cada dato se marca como **real** o **de ejemplo**.
- Si el usuario elige un año anterior al que tiene la fuente (por ejemplo, 2017 en contrataciones, que empieza en 2018), la página muestra una nota informativa y usa los datos desde el primer año disponible.

## Estructura

| Ruta | Qué es |
|---|---|
| `index.html`, `css/`, `js/app.js` | La página (HTML, CSS y JS sin librerías) |
| `data/*.json` | Datos que lee la página |
| `scripts/sync.py` | Trae los datos públicos (se ejecuta cada semana) |
| `scripts/generar_ejemplo.py` | Crea datos de ejemplo para probar la interfaz |
| `.github/workflows/sync.yml` | Programa la actualización semanal |

## Probar en tu computadora (VS Code)

```bash
python -m http.server 8000
# abrir http://localhost:8000
```
(Con doble clic en `index.html` no carga: el navegador bloquea la lectura de los JSON.)

## Módulos

Inicio · Presupuesto y gasto · Proyectos de inversión · Obras · Contrataciones · Indicadores (KPI-01 a KPI-04; en `data/indicadores.json` el campo `antes` dice su código en el tablero anterior) · Verifícalo tú mismo · Glosario

## Pendiente

- [ ] Implementar cada fuente en `scripts/sync.py` (ver la lista al inicio del archivo).
- [ ] Confirmar el ubigeo y desde qué año tiene datos cada fuente (`data/meta.json` → `desde`).
- [ ] Verificar los enlaces de "Verifícalo tú mismo" para que lleguen directo a Independencia.
