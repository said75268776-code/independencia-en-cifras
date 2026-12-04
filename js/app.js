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
  const pie = () => `<p class="foot">Demo académica elaborada en prácticas preprofesionales (UNASAM · DITT). No es un sitio oficial ni representa a la Municipalidad Distrital de Independencia. Toda la información proviene de portales públicos del Estado peruano; revisa siempre la fuente oficial en <a href="#verificalo">Verifícalo tú mismo</a>.</p>`;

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
      <circle class="ring-arc" style="--i:${i};color:${color}" cx="50" cy="50" r="${r}" stroke="currentColor" stroke-width="${grosor}" fill="none" pathLength="100" stroke-dasharray="${v} 100" stroke-linecap="round"/>${goal}</svg>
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
    const kpis = D.indicadores.items.map(kpiCalculo);
    const hist = aniosP.filter((x) => x >= ultimo - 8).sort().map((x) => {
      const v = P.anios[x];
      return { etiqueta: String(x), valor: (v.devengado / v.pim) * 100, destacar: x === ultimo, extra: `Gastado ${solesCorto(v.devengado)} de ${solesCorto(v.pim)}${x === ultimo ? " (año en curso)" : ""}` };
    });
    const MODS = [
      ["presupuesto", "billetera", "Presupuesto", "Cuánto hay y en qué se gasta"],
      ["proyectos", "carpeta", "Proyectos", `${num(proy.length)} proyectos de inversión`],
      ["obras", "obra", "Obras", "Avance de cada obra"],
      ["contrataciones", "contrato", "Contrataciones", `${num(contAnio.length)} contratos en ${ultimo}`],
      ["indicadores", "medidor", "Indicadores", `${kpis.length} metas con datos públicos`],
      ["glosario", "libro", "Glosario", "¿Qué es PIM, devengado…?"],
    ];

    return `
      ${encabezado("Independencia en cifras", "Cómo la Municipalidad Distrital de Independencia usa el dinero público: presupuesto, proyectos, obras y compras, explicado en simple.")}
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
  const stProy = { desde: 2017, hasta: ANIO_ACTUAL, fase: "", q: "", ver: 10 };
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
          ${lista.slice(0, stProy.ver).map((p) => { const f = fase(p.fase); return `
            <div class="item">
              <span class="item-ico" style="color:${f.color};border-color:${f.color}55">${ico("carpeta")}</span>
              <div><div class="item-title">${esc(p.nombre)}</div><div class="item-meta"><span>CUI ${esc(p.cui)}</span><span>${esc(p.funcion)}</span><span>Registrado en ${p.anio}</span></div></div>
              <div class="item-side"><div class="big">${solesCorto(p.costo)}</div>${estadoChip(f.est, f.corto)}</div>
              <div class="prog-row"><div class="prog-track"><div class="prog-fill ${p.fase === "Ejecución" ? "p" : ""}" style="width:${p.avanceFinanciero}%"></div></div><span>${pct(p.avanceFinanciero)}</span></div>
            </div>`; }).join("") || '<p class="empty">No hay proyectos con esos filtros.</p>'}
        </div>
        ${lista.length > stProy.ver ? `<div class="more"><button class="btn" data-accion="mas-proy">Ver 10 más (${num(lista.length - stProy.ver)} restantes)</button></div>` : ""}
        <div class="tags">${tagTipo(D.proyectos.tipo)}</div>
        ${fuente("proyectos")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Obras ======================= */
  const stObras = { desde: 2017, hasta: ANIO_ACTUAL, estado: "", q: "", ver: 10 };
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
          ${lista.slice(0, stObras.ver).map((o) => {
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
        ${lista.length > stObras.ver ? `<div class="more"><button class="btn" data-accion="mas-obras">Ver 10 más (${num(lista.length - stObras.ver)} restantes)</button></div>` : ""}
        ${fuente("obras")}
      </div>
      ${pie()}`;
  }

  /* ======================= MÓDULO: Contrataciones ======================= */
  const stCont = { desde: 2018, hasta: ANIO_ACTUAL, objeto: "", q: "", ver: 15 };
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
            <tbody>${lista.slice(0, stCont.ver).map((c) => `<tr data-tip="${esc(`${c.objeto} · ${c.proveedor}`)}"><td style="white-space:nowrap">${fechaCorta(c.fecha)}</td><td><span class="clamp3" title="${esc(c.descripcion)}">${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.descripcion)}</a>` : esc(c.descripcion)}</span><div class="item-meta">${esc(c.proveedor)}</div></td><td>${esc(c.objeto)}</td><td>${estadoChip(c.estado === "Desierto" || c.estado === "Sin resultado publicado" ? "warn" : c.estado === "Contratado" ? "ok" : "neutral", c.estado)}</td><td class="num">${c.monto ? soles(c.monto) : '<span class="item-meta">Por definir</span>'}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">Sin procesos con esos filtros.</td></tr>'}</tbody>
          </table></div>
          ${lista.length > stCont.ver ? `<div class="more"><button class="btn" data-accion="mas-cont">Ver 15 más (${num(lista.length - stCont.ver)} restantes)</button></div>` : ""}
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
    const ks = D.indicadores.items.map(kpiCalculo);
    const fmt = (k, v) => (k.etiquetaNum.includes("S/") ? soles(v) : num(v));
    const cuenta = (t) => ks.filter((k) => k.estado.tipo === t).length;
    return `
      ${encabezado("Indicadores", "Metas de gestión que se pueden medir con datos públicos del Estado, sin pedirle reportes a la municipalidad.")}
      <div class="grid grid-hero">
        <div class="card card-neon"><p class="plain">Se muestran <b>${ks.length} indicadores</b> que se calculan solo con información pública del MEF. El anillo muestra el avance y la <b class="p">rayita blanca</b>, la meta.</p>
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

  /* ======================= enrutador ======================= */
  const RUTAS = {
    inicio: [vInicio, null], presupuesto: [vPresupuesto, stPres], proyectos: [vProyectos, stProy], obras: [vObras, stObras],
    contrataciones: [vContrataciones, stCont], indicadores: [vIndicadores, null], verificalo: [vVerificalo, null], glosario: [vGlosario, stGlos],
  };
  const TITULOS = { inicio: "Inicio", presupuesto: "Presupuesto", proyectos: "Proyectos", obras: "Obras", contrataciones: "Contrataciones", indicadores: "Indicadores", verificalo: "Verifícalo", glosario: "Glosario" };
  const rutaActual = () => (location.hash.slice(1) in RUTAS ? location.hash.slice(1) : "inicio");

  let tAnim;
  function render({ mantenerFoco, animar } = {}) {
    const ruta = rutaActual(), [fn] = RUTAS[ruta];
    const activo = document.activeElement;
    const foco = mantenerFoco && activo?.dataset?.f ? { f: activo.dataset.f, pos: activo.selectionStart } : null;
    graficos.clear();
    try { vista.innerHTML = fn(); } catch (e) { console.error(e); vista.innerHTML = `<p class="empty">No se pudo mostrar esta sección porque faltan datos. Intenta más tarde.</p>`; }
    if (animar && !reducirMovimiento) {
      vista.classList.add("animar");
      vista.querySelectorAll(".page-head, .filters, .card, .info, .modulos a, .gloss details, .foot").forEach((el, i) => { el.classList.add("rv"); el.style.setProperty("--i", Math.min(i, 12)); });
      clearTimeout(tAnim);
      tAnim = setTimeout(() => vista.classList.remove("animar"), 3000);
    } else if (!animar) vista.classList.remove("animar");
    dibujarTodos();
    if (animar && !reducirMovimiento) contarNumeros();
    document.querySelectorAll("#nav a, #nav-movil a").forEach((a) => (a.dataset.ruta === ruta ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    document.title = `${TITULOS[ruta]} · Independencia en cifras (demo académica)`;
    if (foco) { const el = vista.querySelector(`[data-f="${foco.f}"]`); if (el) { el.focus(); if (foco.pos != null && el.setSelectionRange) el.setSelectionRange(foco.pos, foco.pos); } }
  }

  let tBusq;
  vista.addEventListener("input", (e) => {
    const f = e.target.dataset.f, st = RUTAS[rutaActual()][1];
    if (!f || !st) return;
    const v = e.target.value;
    st[f] = ["desde", "hasta", "anio"].includes(f) ? Number(v) : v;
    if (f === "desde" && st.hasta < st.desde) st.hasta = st.desde;
    if (f === "hasta" && st.desde > st.hasta) st.desde = st.hasta;
    if ("ver" in st) st.ver = st === stCont ? 15 : 10;
    if (e.target.type === "search") { clearTimeout(tBusq); tBusq = setTimeout(() => render({ mantenerFoco: true }), 200); } else render({ mantenerFoco: true });
  });
  vista.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.estado != null) { stObras.estado = b.dataset.estado; stObras.ver = 10; render(); }
    const acc = b.dataset.accion;
    if (acc === "mas-proy") { stProy.ver += 10; render(); }
    if (acc === "mas-obras") { stObras.ver += 10; render(); }
    if (acc === "mas-cont") { stCont.ver += 15; render(); }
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
  document.getElementById("nav-movil").innerHTML = document.getElementById("nav").innerHTML;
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
