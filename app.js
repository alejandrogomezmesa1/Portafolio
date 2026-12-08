// Orquestador de proyectos: lee data/projects.json y lo muestra con filtros, vistas y detalle.

const $ = (s, el = document) => el.querySelector(s);
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = { q: "", cat: "", lang: "", live: false, sort: "recent", view: "grid" };
let DATA, PROJECTS, CATS;

const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
function ago(iso) {
  if (!iso) return "";
  const diff = (new Date(iso) - Date.now()) / 1000;
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [u, s] of units) if (Math.abs(diff) >= s || u === "minute") return rtf.format(Math.round(diff / s), u);
}
const fmtDate = (iso, opts = { year: "numeric", month: "short", day: "numeric" }) =>
  iso ? new Date(iso).toLocaleDateString("es", opts) : "—";

const cat = (id) => CATS.get(id) || CATS.get("otros") || { id, name: id, emoji: "•", color: "#94a3b8" };
const gh = (p) => p.github || {};
const hasDemo = (p) => Boolean(p.demo || gh(p).homepage);
const demoUrl = (p) => p.demo || gh(p).homepage;
const langsOf = (p) => gh(p).languages || [];

// ---------- Carga ----------
async function load() {
  const res = await fetch("data/projects.json", { cache: "no-cache" });
  DATA = await res.json();
  CATS = new Map(DATA.categories.map((c) => [c.id, c]));
  PROJECTS = DATA.projects.filter((p) => !p.hidden && !p.missing);
  renderHero();
  renderFeatured();
  renderControls();
  readHash();
  render();
}

// ---------- Hero ----------
function renderHero() {
  const prof = DATA.profile || {};
  if (prof.avatar) $("#avatar").src = prof.avatar;
  else $("#avatar").remove();
  $("#hero-name").textContent = prof.name || `@${prof.handle || DATA.owner}`;
  $("#headline").textContent = prof.headline || "";

  const langTotals = new Map();
  for (const p of PROJECTS)
    for (const l of langsOf(p)) {
      const cur = langTotals.get(l.name) || { name: l.name, color: l.color, score: 0, repos: 0 };
      cur.score += l.percent;
      cur.repos += 1;
      langTotals.set(l.name, cur);
    }
  const langs = [...langTotals.values()].sort((a, b) => b.score - a.score);

  const stats = [
    ["Repositorios", PROJECTS.length],
    ["Con demo en vivo", PROJECTS.filter(hasDemo).length],
    ["Lenguajes", langs.length],
    ["Commits", PROJECTS.reduce((n, p) => n + (gh(p).commits || 0), 0)],
    ["Ecosistemas", new Set(PROJECTS.map((p) => p.category)).size],
  ];
  $("#stats").innerHTML = stats
    .map(([k, v]) => `<div><dt>${k}</dt><dd data-count="${v}">0</dd></div>`)
    .join("");
  document.querySelectorAll("[data-count]").forEach(countUp);

  const top = langs.slice(0, 8);
  const rest = langs.slice(8).reduce((n, l) => n + l.score, 0);
  const segs = [...top, ...(rest ? [{ name: "Otros", color: "#475569", score: rest }] : [])];
  $("#langbar").innerHTML = segs
    .map((l) => `<span style="flex-grow:${l.score};background:${l.color}" title="${esc(l.name)}"></span>`)
    .join("");
  $("#langlegend").innerHTML = top
    .map(
      (l) =>
        `<li data-lang="${esc(l.name)}" title="Filtrar por ${esc(l.name)}"><span class="dot" style="background:${l.color}"></span>${esc(l.name)} <small>${l.repos}</small></li>`
    )
    .join("");
  $("#langlegend").addEventListener("click", (e) => {
    const li = e.target.closest("[data-lang]");
    if (!li) return;
    state.lang = state.lang === li.dataset.lang ? "" : li.dataset.lang;
    $("#lang").value = state.lang;
    render();
    $("#explorer-title").scrollIntoView({ behavior: "smooth" });
  });

  if (DATA.syncedAt) $("#synced").textContent = `Sincronizado con GitHub ${ago(DATA.syncedAt)}`;
}

function countUp(el) {
  const target = +el.dataset.count;
  const t0 = performance.now();
  const dur = 900;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toLocaleString("es");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- Destacados ----------
function renderFeatured() {
  const feats = PROJECTS.filter((p) => p.featured).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  $("#featured").innerHTML = feats
    .map((p) => {
      const c = cat(p.category);
      return `<article class="feat" tabindex="0" data-open="${esc(p.name)}" style="--c:${c.color}">
        <span class="feat__emoji">${c.emoji}</span>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.description)}</p>
        ${badges(p)}
      </article>`;
    })
    .join("");
  if (!feats.length) $(".featured").remove();
}

// ---------- Controles ----------
function renderControls() {
  const langs = [...new Set(PROJECTS.flatMap((p) => langsOf(p).map((l) => l.name)))].sort();
  $("#lang").insertAdjacentHTML("beforeend", langs.map((l) => `<option>${esc(l)}</option>`).join(""));

  $("#q").addEventListener("input", (e) => ((state.q = e.target.value.trim().toLowerCase()), render()));
  $("#lang").addEventListener("change", (e) => ((state.lang = e.target.value), render()));
  $("#sort").addEventListener("change", (e) => ((state.sort = e.target.value), render()));
  $("#live").addEventListener("change", (e) => ((state.live = e.target.checked), render()));
  document.querySelectorAll(".views button").forEach((b) =>
    b.addEventListener("click", () => {
      state.view = b.dataset.view;
      document.querySelectorAll(".views button").forEach((x) => x.setAttribute("aria-selected", x === b));
      render();
    })
  );
  $("#chips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    state.cat = state.cat === b.dataset.cat ? "" : b.dataset.cat;
    render();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement.tagName !== "INPUT" && !$("#detail").open) {
      e.preventDefault();
      $("#q").focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    const el = e.target.closest("[data-open]");
    if (el) openDetail(el.dataset.open);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const el = e.target.closest?.("[data-open]");
    if (el) openDetail(el.dataset.open);
  });
  window.addEventListener("hashchange", readHash);
}

function renderChips(list) {
  const counts = new Map();
  for (const p of list) counts.set(p.category, (counts.get(p.category) || 0) + 1);
  const all = `<button class="chip" data-cat="" aria-pressed="${!state.cat}">Todos <small>${list.length}</small></button>`;
  $("#chips").innerHTML =
    all +
    DATA.categories
      .filter((c) => counts.get(c.id))
      .map(
        (c) =>
          `<button class="chip" data-cat="${c.id}" aria-pressed="${state.cat === c.id}" style="--c:${c.color}">${c.emoji} ${esc(c.name)} <small>${counts.get(c.id)}</small></button>`
      )
      .join("");
}

// ---------- Filtrado ----------
function matches(p, ignoreCat = false) {
  if (!ignoreCat && state.cat && p.category !== state.cat) return false;
  if (state.lang && !langsOf(p).some((l) => l.name === state.lang)) return false;
  if (state.live && !hasDemo(p)) return false;
  if (state.q) {
    const hay = [p.name, p.title, p.description, cat(p.category).name, ...(p.tags || []), ...langsOf(p).map((l) => l.name), ...(gh(p).topics || [])]
      .join(" ")
      .toLowerCase();
    if (!state.q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

const sorters = {
  recent: (a, b) => new Date(gh(b).pushedAt || 0) - new Date(gh(a).pushedAt || 0),
  name: (a, b) => a.title.localeCompare(b.title, "es"),
  commits: (a, b) => (gh(b).commits || 0) - (gh(a).commits || 0),
  created: (a, b) => new Date(gh(a).createdAt || 0) - new Date(gh(b).createdAt || 0),
};

function render() {
  renderChips(PROJECTS.filter((p) => matches(p, true)));
  const list = PROJECTS.filter((p) => matches(p)).sort(sorters[state.sort]);
  $("#result-count").textContent = `${list.length} de ${PROJECTS.length} proyectos`;
  const out = $("#results");
  if (!list.length) {
    out.innerHTML = `<div class="empty">Ningún proyecto coincide con esos filtros.</div>`;
    return;
  }
  out.innerHTML = state.view === "eco" ? viewEco(list) : state.view === "timeline" ? viewTimeline(list) : `<div class="grid">${list.map(card).join("")}</div>`;
}

// ---------- Piezas ----------
function badges(p) {
  const b = [];
  if (hasDemo(p)) b.push(`<span class="badge badge--live">● en vivo</span>`);
  if (gh(p).private) b.push(`<span class="badge badge--priv">privado</span>`);
  for (const t of (p.tags || []).slice(0, 3)) b.push(`<span class="badge">${esc(t)}</span>`);
  return `<div class="badges">${b.join("")}</div>`;
}

function minibar(p) {
  const ls = langsOf(p);
  if (!ls.length) return `<div class="minibar"></div>`;
  return `<div class="minibar" title="${esc(ls.map((l) => `${l.name} ${l.percent}%`).join(" · "))}">${ls
    .map((l) => `<span style="flex-grow:${l.percent};background:${l.color}"></span>`)
    .join("")}</div>`;
}

function links(p) {
  const code = gh(p).private
    ? `<span class="btn" aria-disabled="true" title="Repositorio privado">🔒 Código</span>`
    : `<a class="btn" href="${esc(gh(p).url)}" target="_blank" rel="noopener">Código</a>`;
  const demo = hasDemo(p) ? `<a class="btn btn--primary" href="${esc(demoUrl(p))}" target="_blank" rel="noopener">Demo ↗</a>` : "";
  return `<div class="card__links">${demo}${code}</div>`;
}

function card(p, i = 0) {
  const c = cat(p.category);
  return `<article class="card" tabindex="0" data-open="${esc(p.name)}" style="--c:${c.color};--i:${i}">
    <div class="card__top">
      <span class="card__cat">${c.emoji} ${esc(c.name)}</span>
      <span>${esc(gh(p).primaryLanguage || "")}</span>
    </div>
    <h3>${esc(p.title)}</h3>
    <p>${esc(p.description || "Sin descripción todavía.")}</p>
    ${badges(p)}
    ${minibar(p)}
    <div class="card__foot">
      <span title="${esc(fmtDate(gh(p).pushedAt))}">${ago(gh(p).pushedAt)}</span>
      ${links(p)}
    </div>
  </article>`;
}

function viewEco(list) {
  return `<div class="eco">${DATA.categories
    .map((c) => {
      const items = list.filter((p) => p.category === c.id);
      if (!items.length) return "";
      return `<section style="--c:${c.color}">
        <div class="eco__head"><span class="emoji">${c.emoji}</span><div><h3>${esc(c.name)} <span class="hint">· ${items.length}</span></h3><p>${esc(c.description || "")}</p></div></div>
        <div class="grid">${items.map(card).join("")}</div>
      </section>`;
    })
    .join("")}</div>`;
}

function viewTimeline(list) {
  const sorted = [...list].sort((a, b) => new Date(gh(b).createdAt) - new Date(gh(a).createdAt));
  let html = "";
  let last = "";
  for (const p of sorted) {
    const d = gh(p).createdAt;
    const month = fmtDate(d, { year: "numeric", month: "long" });
    if (month !== last) {
      html += `<div class="tl-month">${month}</div>`;
      last = month;
    }
    const c = cat(p.category);
    html += `<div class="tl-item" tabindex="0" data-open="${esc(p.name)}" style="--c:${c.color}">
      <span class="when">${fmtDate(d, { day: "2-digit", month: "short" })}</span>
      <span>${c.emoji}</span>
      <h3>${esc(p.title)}</h3>
      <span class="desc">${esc(p.description)}</span>
      ${hasDemo(p) ? `<span class="badge badge--live">● en vivo</span>` : ""}
    </div>`;
  }
  return `<p class="hint">Ordenado por fecha de creación del repositorio.</p><div class="timeline">${html}</div>`;
}

// ---------- Detalle ----------
function openDetail(name) {
  const p = PROJECTS.find((x) => x.name === name);
  if (!p) return;
  const c = cat(p.category);
  const g = gh(p);
  const preview = hasDemo(p)
    ? `<div class="preview"><iframe src="${esc(demoUrl(p))}" loading="lazy" title="Vista previa de ${esc(p.title)}" sandbox="allow-scripts allow-same-origin allow-forms"></iframe></div>`
    : `<div class="preview preview--none">Este proyecto no tiene demo publicada.<br/>Agrega una URL en "demo" o en el homepage del repo para verla aquí.</div>`;
  const related = PROJECTS.filter((x) => x.category === p.category && x.name !== p.name).slice(0, 6);

  $("#detail-body").innerHTML = `
    <div class="detail__head">
      <div>
        <span class="hint">${c.emoji} ${esc(c.name)} · <code>${esc(p.name)}</code></span>
        <h2 id="detail-title">${esc(p.title)}</h2>
      </div>
      <button class="close" aria-label="Cerrar" data-close>✕</button>
    </div>
    <p class="detail__desc">${esc(p.description || "Sin descripción todavía.")}</p>
    ${badges(p)}
    <div class="detail__actions">
      ${hasDemo(p) ? `<a class="btn btn--primary" href="${esc(demoUrl(p))}" target="_blank" rel="noopener">Abrir demo ↗</a>` : ""}
      ${g.private ? `<span class="btn" aria-disabled="true">🔒 Código privado</span>` : `<a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">Ver en GitHub ↗</a>`}
    </div>
    ${preview}
    <dl class="meta">
      <div><dt>Creado</dt><dd>${fmtDate(g.createdAt)}</dd></div>
      <div><dt>Último push</dt><dd>${ago(g.pushedAt)}</dd></div>
      <div><dt>Commits</dt><dd>${g.commits ?? "—"}</dd></div>
      <div><dt>Estrellas</dt><dd>★ ${g.stars ?? 0}</dd></div>
    </dl>
    ${
      langsOf(p).length
        ? `<div class="langs"><h4 class="hint" style="margin:0">Lenguajes</h4><ul>${langsOf(p)
            .map(
              (l) =>
                `<li><span><span class="dot" style="background:${l.color}"></span> ${esc(l.name)}</span><span class="track"><span class="fill" style="display:block;width:${l.percent}%;background:${l.color}"></span></span><span class="pct">${l.percent}%</span></li>`
            )
            .join("")}</ul></div>`
        : ""
    }
    ${
      related.length
        ? `<div class="related"><h4>Más de ${esc(c.name)}</h4><div class="chips">${related
            .map((r) => `<button class="chip" data-open="${esc(r.name)}" style="--c:${c.color}">${esc(r.title)}</button>`)
            .join("")}</div></div>`
        : ""
    }`;

  const dlg = $("#detail");
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (location.hash !== `#${encodeURIComponent(name)}`) history.replaceState(null, "", `#${encodeURIComponent(name)}`);
}

const dlg = document.getElementById("detail");
dlg.addEventListener("click", (e) => {
  if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
});
dlg.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));

function readHash() {
  const name = decodeURIComponent(location.hash.slice(1));
  if (name) openDetail(name);
}

load().catch((err) => {
  console.error(err);
  $("#results").innerHTML = `<div class="empty">No se pudo cargar <code>data/projects.json</code>. Abre el sitio con un servidor (por ejemplo <code>npm start</code>).</div>`;
});
