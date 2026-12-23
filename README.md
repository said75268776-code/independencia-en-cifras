# Independencia en cifras

Portal ciudadano que muestra, en un solo lugar y en lenguaje simple, la **gestión** y la **salud** del distrito de Independencia (Huaraz, Áncash; ubigeo 020105), con datos abiertos del Estado peruano.

- Sitio publicado: https://independencia-en-cifras.vercel.app/
- Desarrollado en la Dirección de Innovación y Transferencia Tecnológica (DITT) de la UNASAM.
- **No es un sitio oficial de la municipalidad**: solo reúne y explica datos públicos, con su fuente y su fecha.

## Cómo funciona

```
Datos abiertos del Estado (MEF, OECE, MINSA, INS)
        │  cada lunes, automático (GitHub Actions)
        ▼
scripts/sync.py ──► data/*.json ──► git push ──► Vercel publica la página
```

- No hay servidor ni base de datos: la página es HTML, CSS y JavaScript que lee los archivos de `data/`.
- No hay botón "actualizar": cada página muestra "Datos al …" y la próxima actualización (sale de `data/meta.json`).
- Si una fuente falla, se conserva su último dato bueno y su fecha de corte; las demás se actualizan igual.
- **No se necesita ninguna contraseña ni clave**: todas las fuentes son públicas.

## Secciones

**Gestión municipal:** Resumen · Presupuesto y gasto · Proyectos de inversión · Obras · Contrataciones · Indicadores (KPI-01 a KPI-04) · Verifícalo tú mismo · Glosario.

**Independencia Salud:** Resumen · Anemia infantil · Establecimientos de salud (mapa) · Gasto municipal en salud · Infecciones respiratorias · Nutrición infantil · Defunciones · Temas de salud · Cómo leer los datos · Fuentes · Glosario.

## Fuentes

| Dato | Fuente | Cómo llega | Script |
|---|---|---|---|
| Presupuesto y gasto (desde 2018) | MEF – Consulta Amigable (datos abiertos) | Automática | `scripts/fuente_mef.py` |
| Proyectos y obras | MEF – Banco de Inversiones (Invierte.pe) | Automática | `scripts/fuente_invierte.py` |
| Contrataciones | OECE – SEACE, estándar OCDS (vía Open Contracting Partnership) | Automática | `scripts/fuente_oece.py` |
| Establecimientos de salud | MINSA – IPRESS (SUSALUD) | Automática | `scripts/fuente_ipress.py` |
| Infecciones respiratorias (IRA) | MINSA – CDC | Automática | `scripts/fuente_iras.py` |
| Gasto municipal en salud | MEF – función Salud del presupuesto | Automática | (sale de presupuesto) |
| Indicadores KPI-02 a KPI-04 | MEF – Programa de Incentivos | Manual, una vez al año | `data/fuentes/pi_AAAA.json` |
| Nutrición infantil | INS – SIEN-HIS, Excel "Indicadores Niños" | **Manual, cada mes** | `scripts/fuente_sien.py` |
| Defunciones | MINSA – SINADEF | **Manual, cuando se actualice** | `scripts/fuente_sinadef.py` |

Hay otros distritos llamados Independencia (Lima, Ica, Ayacucho): los scripts filtran por ubigeo o por Áncash/Huaraz para no mezclarlos.

## Mantenimiento

**Cada semana:** nada. La actualización corre sola los lunes. Para revisarla: pestaña **Actions** del repositorio → "Actualizar datos (semanal)" debe salir en verde. Para forzarla: **Run workflow**.

**Cada mes – nutrición (INS):** el INS cambia el enlace cada mes, por eso se carga a mano.
1. Descargar de gob.pe el Excel "Indicadores Niños – <mes> <año> (Base de Datos HIS-Minsa)".
2. Guardarlo en la carpeta `insumos/` (no se sube a GitHub).
3. Ejecutar `python scripts/fuente_sien.py insumos/archivo.xlsx` y luego `python scripts/sync.py`.
4. Subir los cambios (`git add data/ && git commit -m "Nutrición <mes>" && git push`).

**Defunciones (SINADEF):** el MINSA bloquea la descarga desde servidores fuera del Perú.
1. Descargar el archivo del SINADEF desde la Plataforma Nacional de Datos Abiertos en una computadora local.
2. Guardarlo en `insumos/` y ejecutar `python scripts/fuente_sinadef.py insumos/archivo.csv`, luego `python scripts/sync.py`.
3. Subir los cambios como en el paso anterior.

**Si algo falla:** abrir la ejecución en Actions; el registro indica qué fuente falló y por qué. La página sigue mostrando el último dato bueno.

## Traspaso a otra cuenta

**1. GitHub (lo hace el dueño actual del repositorio)**
1. Si el destino es una organización, el dueño actual debe ser miembro de ella con permiso para crear repositorios.
2. En el repositorio: **Settings** → al final de la página, **Danger zone** → **Transfer ownership**.
3. Escribir el nombre de la cuenta u organización de destino y confirmar. Si el destino es una cuenta personal, esa cuenta acepta la transferencia desde el correo que le llega.
4. En la pestaña **Actions** del repositorio ya transferido, abrir "Actualizar datos (semanal)" y pulsar **Run workflow** para probar. Si Actions aparece desactivado, activarlo ahí mismo.

El código, los datos, el historial y la actualización semanal se transfieren juntos. No hay contraseñas ni claves que entregar.

**2. Vercel (lo hace la nueva cuenta)**
1. Entrar a https://vercel.com con la cuenta de GitHub que recibió el repositorio.
2. **Add New…** → **Project** → elegir `independencia-en-cifras` → **Deploy**. No hay que configurar nada: es una página estática.
3. Vercel da una dirección propia en un minuto. Un dominio propio se agrega en **Settings → Domains** del proyecto.
4. Desde ese momento, cada actualización de los lunes se publica sola.
5. El dueño anterior elimina su proyecto en Vercel para que no queden dos versiones publicadas.

## Probar en tu computadora

```bash
pip install requests beautifulsoup4
python -m http.server 8000
# abrir http://localhost:8000
```
(Con doble clic en `index.html` no carga: el navegador bloquea la lectura de los JSON.)

Para traer datos nuevos en local: `python scripts/sync.py` (todas las fuentes) o `python scripts/sync.py presupuesto` (solo una).


## Estructura

| Ruta | Qué es |
|---|---|
| `index.html`, `css/`, `js/app.js` | La página (sin librerías, salvo Leaflet para el mapa) |
| `data/*.json` | Datos que lee la página |
| `data/fuentes/` | Datos intermedios por año y cargas manuales |
| `scripts/` | Scripts que traen y procesan cada fuente |
| `.github/workflows/sync.yml` | Programa la actualización semanal |
| `insumos/` | Archivos descargados a mano (ignorado por git) |

## Pendiente

- [x] Cifras de salud recontadas con los archivos oficiales el 23 de diciembre de 2026: infecciones respiratorias (2018–2025), nutrición y anemia (septiembre de 2026) y defunciones (2018–2024). Todas coinciden.
- [ ] Confirmar con la municipalidad las metas de los KPI-01 y KPI-02.
- [ ] Dominio propio institucional y registro del software en Indecopi.
- [ ] Nuevos temas cuando el Estado publique datos por distrito (vacunación, nacimientos, atenciones).

## Módulos propuestos para próximos practicantes

Ideas para ampliar el portal más allá de gestión y salud. Cada una depende de que exista una fuente oficial abierta con datos por distrito.

| Módulo | Qué mostraría | Fuente a evaluar |
|---|---|---|
| Educación | Colegios, matrícula y docentes del distrito | MINEDU – ESCALE |
| Seguridad ciudadana | Denuncias y patrullaje | PNP / INEI, si se publican por distrito |
| Ingresos municipales | Lo que recauda la municipalidad, por tipo de ingreso | MEF – Consulta Amigable (ingresos) |
| Programas sociales | Beneficiarios de programas del Estado en el distrito | MIDIS |
| Agua y saneamiento | Cobertura de servicios y proyectos del sector | INEI, SUNASS, MVCS |
| Ambiente y residuos | Recojo de basura y reciclaje | MINAM |
| Participación vecinal | Presupuesto participativo y pedidos de información | MEF, municipalidad |
| Alertas y reportes | Avisos por correo y descarga de reportes en PDF | Datos ya publicados en `data/` |
| Otros distritos | El mismo portal para otro distrito de Áncash | Las mismas fuentes, cambiando el ubigeo |

**Cómo agregar un módulo nuevo**

1. Encontrar la fuente oficial y confirmar que tiene datos por distrito (ubigeo 020105).
2. Crear `scripts/fuente_<tema>.py` siguiendo el modelo de los existentes (descargar, filtrar por ubigeo, escribir `data/<tema>.json` con su fecha de corte).
3. Agregarlo a `scripts/sync.py` si la descarga puede ser automática; si no, documentar la carga manual en "Mantenimiento".
4. Crear su página en `js/app.js`, con la fuente, la fecha y el enlace "Verifícalo en la fuente".
5. Recontar las cifras contra la fuente oficial antes de publicarlas y anotarlo en "Pendiente".
6. Actualizar este README.
