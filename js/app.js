/* Independencia en cifras — vista ciudadana (HTML + CSS + JS sin librerías)
 *
 * Lee data/*.json. Esos archivos los escribe cada semana, de forma automática,
 * scripts/sync.py (GitHub Actions). La página no tiene botón "actualizar":
 * muestra hasta qué fecha están los datos y cuándo será la próxima actualización.
 */
(() => {
  "use strict";

  const ARCHIVOS = ["meta", "presupuesto", "proyectos", "obras", "contrataciones", "indicadores"];
  const D = {};
  const vista = document.getElementById("vista");
  const tooltip = document.getElementById("tooltip");
  const ANIO_ACTUAL = new Date().getFullYear();
  const ANIO_MIN_SELECTOR = 2010;
  const reducirMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Colores de series (validados para fondo oscuro y daltonismo). Estado: siempre con ícono + texto.
  const C = { verde: "#2cb67d", morado: "#7f5af0", ambar: "#d48a1c", azul: "#3b8fd9", ok: "#2cb67d", warn: "#f5a524", crit: "#ef4565" };

  /* ======================= íconos (SVG propios, trazo) ======================= */
  const ICONOS = {
    casa: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    billetera: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="15" r="1.2"/>',
    carpeta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    obra: '<path d="M4 18h16M6 18v-3a6 6 0 0 1 12 0v3M10 9V6h4v3"/>',
    contrato: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    medidor: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/>',
    enlace: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    libro: '<path d="M5 4h13v16H6.5A1.5 1.5 0 0 1 5 18.5z"/><path d="M5 18.5A1.5 1.5 0 0 1 6.5 17H18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    monedas: '<circle cx="9" cy="9" r="5"/><path d="M14.5 7.6A5 5 0 1 1 8.6 15"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    corazon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    reloj: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    personas: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/>',
    tendencia: '<path d="M4 18l6-6 4 4 6-8"/><path d="M15 8h5v5"/>',
    barras: '<path d="M5 20V11M12 20V4M19 20v-7"/>',
    pausa: '<circle cx="12" cy="12" r="8"/><path d="M10 9v6M14 9v6"/>',
    lupa: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  };
  const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ""}</svg>`;
  document.querySelectorAll("[data-ico]").forEach((el) => { el.outerHTML = ico(el.dataset.ico); });

  /* ======================= utilidades ======================= */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf0 = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const NB = " ";
  const num = (n) => nf0.format(n);
  const soles = (n) => "S/" + NB + nf0.format(Math.round(n));
  const solesCorto = (n) => {
    const a = Math.abs(n);
    if (a >= 1e6) return "S/" + NB + nf1.format(n / 1e6) + NB + "M";
    if (a >= 1e3) return "S/" + NB + nf0.format(n / 1e3) + NB + "mil";
    return "S/" + NB + nf0.format(n);
  };
  const millones = (n) => nf1.format(n / 1e6) + " millones";
  const pct = (x, d = 0) => (d ? nf1.format(x) : nf0.format(x)) + NB + "%";
  const fecha = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" });
  const fechaCorta = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" });
  const diasEntre = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
  const hoyISO = () => new Date().toISOString().slice(0, 10);
  const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"];
  const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let uid = 0;
  const nuevoId = (p) => p + ++uid;

  /* ======================= carga de datos ======================= */
  async function cargar() {
    // Opcional: si aún no existe, la sección de salud lo indica sin romper nada
    fetch("data/establecimientos.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { D.establecimientos = j; if (j && rutaActual().startsWith("salud")) render(); }).catch(() => { D.establecimientos = null; });
    fetch("data/nutricion.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { D.nutricion = j; if (j && D.presupuesto && rutaActual().startsWith("salud")) render(); }).catch(() => { D.nutricion = null; });
    fetch("data/defunciones.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { D.defunciones = j; if (j && D.presupuesto && rutaActual().startsWith("salud")) render(); }).catch(() => { D.defunciones = null; });
    fetch("data/vigilancia.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { D.vigilancia = j; if (j && D.presupuesto && rutaActual().startsWith("salud")) render(); }).catch(() => { D.vigilancia = null; });
    await Promise.all(ARCHIVOS.map(async (n) => {
      try {
        const r = await fetch(`data/${n}.json`, { cache: "no-cache" });
        if (!r.ok) throw new Error(r.status);
        D[n] = await r.json();
      } catch (e) {
        D[n] = null;
        console.warn("No se pudo leer data/" + n + ".json", e);
      }
    }));
  }

  /* ======================= piezas comunes ======================= */
  function chipActualizacion() {
    const m = D.meta;
    if (!m) return "";
    const atrasada = diasEntre(m.proximaActualizacion, hoyISO()) > 2;
    const cada = m.frecuenciaDias === 7 ? "cada semana" : `cada ${m.frecuenciaDias} días`;
    return `<div class="update-chip" role="status">
      <span><span class="dot" aria-hidden="true" style="${atrasada ? "background:var(--warn)" : ""}"></span>Datos al <b>${fecha(m.ultimaActualizacion)}</b></span>
      <span>Próxima actualización: <b>${fecha(m.proximaActualizacion)}</b></span>
      <span>Se actualiza sola ${cada}${atrasada ? " · <b>esta vez se está demorando</b>" : ""}</span>
    </div>`;
  }
  const encabezado = (titulo, bajada) => `<header class="page-head"><div><h1>${titulo}</h1><p>${bajada}</p></div>${chipActualizacion()}</header>`;
  const tagTipo = (tipo) => tipo === "real" ? `<span class="tag tag-real">${ico("check")} Datos reales</span>` : tipo === "mixto" ? `<span class="tag tag-real">${ico("check")} Algunos reales</span><span class="tag tag-ejemplo">◇ Otros de ejemplo</span>` : `<span class="tag tag-ejemplo">◇ Datos de ejemplo</span>`;

  function fuente(clave) {
    const f = D.meta?.fuentes?.[clave];
    if (!f) return "";
    const enlace = ENLACES.find((e) => e.clave === (clave === "obras" && f.tipo === "real" ? "proyectos" : clave));
    return `<div class="fuente-line">Fuente: ${enlace ? `<a href="${enlace.url}" target="_blank" rel="noopener">${esc(f.nombre)}</a>` : esc(f.nombre)} · datos al ${fechaCorta(f.corte)} · disponible desde ${f.desde}</div>`;
  }
  const pie = () => `<p class="foot">Demo académica elaborada en prácticas preprofesionales (UNASAM · DITT). No es un sitio oficial ni representa a la Municipalidad Distrital de Independencia. Toda la información proviene de portales públicos del Estado peruano; revisa siempre la fuente oficial en ${rutaActual().startsWith("salud") ? '<a href="#salud-fuentes">Fuentes de salud</a>' : '<a href="#verificalo">Verifícalo tú mismo</a>'}.</p>`;

  function estadoChip(tipo, texto) {
    const s = { ok: "✓", warn: "!", crit: "✕", neutral: "▸" }[tipo];
    return `<span class="estado estado-${tipo}"><span class="e-ico" aria-hidden="true">${s}</span>${esc(texto)}</span>`;
  }

  /* ---------- filtro de años con aviso si la fuente no llega a ese año ---------- */
  function filtroAnios(st) {
    const opciones = (sel) => { let h = ""; for (let a = ANIO_ACTUAL; a >= ANIO_MIN_SELECTOR; a--) h += `<option value="${a}" ${a === sel ? "selected" : ""}>${a}</option>`; return h; };
    return `<label class="field">Desde<select data-f="desde">${opciones(st.desde)}</select></label><label class="field">Hasta<select data-f="hasta">${opciones(st.hasta)}</select></label>`;
  }
  const desdeDe = (clave) => D.meta?.fuentes?.[clave]?.desde ?? ANIO_MIN_SELECTOR;
  const avisoAnios = (clave, st) => st.desde < desdeDe(clave)
    ? `<div class="info">Elegiste desde ${st.desde}, pero esta fuente solo tiene datos desde ${desdeDe(clave)}. Se muestran los datos de ${desdeDe(clave)} en adelante.</div>` : "";
  function rangoEfectivo(clave, st) { const d = Math.max(st.desde, desdeDe(clave)); return [d, Math.max(st.hasta, d)]; }

  /* ---------- anillo con ícono o número dentro ---------- */
  function anillo({ pct: p, color = C.verde, tam = 96, grosor = 9, dentro = "", meta = null, i = 0, etiqueta = "" }) {
    const r = 50 - grosor / 2 - 1;
    const v = Math.max(0, Math.min(100, p));
    let goal = "";
    if (meta != null) {
      const a = (meta / 100) * 2 * Math.PI, r1 = r - grosor / 2 - 3, r2 = r + grosor / 2 + 3;
      goal = `<line class="goal" x1="${50 + r1 * Math.cos(a)}" y1="${50 + r1 * Math.sin(a)}" x2="${50 + r2 * Math.cos(a)}" y2="${50 + r2 * Math.sin(a)}"/>`;
    }
    return `<div class="ring" style="width:${tam}px;height:${tam}px" role="img" aria-label="${esc(etiqueta || pct(p))}">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="${r}" stroke-width="${grosor}" fill="none"/>
      ${v > 0 ? `<circle class="ring-arc" style="--i:${i};color:${color}" cx="50" cy="50" r="${r}" stroke="currentColor" stroke-width="${grosor}" fill="none" pathLength="100" stroke-dasharray="${v} 100" stroke-linecap="round"/>` : ""}${goal}</svg>
      <div class="in" style="color:${color}">${dentro}</div></div>`;
  }

  /* ---------- tarjeta de cifra con ícono en anillo ---------- */
  function cifra({ label, valor, nota = "", icono, p = 100, color = C.verde, i = 0, ejemplo = false }) {
    if (ejemplo) nota += ` <span style="color:#f7c768">· ejemplo</span>`;
    return `<div class="card"><div class="stat">${anillo({ pct: p, color, tam: 56, grosor: 7, dentro: ico(icono), i, etiqueta: label })}
      <div><div class="stat-label">${label}</div><div class="stat-value">${valor}</div>${nota ? `<div class="stat-note">${nota}</div>` : ""}</div></div></div>`;
  }

  /* ---------- barras de progreso ---------- */
  function progresos(filas, { max } = {}) {
    if (!filas.length) return `<p class="empty">Sin datos para este filtro.</p>`;
    const tope = max ?? Math.max(...filas.map((f) => f.valor), 1);
    return `<div class="progs">${filas.map((f, i) => `
      <div class="prog" ${f.tip ? `data-tip="${esc(f.tip)}"` : ""}>
        <span class="prog-name" title="${esc(f.nombre)}">${esc(f.nombre)}</span>
        <span class="prog-val">${f.etiqueta}${f.pill ? `<span class="pill ${i % 2 ? "" : "g"}">${f.pill}</span>` : ""}</span>
        <div class="prog-track"><div class="prog-fill ${i % 2 ? "p" : ""}" style="--i:${i};width:${Math.max(1, (f.valor / tope) * 100)}%"></div></div>
      </div>`).join("")}</div>`;
  }

  /* ---------- dona con leyenda (valores siempre escritos, no solo color) ---------- */
  function dona(items, { centro = "", sub = "", formato = num, tam = 168 } = {}) {
    const total = sum(items, (x) => x.valor) || 1;
    let acc = 0;
    const segs = items.map((x, i) => {
      const len = (x.valor / total) * 100, gap = items.length > 1 && len > 1.5 ? 1.2 : 0;
      const s = `<circle class="seg" style="--i:${i}" cx="50" cy="50" r="42" fill="none" stroke="${x.color}" stroke-width="10" pathLength="100" stroke-dasharray="${Math.max(0, len - gap)} ${100 - len + gap}" stroke-dashoffset="${-acc}" data-tip-html="${esc(`<b>${esc(x.nombre)}</b><br>${formato(x.valor)} · ${pct((x.valor / total) * 100)}`)}"/>`;
      acc += len;
      return s;
    }).join("");
    return `<div class="dona-wrap">
      <div class="ring" style="width:${tam}px;height:${tam}px"><svg viewBox="0 0 100 100" role="img" aria-label="Distribución"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--grid)" stroke-width="10"/>${segs}</svg>
        <div class="in"><span class="big" style="color:var(--ink);font-size:${String(centro).length > 6 ? 17 : 28}px">${centro}</span><span class="small">${sub}</span></div></div>
      <ul class="legend">${items.map((x) => `<li><span class="sw" style="border-color:${x.color}"></span><span>${esc(x.nombre)}<span class="s">${pct((x.valor / total) * 100)}</span></span><span class="v">${formato(x.valor)}</span></li>`).join("")}</ul>
    </div>`;
  }

  function tablaAlternativa(cols, filas, resumen = "Ver como tabla") {
    return `<details class="as-table"><summary>${resumen}</summary><div class="tbl-wrap"><table>
      <thead><tr>${cols.map((c) => `<th class="${c.num ? "num" : ""}">${esc(c.t)}</th>`).join("")}</tr></thead>
      <tbody>${filas.map((f) => `<tr>${f.map((v, i) => `<td class="${cols[i].num ? "num" : ""}">${v}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div></details>`;
  }

  /* ======================= gráficos que se dibujan al ancho real ======================= */
  const graficos = new Map();
  function grafico(spec) {
    const id = nuevoId("g");
    graficos.set(id, spec);
    const tabla = tablaAlternativa([{ t: spec.colEtiqueta || "Periodo" }, { t: spec.colValor || "Valor", num: true }], spec.datos.map((d) => [esc(d.etiquetaLarga || d.etiqueta), spec.formato(d.valor)]));
    return `<div class="chart" id="${id}" role="img" aria-label="${esc(spec.aria)}"></div>${tabla}`;
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  // Curva suave sin "pasarse" de los datos (monótona)
  function curva(pts) {
    if (pts.length < 2) return "";
    const n = pts.length, dx = [], dy = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
    }
    return d;
  }

  function dibujar(id) {
    const el = document.getElementById(id), s = graficos.get(id);
    if (!el || !s) return;
    const W = Math.max(280, el.clientWidth), H = s.alto || 230;
    const m = { t: 24, r: 12, b: 28, l: s.ejeAncho || 58 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const datos = s.datos;
    const vmax = niceMax(Math.max(s.maxFijo || 0, ...datos.map((d) => d.valor)));
    const y = (v) => m.t + ih - (v / vmax) * ih;
    const band = iw / datos.length;
    const saltar = band < 30 ? Math.ceil(30 / band) : 1;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">`;
    for (let i = 0; i <= 4; i++) {
      const v = (vmax / 4) * i, yy = y(v);
      if (i > 0) svg += `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/>`;
      svg += `<text class="axis-label" x="${m.l - 8}" y="${yy + 4}" text-anchor="end">${s.formatoEje(v)}</text>`;
    }
    const tip = (d) => esc(`<b>${esc(d.etiquetaLarga || d.etiqueta)}</b><br>${esc(s.colValor || "Valor")}: ${s.formato(d.valor)}${d.extra ? "<br>" + esc(d.extra) : ""}`);

    if (s.tipo === "area") {
      const color = s.color === "verde" ? "g" : "";
      const pts = datos.map((d, i) => [m.l + band * i + band / 2, y(d.valor)]);
      const linea = curva(pts);
      const gid = id + "f", stop = s.color === "verde" ? C.verde : C.morado;
      svg += `<defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${stop}" stop-opacity=".35"/><stop offset="1" stop-color="${stop}" stop-opacity="0"/></linearGradient></defs>`;
      svg += `<path class="area-fill" d="${linea} L${pts[pts.length - 1][0]},${m.t + ih} L${pts[0][0]},${m.t + ih} Z" fill="url(#${gid})"/>`;
      svg += `<path class="area-line ${color}" d="${linea}" pathLength="1"/>`;
      datos.forEach((d, i) => {
        const [cx, cy] = pts[i];
        svg += `<rect class="hit" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" data-hl="${id}p${i}" data-tip-html="${tip(d)}"/>`;
        svg += `<circle class="pt ${d.destacar ? "on" : ""}" id="${id}p${i}" cx="${cx}" cy="${cy}" r="${d.destacar ? 5 : 4}"/>`;
        if (d.destacar) svg += `<text class="value-label" x="${cx}" y="${cy - 12}" text-anchor="${i === datos.length - 1 ? "end" : "middle"}">${s.formatoEje(d.valor)}</text>`;
        if (i % saltar === 0) svg += `<text class="axis-label" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(d.etiqueta)}</text>`;
      });
    } else {
      const bw = Math.min(28, Math.max(6, band * 0.5));
      datos.forEach((d, i) => {
        const cx = m.l + band * i + band / 2, x0 = cx - bw / 2, y0 = y(d.valor), h = m.t + ih - y0, r = Math.min(bw / 2, h);
        const path = h <= 0 ? "" : `M${x0},${m.t + ih} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bw - r} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} V${m.t + ih} Z`;
        svg += `<rect class="hit" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" data-hl="${id}b${i}" data-tip-html="${tip(d)}"/>`;
        if (path) svg += `<path class="bar ${d.destacar ? "is-current" : ""}" id="${id}b${i}" style="--i:${i}" d="${path}"/>`;
        if (d.destacar) svg += `<text class="value-label" x="${cx}" y="${y0 - 8}" text-anchor="${i === datos.length - 1 ? "end" : "middle"}">${s.formatoEje(d.valor)}</text>`;
        if (i % saltar === 0) svg += `<text class="axis-label" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(d.etiqueta)}</text>`;
      });
    }
    svg += `<line class="baseline" x1="${m.l}" x2="${W - m.r}" y1="${m.t + ih}" y2="${m.t + ih}"/></svg>`;
    el.innerHTML = svg;
  }
  const dibujarTodos = () => graficos.forEach((_, id) => dibujar(id));
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(dibujarTodos, 120); });

  /* ======================= tooltip ======================= */
  let resaltado = null;
  document.addEventListener("mousemove", (e) => {
    const t = e.target.closest?.("[data-tip-html],[data-tip]");
    const hl = t?.dataset.hl ? document.getElementById(t.dataset.hl) : null;
    if (resaltado && resaltado !== hl) resaltado.classList.remove("is-hover", "hl");
    if (!t) { tooltip.hidden = true; resaltado = null; return; }
    if (hl) { hl.classList.add(hl.tagName === "circle" ? "hl" : "is-hover"); resaltado = hl; }
    tooltip.innerHTML = t.dataset.tipHtml || esc(t.dataset.tip);
    tooltip.hidden = false;
    const pad = 14, r = tooltip.getBoundingClientRect();
    let x = e.clientX + pad, yy = e.clientY + pad;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
    if (yy + r.height > innerHeight - 8) yy = e.clientY - r.height - pad;
    tooltip.style.left = x + "px"; tooltip.style.top = yy + "px";
  });

  /* ======================= MÓDULO: Inicio ======================= */
  function vInicio() {
    const P = D.presupuesto, aniosP = Object.keys(P.anios).map(Number);
    const ultimo = Math.max(...aniosP), a = P.anios[ultimo];
    const avance = (a.devengado / a.pim) * 100;
    const proy = D.proyectos.items, obras = D.obras.items, cont = D.contrataciones.items;
    const enEjec = proy.filter((p) => p.fase === "Ejecución").length;
    const paral = obras.filter((o) => estadoObra(o) === "Plazo vencido");
    const contAnio = cont.filter((c) => c.anio === ultimo && (c.estado === "Contratado" || c.estado === "Adjudicado"));
    const kpis = D.indicadores.items.filter((k) => !esSalud(k)).map(kpiCalculo);
    const hist = aniosP.filter((x) => x >= ultimo - 8).sort().map((x) => {
      const v = P.anios[x];
      return { etiqueta: String(x), valor: (v.devengado / v.pim) * 100, destacar: x === ultimo, extra: `Gastado ${solesCorto(v.devengado)} de ${solesCorto(v.pim)}${x === ultimo ? " (año en curso)" : ""}` };
    });
    const MODS = [
      ["presupuesto", "billetera", "Presupuesto", "Cuánto hay y en qué se gasta"],
      ["proyectos", "carpeta", "Proyectos", `${num(proy.length)} proyectos de inversión`],
      ["obras", "obra", "Obras", "Avance de cada obra"],
      ["contrataciones", "contrato", "Contrataciones", `${num(contAnio.length)} contratos en ${ultimo}`],
      ["indicadores", "medidor", "Indicadores", `${kpis.length} metas de gestión`],
      ["glosario", "libro", "Glosario", "¿Qué es PIM, devengado…?"],
    ];
    void 0;

    return `
      ${encabezado("Gestión municipal", "Cómo la Municipalidad Distrital de Independencia usa el dinero público: presupuesto, proyectos, obras y compras, explicado en simple.")}
      <div class="grid grid-hero">
        <div class="card card-neon">
          <div class="hero">
            ${anillo({ pct: avance, tam: 150, grosor: 10, dentro: `<span class="big" style="font-size:26px">${pct(avance)}</span><span class="small">gastado</span>`, etiqueta: `${pct(avance)} del presupuesto gastado` })}
            <div>
              <p class="plain">En ${ultimo}, la municipalidad tiene <b>S/ ${millones(a.pim)}</b> para gastar. Hasta ahora usó el <b>${pct(avance)}</b>: de cada S/ 100, ya gastó S/ ${num(avance)}.</p>
              <div class="tags">${tagTipo(P.tipo)}<span class="tag">Año ${ultimo}</span></div>
            </div>
          </div>
        </div>
        <div class="card card-purple">
          <h2>${ico("tendencia")} ¿Cuánto se gastó cada año?</h2>
          <p class="sub">Porcentaje del presupuesto que se llegó a gastar. ${ultimo} sigue en curso.</p>
          ${grafico({ tipo: "area", datos: hist, formato: (v) => pct(v, 1), formatoEje: (v) => pct(v), colEtiqueta: "Año", colValor: "Gastado", aria: "Porcentaje del presupuesto gastado por año", ejeAncho: 44, maxFijo: 100, alto: 200 })}
        </div>
      </div>

      <div class="grid grid-4 section">
        ${cifra({ label: `Presupuesto ${ultimo}`, valor: solesCorto(a.pim), nota: "Presupuesto actual (PIM)", icono: "billetera", p: 100, color: C.verde, i: 0 })}
        ${cifra({ label: "Ya gastado", valor: solesCorto(a.devengado), nota: `${pct(avance)} del presupuesto`, icono: "monedas", p: avance, color: C.morado, i: 1 })}
        ${cifra({ label: "Proyectos en ejecución", valor: num(enEjec), nota: `de ${num(proy.length)} registrados`, icono: "carpeta", p: (enEjec / proy.length) * 100, color: C.verde, i: 2, ejemplo: D.proyectos.tipo !== "real" })}
        ${cifra({ label: "Obras con plazo vencido", valor: num(paral.length), nota: paral.length ? `Suman ${solesCorto(sum(paral, (o) => o.monto))}` : "Ninguna", icono: "reloj", p: (paral.length / obras.length) * 100, color: C.crit, i: 3, ejemplo: D.obras.tipo !== "real" })}
      </div>

      <div class="grid grid-2 section">
        <div class="card">
          <h2>${ico("medidor")} Indicadores con datos públicos</h2>
          <p class="sub">Avance frente a la meta. La rayita blanca del anillo marca la meta.</p>
          <div class="grid grid-2">
            ${kpis.map((k, i) => `<div class="kpi-mini">${anillo({ pct: k.sinDato ? 0 : k.avance, tam: 72, grosor: 9, color: C[k.estado.tipo] || C.azul, meta: k.meta, i, dentro: `<span style="font-weight:600;font-size:14px;color:var(--ink)">${k.sinDato ? "—" : num(k.avance) + "%"}</span>`, etiqueta: `${k.nombre}: ${pct(k.avance, 1)}, meta ${pct(k.meta)}` })}
              <div><div class="kpi-id">${k.id}${k.tipo === "real" ? ' <span style="color:var(--ink-3);font-weight:500">· real</span>' : ' <span style="color:#f7c768;font-weight:500">· ejemplo</span>'}</div><div class="n">${esc(k.nombre)}</div>${estadoChip(k.estado.tipo, k.estado.texto)}</div></div>`).join("")}
          </div>
          <div class="tags">${tagTipo(D.indicadores.tipo)}</div>
        </div>
        <div class="card">
          <h2>${ico("lupa")} ¿Qué quieres revisar?</h2>
          <p class="sub">Entra a cada tema para ver el detalle y filtrar por año.</p>
          <nav class="modulos" aria-label="Accesos rápidos">
            ${MODS.map(([r, ic, t, s]) => `<a href="#${r}"><span class="q-ico">${ico(ic)}</span><span class="q-title">${t}</span><span class="q-sub">${s}</span></a>`).join("")}
          </nav>
        </div>
      </div>
      ${fuente("presupuesto")}
      ${pie()}`;
  }

  /* ======================= MÓDULO: Presupuesto ======================= */
  const stPres = { anio: null, desde: ANIO_ACTUAL - 8, hasta: ANIO_ACTUAL };
  function vPresupuesto() {
    const P = D.presupuesto, anios = Object.keys(P.anios).map(Number).sort((a, b) => b - a);
    if (!stPres.anio) stPres.anio = anios[0];
    const a = P.anios[stPres.anio], avance = (a.devengado / a.pim) * 100;
    const enCurso = stPres.anio === ANIO_ACTUAL, porGastar = a.pim - a.devengado;
    let acum = 0;
    const mesEnCurso = enCurso && a.meses.length === new Date().getMonth() + 1;
    const meses = a.meses.map((v, i) => {
      const enCursoMes = mesEnCurso && i === a.meses.length - 1;
      return { etiqueta: MESES[i], etiquetaLarga: MESES_LARGOS[i] + " " + stPres.anio + (enCursoMes ? " (mes en curso)" : ""), valor: v, extra: `Acumulado: ${solesCorto((acum += v))}`, destacar: mesEnCurso ? i === a.meses.length - 2 : i === a.meses.length - 1 };
    });
    const gen = [...a.porGenerica].sort((x, y) => y.pim - x.pim);
    const [d, h] = rangoEfectivo("presupuesto", stPres);
    const hist = anios.filter((x) => x >= d && x <= h).sort().map((x) => ({ etiqueta: String(x), valor: P.anios[x].pim, destacar: x === stPres.anio, extra: `Gastado: ${pct((P.anios[x].devengado / P.anios[x].pim) * 100)}` }));

    return `
      ${encabezado("Presupuesto y gasto", "Cuánto dinero tiene la municipalidad cada año, cuánto ya gastó y en qué.")}
      <div class="filters"><label class="field">Año<select data-f="anio">${anios.map((x) => `<option ${x === stPres.anio ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>

      <div class="card card-neon">
        <div class="hero">
          ${anillo({ pct: avance, tam: 150, grosor: 10, dentro: `<span class="big" style="font-size:26px">${pct(avance)}</span><span class="small">gastado</span>` })}
          <div>
            <p class="plain">En ${stPres.anio} la municipalidad empezó con <b class="p">S/ ${millones(a.pia)}</b> y, con los cambios del año, llegó a <b>S/ ${millones(a.pim)}</b>. ${enCurso ? "Hasta ahora" : "Al cierre del año"} gastó el <b>${pct(avance)}</b>${enCurso ? ` y le quedan <b class="p">S/ ${millones(porGastar)}</b> por usar` : ` y no usó <b class="r">S/ ${millones(porGastar)}</b>`}.</p>
            <div class="tags">${tagTipo(P.tipo)}${enCurso ? '<span class="tag">Año en curso</span>' : ""}</div>
          </div>
        </div>
      </div>

      <div class="grid grid-4 section">
        ${cifra({ label: "Presupuesto inicial (PIA)", valor: solesCorto(a.pia), nota: "Aprobado a inicio de año", icono: "billetera", p: (a.pia / a.pim) * 100, color: C.morado, i: 0 })}
        ${cifra({ label: "Presupuesto actual (PIM)", valor: solesCorto(a.pim), nota: `<span class="up">+${pct(((a.pim - a.pia) / a.pia) * 100)}</span> sobre el inicial`, icono: "tendencia", p: 100, color: C.verde, i: 1 })}
        ${cifra({ label: "Gastado (devengado)", valor: solesCorto(a.devengado), nota: `${pct(avance, 1)} del PIM`, icono: "monedas", p: avance, color: C.verde, i: 2 })}
        ${cifra({ label: enCurso ? "Por gastar" : "Sin usar", valor: solesCorto(porGastar), nota: `${pct(100 - avance, 1)} del PIM`, icono: "reloj", p: 100 - avance, color: C.morado, i: 3 })}
      </div>

      <div class="grid grid-2 section">
        <div class="card card-purple">
          <h2>${ico("tendencia")} Gasto de cada mes</h2>
          <p class="sub">Monto devengado por mes en ${stPres.anio}.${mesEnCurso ? ` ${MESES_LARGOS[a.meses.length - 1][0].toUpperCase() + MESES_LARGOS[a.meses.length - 1].slice(1)} recién empieza, por eso su monto es bajo.` : ""} Pasa el cursor o toca un punto.</p>
          ${grafico({ tipo: "area", datos: meses, formato: soles, formatoEje: solesCorto, colEtiqueta: "Mes", colValor: "Gastado", aria: "Gasto mensual " + stPres.anio, ejeAncho: 66 })}
        </div>
        <div class="card">
          <h2>${ico("barras")} ¿En qué se gasta?</h2>
          <p class="sub">Presupuesto por tipo de gasto y cuánto de cada uno ya se usó.</p>
          ${progresos(gen.map((g) => ({ nombre: g.nombre, valor: g.pim, etiqueta: solesCorto(g.pim), pill: pct((g.devengado / g.pim) * 100) + " usado", tip: `${g.nombre}: presupuesto ${soles(g.pim)}, gastado ${soles(g.devengado)}` })))}
          ${tablaAlternativa([{ t: "Tipo de gasto" }, { t: "PIM", num: true }, { t: "Devengado", num: true }, { t: "% usado", num: true }], gen.map((g) => [esc(g.nombre), soles(g.pim), soles(g.devengado), pct((g.devengado / g.pim) * 100, 1)]))}
        </div>
      </div>

      <div class="card section">
        <h2>${ico("barras")} Presupuesto a lo largo de los años</h2>
        <p class="sub">Presupuesto actual (PIM) de cada año. El año elegido arriba aparece en verde.</p>
        <div class="filters">${filtroAnios(stPres)}</div>
        ${avisoAnios("presupuesto", stPres)}
        ${hist.length ? grafico({ datos: hist, formato: soles, formatoEje: solesCorto, colEtiqueta: "Año", colValor: "PIM", aria: "Presupuesto por año", ejeAncho: 66 }) : '<p class="empty">Sin datos en ese rango.</p>'}
        ${fuente("presupuesto")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Proyectos ======================= */
  /* ======================= paginación de listas ======================= */
  const TAMANOS = [10, 15, 25, 50];
  const pagina = (lista, st) => {
    const total = Math.max(1, Math.ceil(lista.length / st.tam));
    if (st.pag > total) st.pag = total;
    if (st.pag < 1) st.pag = 1;
    return lista.slice((st.pag - 1) * st.tam, st.pag * st.tam);
  };
  function paginador(lista, st, clave) {
    const n = lista.length;
    if (!n) return "";
    const total = Math.ceil(n / st.tam), a = st.pag;
    const ini = (a - 1) * st.tam + 1, fin = Math.min(a * st.tam, n);
    const nums = [...new Set([1, a - 2, a - 1, a, a + 1, a + 2, total])].filter((x) => x >= 1 && x <= total).sort((x, y) => x - y);
    let botones = "", prev = 0;
    for (const x of nums) {
      if (x - prev > 1) botones += '<span class="pag-sep" aria-hidden="true">…</span>';
      botones += `<button class="pag-num${x === a ? " activo" : ""}" data-pag="${x}" data-lista="${clave}" ${x === a ? 'aria-current="page"' : ""} aria-label="Página ${x}">${x}</button>`;
      prev = x;
    }
    return `<div class="pager" data-pager="${clave}">
        <span class="pag-info">Mostrando <b>${num(ini)}–${num(fin)}</b> de <b>${num(n)}</b></span>
        <div class="pag-botones">
          <button class="pag-num" data-pag="${a - 1}" data-lista="${clave}" ${a === 1 ? "disabled" : ""} aria-label="Página anterior">‹ Anterior</button>
          ${botones}
          <button class="pag-num" data-pag="${a + 1}" data-lista="${clave}" ${a === total ? "disabled" : ""} aria-label="Página siguiente">Siguiente ›</button>
        </div>
        <label class="field pag-tam">Por página<select data-f="tam">${TAMANOS.map((t) => `<option value="${t}" ${t === st.tam ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      </div>`;
  }
  const stProy = { desde: 2017, hasta: ANIO_ACTUAL, fase: "", q: "", pag: 1, tam: 10 };
  const FASES = [
    { n: "Formulación y evaluación", corto: "En estudio", color: C.ambar, est: "warn" },
    { n: "Ejecución", corto: "En ejecución", color: C.morado, est: "neutral" },
    { n: "Funcionamiento", corto: "Terminados", color: C.verde, est: "ok" },
  ];
  const fase = (n) => FASES.find((f) => f.n === n);
  function vProyectos() {
    const [d, h] = rangoEfectivo("proyectos", stProy);
    const enRango = D.proyectos.items.filter((p) => p.anio >= d && p.anio <= h);
    const lista = enRango.filter((p) => !stProy.fase || p.fase === stProy.fase)
      .filter((p) => !stProy.q || norm(p.nombre + " " + p.cui + " " + p.funcion).includes(norm(stProy.q)))
      .sort((a, b) => b.anio - a.anio || b.costo - a.costo);
    const porAnio = [];
    for (let a = d; a <= h; a++) { const xs = lista.filter((p) => p.anio === a); porAnio.push({ etiqueta: String(a), valor: xs.length, extra: `Costo total: ${solesCorto(sum(xs, (p) => p.costo))}` }); }
    const porFuncion = Object.entries(lista.reduce((acc, p) => ((acc[p.funcion] = (acc[p.funcion] || 0) + p.costo), acc), {}))
      .map(([nombre, valor]) => ({ nombre, valor, etiqueta: solesCorto(valor) })).sort((a, b) => b.valor - a.valor);
    const costo = sum(lista, (p) => p.costo), gastado = sum(lista, (p) => p.devengadoAcum);

    return `
      ${encabezado("Proyectos de inversión", "Los proyectos que la municipalidad registró en Invierte.pe: cuánto cuestan, en qué fase están y cuánto se ha gastado.")}
      <div class="filters">
        ${filtroAnios(stProy)}
        <label class="field">Fase<select data-f="fase"><option value="">Todas</option>${FASES.map((f) => `<option value="${f.n}" ${f.n === stProy.fase ? "selected" : ""}>${f.n}</option>`).join("")}</select></label>
        <label class="field grow">Buscar<input type="search" data-f="q" value="${esc(stProy.q)}" placeholder="Ej.: agua, pistas, colegio…"></label>
      </div>
      ${avisoAnios("proyectos", stProy)}

      <div class="grid grid-4">
        ${cifra({ label: "Proyectos", valor: num(lista.length), nota: d === h ? "en " + d : `de ${d} a ${h}`, icono: "carpeta", p: 100, color: C.verde, i: 0 })}
        ${cifra({ label: "Costo total", valor: solesCorto(costo), nota: "Costo actualizado", icono: "billetera", p: 100, color: C.morado, i: 1 })}
        ${cifra({ label: "Ya gastado", valor: solesCorto(gastado), nota: `${pct(costo ? (gastado / costo) * 100 : 0)} del costo`, icono: "monedas", p: costo ? (gastado / costo) * 100 : 0, color: C.verde, i: 2 })}
        ${cifra({ label: "En ejecución", valor: num(lista.filter((p) => p.fase === "Ejecución").length), nota: "Se están construyendo", icono: "obra", p: lista.length ? (lista.filter((p) => p.fase === "Ejecución").length / lista.length) * 100 : 0, color: C.morado, i: 3 })}
      </div>

      <div class="grid grid-2 section">
        <div class="card card-neon">
          <h2>${ico("medidor")} ¿En qué fase están?</h2>
          <p class="sub">Cantidad de proyectos según su fase.</p>
          ${dona(FASES.map((f) => ({ nombre: f.corto, valor: lista.filter((p) => p.fase === f.n).length, color: f.color })), { centro: num(lista.length), sub: "proyectos" })}
        </div>
        <div class="card">
          <h2>${ico("barras")} ¿En qué se invierte?</h2>
          <p class="sub">Costo total según el tipo de servicio.</p>
          ${progresos(porFuncion)}
        </div>
      </div>

      <div class="card section">
        <h2>${ico("tendencia")} Proyectos registrados por año</h2>
        <p class="sub">Según el año en que se registraron en Invierte.pe.</p>
        ${grafico({ datos: porAnio, formato: num, formatoEje: num, colEtiqueta: "Año", colValor: "Proyectos", aria: "Proyectos por año", ejeAncho: 36, alto: 200 })}
      </div>

      <div class="card section">
        <h2>${ico("carpeta")} Lista de proyectos</h2>
        <p class="sub">${num(lista.length)} resultado(s). La barra muestra cuánto del costo ya se gastó.</p>
        <div class="list">
          ${pagina(lista, stProy).map((p) => { const f = fase(p.fase); return `
            <div class="item">
              <span class="item-ico" style="color:${f.color};border-color:${f.color}55">${ico("carpeta")}</span>
              <div><div class="item-title">${esc(p.nombre)}</div><div class="item-meta"><span>CUI ${esc(p.cui)}</span><span>${esc(p.funcion)}</span><span>Registrado en ${p.anio}</span></div></div>
              <div class="item-side"><div class="big">${solesCorto(p.costo)}</div>${estadoChip(f.est, f.corto)}</div>
              <div class="prog-row"><div class="prog-track"><div class="prog-fill ${p.fase === "Ejecución" ? "p" : ""}" style="width:${p.avanceFinanciero}%"></div></div><span>${pct(p.avanceFinanciero)}</span></div>
            </div>`; }).join("") || '<p class="empty">No hay proyectos con esos filtros.</p>'}
        </div>
        ${paginador(lista, stProy, "proy")}
        <div class="tags">${tagTipo(D.proyectos.tipo)}</div>
        ${fuente("proyectos")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Obras ======================= */
  const stObras = { desde: 2017, hasta: ANIO_ACTUAL, estado: "", q: "", pag: 1, tam: 10 };
  const ESTADOS_OBRA = [
    { n: "En ejecución", color: C.azul, est: "neutral", ic: "obra" },
    { n: "Plazo vencido", color: C.crit, est: "crit", ic: "reloj" },
    { n: "Culminada", color: C.verde, est: "ok", ic: "check" },
  ];
  // compatibilidad con los datos de ejemplo antiguos
  const ESTADO_ALIAS = { Paralizada: "Plazo vencido", Finalizada: "Culminada" };
  const estadoObra = (o) => ESTADO_ALIAS[o.estado] || o.estado;
  function vObras() {
    const [d, h] = rangoEfectivo("obras", stObras);
    const enRango = D.obras.items.map((o) => ({ ...o, estado: estadoObra(o) })).filter((o) => o.anio >= d && o.anio <= h);
    const lista = enRango.filter((o) => !stObras.estado || o.estado === stObras.estado)
      .filter((o) => !stObras.q || norm(o.nombre + " " + o.codigo).includes(norm(stObras.q)))
      .sort((a, b) => (b.estado === "Plazo vencido") - (a.estado === "Plazo vencido") || b.anio - a.anio);
    const de = (e) => enRango.filter((o) => o.estado === e);
    const paral = de("Plazo vencido");
    const fisicoProm = enRango.length ? sum(enRango, (o) => o.avanceFisico) / enRango.length : 0;

    return `
      ${encabezado("Obras", "Las inversiones que ya se están construyendo: cuánto avanzaron físicamente y cuáles pasaron su fecha de término sin terminar.")}
      <div class="filters">
        ${filtroAnios(stObras)}
        <div class="field">Estado<div class="seg" role="group" aria-label="Filtrar por estado">
          ${["", ...ESTADOS_OBRA.map((e) => e.n)].map((e) => `<button type="button" data-estado="${e}" aria-pressed="${stObras.estado === e}">${e || "Todas"}</button>`).join("")}
        </div></div>
        <label class="field grow">Buscar<input type="search" data-f="q" value="${esc(stObras.q)}" placeholder="Nombre de la obra…"></label>
      </div>
      ${avisoAnios("obras", stObras)}

      <div class="grid grid-2">
        <div class="card card-neon">
          <h2>${ico("obra")} Estado de las obras</h2>
          <p class="sub">${num(enRango.length)} obras · ${solesCorto(sum(enRango, (o) => o.monto))} en total.</p>
          ${dona(ESTADOS_OBRA.map((e) => ({ nombre: e.n, valor: de(e.n).length, color: e.color })), { centro: num(enRango.length), sub: "obras" })}
        </div>
        <div class="card ${paral.length ? "card-alert" : ""}">
          <div class="hero">
            ${anillo({ pct: fisicoProm, tam: 130, grosor: 10, color: C.morado, dentro: `<span class="big">${pct(fisicoProm)}</span><span class="small">avance físico<br>promedio</span>` })}
            <div><p class="plain">${paral.length ? `Hay <b class="r">${paral.length} obra(s) con plazo vencido</b>: su fecha de término ya pasó y no llegan al 100 %. Suman <b class="r">S/ ${millones(sum(paral, (o) => o.monto))}</b> y aparecen primero en la lista.` : "No hay obras con plazo vencido en este periodo."}</p>
            <div class="tags">${tagTipo(D.obras.tipo)}</div></div>
          </div>
        </div>
      </div>

      <div class="card section">
        <h2>${ico("obra")} Lista de obras</h2>
        <p class="sub">La barra muestra el avance físico: cuánto de la obra está construido.</p>
        <div class="list">
          ${pagina(lista, stObras).map((o) => {
            const e = ESTADOS_OBRA.find((x) => x.n === o.estado) || ESTADOS_OBRA[0];
            const dias = o.fin ? diasEntre(o.fin, hoyISO()) : 0;
            return `<div class="item">
              <span class="item-ico" style="color:${e.color};border-color:${e.color}55">${ico(e.ic)}</span>
              <div><div class="item-title">${esc(o.nombre)}</div>
                <div class="item-meta"><span>CUI ${esc(o.cui || o.codigo)}</span><span>${esc(o.modalidad)}</span>${o.inicio ? `<span>Inicio ${fechaCorta(o.inicio)}</span>` : `<span>Inicio ${o.anio}</span>`}${o.fin ? `<span>Fin previsto ${fechaCorta(o.fin)}${o.estado === "Plazo vencido" && dias > 0 ? ` · <span class="aviso">vencido hace ${num(dias)} días</span>` : ""}</span>` : ""}</div></div>
              <div class="item-side"><div class="big">${solesCorto(o.monto)}</div>${estadoChip(e.est, o.estado)}</div>
              <div class="prog-row"><div class="prog-track"><div class="prog-fill ${o.estado === "En ejecución" ? "p" : ""}" style="width:${o.avanceFisico}%;${o.estado === "Plazo vencido" ? "background:var(--crit);box-shadow:none" : ""}"></div></div><span>${pct(o.avanceFisico)}</span></div>
            </div>`;
          }).join("") || '<p class="empty">No hay obras con esos filtros.</p>'}
        </div>
        ${paginador(lista, stObras, "obras")}
        ${fuente("obras")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Contrataciones ======================= */
  const stCont = { desde: 2018, hasta: ANIO_ACTUAL, objeto: "", q: "", pag: 1, tam: 15 };
  const COLOR_OBJETO = { "Bien": C.verde, "Servicio": C.morado, "Obra": C.ambar, "Consultoría de obra": C.azul };
  function vContrataciones() {
    const [d, h] = rangoEfectivo("contrataciones", stCont);
    const enRango = D.contrataciones.items.filter((c) => c.anio >= d && c.anio <= h);
    const lista = enRango.filter((c) => !stCont.objeto || c.objeto === stCont.objeto)
      .filter((c) => !stCont.q || norm(c.descripcion + " " + c.proveedor + " " + c.id).includes(norm(stCont.q)))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    const ok = lista.filter((c) => c.estado === "Contratado" || c.estado === "Adjudicado");
    const total = sum(ok, (c) => c.monto);
    const porAnio = [];
    for (let a = d; a <= h; a++) { const xs = ok.filter((c) => c.anio === a); porAnio.push({ etiqueta: String(a), valor: sum(xs, (c) => c.monto), extra: `${xs.length} contratos`, destacar: a === h }); }
    const agrupar = (key) => Object.entries(ok.reduce((acc, c) => ((acc[c[key]] = (acc[c[key]] || 0) + c.monto), acc), {})).map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);
    const mayor = ok.reduce((m, c) => (!m || c.monto > m.monto ? c : m), null);
    const provs = agrupar("proveedor").filter((p) => p.nombre && p.nombre !== "—");

    return `
      ${encabezado("Contrataciones", "Lo que la municipalidad compra y contrata a través del SEACE: bienes, servicios, obras y consultorías.")}
      <div class="filters">
        ${filtroAnios(stCont)}
        <label class="field">Tipo<select data-f="objeto"><option value="">Todos</option>${Object.keys(COLOR_OBJETO).map((o) => `<option ${o === stCont.objeto ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <label class="field grow">Buscar<input type="search" data-f="q" value="${esc(stCont.q)}" placeholder="Qué se compró o a quién…"></label>
      </div>
      ${avisoAnios("contrataciones", stCont)}

      <div class="grid grid-4">
        ${cifra({ label: "Procesos", valor: num(lista.length), nota: d === h ? "en " + d : `de ${d} a ${h}`, icono: "contrato", p: 100, color: C.verde, i: 0 })}
        ${cifra({ label: "Monto contratado", valor: solesCorto(total), nota: "Solo adjudicados y contratados", icono: "monedas", p: 100, color: C.morado, i: 1 })}
        ${cifra({ label: "Contrato más grande", valor: mayor ? solesCorto(mayor.monto) : "—", nota: mayor ? `<span title="${esc(mayor.descripcion)}">${esc(mayor.descripcion)}</span>` : "", icono: "tendencia", p: mayor && total ? (mayor.monto / total) * 100 : 0, color: C.verde, i: 2 })}
        ${cifra({ label: "Proveedores distintos", valor: num(provs.length), nota: "Empresas o personas", icono: "personas", p: 100, color: C.morado, i: 3 })}
      </div>

      <div class="grid grid-2 section">
        <div class="card card-neon">
          <h2>${ico("medidor")} ¿Qué se contrata?</h2>
          <p class="sub">Monto por tipo de contratación.</p>
          ${dona(agrupar("objeto").map((x) => ({ ...x, color: COLOR_OBJETO[x.nombre] || C.azul })), { centro: solesCorto(total), sub: "en total", formato: solesCorto })}
        </div>
        <div class="card card-purple">
          <h2>${ico("tendencia")} Monto contratado por año</h2>
          <p class="sub">Suma de contratos adjudicados o firmados.</p>
          ${grafico({ tipo: "area", color: "verde", datos: porAnio, formato: soles, formatoEje: solesCorto, colEtiqueta: "Año", colValor: "Monto", aria: "Monto contratado por año", ejeAncho: 66 })}
        </div>
      </div>

      <div class="section">
        <div class="card">
          <h2>${ico("personas")} Proveedores con más monto</h2>
          <p class="sub">Los 5 primeros en el periodo elegido.</p>
          ${progresos(provs.slice(0, 5).map((p) => ({ ...p, etiqueta: solesCorto(p.valor), pill: pct(total ? (p.valor / total) * 100 : 0) })))}
        </div>
        <div class="card section">
          <h2>${ico("contrato")} Últimos procesos</h2>
          <p class="sub">Los más recientes primero.</p>
          <div class="tbl-wrap"><table class="tabla-procesos">
            <thead><tr><th>Fecha</th><th>Qué se contrató</th><th>Tipo</th><th>Estado</th><th class="num">Monto</th></tr></thead>
            <tbody>${pagina(lista, stCont).map((c) => `<tr data-tip="${esc(`${c.objeto} · ${c.proveedor}`)}"><td style="white-space:nowrap">${fechaCorta(c.fecha)}</td><td><span class="clamp3" title="${esc(c.descripcion)}">${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.descripcion)}</a>` : esc(c.descripcion)}</span><div class="item-meta">${esc(c.proveedor)}</div></td><td>${esc(c.objeto)}</td><td>${estadoChip(c.estado === "Desierto" || c.estado === "Sin resultado publicado" ? "warn" : c.estado === "Contratado" ? "ok" : "neutral", c.estado)}</td><td class="num">${c.monto ? soles(c.monto) : '<span class="item-meta">Por definir</span>'}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">Sin procesos con esos filtros.</td></tr>'}</tbody>
          </table></div>
          ${paginador(lista, stCont, "cont")}
        </div>
      </div>
      <div class="tags">${tagTipo(D.contrataciones.tipo)}</div>
      ${fuente("contrataciones")}
      ${pie()}`;
  }

  /* ======================= MÓDULO: Indicadores ======================= */
  // Reglas del proyecto: Óptimo si avance ≥ meta; En proceso si ≥ meta − 12; si no, Crítico.
  function kpiCalculo(k) {
    const avance = k.den ? (k.num / k.den) * 100 : 0;
    let estado;
    if (k.sinDato) estado = { tipo: "neutral", texto: "Sin dato" };
    else if (k.meta == null) estado = { tipo: "neutral", texto: "Sin meta" };
    else if (avance >= k.meta) estado = { tipo: "ok", texto: "Óptimo" };
    else if (avance >= k.meta - 12) estado = { tipo: "warn", texto: "En proceso" };
    else estado = { tipo: "crit", texto: "Crítico" };
    return { ...k, avance, estado };
  }
  function vIndicadores() {
    const ks = D.indicadores.items.filter((k) => !esSalud(k)).map(kpiCalculo);
    const deSalud = D.indicadores.items.filter(esSalud);
    const fmt = (k, v) => (k.etiquetaNum.includes("S/") ? soles(v) : num(v));
    const cuenta = (t) => ks.filter((k) => k.estado.tipo === t).length;
    return `
      ${encabezado("Indicadores", "Metas de gestión que se pueden medir con datos públicos del Estado, sin pedirle reportes a la municipalidad.")}
      <div class="grid grid-hero">
        <div class="card card-neon"><p class="plain">Se muestran <b>${ks.length} indicadores</b> de gestión que se calculan solo con información pública del MEF. El anillo muestra el avance y la <b class="p">rayita blanca</b>, la meta.</p>
          <div class="tags">${tagTipo(D.indicadores.tipo)}<span class="tag">KPI-01: meta propuesta · KPI-02 a 04: metas del MEF</span></div></div>
        <div class="card"><h2>${ico("medidor")} Resumen</h2><p class="sub">Cuántos indicadores hay en cada estado.</p>
          <div class="tags">${estadoChip("ok", `Óptimo: ${cuenta("ok")}`)} ${estadoChip("warn", `En proceso: ${cuenta("warn")}`)} ${estadoChip("crit", `Crítico: ${cuenta("crit")}`)}${cuenta("neutral") ? ` ${estadoChip("neutral", `Sin dato: ${cuenta("neutral")}`)}` : ""}</div></div>
      </div>
      <div class="grid grid-2 section">
        ${ks.map((k, i) => `
          <article class="card kpi ${k.estado.tipo === "crit" ? "card-alert" : ""}">
            <div class="kpi-top">
              <div><div class="kpi-id">${k.id}</div><div class="kpi-area">${esc(k.area)}</div><h2 style="margin-top:6px">${ico(k.icono || "medidor")} ${esc(k.nombre)}</h2></div>
              ${estadoChip(k.estado.tipo, k.estado.texto)}
            </div>
            <div class="kpi-body">
              ${anillo({ pct: k.sinDato ? 0 : k.avance, tam: 132, grosor: 11, color: C[k.estado.tipo] || C.azul, meta: k.meta, i, dentro: k.sinDato ? `<span class="big" style="color:var(--ink);font-size:23px">—</span><span class="small">meta ${pct(k.meta, 1)}</span>` : `<span class="big" style="color:var(--ink);font-size:23px">${pct(k.avance, 1)}</span><span class="small">meta ${pct(k.meta, k.meta % 1 ? 1 : 0)}</span>`, etiqueta: k.sinDato ? `Sin dato; meta ${pct(k.meta, 1)}` : `Avance ${pct(k.avance, 1)} frente a meta ${pct(k.meta)}` })}
              <div>
                <div class="kpi-meta">${k.sinDato ? "El MEF no pudo calcular el porcentaje" : k.avance >= k.meta ? "Meta alcanzada" : `Faltan <b>${nf1.format(k.meta - k.avance)} puntos</b> para la meta`}${k.resultadoOficial ? ` · Resultado oficial: <b>${k.resultadoOficial === "CUMPLE" ? "cumple" : "no cumple"}</b>` : ""}</div>
                <p class="kpi-what" style="margin-top:8px"><strong>Qué mide:</strong> ${esc(k.queMide)}</p>
              </div>
            </div>
            ${k.detalle ? `<div class="tags" style="margin-top:0">${k.detalle.map((x) => estadoChip(x.resultado === "CUMPLE" ? "ok" : x.resultado === "PARCIAL" ? "warn" : "crit", `${x.codigo} ${x.nombre}`)).join(" ")}</div>` : ""}
            ${k.nota ? `<div class="info" style="margin-top:0">${esc(k.nota)}</div>` : ""}
            <div class="tags" style="margin-top:0">${tagTipo(k.tipo || "ejemplo")}${k.periodo ? `<span class="tag">${/^\d+$/.test(k.periodo) ? "Año " : ""}${esc(k.periodo)}</span>` : ""}</div>
            <div class="kpi-calc">${esc(k.etiquetaNum)}: ${fmt(k, k.num)} · ${esc(k.etiquetaDen)}: ${k.sinDato ? "no disponible" : fmt(k, k.den)}<br>Cálculo: ${esc(k.calculo)} · Fuente: ${k.enlace ? `<a href="${esc(k.enlace)}" target="_blank" rel="noopener">${esc(k.fuente)}</a>` : esc(k.fuente)}${k.estadoFuente ? `<br>${esc(k.estadoFuente)}` : ""}</div>
          </article>`).join("")}
      </div>
      ${deSalud.length ? `<a class="card card-salud section salto" href="#salud-anemia"><span class="q-ico">${ico("corazon")}</span><span><b>${deSalud.map((k) => k.id).join(", ")} · ${esc(deSalud[0].nombre)}</b><br><span class="sub">Los indicadores de salud están en la sección <b>Independencia Salud</b> →</span></span></a>` : ""}
      <div class="card section">
        <h2>${ico("check")} Cómo se decide el estado</h2>
        <div class="tags">${estadoChip("ok", "Óptimo: llegó a la meta")} ${estadoChip("warn", "En proceso: a 12 puntos o menos")} ${estadoChip("crit", "Crítico: a más de 12 puntos")}</div>
        ${tablaAlternativa([{ t: "Indicador" }, { t: "Avance", num: true }, { t: "Meta", num: true }, { t: "Estado" }], ks.map((k) => [`${k.id} · ${esc(k.nombre)}`, k.sinDato ? "—" : pct(k.avance, 1), pct(k.meta, k.meta % 1 ? 1 : 0), k.estado.texto]), "Ver todos en una tabla")}
        ${fuente("indicadores")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Verifícalo ======================= */
  const ENLACES = [
    { clave: "presupuesto", ic: "billetera", nombre: "Consulta Amigable (MEF)", url: "https://www.mef.gob.pe/es/seguimiento-de-la-ejecucion-presupuestal-consulta-amigable", que: "Presupuesto y gasto de todas las entidades públicas, actualizado a diario.", ruta: ["Consulta de ejecución del gasto", "Nivel de gobierno: Gobiernos locales", "Áncash → Huaraz → M.D. de Independencia"] },
    { clave: "proyectos", ic: "carpeta", nombre: "Invierte.pe – Consulta de inversiones (MEF)", url: "https://www.gob.pe/917-consultar-las-inversiones-registradas-por-entidades-publicas", que: "Todos los proyectos de inversión, con su costo, fase y avance.", ruta: ["Consulta avanzada de inversiones", "Ubicación: Áncash → Huaraz → Independencia", "Filtra por año o estado"] },
    { clave: "obras", ic: "obra", nombre: "Infobras (Contraloría)", url: "https://infobras.contraloria.gob.pe/", que: "Ficha de cada obra pública con fotos, residente, supervisor y si está paralizada. Aquí las obras salen del MEF; en Infobras puedes ver el detalle.", ruta: ["Buscar obras", "Áncash, Huaraz, Independencia"] },
    { clave: "contrataciones", ic: "contrato", nombre: "Datos abiertos del OECE (SEACE)", url: "https://www.gob.pe/14272-acceder-al-portal-de-datos-abiertos-del-oece", que: "Contrataciones públicas desde 2018, descargables.", ruta: ["Portal de datos abiertos", "Entidad: Municipalidad Distrital de Independencia - Huaraz"] },
    { clave: "indicadores", ic: "medidor", nombre: "Programa de Incentivos (MEF)", url: "https://www.mef.gob.pe/es/incentivos-para-gobiernos-locales-y-regionales/programa-de-incentivos-a-la-mejora-de-la-gestion-municipal?id=3489", que: "Compromisos del año y resultados de cada municipalidad.", ruta: ["Comunicados y resultados", "Busca la municipalidad en los anexos"] },
    { clave: "datosabiertos", ic: "enlace", nombre: "Plataforma Nacional de Datos Abiertos", url: "https://www.datosabiertos.gob.pe/", que: "Conjuntos de datos del Estado en CSV (MEF, OECE y otros).", ruta: ["Busca por tema o institución", "Descarga el CSV"] },
  ];
  function vVerificalo() {
    return `
      ${encabezado("Verifícalo tú mismo", "Todo lo que ves aquí sale de portales públicos del Estado. Estos son los originales, por si quieres revisar o profundizar.")}
      <div class="grid grid-3">
        ${ENLACES.map((e, i) => `<div class="card link-card ${i % 2 ? "card-purple" : "card-neon"}">
            <h2>${ico(e.ic)} ${esc(e.nombre)}</h2><p class="what">${esc(e.que)}</p>
            <ul>${e.ruta.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
            <a class="btn ${i % 2 ? "" : "btn-g"}" href="${e.url}" target="_blank" rel="noopener">Abrir portal oficial ${ico("enlace")}</a></div>`).join("")}
      </div>
      <div class="info section">Esta página se actualiza sola una vez por semana. Los portales oficiales pueden tener datos más recientes.</div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Glosario ======================= */
  const GLOSARIO = [
    ["MEF (Ministerio de Economía y Finanzas)", "El ministerio que administra el presupuesto del Estado. Publica cuánto tiene y cuánto gasta cada municipalidad, sus proyectos de inversión y el Programa de Incentivos."],
    ["Consulta Amigable", "Herramienta del MEF para ver el presupuesto y el gasto de cualquier entidad pública, día a día. De ahí sale el módulo de Presupuesto."],
    ["Invierte.pe", "Sistema del MEF donde se registran todos los proyectos de inversión pública, con su costo, su estado y su avance. De ahí salen los módulos de Proyectos y Obras."],
    ["Ubigeo", "Código del INEI que identifica cada lugar del Perú. El del distrito de Independencia (Huaraz) es 020105; con él se filtran los datos para no mezclarlos con otros distritos del mismo nombre."],
    ["PIA (Presupuesto Institucional de Apertura)", "Es el presupuesto con el que la municipalidad empieza el año, aprobado antes del 1 de enero.", "Es como el sueldo que sabes que vas a recibir al inicio del año."],
    ["PIM (Presupuesto Institucional Modificado)", "Es el presupuesto actualizado: el PIA más las transferencias y cambios que llegan durante el año. Con él se mide cuánto se ha gastado.", "Si a tu sueldo le sumas un bono, el total es tu PIM."],
    ["Devengado", "Es el gasto ya realizado: la municipalidad recibió el bien, el servicio o el avance de obra y reconoce que debe pagarlo. Es la cifra que se usa para decir «cuánto se gastó».", "Compraste algo y ya te lo entregaron, aunque el pago salga después."],
    ["Avance de ejecución", "Devengado dividido entre el PIM, en porcentaje. Dice qué parte del presupuesto del año ya se usó."],
    ["Proyecto de inversión", "Una obra o intervención para crear o mejorar un servicio público (agua, pistas, colegios). Debe registrarse en Invierte.pe."],
    ["CUI (Código Único de Inversiones)", "El número con que se identifica un proyecto en Invierte.pe. Con él puedes buscarlo en los portales oficiales."],
    ["IOARR", "Inversiones pequeñas de optimización, ampliación marginal, reposición o rehabilitación. Son más simples que un proyecto completo."],
    ["Fase de formulación y evaluación", "El proyecto se está estudiando: se diseña y se decide si conviene. Todavía no se construye."],
    ["Fase de ejecución", "El proyecto ya se está construyendo o implementando."],
    ["Fase de funcionamiento", "El proyecto terminó y el servicio ya está en uso."],
    ["Expediente técnico", "El documento con los planos, costos y especificaciones para construir una obra."],
    ["Avance físico", "Qué porcentaje de la obra está construido. Es distinto del avance financiero (cuánto dinero se gastó)."],
    ["Plazo vencido", "Obra cuya fecha prevista de término ya pasó y todavía no llega al 100 % de avance físico. Puede estar atrasada o paralizada; el detalle está en Infobras."],
    ["Obra paralizada", "Una obra que dejó de avanzar, por ejemplo por problemas con el contratista, falta de presupuesto o arbitrajes. La Contraloría lo reporta en Infobras."],
    ["Infobras", "Sistema de la Contraloría donde las entidades deben reportar el avance de sus obras."],
    ["SEACE / OECE", "El SEACE es el sistema donde se registran las compras del Estado. Lo administra el OECE (antes OSCE)."],
    ["Proceso desierto", "Un proceso de compra en el que nadie se presentó o ninguna oferta cumplió; hay que convocarlo de nuevo."],
    ["Programa de Incentivos (PI)", "Programa del MEF que da dinero extra a las municipalidades que cumplen ciertas metas cada año (por ejemplo, prevenir la anemia o cobrar el impuesto predial)."],
    ["Impuesto predial", "Impuesto anual que pagan los dueños de casas y terrenos a su municipalidad."],
    ["Indicador (KPI)", "Una medida que compara lo logrado con una meta, para saber si la gestión va bien."],
    ["Fecha de corte", "El día hasta el que llegan los datos mostrados. Lo que pasó después aparecerá en la próxima actualización."],
  ];
  const stGlos = { q: "" };
  function vGlosario() {
    const q = norm(stGlos.q);
    const items = GLOSARIO.filter(([t, d]) => !q || norm(t + " " + d).includes(q));
    return `
      ${encabezado("Glosario", "Las palabras técnicas de esta página, explicadas en simple.")}
      <div class="filters"><label class="field grow">Buscar un término<input type="search" data-f="q" value="${esc(stGlos.q)}" placeholder="Ej.: devengado"></label></div>
      <div class="gloss">${items.map(([t, d, ej]) => `<details><summary>${esc(t)}</summary><p>${esc(d)}</p>${ej ? `<p class="ej">Ejemplo: ${esc(ej)}</p>` : ""}</details>`).join("") || '<p class="empty">No encontramos ese término.</p>'}</div>
      ${pie()}`;
  }


  /* ======================= SALUD ======================= */
  const esSalud = (k) => k.seccion === "salud" || k.id === "KPI-03";
  const kpiAnemia = () => { const k = D.indicadores.items.find((x) => x.id === "KPI-03"); return k ? kpiCalculo(k) : null; };
  const ESTAB = () => D.establecimientos?.items || [];
  const CATEGORIA_TXT = {
    "I-1": "Puesto de salud (sin médico)", "I-2": "Puesto de salud con médico", "I-3": "Centro de salud sin internamiento",
    "I-4": "Centro de salud con internamiento", "II-1": "Hospital (nivel II-1)", "II-2": "Hospital (nivel II-2)", "II-E": "Establecimiento especializado (II-E)",
    "III-1": "Hospital (nivel III-1)", "III-2": "Instituto especializado (III-2)", "III-E": "Establecimiento especializado (III-E)",
  };

  /* Temas de salud que el Estado registra por distrito. "pasos" = avance de la conexión (se verifica uno por uno). */
  const PASOS = ["Fuente oficial identificada", "Se puede descargar por distrito", "Conectado a la actualización semanal", "Cifras validadas con la fuente oficial"];
  const TEMAS_SALUD = [
    { id: "gasto", ic: "billetera", titulo: "Gasto municipal en salud", corto: "Presupuesto y gasto de la municipalidad en la función Salud.",
      mide: "Cuánto dinero asigna la municipalidad a la función Salud cada año (PIM) y cuánto llega a gastar (devengado).",
      importa: "Muestra qué prioridad le da la gestión municipal a la salud con su propio presupuesto.",
      quien: "Es solo el dinero de la municipalidad. El gasto del MINSA y del Gobierno Regional en los centros de salud del distrito no aparece aquí.",
      fuente: "MEF – Consulta Amigable", url: "https://apps5.mineco.gob.pe/transparencia/Navegador/default.aspx", frecuencia: "Diaria (se toma semanal)", pasos: 4,
      verificado: "Comparado con la Consulta Amigable del MEF el 4 de diciembre de 2026 (año 2024): coinciden el PIA, el PIM y el devengado de la municipalidad y de la función Salud." },
    { id: "vigilancia", ic: "alerta", titulo: "Infecciones respiratorias", corto: "Casos semanales de IRA y neumonías notificados.",
      mide: "Casos notificados de infecciones respiratorias agudas (IRA) y de neumonías en menores de 5 años y mayores de 60, por semana epidemiológica.",
      importa: "Sirve como alerta temprana, por ejemplo en temporada de heladas o de lluvias, cuando suben los casos en niños y adultos mayores.",
      quien: "Solo cuenta a quienes llegaron a atenderse y fueron notificados. El distrito registrado es el «lugar probable de infección», que no siempre coincide con donde vive la persona.",
      fuente: "MINSA – CDC, datos abiertos de vigilancia de IRA", url: "https://www.datosabiertos.gob.pe/dataset/vigilancia-epidemiologica-de-infecciones-respiratorias-agudas-ira", frecuencia: "Semanal", pasos: 2, validado: true,
      verificado: "Recontado el 23 de diciembre de 2026 con el archivo oficial del CDC (datos_abiertos_vigilancia_iras_2000_2025.csv): coinciden, año por año de 2018 a 2025, los casos de IRA, las neumonías y las defunciones del ubigeo 020105." },
    { id: "nutricion", ic: "corazon", titulo: "Nutrición infantil", corto: "Desnutrición crónica, anemia y sobrepeso en menores de 5 años.",
      mide: "Porcentaje de niños menores de 5 años con desnutrición crónica (talla baja para su edad), desnutrición aguda, sobrepeso y anemia.",
      importa: "La desnutrición y la anemia en los primeros años dejan secuelas en el crecimiento y el aprendizaje que no se recuperan después.",
      quien: "Son niños atendidos en los establecimientos del MINSA del distrito. Puede incluir a vecinos de Huaraz u otros distritos y no incluye a quienes se atienden en EsSalud o en clínicas.",
      fuente: "INS – SIEN-HIS, Excel «Indicadores Niños» (Base de Datos HIS-Minsa)", url: "https://www.gob.pe/institucion/ins/informes-publicaciones", frecuencia: "Mensual (acumulado del año)", pasos: 2, manual: true, validado: true },
    { id: "vacunas", sinArchivo: "Solo tablero", ic: "check", titulo: "Vacunación", corto: "Niños con el esquema regular de vacunas completo.",
      mide: "Porcentaje de niños que recibieron todas las vacunas que les tocan para su edad (esquema regular).",
      importa: "Una cobertura baja deja al distrito expuesto a brotes de sarampión, tos convulsiva u otras enfermedades prevenibles.",
      nota: "El MINSA solo la muestra en un tablero para ver en pantalla, sin archivo descargable. Por eso aún no podemos traer las cifras automáticamente.",
      quien: "Se cuentan las vacunas puestas en cada establecimiento, frente a una población estimada. Por eso a veces el porcentaje pasa del 100 %: llegan niños de otros distritos.",
      fuente: "MINSA – REUNIS, inmunizaciones: esquema regular (tablero)", url: "https://www.minsa.gob.pe/reunis/?op=2&niv=9", frecuencia: "Mensual", pasos: 1 },
    { id: "nacimientos", sinArchivo: "Solo tablero", ic: "personas", titulo: "Nacimientos y niños registrados", corto: "Bebés nacidos y niños menores de 6 años en el Padrón Nominal.",
      mide: "Nacimientos registrados con el Certificado de Nacido Vivo (CNV) y niños menores de 6 años inscritos en el Padrón Nominal del distrito.",
      importa: "El Padrón Nominal es la lista que usa la municipalidad para programar visitas, vacunas y controles; si un niño no está, puede quedarse sin atención.",
      quien: "Muchos bebés de Independencia nacen en hospitales de Huaraz: hay que fijarse si el dato va por lugar de nacimiento o por domicilio de la madre. El Padrón depende de que las familias actualicen su dirección.",
      nota: "El MINSA solo muestra los nacimientos (CNV) y el Padrón Nominal en tableros y consultas en pantalla, sin archivo descargable por distrito.",
      fuente: "MINSA – Tablero CNV en línea y Padrón Nominal (REUNIS)", url: "https://www.minsa.gob.pe/reunis/?op=1&niv=1", frecuencia: "Mensual", pasos: 1 },
    { id: "sis", sinArchivo: "Sin datos recientes", ic: "personas", titulo: "Asegurados al SIS", corto: "Personas del distrito con Seguro Integral de Salud.",
      mide: "Número de personas afiliadas al Seguro Integral de Salud (SIS), por grupo de edad.",
      importa: "Indica cuántos vecinos pueden atenderse gratis en los establecimientos públicos.",
      quien: "Se cuenta según el distrito que figura en la afiliación (la dirección declarada), que puede estar desactualizada.",
      nota: "El SIS publicó el Excel de asegurados por distrito hasta diciembre de 2022. Desde entonces solo publica boletines y un tablero (Compendio Estadístico 2021-2025), sin archivo por distrito. Lo conectaremos si vuelve a publicarlo.",
      fuente: "SIS – Boletín y Compendio Estadístico (tablero)", url: "https://www.gob.pe/institucion/sis/informes-publicaciones", frecuencia: "Sin publicación por distrito desde 2022", pasos: 1 },
    { id: "defunciones", ic: "reloj", titulo: "Defunciones", corto: "Fallecimientos de vecinos del distrito por año y edad.",
      mide: "Número de fallecimientos de personas que vivían en el distrito, registrados con certificado de defunción, por año, sexo y grupo de edad.",
      importa: "Ayuda a ver a qué edad fallece la población, cuántas muertes son por causas externas (accidentes, violencia) y a detectar aumentos inusuales.",
      quien: "Se cuenta por el domicilio de la persona fallecida, aunque haya muerto en un hospital de Huaraz u otro lugar. Solo incluye defunciones con certificado en el SINADEF; los últimos meses se completan con retraso.",
      fuente: "MINSA – SINADEF (datos abiertos)", url: "https://www.datosabiertos.gob.pe/dataset/informaci%C3%B3n-de-fallecidos-del-sistema-inform%C3%A1tico-nacional-de-defunciones-sinadef-ministerio", frecuencia: "Mensual (se toma semanal)", pasos: 2, validado: true,
      verificado: "Recontado el 23 de diciembre de 2026 con el archivo oficial del SINADEF: coinciden, año por año de 2018 a 2024, las defunciones de personas con domicilio en el distrito." },
    { id: "atenciones", sinArchivo: "Solo tablero", ic: "barras", titulo: "Atenciones y enfermedades frecuentes", corto: "Principales motivos de consulta.",
      mide: "Las enfermedades y motivos de consulta más frecuentes en los establecimientos del distrito (morbilidad en consulta externa).",
      importa: "Muestra qué problemas de salud llevan más a la gente al centro de salud.",
      quien: "Son atenciones, no personas: una misma persona puede contarse varias veces. Incluye pacientes que vienen de otros distritos.",
      nota: "La morbilidad por establecimiento del distrito solo aparece en tableros del REUNIS; no hay un archivo público por distrito para descargar.",
      fuente: "MINSA – REUNIS, prestaciones (tableros)", url: "https://www.minsa.gob.pe/reunis/", frecuencia: "Anual", pasos: 1 },
  ];
  const temaPorId = (id) => TEMAS_SALUD.find((t) => t.id === id);
  // Datos ya conectados por tema (null si aún no llegan)
  const salPres = () => {
    const P = D.presupuesto?.anios || {};
    const filas = Object.keys(P).map(Number).sort((a, b) => a - b).map((a) => {
      const f = (P[a].porFuncion || []).find((x) => norm(x.nombre) === "salud");
      return P[a].porFuncion ? { anio: a, pim: f?.pim || 0, dev: f?.devengado || 0, pimTotal: P[a].pim, devTotal: P[a].devengado } : null;
    }).filter(Boolean);
    return filas.length ? filas : null;
  };
  const DATOS_TEMA = { gasto: salPres, vigilancia: () => (D.vigilancia?.anios ? D.vigilancia : null), nutricion: () => (D.nutricion?.anios ? D.nutricion : null), defunciones: () => (D.defunciones?.anios ? D.defunciones : null) };
  const conDatos = (t) => !!(DATOS_TEMA[t.id] && DATOS_TEMA[t.id]());
  const pasosDe = (t) => (conDatos(t) && !t.manual ? Math.max(t.pasos, 3) : t.pasos);
  // "validado": las cifras ya se compararon con la fuente oficial (último paso), aunque la carga sea manual
  const hecho = (t, i) => i < pasosDe(t) || (!!t.validado && conDatos(t) && i === PASOS.length - 1);
  const hechos = (t) => PASOS.filter((_, i) => hecho(t, i)).length;
  // Sin datos: "Solo tablero" (el Estado no publica archivo por distrito) o el estado propio del tema
  const estadoTema = (t) => (conDatos(t) ? (pasosDe(t) >= 4 || (t.validado && conDatos(t)) ? "Con datos" : "Con datos · en validación") : t.sinArchivo || "En verificación");
  function temaCard(t) {
    return `<a class="card prox prox-link" href="#salud-tema-${t.id}"><span class="q-ico">${ico(t.ic)}</span><div><h2>${esc(t.titulo)} <span class="tag ${conDatos(t) ? "tag-real" : ""}">${estadoTema(t)}</span></h2><p class="sub" style="margin:4px 0 0">${esc(t.corto)}</p><div class="fuente-line" style="margin-top:8px">Fuente: ${esc(t.fuente)}</div><span class="prox-ir">Ver módulo →</span></div></a>`;
  }

  function vPortada() {
    const P = D.presupuesto, ult = Math.max(...Object.keys(P.anios).map(Number)), a = P.anios[ult];
    const an = kpiAnemia(), n = ESTAB().length;
    const contratos = D.contrataciones.items.filter((c) => c.estado === "Contratado" || c.estado === "Adjudicado").length;
    return `
      <section class="portada">
        <div class="portada-head rv">
          <div class="brand-mark grande" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" stroke="#1c1c26" stroke-width="4" fill="none"/><circle class="ring-arc" cx="20" cy="20" r="17" stroke="#2cb67d" stroke-width="4" fill="none" pathLength="100" stroke-dasharray="62 100" stroke-linecap="round"/><circle class="ring-arc" style="--i:2" cx="20" cy="20" r="11" stroke="#38bdf8" stroke-width="3" fill="none" pathLength="100" stroke-dasharray="30 100" stroke-linecap="round"/></svg>IC</div>
          <h1>Independencia en cifras</h1>
          <p>Datos públicos del distrito de Independencia (Huaraz), explicados en simple. Elige qué quieres revisar.</p>
          ${chipActualizacion()}
        </div>
        <div class="puertas">
          <a class="puerta puerta-gestion rv" href="#gestion">
            <span class="puerta-ico">${ico("billetera")}</span>
            <span class="puerta-txt"><span class="puerta-titulo">Gestión municipal</span><span class="puerta-sub">Presupuesto, proyectos, obras, contrataciones e indicadores de la municipalidad.</span></span>
            <span class="puerta-cifras"><span><b>${solesCorto(a.pim)}</b> presupuesto ${ult}</span><span><b>${num(contratos)}</b> contratos desde 2018</span></span>
            <span class="puerta-ir">Entrar →</span>
          </a>
          <a class="puerta puerta-salud rv" href="#salud">
            <span class="puerta-ico">${ico("corazon")}</span>
            <span class="puerta-txt"><span class="puerta-titulo">Independencia Salud</span><span class="puerta-sub">Anemia infantil, establecimientos de salud en un mapa y más indicadores de salud del distrito.</span></span>
            <span class="puerta-cifras">${an ? `<span><b>${pct(an.avance, 1)}</b> niños sin anemia</span>` : ""}<span><b>${n ? num(n) : "—"}</b> establecimientos</span></span>
            <span class="puerta-ir">Entrar →</span>
          </a>
        </div>
        ${pie()}
      </section>`;
  }

  function vSalud() {
    const an = kpiAnemia(), est = ESTAB();
    const porCat = Object.entries(est.reduce((acc, e) => ((acc[e.categoria || "Sin categoría"] = (acc[e.categoria || "Sin categoría"] || 0) + 1), acc), {})).sort((a, b) => b[1] - a[1]);
    const coloresCat = [C.azul, C.verde, C.morado, C.ambar];
    return `
      ${encabezado("Independencia Salud", "Indicadores de salud del distrito con datos reales del MINSA y del MEF. Cada dato indica de dónde sale y hasta qué fecha llega.")}
      ${an ? `<div class="grid grid-hero">
        <div class="card card-salud">
          <div class="hero">
            ${anillo({ pct: an.avance, tam: 150, grosor: 10, color: "#38bdf8", meta: an.meta, dentro: `<span class="big" style="font-size:26px">${pct(an.avance, 1)}</span><span class="small">sin anemia</span>`, etiqueta: `${pct(an.avance, 1)} de niños sin anemia` })}
            <div>
              <p class="plain">De <b class="c">${num(an.den)} niños</b> de 6 a 12 meses que la municipalidad visita, <b class="c">${num(an.num)}</b> no tienen anemia. La meta del MEF era <b class="c">${pct(an.meta)}</b>: ${an.avance >= an.meta ? "se cumplió" : "no se cumplió"}.</p>
              <div class="tags">${tagTipo(an.tipo)}<span class="tag">${esc(an.periodo || "")}</span><a class="tag" href="#salud-anemia">Ver detalle →</a></div>
            </div>
          </div>
        </div>
        <div class="card">
          <h2>${ico("medidor")} ¿Qué significa?</h2>
          <p class="sub" style="margin-bottom:8px">La anemia en bebés afecta su crecimiento y aprendizaje. Se mide con un análisis de hemoglobina en el centro de salud.</p>
          ${progresos([{ nombre: "Niños sin anemia", valor: an.num, etiqueta: num(an.num) }, { nombre: "Niños con anemia", valor: an.den - an.num, etiqueta: num(an.den - an.num) }], { max: an.den })}
        </div>
      </div>` : ""}

      <div class="grid grid-4 section">
        ${an ? cifra({ label: "Niños evaluados", valor: num(an.den), nota: "6 a 12 meses, con visitas", icono: "personas", p: 100, color: "#38bdf8", i: 0 }) : ""}
        ${an ? cifra({ label: "Sin anemia", valor: num(an.num), nota: `${pct(an.avance, 1)} del total`, icono: "corazon", p: an.avance, color: C.verde, i: 1 }) : ""}
        ${cifra({ label: "Establecimientos de salud", valor: est.length ? num(est.length) : "—", nota: est.length ? "en el distrito" : "Se cargan en la próxima actualización", icono: "casa", p: 100, color: "#38bdf8", i: 2 })}
        ${cifra({ label: "Con ubicación en el mapa", valor: est.length ? num(est.filter((e) => e.lat).length) : "—", nota: "tienen coordenadas", icono: "lupa", p: est.length ? (est.filter((e) => e.lat).length / est.length) * 100 : 0, color: C.morado, i: 3 })}
      </div>

      <div class="grid grid-2 section">
        <div class="card">
          <h2>${ico("casa")} Establecimientos por tipo</h2>
          <p class="sub">Según su categoría en el registro nacional (RENIPRESS).</p>
          ${porCat.length ? dona(porCat.map(([c, v], i) => ({ nombre: CATEGORIA_TXT[c] ? `${c} · ${CATEGORIA_TXT[c]}` : c, valor: v, color: coloresCat[i] || C.azul })), { centro: num(est.length), sub: "establecimientos" }) : '<p class="empty">Los establecimientos se cargarán con la próxima actualización automática.</p>'}
          <a class="btn btn-c" href="#salud-establecimientos" style="margin-top:14px">Ver en el mapa ${ico("enlace")}</a>
        </div>
        <div class="card">
          <h2>${ico("lupa")} ¿Qué quieres revisar?</h2>
          <p class="sub">Entra a cada tema de salud.</p>
          <nav class="modulos salud" aria-label="Temas de salud">
            <a href="#salud-anemia"><span class="q-ico">${ico("corazon")}</span><span class="q-title">Anemia infantil</span><span class="q-sub">Niños de 6 a 12 meses</span></a>
            <a href="#salud-establecimientos"><span class="q-ico">${ico("casa")}</span><span class="q-title">Establecimientos</span><span class="q-sub">Mapa y lista</span></a>
            ${TEMAS_SALUD.filter(conDatos).map((t) => `<a href="#salud-tema-${t.id}"><span class="q-ico">${ico(t.ic)}</span><span class="q-title">${esc(t.titulo)}</span><span class="q-sub">${esc(t.corto)}</span></a>`).join("")}
            <a href="#salud-temas"><span class="q-ico">${ico("barras")}</span><span class="q-title">Temas de salud</span><span class="q-sub">Vacunas, nutrición, SIS…</span></a>
            <a href="#salud-leer"><span class="q-ico">${ico("lupa")}</span><span class="q-title">Cómo leer los datos</span><span class="q-sub">¿De quién es cada cifra?</span></a>
            <a href="#salud-glosario"><span class="q-ico">${ico("libro")}</span><span class="q-title">Glosario</span><span class="q-sub">Hemoglobina, IPRESS…</span></a>
            <a href="#salud-fuentes"><span class="q-ico">${ico("enlace")}</span><span class="q-title">Fuentes</span><span class="q-sub">De dónde sale cada dato</span></a>
          </nav>
        </div>
      </div>

      <h2 class="seccion-titulo">Más temas de salud</h2>
      <p class="sub" style="margin:-6px 0 10px">Lo que el MINSA y otras entidades registran por distrito. Cada módulo se conecta y se verifica uno por uno con su fuente oficial.</p>
      <a class="info section salto" href="#salud-leer" style="margin-bottom:14px;text-decoration:none"><span><b>Antes de leer los datos:</b> no todos cuentan solo a vecinos de Independencia (algunos cuentan atenciones o personas de otros distritos). <u>Ver cómo leerlos →</u></span></a>
      <div class="grid grid-3">
        ${TEMAS_SALUD.filter((t) => !conDatos(t)).map(temaCard).join("")}
      </div>
      ${pie()}`;
  }

  function vAnemia() {
    const an = kpiAnemia();
    if (!an) return `${encabezado("Anemia infantil", "")}<p class="empty">Sin datos.</p>`;
    return `
      ${encabezado("Anemia infantil", "Cuántos bebés de 6 a 12 meses del distrito están sin anemia, según el análisis de hemoglobina de los centros de salud.")}
      <div class="grid grid-hero">
        <div class="card card-salud">
          <div class="hero">
            ${anillo({ pct: an.avance, tam: 170, grosor: 11, color: "#38bdf8", meta: an.meta, dentro: `<span class="big" style="font-size:28px">${pct(an.avance, 1)}</span><span class="small">sin anemia<br>meta ${pct(an.meta)}</span>`, etiqueta: `${pct(an.avance, 1)} sin anemia; meta ${pct(an.meta)}` })}
            <div>
              <p class="plain"><b class="c">${num(an.num)} de ${num(an.den)}</b> niños evaluados no tienen anemia. ${an.avance >= an.meta ? `Supera la meta del MEF (${pct(an.meta)}) por <b class="c">${nf1.format(an.avance - an.meta)} puntos</b>.` : `Le faltan ${nf1.format(an.meta - an.avance)} puntos para la meta.`}</p>
              <div class="tags">${estadoChip(an.estado.tipo, an.estado.texto)}${an.resultadoOficial ? estadoChip(an.resultadoOficial === "CUMPLE" ? "ok" : "crit", `Resultado oficial: ${an.resultadoOficial === "CUMPLE" ? "cumple" : "no cumple"}`) : ""}${tagTipo(an.tipo)}</div>
            </div>
          </div>
        </div>
        <div class="card">
          <h2>${ico("check")} Cómo se mide</h2>
          <ul class="lista-simple">
            <li><b>Quiénes:</b> los niños de 6 a 12 meses que la municipalidad tiene asignados para visitas domiciliarias.</li>
            <li><b>Cómo:</b> con el análisis de hemoglobina (tamizaje) que se registra en el sistema HIS-MINSA del centro de salud.</li>
            <li><b>Cuándo:</b> el MEF lo verifica una vez al año, dentro del Programa de Incentivos.</li>
          </ul>
        </div>
      </div>
      <div class="info section"><div>Este dato no incluye a <b>todos</b> los niños del distrito: solo a los que están en el programa de visitas domiciliarias. No es una encuesta, son registros de los establecimientos de salud.${D.nutricion ? ` Para la anemia de todos los niños de 6 a 35 meses atendidos en el distrito, mira <a href="#salud-tema-nutricion">Nutrición infantil</a>.` : ""}</div></div>
      <div class="card section">
        <h2>${ico("enlace")} Fuente y vigencia</h2>
        <div class="kpi-calc">${esc(an.etiquetaNum)}: ${num(an.num)} · ${esc(an.etiquetaDen)}: ${num(an.den)} · Cálculo: ${esc(an.calculo)}<br>Fuente: ${an.enlace ? `<a href="${esc(an.enlace)}" target="_blank" rel="noopener">${esc(an.fuente)}</a>` : esc(an.fuente)}<br>${esc(an.estadoFuente || "")}<br>Próxima publicación del MEF: marzo-abril 2027 (PI 2026).</div>
      </div>
      ${pie()}`;
  }

  const stEst = { q: "", cat: "" };
  let mapa = null;
  function vEstablecimientos() {
    const est = ESTAB();
    const cats = [...new Set(est.map((e) => e.categoria || "Sin categoría"))].sort();
    const lista = est.filter((e) => !stEst.cat || (e.categoria || "Sin categoría") === stEst.cat)
      .filter((e) => !stEst.q || norm(`${e.nombre} ${e.institucion} ${e.direccion}`).includes(norm(stEst.q)));
    return `
      ${encabezado("Establecimientos de salud", "Dónde atenderse en el distrito de Independencia: postas, centros de salud, clínicas y consultorios registrados.")}
      ${est.length ? `
      <div class="filters">
        <label class="field">Categoría<select data-f="cat"><option value="">Todas</option>${cats.map((c) => `<option value="${esc(c)}" ${c === stEst.cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label class="field grow">Buscar<input type="search" data-f="q" value="${esc(stEst.q)}" placeholder="Nombre, institución o dirección…"></label>
      </div>
      <div class="card card-salud"><div id="mapa" class="mapa" role="region" aria-label="Mapa de establecimientos"></div>
        <p class="sub" style="margin:10px 0 0">${num(lista.filter((e) => e.lat).length)} de ${num(lista.length)} tienen ubicación registrada. Toca un punto para ver su nombre.</p>
        <p class="sub" style="margin:6px 0 0">Todos están registrados en el distrito de Independencia. El distrito no es solo la parte urbana al norte de Huaraz: también incluye caseríos de la Cordillera Negra (como Atipayan o Huayawillca) y de la Cordillera Blanca (como Llupa o Unchus). Los puntos son las coordenadas que registró el MINSA.</p></div>
      <div class="card section">
        <h2>${ico("casa")} Lista (${num(lista.length)})</h2>
        <div class="tbl-wrap"><table class="tabla-procesos tabla-est">
          <thead><tr><th>Categoría</th><th>Establecimiento</th><th>Institución</th><th>Dirección</th><th class="num">Mapa</th></tr></thead>
          <tbody>${lista.map((e) => `<tr><td>${esc(e.categoria || "—")}</td><td><b>${esc(e.nombre)}</b><div class="item-meta">${esc(CATEGORIA_TXT[e.categoria] || e.tipo || "")}</div></td><td>${esc(e.institucion || "—")}</td><td>${esc(e.direccion || "—")}</td><td class="num">${e.lat ? `<button class="btn btn-mini" data-ver="${e.lat},${e.lon}">Ver</button>` : "—"}</td></tr>`).join("")}</tbody>
        </table></div>
        ${tagTipo(D.establecimientos.tipo)}
        <div class="fuente-line">Fuente: <a href="https://www.datosabiertos.gob.pe/dataset/minsa-ipress" target="_blank" rel="noopener">MINSA – IPRESS (datos de SUSALUD)</a> · datos al ${fechaCorta(D.meta?.fuentes?.establecimientos?.corte || D.meta.ultimaActualizacion)} · Mapa © colaboradores de OpenStreetMap</div>
      </div>` : `<div class="card card-salud"><p class="plain">El registro de establecimientos se cargará con la <b class="c">próxima actualización automática</b>. Mientras tanto, puedes consultarlo en la <a href="https://www.datosabiertos.gob.pe/dataset/minsa-ipress" target="_blank" rel="noopener">fuente oficial</a>.</p></div>`}
      ${pie()}`;
  }

  // Leaflet se carga solo cuando se abre el mapa (no pesa en el resto de la página)
  function cargarLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    return new Promise((ok, mal) => {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
      css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="; css.crossOrigin = "";
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
      js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="; js.crossOrigin = "";
      js.onload = () => ok(window.L); js.onerror = mal;
      document.head.appendChild(js);
    });
  }
  function dibujarMapa() {
    const el = document.getElementById("mapa");
    if (!el) return;
    const pts = ESTAB().filter((e) => e.lat && (!stEst.cat || (e.categoria || "Sin categoría") === stEst.cat) && (!stEst.q || norm(`${e.nombre} ${e.institucion} ${e.direccion}`).includes(norm(stEst.q))));
    cargarLeaflet().then((L) => {
      if (mapa) { mapa.remove(); mapa = null; }
      mapa = L.map(el, { scrollWheelZoom: false }).setView([-9.512, -77.535], 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
      const capa = pts.map((e) => L.circleMarker([e.lat, e.lon], { radius: 8, color: "#050507", weight: 2, fillColor: "#38bdf8", fillOpacity: 0.95 })
        .bindPopup(`<b>${esc(e.nombre)}</b><br>${esc(e.categoria || "")} ${esc(CATEGORIA_TXT[e.categoria] || "")}<br>${esc(e.institucion || "")}<br>${esc(e.direccion || "")}`).addTo(mapa));
      if (capa.length) mapa.fitBounds(L.featureGroup(capa).getBounds().pad(0.2), { maxZoom: 16 });
    }).catch(() => { el.innerHTML = '<p class="empty">No se pudo cargar el mapa. Revisa tu conexión.</p>'; });
  }

  function vTemas() {
    const n = ESTAB().length, an = kpiAnemia();
    return `
      ${encabezado("Temas de salud en Independencia", "Todo lo que el Estado registra sobre la salud del distrito, en un solo lugar. Algunos temas ya tienen datos; los demás se están verificando con su fuente oficial.")}
      <h2 class="seccion-titulo">Ya disponibles</h2>
      <div class="grid grid-2">
        <a class="card card-salud prox prox-link" href="#salud-anemia"><span class="q-ico">${ico("corazon")}</span><div><h2>Anemia infantil <span class="tag tag-real">Con datos</span></h2><p class="sub" style="margin:4px 0 0">${an ? `${pct(an.avance, 1)} de los niños de 6 a 12 meses evaluados no tiene anemia.` : "Niños de 6 a 12 meses sin anemia."}</p><div class="fuente-line" style="margin-top:8px">Fuente: Programa de Incentivos (MEF/MINSA)</div><span class="prox-ir">Ver módulo →</span></div></a>
        <a class="card card-salud prox prox-link" href="#salud-establecimientos"><span class="q-ico">${ico("casa")}</span><div><h2>Establecimientos de salud <span class="tag ${n ? "tag-real" : ""}">${n ? "Con datos" : "En la próxima actualización"}</span></h2><p class="sub" style="margin:4px 0 0">${n ? `${num(n)} establecimientos registrados, en un mapa.` : "Postas, centros de salud y clínicas en un mapa."}</p><div class="fuente-line" style="margin-top:8px">Fuente: MINSA – IPRESS (SUSALUD)</div><span class="prox-ir">Ver módulo →</span></div></a>
        ${TEMAS_SALUD.filter(conDatos).map(temaCard).join("")}
      </div>
      <h2 class="seccion-titulo">Sin archivo descargable por distrito</h2>
      <p class="sub" style="margin:-6px 0 12px">El Estado solo los muestra en tableros para ver en pantalla, o dejó de publicarlos por distrito. Cada módulo enlaza a la fuente oficial.</p>
      <div class="grid grid-3">${TEMAS_SALUD.filter((t) => !conDatos(t)).map(temaCard).join("") || '<p class="empty">Todos los temas ya tienen datos.</p>'}</div>
      <div class="info section"><div>¿Por qué no todos tienen números todavía? Porque solo mostramos cifras <b>descargadas de la fuente oficial y revisadas</b>. Si una fuente solo tiene un tablero para ver en pantalla, el módulo lo indica y enlaza a ella. <a href="#salud-leer">Cómo leer los datos →</a></div></div>
      ${pie()}`;
  }

  function vTema(id) {
    const t = temaPorId(id);
    if (!t) return `${encabezado("Tema no encontrado", "")}<p class="empty">Vuelve a <a href="#salud-temas">Temas de salud</a>.</p>`;
    if (conDatos(t) && VISTAS_TEMA[id]) return VISTAS_TEMA[id](t);
    return `
      ${encabezado(t.titulo, t.corto)}
      <div class="grid grid-hero">
        <div class="card card-salud">
          <div class="hero">
            ${anillo({ pct: (hechos(t) / PASOS.length) * 100, tam: 150, grosor: 10, color: "#38bdf8", dentro: `<span class="big" style="font-size:26px">${hechos(t)}/${PASOS.length}</span><span class="small">pasos</span>`, etiqueta: `${hechos(t)} de ${PASOS.length} pasos de conexión` })}
            <div>
              <p class="plain"><b class="c">¿Qué mide?</b> ${esc(t.mide)}</p>
              <p class="sub" style="margin-top:8px"><b>¿Por qué importa?</b> ${esc(t.importa)}</p>
              <div class="tags"><span class="tag">${estadoTema(t)}</span><span class="tag">Frecuencia: ${esc(t.frecuencia)}</span></div>
            </div>
          </div>
        </div>
        <div class="card">
          <h2>${ico("check")} Avance de la conexión</h2>
          ${pasosLista(t)}
        </div>
      </div>
      ${t.nota ? `<p class="sub section">${ico("alerta")} ${esc(t.nota)}</p>` : ""}
      <div class="info section"><div><b>¿De quién son estos datos?</b><br>${esc(t.quien)} <a href="#salud-leer">Más sobre cómo leerlos →</a></div></div>
      <div class="card link-card card-salud section">
        <h2>${ico("enlace")} Fuente oficial</h2>
        <p class="what">${esc(t.fuente)}. Mientras se conecta, puedes revisar las cifras directamente en la fuente.</p>
        <a class="btn btn-c" href="${esc(t.url)}" target="_blank" rel="noopener">Abrir fuente oficial ${ico("enlace")}</a>
      </div>
      <p class="sub section">No mostramos cifras de este tema hasta descargarlas de la fuente y revisarlas, para no publicar números aproximados.</p>
      ${pie()}`;
  }

  const pasosLista = (t) => `<ul class="pasos">${PASOS.map((p, i) => `<li class="${hecho(t, i) ? "hecho" : ""}"><span class="paso-ico" aria-hidden="true">${hecho(t, i) ? "✓" : i + 1}</span>${esc(p)}<span class="sr-only">${hecho(t, i) ? " (hecho)" : " (pendiente)"}</span></li>`).join("")}</ul>`;
  const bloqueQuien = (t, extra = "") => `<div class="info section"><div><b>¿De quién son estos datos?</b><br>${esc(t.quien)} ${extra}<a href="#salud-leer">Más sobre cómo leerlos →</a></div></div>`;
  const bloqueVerificacion = (t) => `<div class="grid grid-2 section">
        <div class="card"><h2>${ico("check")} Avance de la verificación</h2>${pasosLista(t)}<p class="sub" style="margin-top:10px">${t.verificado ? esc(t.verificado) : "Falta comparar estas cifras con la fuente oficial. Si encuentras una diferencia, avísanos."}</p></div>
        <div class="card link-card card-salud"><h2>${ico("enlace")} Verifícalo en la fuente</h2><p class="what">${esc(t.fuente)}</p><a class="btn btn-c" href="${esc(t.url)}" target="_blank" rel="noopener">Abrir fuente oficial ${ico("enlace")}</a></div>
      </div>`;

  const stGastoS = { anio: null };
  function vGastoSalud(t) {
    const F = salPres(), ult = F[F.length - 1];
    const a = F.find((f) => f.anio === Number(stGastoS.anio)) || ult;
    const avance = a.pim ? (a.dev / a.pim) * 100 : 0, peso = a.pimTotal ? (a.pim / a.pimTotal) * 100 : 0;
    return `
      ${encabezado(t.titulo, "Cuánto presupuesto pone la municipalidad en la función Salud y cuánto llega a gastar cada año.")}
      <div class="filters"><label class="field">Año<select data-f="anio">${F.slice().reverse().map((f) => `<option value="${f.anio}" ${f.anio === a.anio ? "selected" : ""}>${f.anio}</option>`).join("")}</select></label></div>
      <div class="grid grid-hero">
        <div class="card card-salud"><div class="hero">
          ${anillo({ pct: avance, tam: 150, grosor: 10, color: "#38bdf8", dentro: `<span class="big" style="font-size:26px">${pct(avance, 1)}</span><span class="small">gastado</span>`, etiqueta: `${pct(avance, 1)} del presupuesto de salud gastado en ${a.anio}` })}
          <div><p class="plain">En <b class="c">${a.anio}</b> la municipalidad tuvo <b class="c">${soles(a.pim)}</b> para Salud y gastó <b class="c">${soles(a.dev)}</b>${a.anio === ult.anio ? " hasta ahora" : ""}.</p>
          <p class="sub" style="margin-top:8px">Es el <b>${pct(peso, 1)}</b> de todo su presupuesto (${solesCorto(a.pimTotal)}).</p>
          <div class="tags"><span class="tag tag-real">Dato real</span><span class="tag">MEF · función Salud</span></div></div>
        </div></div>
        <div class="card"><h2>${ico("billetera")} ${a.anio} en cifras</h2>
          ${progresos([{ nombre: "Presupuesto para salud (PIM)", valor: a.pim, etiqueta: solesCorto(a.pim) }, { nombre: "Gastado (devengado)", valor: a.dev, etiqueta: solesCorto(a.dev) }], { max: Math.max(a.pim, a.dev) || 1 })}
        </div>
      </div>
      <div class="card section"><h2>${ico("barras")} Presupuesto para salud por año</h2><p class="sub">PIM de la función Salud de la municipalidad.</p>
        ${grafico({ datos: F.map((f) => ({ etiqueta: String(f.anio), valor: f.pim })), formato: soles, formatoEje: solesCorto, colEtiqueta: "Año", colValor: "PIM salud", aria: "Presupuesto municipal para salud por año", ejeAncho: 66 })}
      </div>
      ${bloqueQuien(t)}
      ${bloqueVerificacion(t)}
      ${pie()}`;
  }

  const stVig = { anio: null };
  function vVigilancia(t) {
    const V = D.vigilancia, anios = Object.keys(V.anios).map(Number).sort((x, y) => x - y), ultA = anios[anios.length - 1];
    const sel = anios.includes(Number(stVig.anio)) ? Number(stVig.anio) : ultA, d = V.anios[sel];
    const neu = d.neumonias_men5 + d.neumonias_60mas, hosp = d.hospitalizados_men5 + d.hospitalizados_60mas, def = d.defunciones_men5 + d.defunciones_60mas;
    const sems = d.semanas.length, pico = d.semanas.reduce((m, v, i) => (v > d.semanas[m] ? i : m), 0);
    return `
      ${encabezado(t.titulo, "Casos de infecciones respiratorias agudas (IRA) y neumonías notificados por los establecimientos de salud, con el distrito como lugar probable de infección.")}
      <div class="filters"><label class="field">Año<select data-f="anio">${anios.slice().reverse().map((x) => `<option value="${x}" ${x === sel ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
      <p class="sub" style="margin:-4px 0 14px">${ico("reloj")} El último archivo publicado por el MINSA llega hasta la <b>semana ${V.anios[ultA].semanas.length} de ${ultA}</b>. Cuando publique ${ultA + 1}, aparecerá aquí solo.</p>
      <div class="grid grid-4">
        ${cifra({ label: "Casos de IRA (sin neumonía)", valor: num(d.ira_no_neumonia), nota: `${sems} semanas notificadas`, icono: "alerta", p: 100, color: "#38bdf8", i: 0 })}
        ${cifra({ label: "Neumonías", valor: num(neu), nota: `${num(d.neumonias_men5)} en < 5 años · ${num(d.neumonias_60mas)} en 60+`, icono: "corazon", p: 100, color: C.morado, i: 1 })}
        ${cifra({ label: "Hospitalizados por neumonía", valor: num(hosp), nota: "menores de 5 y mayores de 60", icono: "casa", p: 100, color: C.ambar, i: 2 })}
        ${cifra({ label: "Fallecidos por neumonía", valor: num(def), nota: "menores de 5 y mayores de 60", icono: "reloj", p: 100, color: C.azul, i: 3 })}
      </div>
      <div class="card section"><h2>${ico("barras")} Casos de IRA por semana · ${sel}</h2><p class="sub">La semana con más casos fue la <b>${pico + 1}</b> (${num(d.semanas[pico])} casos).</p>
        ${grafico({ tipo: "area", datos: d.semanas.map((v, i) => ({ etiqueta: String(i + 1), etiquetaLarga: `Semana ${i + 1}`, valor: v })), formato: num, formatoEje: num, colEtiqueta: "Semana", colValor: "Casos de IRA", aria: `Casos de IRA por semana en ${sel}`, ejeAncho: 40 })}
      </div>
      <div class="card section"><h2>${ico("medidor")} Casos de IRA por año</h2>
        ${grafico({ datos: anios.map((x) => ({ etiqueta: String(x), valor: V.anios[x].ira_no_neumonia })), formato: num, formatoEje: num, colEtiqueta: "Año", colValor: "Casos de IRA", aria: "Casos de IRA por año", ejeAncho: 48, alto: 200 })}
      </div>
      ${bloqueQuien(t, "Incluye solo los casos atendidos y notificados; muchos resfríos leves no llegan al centro de salud. ")}
      ${bloqueVerificacion(t)}
      ${pie()}`;
  }
  const stNut = { anio: null };
  function vNutricion(t) {
    const N = D.nutricion, anios = Object.keys(N.anios).map(Number).sort((x, y) => x - y);
    const sel = anios.includes(Number(stNut.anio)) ? Number(stNut.anio) : anios[anios.length - 1], d = N.anios[sel];
    const e5 = d.en5.independencia, a3 = d.an3.independencia, a5 = d.an5.independencia;
    const comp = (clave, campo) => [["Independencia", "independencia"], ["Distrito de Huaraz", "huaraz"], ["Región Áncash", "ancash"], ["Perú (MINSA)", "peru"]]
      .filter(([, k]) => d[clave][k]).map(([n, k]) => ({ nombre: n, valor: d[clave][k][campo], etiqueta: pct(d[clave][k][campo], 1), tip: `${n}: ${num(d[clave][k][campo.replace("Pct", "")] ?? 0)} de ${num(d[clave][k].evaluados)} evaluados` }));
    const tope = (clave, campo) => Math.max(...["independencia", "huaraz", "ancash", "peru"].map((k) => d[clave][k]?.[campo] || 0)) * 1.15;
    return `
      ${encabezado(t.titulo, `Estado nutricional y anemia de los niños atendidos en los establecimientos del distrito · ${esc(d.periodo)} ${d.anio}.`)}
      ${anios.length > 1 ? `<div class="filters"><label class="field">Año<select data-f="anio">${anios.slice().reverse().map((x) => `<option value="${x}" ${x === sel ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>` : ""}
      <div class="grid grid-4">
        ${cifra({ label: "Desnutrición crónica (< 5 años)", valor: pct(e5.dcPct, 1), nota: `${num(e5.dc)} de ${num(e5.evaluados)} niños evaluados`, icono: "medidor", p: e5.dcPct, color: "#38bdf8", i: 0 })}
        ${cifra({ label: "Anemia (6 a 35 meses)", valor: pct(a3.anemiaPct, 1), nota: `${num(a3.anemia)} de ${num(a3.evaluados)} evaluados`, icono: "corazon", p: a3.anemiaPct, color: C.morado, i: 1 })}
        ${cifra({ label: "Sobrepeso (< 5 años)", valor: pct(e5.sobrepesoPct, 1), nota: `${num(e5.sobrepeso)} niños · obesidad ${pct(e5.obesidadPct, 1)}`, icono: "barras", p: e5.sobrepesoPct, color: C.ambar, i: 2 })}
        ${cifra({ label: "Desnutrición aguda (< 5 años)", valor: pct(e5.agudaPct, 1), nota: `${num(e5.aguda)} niños (peso bajo para su talla)`, icono: "alerta", p: e5.agudaPct, color: C.azul, i: 3 })}
      </div>
      <div class="grid grid-2 section">
        <div class="card"><h2>${ico("medidor")} Desnutrición crónica en menores de 5 años</h2><p class="sub">Porcentaje de niños con talla baja para su edad. Pasa el cursor para ver los casos.</p>
          ${progresos(comp("en5", "dcPct"), { max: tope("en5", "dcPct") })}</div>
        <div class="card"><h2>${ico("corazon")} Anemia en niños de 6 a 35 meses</h2><p class="sub">Porcentaje con hemoglobina baja, según puntos de corte de la OMS 2024.</p>
          ${progresos(comp("an3", "anemiaPct"), { max: tope("an3", "anemiaPct") })}</div>
      </div>
      <div class="grid grid-2 section">
        <div class="card"><h2>${ico("corazon")} ¿Qué tan fuerte es la anemia? (6 a 35 meses)</h2>
          ${dona([{ nombre: "Leve", valor: a3.leve, color: "#38bdf8" }, { nombre: "Moderada", valor: a3.moderada, color: C.morado }, { nombre: "Severa", valor: a3.severa, color: C.ambar }], { centro: num(a3.anemia), sub: "con anemia" })}</div>
        <div class="card"><h2>${ico("personas")} Más datos del periodo</h2>
          <ul class="lista-simple">
            <li><b>Anemia de 6 a 59 meses:</b> ${pct(a5.anemiaPct, 1)} (${num(a5.anemia)} de ${num(a5.evaluados)} evaluados).</li>
            <li><b>Desnutrición crónica en menores de 3 años:</b> ${pct(d.en3.independencia.dcPct, 1)} (${num(d.en3.independencia.dc)} de ${num(d.en3.independencia.evaluados)}).</li>
            <li><b>Periodo:</b> ${esc(d.periodo)} ${d.anio}, acumulado. El INS publica un Excel nuevo cada mes.</li>
          </ul>
          <p class="sub" style="margin-top:8px">¿Y el dato de <a href="#salud-anemia">Anemia infantil</a>? Es otro indicador: mide a los bebés de 6 a 12 meses del programa de visitas domiciliarias, para el Programa de Incentivos del MEF. Por eso los números no coinciden.</p>
        </div>
      </div>
      ${bloqueQuien(t, "Se cuenta por el distrito del establecimiento de salud, no por el domicilio del niño. ")}
      <div class="grid grid-2 section">
        <div class="card"><h2>${ico("check")} Avance de la verificación</h2>${pasosLista(t)}<p class="sub" style="margin-top:10px">Las cifras salen del Excel oficial del INS (${esc(d.archivo || "Indicadores Niños")}). El 23 de diciembre de 2026 se revisaron fila por fila con el Excel de septiembre de 2026 y coinciden la anemia y la desnutrición crónica. Aún no se descarga sola: cuando el INS publique un mes nuevo, se procesa con <code>scripts/fuente_sien.py</code>.</p></div>
        <div class="card link-card card-salud"><h2>${ico("enlace")} Verifícalo en la fuente</h2><p class="what">${esc(t.fuente)}. Busca la hoja «Anemia 6-35m x DISTRITO» o «EN 0-59m x DISTRITO» y la fila de ubigeo 20105.</p><a class="btn btn-c" href="${esc(t.url)}" target="_blank" rel="noopener">Abrir publicaciones del INS ${ico("enlace")}</a></div>
      </div>
      ${pie()}`;
  }
  const stDef = { anio: null };
  function vDefunciones(t) {
    const F = D.defunciones, anios = Object.keys(F.anios).map(Number).sort((x, y) => x - y), ultA = anios[anios.length - 1];
    const ultMesDe = (x) => F.anios[x].meses.reduce((m, v, i) => (v > 0 ? i : m), 0);
    const finA = ultMesDe(ultA), incompleto = (x) => x === ultA && finA < 11;
    const porDefecto = incompleto(ultA) && anios.length > 1 ? anios[anios.length - 2] : ultA;
    const sel = anios.includes(Number(stDef.anio)) ? Number(stDef.anio) : porDefecto, d = F.anios[sel];
    const may = (d.edad["60 a 79 años"] || 0) + (d.edad["80 años a más"] || 0), parcial = incompleto(sel);
    return `
      ${encabezado(t.titulo, "Fallecimientos de personas que vivían en el distrito de Independencia, registrados en el SINADEF.")}
      <div class="filters"><label class="field">Año<select data-f="anio">${anios.slice().reverse().map((x) => `<option value="${x}" ${x === sel ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
      <p class="sub" style="margin:-4px 0 14px">${ico("reloj")} El último archivo publicado por el MINSA llega hasta <b>${MESES_LARGOS[finA]} de ${ultA}</b>.${parcial ? ` Por eso ${sel} está incompleto.` : ""} Cuando publique datos más recientes, se actualizará aquí.</p>
      <div class="grid grid-4">
        ${cifra({ label: `Defunciones en ${sel}`, valor: num(d.total), nota: parcial ? `solo hasta ${MESES_LARGOS[finA]}` : "año completo", icono: "reloj", p: 100, color: "#38bdf8", i: 0 })}
        ${cifra({ label: "De 60 años a más", valor: pct(d.total ? (may / d.total) * 100 : 0, 0), nota: `${num(may)} personas`, icono: "personas", p: d.total ? (may / d.total) * 100 : 0, color: C.morado, i: 1 })}
        ${cifra({ label: "Menores de 5 años", valor: num((d.edad["Menores de 1 año"] || 0) + (d.edad["1 a 4 años"] || 0)), nota: `${num(d.edad["Menores de 1 año"] || 0)} menores de 1 año`, icono: "corazon", p: 100, color: C.ambar, i: 2 })}
        ${cifra({ label: "Por causas externas", valor: num(d.violentas), nota: "accidentes, violencia u otras", icono: "alerta", p: 100, color: C.azul, i: 3 })}
      </div>
      <div class="grid grid-2 section">
        <div class="card"><h2>${ico("personas")} Por grupo de edad · ${sel}</h2>
          ${progresos(Object.entries(d.edad).map(([n, v]) => ({ nombre: n, valor: v, etiqueta: num(v) })))}</div>
        <div class="card"><h2>${ico("personas")} Por sexo · ${sel}</h2>
          ${dona(Object.entries(d.sexo).map(([n, v], i) => ({ nombre: n, valor: v, color: ["#38bdf8", C.morado, C.ambar][i] })), { centro: num(d.total), sub: "defunciones" })}</div>
      </div>
      <div class="card section"><h2>${ico("barras")} Defunciones por año</h2>
        ${grafico({ datos: anios.map((x) => ({ etiqueta: String(x) + (incompleto(x) ? "*" : ""), etiquetaLarga: String(x), valor: F.anios[x].total })), formato: num, formatoEje: num, colEtiqueta: "Año", colValor: "Defunciones", aria: "Defunciones por año", ejeAncho: 40, alto: 200 })}
        ${finA < 11 ? `<p class="sub">* ${ultA}: solo hasta ${MESES_LARGOS[finA]}.</p>` : ""}
      </div>
      ${bloqueQuien(t)}
      ${bloqueVerificacion(t)}
      ${pie()}`;
  }
  const VISTAS_TEMA = { gasto: vGastoSalud, vigilancia: vVigilancia, nutricion: vNutricion, defunciones: vDefunciones };

  const LEER = [
    ["personas", "Atendidos no es lo mismo que vecinos", "Muchos datos de salud se cuentan en el establecimiento: vienen de quienes se atendieron ahí, que pueden ser de Huaraz u otros distritos. Y no incluyen a los vecinos que se atienden en EsSalud, en clínicas o que no van al centro de salud."],
    ["casa", "¿Lugar de atención, de residencia o de infección?", "Un nacimiento o una defunción puede registrarse donde ocurrió (a menudo un hospital de Huaraz) o donde vive la persona. En enfermedades vigiladas se anota el «lugar probable de infección». Cada módulo indica cuál usa."],
    ["barras", "Atenciones no son personas", "Si un niño va tres veces al centro de salud, son tres atenciones. Por eso las cifras de consultas suelen ser mayores que la población."],
    ["medidor", "Porcentajes que pasan del 100 %", "Algunas coberturas (como vacunas) se calculan frente a una población estimada. Si llegan niños de otros distritos, el resultado puede superar el 100 %: no es un error, es la forma de cálculo."],
    ["check", "Registros, no encuestas", "Estos datos salen de los sistemas donde se registra cada atención (HIS-MINSA, SINADEF, SIS). No son encuestas como la ENDES, que estima resultados para toda la región con una muestra."],
    ["reloj", "Fechas reales y fechas programadas", "En proyectos y obras, muchas fechas de Invierte.pe son programadas (lo que se planea), no lo que ya pasó. Por eso no mostramos como obras las que empiezan en el futuro."],
    ["alerta", "Datos preliminares", "Los últimos meses suelen estar incompletos y se corrigen después (por ejemplo, defunciones o casos notificados). Una cifra puede cambiar en la siguiente actualización."],
  ];
  function vLeer() {
    return `
      ${encabezado("Cómo leer los datos", "Una guía corta para no sacar conclusiones equivocadas con las cifras de salud.")}
      <div class="card card-salud">
        <h2>${ico("lupa")} Antes de sacar una conclusión, pregúntate</h2>
        <ol class="lista-simple preguntas"><li><b>¿Quiénes</b> están contados? ¿Vecinos, atendidos, afiliados?</li><li><b>¿Dónde</b> se registró? ¿Donde vive, donde se atendió o donde se infectó?</li><li><b>¿Cuándo?</b> ¿Qué periodo cubre y hasta qué fecha llega?</li><li><b>¿Es final o preliminar?</b> ¿Puede cambiar en la próxima actualización?</li></ol>
      </div>
      <div class="grid grid-2 section">
        ${LEER.map(([ic, t, d]) => `<div class="card prox"><span class="q-ico">${ico(ic)}</span><div><h2>${esc(t)}</h2><p class="sub" style="margin:4px 0 0">${esc(d)}</p></div></div>`).join("")}
      </div>
      ${pie()}`;
  }

  const GLOSARIO_SALUD = [
    ["MINSA (Ministerio de Salud)", "El ministerio que dirige la salud pública en el país. Publica en datos abiertos los establecimientos, las defunciones y la vigilancia de enfermedades."],
    ["INS (Instituto Nacional de Salud)", "Organismo del MINSA que, entre otras tareas, vigila el estado nutricional de niños y gestantes. Publica cada cierto tiempo el Excel de nutrición y anemia por distrito."],
    ["CDC (Centro Nacional de Epidemiología)", "Centro Nacional de Epidemiología, Prevención y Control de Enfermedades del MINSA. Registra cada semana los casos de enfermedades como las infecciones respiratorias."],
    ["SUSALUD", "Superintendencia Nacional de Salud: supervisa a los establecimientos y lleva el registro oficial de IPRESS que usa el mapa."],
    ["Anemia", "Falta de hemoglobina en la sangre. En bebés afecta el crecimiento, la energía y el aprendizaje.", "Por eso se da hierro (gotas o jarabe) desde los 4 meses."],
    ["Hemoglobina", "Proteína de la sangre que lleva el oxígeno. Si está baja, hay anemia."],
    ["Tamizaje de hemoglobina", "Análisis rápido (una gota de sangre del dedo o talón) que se hace en el centro de salud para saber si el niño tiene anemia."],
    ["HIS-MINSA", "Sistema donde los establecimientos del Ministerio de Salud registran cada atención. De ahí sale el dato de anemia."],
    ["Visitas domiciliarias", "Visitas que hacen actores sociales de la municipalidad a las casas para orientar a las familias sobre alimentación y consumo de hierro."],
    ["Programa de Incentivos (PI)", "Programa del MEF que da dinero extra a las municipalidades que cumplen metas, por ejemplo reducir la anemia."],
    ["IPRESS", "Institución Prestadora de Servicios de Salud: cualquier establecimiento que atiende pacientes (posta, centro de salud, hospital, clínica, consultorio)."],
    ["RENIPRESS", "Registro Nacional de IPRESS, a cargo de SUSALUD. Si un establecimiento no está ahí, no es formal."],
    ["Categoría I-1 a I-4", "Primer nivel de atención: I-1 y I-2 son puestos de salud; I-3 e I-4 son centros de salud (el I-4 tiene camas de internamiento)."],
    ["Categoría II y III", "Hospitales y establecimientos especializados, para casos más complejos."],
    ["SIS", "Seguro Integral de Salud: seguro público y gratuito para quienes no tienen otro seguro."],
    ["Desnutrición crónica", "Cuando un niño tiene una talla más baja de la que corresponde a su edad, por falta de buena alimentación o enfermedades repetidas."],
    ["IRA", "Infección respiratoria aguda: resfríos, faringitis, bronquitis y otras infecciones de la nariz, garganta o pulmones."],
    ["EDA", "Enfermedad diarreica aguda: diarreas de pocos días, frecuentes en niños pequeños."],
    ["Semana epidemiológica", "Forma de contar el año en 52 semanas para comparar los casos de enfermedades de una semana a otra."],
    ["Esquema regular de vacunación", "Lista de vacunas que debe recibir cada niño según su edad, definida por el MINSA."],
    ["CNV", "Certificado de Nacido Vivo: documento que se llena al nacer un bebé y permite registrarlo en RENIEC."],
    ["Padrón Nominal", "Lista de niños menores de 6 años del distrito, con su DNI y dirección, que actualiza la municipalidad."],
    ["SINADEF", "Sistema Informático Nacional de Defunciones: donde se registran los certificados de defunción."],
    ["SIEN", "Sistema de Información del Estado Nutricional, del INS: reúne peso, talla y hemoglobina de niños y gestantes."],
    ["Morbilidad", "Las enfermedades que tiene una población; en consulta externa, los motivos por los que la gente se atiende."],
    ["REUNIS", "Repositorio Único Nacional de Información en Salud, del MINSA: reúne tableros y bases de datos de salud."],
  ];
  const stGlosS = { q: "" };
  function vSaludGlosario() {
    const q = norm(stGlosS.q);
    const items = GLOSARIO_SALUD.filter(([t, d]) => !q || norm(t + " " + d).includes(q));
    return `
      ${encabezado("Glosario de salud", "Las palabras de esta sección, explicadas en simple.")}
      <div class="filters"><label class="field grow">Buscar un término<input type="search" data-f="q" value="${esc(stGlosS.q)}" placeholder="Ej.: hemoglobina"></label></div>
      <div class="gloss">${items.map(([t, d, ej]) => `<details><summary>${esc(t)}</summary><p>${esc(d)}</p>${ej ? `<p class="ej">${esc(ej)}</p>` : ""}</details>`).join("") || '<p class="empty">No encontramos ese término.</p>'}</div>
      ${pie()}`;
  }

  function vSaludFuentes() {
    const an = kpiAnemia();
    const F = [
      { ic: "corazon", nombre: "Resultados del Programa de Incentivos – indicador 1.1 (MEF/MINSA)", url: an?.enlace || "https://www.mef.gob.pe/", que: "Niños de 6 a 12 meses sin anemia, por municipalidad. Se publica una vez al año.", estado: "Conectado · anual" },
      { ic: "casa", nombre: "MINSA – IPRESS (datos de SUSALUD)", url: "https://www.datosabiertos.gob.pe/dataset/minsa-ipress", que: "Registro de establecimientos de salud con su categoría, institución, dirección y coordenadas.", estado: "Conectado · se revisa cada semana" },
      { ic: "billetera", nombre: "MEF – Consulta Amigable (función Salud)", url: "https://apps5.mineco.gob.pe/transparencia/Navegador/default.aspx", que: "Presupuesto y gasto de la municipalidad en la función Salud.", estado: "Validado" },
      { ic: "alerta", nombre: "MINSA – CDC, vigilancia de IRA (datos abiertos)", url: "https://www.datosabiertos.gob.pe/dataset/vigilancia-epidemiologica-de-infecciones-respiratorias-agudas-ira", que: "Casos notificados de infecciones respiratorias por semana y distrito (archivo hasta 2025).", estado: "Conectado" },
      { ic: "corazon", nombre: "INS – SIEN-HIS, Excel «Indicadores Niños»", url: "https://www.gob.pe/institucion/ins/informes-publicaciones", que: "Desnutrición, sobrepeso y anemia de niños atendidos, por distrito del establecimiento. Se carga a mano cada mes.", estado: "Conectado" },
      { ic: "reloj", nombre: "MINSA – SINADEF (datos abiertos)", url: "https://www.datosabiertos.gob.pe/dataset/informaci%C3%B3n-de-fallecidos-del-sistema-inform%C3%A1tico-nacional-de-defunciones-sinadef-ministerio", que: "Defunciones por domicilio (archivo hasta mayo de 2024). Se carga a mano: el servidor del MINSA no permite la descarga desde GitHub.", estado: "Conectado" },
      { ic: "check", nombre: "MINSA – REUNIS (tableros)", url: "https://www.minsa.gob.pe/reunis/", que: "Vacunación (esquema regular), nacimientos (CNV), Padrón Nominal y morbilidad: solo tableros para ver en pantalla, sin archivo por distrito.", estado: "Solo tablero" },
      { ic: "personas", nombre: "SIS – Estadísticas de asegurados", url: "https://www.gob.pe/institucion/sis/colecciones/informes-publicaciones", que: "Asegurados por distrito: publicado solo hasta diciembre de 2022.", estado: "Desactualizado" },
    ];
    return `
      ${encabezado("Fuentes de salud", "De dónde sale cada dato de esta sección. Todo es información pública del Estado peruano.")}
      <div class="grid grid-2">
        ${F.map((e) => `<div class="card link-card card-salud"><h2>${ico(e.ic)} ${esc(e.nombre)}</h2><p class="what">${esc(e.que)}</p><div class="tags" style="margin-top:0"><span class="tag ${/^(Conectado|Validado)/.test(e.estado) ? "tag-real" : ""}">${esc(e.estado)}</span></div><a class="btn btn-c" href="${esc(e.url)}" target="_blank" rel="noopener">Abrir fuente oficial ${ico("enlace")}</a></div>`).join("")}
      </div>
      ${pie()}`;
  }

  /* ======================= menú por sección ======================= */
  const NAV = {
    gestion: [["gestion", "casa", "Resumen"], ["presupuesto", "billetera", "Presupuesto y gasto"], ["proyectos", "carpeta", "Proyectos de inversión"], ["obras", "obra", "Obras"], ["contrataciones", "contrato", "Contrataciones"], ["indicadores", "medidor", "Indicadores"], ["verificalo", "enlace", "Verifícalo tú mismo"], ["glosario", "libro", "Glosario"]],
    salud: [["salud", "corazon", "Resumen de salud"], ["salud-anemia", "check", "Anemia infantil"], ["salud-establecimientos", "casa", "Establecimientos"], ["salud-temas", "barras", "Temas de salud"], ["salud-leer", "lupa", "Cómo leer los datos"], ["salud-glosario", "libro", "Glosario"], ["salud-fuentes", "enlace", "Fuentes"]],
  };
  const seccionDe = (ruta) => (ruta === "inicio" ? "inicio" : ruta.startsWith("salud") ? "salud" : "gestion");
  let seccionPintada = null;
  function pintarMenu(seccion) {
    const clave = seccion + ":" + TEMAS_SALUD.filter(conDatos).map((t) => t.id).join(",");
    if (clave === seccionPintada) return;
    seccionPintada = clave;
    document.body.dataset.seccion = seccion;
    const volver = `<li style="--i:0"><a href="#inicio" data-ruta="inicio" class="nav-volver">${ico("casa")}Inicio</a></li>`;
    const otra = seccion === "salud" ? ["gestion", "billetera", "Ir a Gestión municipal"] : ["salud", "corazon", "Ir a Independencia Salud"];
    let html;
    if (seccion === "inicio") html = `<li style="--i:0"><a href="#inicio" data-ruta="inicio">${ico("casa")}Inicio</a></li><li style="--i:1"><a href="#gestion" data-ruta="gestion">${ico("billetera")}Gestión municipal</a></li><li style="--i:2"><a href="#salud" data-ruta="salud">${ico("corazon")}Independencia Salud</a></li>`;
    const items = seccion === "salud" ? NAV.salud.slice(0, 3).concat(TEMAS_SALUD.filter(conDatos).map((t) => [`salud-tema-${t.id}`, t.ic, t.titulo]), NAV.salud.slice(3)) : NAV[seccion];
    if (seccion !== "inicio") html = volver + `<li class="nav-grupo" style="--i:1">${seccion === "salud" ? "Independencia Salud" : "Gestión municipal"}</li>` + items.map(([r, ic, t], i) => `<li style="--i:${i + 2}"><a href="#${r}" data-ruta="${r}">${ico(ic)}${t}</a></li>`).join("") + `<li class="nav-otra" style="--i:${items.length + 2}"><a href="#${otra[0]}" data-ruta="${otra[0]}">${ico(otra[1])}${otra[2]}</a></li>`;
    document.getElementById("nav").innerHTML = html;
    document.getElementById("nav-movil").innerHTML = html;
  }

  /* ======================= enrutador ======================= */
  const RUTAS = {
    inicio: [vPortada, null], gestion: [vInicio, null],
    salud: [vSalud, null], "salud-anemia": [vAnemia, null], "salud-establecimientos": [vEstablecimientos, stEst], "salud-temas": [vTemas, null], "salud-leer": [vLeer, null], "salud-glosario": [vSaludGlosario, stGlosS], "salud-fuentes": [vSaludFuentes, null],
    presupuesto: [vPresupuesto, stPres], proyectos: [vProyectos, stProy], obras: [vObras, stObras],
    contrataciones: [vContrataciones, stCont], indicadores: [vIndicadores, null], verificalo: [vVerificalo, null], glosario: [vGlosario, stGlos],
  };
  const TITULOS = { inicio: "Inicio", gestion: "Gestión municipal", salud: "Independencia Salud", "salud-anemia": "Anemia infantil", "salud-establecimientos": "Establecimientos de salud", "salud-glosario": "Glosario de salud", "salud-fuentes": "Fuentes de salud", "salud-temas": "Temas de salud", "salud-leer": "Cómo leer los datos", presupuesto: "Presupuesto", proyectos: "Proyectos", obras: "Obras", contrataciones: "Contrataciones", indicadores: "Indicadores", verificalo: "Verifícalo", glosario: "Glosario" };
  const ST_TEMA = { gasto: stGastoS, vigilancia: stVig, nutricion: stNut, defunciones: stDef };
  TEMAS_SALUD.forEach((t) => { RUTAS[`salud-tema-${t.id}`] = [() => vTema(t.id), ST_TEMA[t.id] || null]; TITULOS[`salud-tema-${t.id}`] = t.titulo; });
  const rutaActual = () => (location.hash.slice(1) in RUTAS ? location.hash.slice(1) : "inicio");

  let tAnim;
  function render({ mantenerFoco, animar } = {}) {
    const ruta = rutaActual(), [fn] = RUTAS[ruta];
    pintarMenu(seccionDe(ruta));
    if (mapa && ruta !== "salud-establecimientos") { mapa.remove(); mapa = null; }
    const activo = document.activeElement;
    const foco = mantenerFoco && activo?.dataset?.f ? { f: activo.dataset.f, pos: activo.selectionStart } : null;
    graficos.clear();
    try { vista.innerHTML = fn(); } catch (e) { console.error(e); vista.innerHTML = `<p class="empty">No se pudo mostrar esta sección porque faltan datos. Intenta más tarde.</p>`; }
    if (animar && !reducirMovimiento) {
      vista.classList.add("animar");
      vista.querySelectorAll(".page-head, .filters, .card, .info, .modulos a, .gloss details, .foot, .puerta").forEach((el, i) => { el.classList.add("rv"); el.style.setProperty("--i", Math.min(i, 12)); });
      clearTimeout(tAnim);
      tAnim = setTimeout(() => vista.classList.remove("animar"), 3000);
    } else if (!animar) vista.classList.remove("animar");
    dibujarTodos();
    if (ruta === "salud-establecimientos") dibujarMapa();
    if (animar && !reducirMovimiento) contarNumeros();
    document.querySelectorAll("#nav a, #nav-movil a").forEach((a) => (a.dataset.ruta === (ruta.startsWith("salud-tema-") && !conDatos(temaPorId(ruta.slice(11)) || {}) ? "salud-temas" : ruta) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    document.title = `${TITULOS[ruta]} · Independencia en cifras (demo académica)`;
    if (foco) { const el = vista.querySelector(`[data-f="${foco.f}"]`); if (el) { el.focus(); if (foco.pos != null && el.setSelectionRange) el.setSelectionRange(foco.pos, foco.pos); } }
  }

  let tBusq;
  vista.addEventListener("input", (e) => {
    const f = e.target.dataset.f, st = RUTAS[rutaActual()][1];
    if (!f || !st) return;
    const v = e.target.value;
    st[f] = ["desde", "hasta", "anio", "tam"].includes(f) ? Number(v) : v;
    if (f === "desde" && st.hasta < st.desde) st.hasta = st.desde;
    if (f === "hasta" && st.desde > st.hasta) st.desde = st.hasta;
    if ("pag" in st) st.pag = 1;
    if (e.target.type === "search") { clearTimeout(tBusq); tBusq = setTimeout(() => render({ mantenerFoco: true }), 200); } else render({ mantenerFoco: true });
  });
  vista.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.estado != null) { stObras.estado = b.dataset.estado; stObras.pag = 1; render(); }
    const acc = b.dataset.accion;
    if (b.dataset.pag && !b.disabled) {
      const st = { proy: stProy, obras: stObras, cont: stCont }[b.dataset.lista];
      if (st) {
        st.pag = Number(b.dataset.pag); render();
        const caja = vista.querySelector(`[data-pager="${b.dataset.lista}"]`)?.closest(".card");
        if (caja) caja.scrollIntoView({ behavior: reducirMovimiento ? "auto" : "smooth", block: "start" });
      }
    }
    if (b.dataset.ver && mapa) { const [la, lo] = b.dataset.ver.split(",").map(Number); mapa.setView([la, lo], 17); document.getElementById("mapa").scrollIntoView({ behavior: reducirMovimiento ? "auto" : "smooth", block: "center" }); mapa.eachLayer((l) => { if (l.getLatLng && Math.abs(l.getLatLng().lat - la) < 1e-7 && Math.abs(l.getLatLng().lng - lo) < 1e-7) l.openPopup(); }); }
  });
  window.addEventListener("hashchange", () => { cerrarMenu(); render({ animar: true }); window.scrollTo(0, 0); vista.focus({ preventScroll: true }); });

  /* ======================= números que cuentan ======================= */
  function contarNumeros() {
    const datos = [...vista.querySelectorAll(".stat-value, .ring .big")].map((el) => {
      const txt = el.textContent, m = txt.match(/\d[\d,]*(\.\d+)?/);
      if (!m) return null;
      return { el, pre: txt.slice(0, m.index), post: txt.slice(m.index + m[0].length), valor: parseFloat(m[0].replace(/,/g, "")), dec: m[1] ? m[1].length - 1 : 0 };
    }).filter(Boolean);
    const f = (v, dec) => v.toLocaleString("es-PE", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now(), dur = 1000;
    (function paso(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      datos.forEach((d) => { d.el.textContent = d.pre + f(d.valor * e, d.dec) + d.post; });
      if (k < 1) requestAnimationFrame(paso);
    })(t0);
  }

  /* ======================= pantalla de entrada ======================= */
  function iniciarSplash() {
    const sp = document.getElementById("splash");
    if (!sp) return;
    let visto = false;
    try { visto = sessionStorage.getItem("ic-splash") === "1"; sessionStorage.setItem("ic-splash", "1"); } catch (e) {}
    if (visto || reducirMovimiento) { sp.remove(); return; }
    sp.addEventListener("click", () => { sp.classList.add("fuera"); setTimeout(() => sp.remove(), 320); });
    setTimeout(() => sp.remove(), 2150);
  }

  /* ======================= menú del celular ======================= */
  const overlay = document.getElementById("menu-movil"), btnAbrir = document.getElementById("abrir-menu");
  function abrirMenu() { overlay.classList.add("abierto"); btnAbrir.setAttribute("aria-expanded", "true"); document.body.style.overflow = "hidden"; (overlay.querySelector("a[aria-current]") || overlay.querySelector("a"))?.focus(); }
  function cerrarMenu() { if (!overlay.classList.contains("abierto")) return; overlay.classList.remove("abierto"); btnAbrir.setAttribute("aria-expanded", "false"); document.body.style.overflow = ""; }
  btnAbrir.addEventListener("click", abrirMenu);
  document.getElementById("cerrar-menu").addEventListener("click", () => { cerrarMenu(); btnAbrir.focus(); });
  overlay.addEventListener("click", (e) => { if (e.target.closest("a")) cerrarMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMenu(); });

  function pieLateral() {
    const m = D.meta;
    if (!m) return;
    const html = `Datos al <strong>${fechaCorta(m.ultimaActualizacion)}</strong><br>Próxima actualización: <strong>${fechaCorta(m.proximaActualizacion)}</strong>`;
    document.getElementById("actualizacion-lateral").innerHTML = html;
    document.getElementById("actualizacion-menu").innerHTML = html;
  }

  iniciarSplash();
  cargar().then(() => {
    const faltan = ARCHIVOS.filter((n) => !D[n]);
    if (faltan.length) { vista.innerHTML = `<p class="empty">No se pudieron cargar los datos (${faltan.join(", ")}). Si abriste el archivo directamente, usa un servidor local: <code>python -m http.server</code>.</p>`; return; }
    pieLateral();
    // que el filtro "Desde" empiece en el primer año que tiene cada fuente (sin aviso innecesario)
    stProy.desde = Math.max(stProy.desde, desdeDe("proyectos"));
    stObras.desde = Math.max(stObras.desde, desdeDe("obras"));
    stCont.desde = Math.max(stCont.desde, desdeDe("contrataciones"));
    setTimeout(() => render({ animar: true }), document.getElementById("splash") ? 1500 : 0);
  });
})();
