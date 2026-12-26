import { releases } from "./releases.js";
const $ = (selector) => document.querySelector(selector);
const paths = {
  compass:
    '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4m10 0h4M3 16h4m10 0h4"/>',
  tv: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="m8 2 4 5 4-5"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  sparkles:
    '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4m-2-2h4"/>',
  layers: '<path d="m12 3 10 6-10 6L2 9zm-10 11 10 6 10-6m-20 5 10 6 10-6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  trending: '<path d="m3 17 6-6 4 4 8-10m-6 0h6v6"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
  external:
    '<path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.info}</svg>`;
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const key = (title) => `${title.type}:${title.id}`;
let saved = [];
try {
  const data = JSON.parse(localStorage.getItem("agregator.saved") || "[]");
  if (Array.isArray(data))
    saved = data
      .filter(
        (t) =>
          t &&
          typeof t.id === "string" &&
          ["movie", "show"].includes(t.type) &&
          typeof t.title === "string",
      )
      .slice(0, 500);
} catch {
  /* A blocked store starts an empty, session-only list. */
}
const state = {
  titles: [],
  type: "all",
  view: "home",
  pages: { movie: 0, show: 0 },
  totals: { movie: 1, show: 1 },
  query: "",
  genre: "all",
  sort: "trending",
  loading: false,
  errors: [],
  hero: null,
};
let detailController, toastTimer, dialogOpener;
const isSaved = (title) => saved.some((t) => key(t) === key(title));
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("#toast").hidden = true;
  }, 3000);
}
function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}
function safeImage(value) {
  try {
    const url = new URL(value);
    return url.origin === "https://image.tmdb.org" &&
      /^\/t\/p\/(w\d+|original)\/[a-zA-Z0-9_.-]+$/.test(url.pathname)
      ? url.href
      : "";
  } catch {
    return "";
  }
}
function toggleSaved(title) {
  const remove = isSaved(title);
  if (!remove && saved.length >= 500)
    return toast("Daftar penuh. Hapus satu judul untuk menyimpan yang baru.");
  saved = remove
    ? saved.filter((t) => key(t) !== key(title))
    : [...saved, title];
  let persistent = true;
  try {
    localStorage.setItem("agregator.saved", JSON.stringify(saved));
  } catch {
    persistent = false;
  }
  toast(
    persistent
      ? remove
        ? "Dihapus dari Daftar saya"
        : "Ditambahkan ke Daftar saya"
      : "Tersimpan untuk sesi ini. Penyimpanan browser tidak tersedia.",
  );
  $("#saved-count").textContent = saved.length;
  if (state.hero)
    $("#hero-save").innerHTML =
      `${icon(isSaved(state.hero) ? "bookmark" : "plus")}${isSaved(state.hero) ? "Tersimpan" : "Daftar saya"}`;
  renderGrid();
}
async function api(path, signal) {
  const response = await fetch(path, {
    signal: signal || AbortSignal.timeout(18000),
  });
  const data = await response.json();
  if (!response.ok || !data.success)
    throw new Error(data.message || "Katalog tidak dapat dimuat.");
  return data;
}
function updateGenres() {
  const list = state.view === "saved" ? saved : state.titles;
  const genres = [
    ...new Set(list.flatMap((t) => (Array.isArray(t.genres) ? t.genres : []))),
  ].sort();
  $("#genre").innerHTML =
    '<option value="all">Semua genre</option>' +
    genres.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
  if (genres.includes(state.genre)) $("#genre").value = state.genre;
  else state.genre = "all";
}
function showHero() {
  const candidate =
    state.titles.find(
      (t) => t.backdrop && t.type === "movie" && t.title.length < 30,
    ) || state.titles.find((t) => t.backdrop);
  if (!candidate || state.hero) return;
  state.hero = candidate;
  $("#hero-title").textContent = candidate.title;
  const backdrop = safeImage(candidate.backdrop);
  if (backdrop) $("#hero-art").style.backgroundImage = `url("${backdrop}")`;
  $("#hero-meta").innerHTML =
    `<span class="rating">${icon("star")} ${candidate.rating?.toFixed(1) || "—"}</span><span>${esc(candidate.year)}</span><span>${esc(candidate.genres.slice(0, 2).join(" / "))}</span><span class="pill">${candidate.type === "movie" ? "Film" : "Serial"}</span>`;
  $("#hero-description").textContent =
    candidate.overview ||
    "Lihat detail untuk mengenal judul ini dan melihat pilihan sumber yang tersedia.";
  $("#hero-detail").disabled = false;
  $("#hero-save").disabled = false;
  $("#hero-save").innerHTML =
    `${icon(isSaved(candidate) ? "bookmark" : "plus")}${isSaved(candidate) ? "Tersimpan" : "Daftar saya"}`;
  $("#hero-index-text").textContent = "Dari katalog hari ini";
}
async function loadCatalog() {
  if (state.loading) return;
  state.loading = true;
  state.errors = [];
  renderGrid();
  const types = state.type === "all" ? ["movie", "show"] : [state.type];
  const tasks = types.filter((type) => state.pages[type] < state.totals[type]);
  const results = await Promise.allSettled(
    tasks.map((type) =>
      api(`/api/catalog?type=${type}&page=${state.pages[type] + 1}`),
    ),
  );
  results.forEach((result, i) => {
    const type = tasks[i];
    if (result.status === "rejected") {
      state.errors.push(
        `${type === "movie" ? "Film" : "Serial"}: ${result.reason.message}`,
      );
      return;
    }
    const data = result.value;
    state.pages[type] = data.page;
    state.totals[type] = data.total_pages;
    for (const title of data.results)
      if (!state.titles.some((t) => key(t) === key(title)))
        state.titles.push(title);
  });
  state.loading = false;
  updateGenres();
  showHero();
  renderGrid();
  // A visitor can switch from a direct movie route to serials during a request.
  if (
    ["movie", "show"].includes(state.type) &&
    !["saved", "news"].includes(state.view) &&
    !tasks.includes(state.type) &&
    !state.titles.some((title) => title.type === state.type)
  ) loadCatalog();
}
function renderGrid() {
  $("#saved-count").textContent = saved.length;
  const list = state.view === "saved" ? saved : state.titles;
  let filtered = list.filter(
    (t) =>
      (state.type === "all" || t.type === state.type) &&
      (state.genre === "all" || t.genres?.includes(state.genre)) &&
      t.title
        .toLocaleLowerCase("id")
        .includes(state.query.toLocaleLowerCase("id")),
  );
  if (state.sort === "rating")
    filtered.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  if (state.sort === "year")
    filtered.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  if (state.sort === "title")
    filtered.sort((a, b) => a.title.localeCompare(b.title));
  $("#grid").setAttribute("aria-busy", String(state.loading));
  $("#results-title").innerHTML =
    `${state.view === "saved" ? "Pilihan yang kamu simpan" : state.query ? "Hasil pencarian katalog" : "Sedang ramai dibicarakan"} ${icon(state.view === "saved" ? "bookmark" : "trending")}`;
  $("#results-count").textContent =
    `${filtered.length} judul${state.query ? " ditemukan" : " dimuat"}`;
  $("#notice").hidden = !state.errors.length || state.view === "saved";
  $("#notice").replaceChildren();
  if (state.errors.length) {
    $("#notice").append(document.createTextNode(state.errors.join(" ")));
    const retry = document.createElement("button");
    retry.textContent = "Coba lagi";
    retry.addEventListener("click", loadCatalog);
    $("#notice").append(retry);
  }
  if (!filtered.length) {
    $("#grid").innerHTML = state.loading
      ? Array.from(
          { length: 10 },
          () => '<div class="skeleton" aria-hidden="true"></div>',
        ).join("")
      : `<div class="empty">${icon(state.view === "saved" ? "bookmark" : "search")}<h3>${state.view === "saved" && !saved.length ? "Ceritamu belum terkumpul." : state.errors.length ? "Katalog belum tersedia." : "Belum menemukan judul yang cocok."}</h3><p>${state.view === "saved" && !saved.length ? "Tekan ikon simpan pada judul yang ingin kamu lihat nanti." : state.errors.length ? "Gunakan tombol Coba lagi untuk memuat ulang provider." : "Ubah pencarian atau filter. Pencarian berlaku pada katalog yang sudah dimuat."}</p></div>`;
  } else {
    $("#grid").innerHTML = filtered
      .map(
        (t) =>
          `<article class="movie-card"><button class="poster-button" data-detail="${esc(key(t))}" aria-label="Lihat detail ${esc(t.title)}">${safeImage(t.poster) ? `<img src="${esc(safeImage(t.poster))}" alt="Poster ${esc(t.title)}" loading="lazy" width="300" height="450">` : `<span class="poster-fallback">${esc(t.title)}</span>`}<span class="poster-type">${t.type === "movie" ? "Film" : "Serial TV"}</span><span class="poster-rating">${icon("star")}${Number.isFinite(t.rating) ? t.rating.toFixed(1) : "—"}</span></button><button class="card-save" data-save="${esc(key(t))}" aria-label="${isSaved(t) ? "Hapus" : "Simpan"} ${esc(t.title)}" aria-pressed="${isSaved(t)}">${icon("bookmark")}</button><button class="card-title" data-detail="${esc(key(t))}" title="${esc(t.title)}">${esc(t.title)}</button><p class="card-meta"><span>${esc(t.year) || "—"}</span><span>${esc(t.genres?.[0] || (t.type === "movie" ? "Film" : "Serial"))}</span></p></article>`,
      )
      .join("");
    $("#grid")
      .querySelectorAll("img")
      .forEach((img) =>
        img.addEventListener(
          "error",
          () => {
            const replacement = document.createElement("span");
            replacement.className = "poster-fallback";
            replacement.textContent = img.alt.replace("Poster ", "");
            img.replaceWith(replacement);
          },
          { once: true },
        ),
      );
  }
  const types = state.type === "all" ? ["movie", "show"] : [state.type];
  $("#load-more").hidden =
    state.view === "saved" ||
    !types.some((t) => state.pages[t] < state.totals[t]);
  $("#load-more").disabled = state.loading;
  $("#load-more").innerHTML = state.loading
    ? "Memuat…"
    : `Muat lebih banyak ${icon("plus")}`;
}
function setView(view, push = true) {
  if (!["home", "movie", "show", "saved", "news"].includes(view)) view = "home";
  state.view = view;
  state.type = ["movie", "show"].includes(view) ? view : "all";
  state.genre = "all";
  state.query = "";
  $("#search").value = "";
  $("#hero").hidden = view !== "home";
  $("#discovery").hidden = view === "news";
  $("#news").hidden = view !== "news";
  $(".tabs").hidden = ["movie", "show"].includes(view);
  document.querySelectorAll(".nav-link").forEach((a) => {
    a.classList.toggle("active", a.dataset.view === view);
    if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-type]").forEach((b) => {
    const active = b.dataset.type === state.type;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });
  const label = {
    home: "Jelajahi",
    movie: "Film",
    show: "Serial TV",
    saved: "Daftar saya",
    news: "What's New",
  }[view];
  $("#breadcrumb").innerHTML =
    `${esc(label)} <span>/ ${view === "saved" ? "Tersimpan di browser ini" : view === "news" ? "Riwayat perubahan" : "Pilihan untukmu"}</span>`;
  $("#catalog-title").textContent =
    {
      home: "Temukan tontonanmu",
      movie: "Cerita di layar lebar",
      show: "Satu episode lagi",
      saved: "Daftar saya",
    }[view] || "";
  $("#catalog-subtitle").textContent =
    view === "saved"
      ? "Semua pilihanmu, tersimpan di browser ini. Tanpa perlu akun."
      : "Satu katalog untuk rasa penasaran yang tak habis-habis.";
  document.title = `${label} — Agregator`;
  if (push)
    history.pushState(
      {},
      "",
      view === "news" ? "/whats-new" : view === "home" ? "/" : `/?view=${view}`,
    );
  $('link[rel="canonical"]').href =
    `https://agregator.icxhnk.com${location.pathname}${location.search}`;
  updateGenres();
  renderGrid();
  if (
    !["saved", "news"].includes(view) &&
    !state.loading &&
    !state.titles.some((t) => state.type === "all" || t.type === state.type)
  )
    loadCatalog();
}
function findTitle(id) {
  return [...state.titles, ...saved].find((t) => key(t) === id);
}
function openDialog() {
  if (!$("#detail-dialog").open) {
    dialogOpener = document.activeElement;
    $("#detail-dialog").showModal();
  }
}
function renderDetails(title, sources, error, season = 1, episode = 1) {
  const image = safeImage(title.backdrop);
  $("#detail-body").innerHTML =
    `${image ? `<img class="detail-backdrop" src="${esc(image)}" alt="" width="780" height="220">` : ""}<div class="detail-content"><span class="feature-label">${title.type === "movie" ? "Film" : "Serial TV"}</span><h2 id="detail-title">${esc(title.title)}</h2><div class="hero-meta"><span class="rating">${icon("star")} ${Number.isFinite(title.rating) ? title.rating.toFixed(1) : "—"}</span><span>${esc(title.year)}</span><span>${esc(title.genres?.join(" / "))}</span></div><p>${esc(title.overview || "Sinopsis belum tersedia dari provider.")}</p><h3>Daftar saya</h3><button class="button primary" id="detail-save">${icon("bookmark")}${isSaved(title) ? "Hapus dari daftar" : "Simpan judul"}</button>${title.cast?.length ? `<h3>Pemeran</h3><p>${title.cast.map((p) => esc(p.name)).join(", ")}</p>` : ""}<h3>Pilihan provider</h3>${title.type === "show" ? `<form id="episode-form" class="episode-form"><label>Musim <input name="season" aria-label="Nomor musim" type="number" min="1" max="1000" value="${season}" required></label><label>Episode <input name="episode" aria-label="Nomor episode" type="number" min="1" max="10000" value="${episode}" required></label><button class="button secondary" type="submit">Perbarui tautan</button></form>` : ""}<div id="provider-state" aria-live="polite">${error ? `<p class="notice">${esc(error)} <button id="retry-detail">Coba lagi</button></p>` : sources ? (sources.length ? `<div class="provider-list">${sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(s.name)}${icon("external")}</a>`).join("")}</div>` : "<p>Belum ada tautan provider untuk judul ini.</p>") : "<p>Memuat pilihan provider…</p>"}</div><p class="source-note">Tautan membuka situs pihak ketiga. Ketersediaan, keamanan iklan, dan hak penayangan ditentukan provider. Gunakan hanya layanan yang berhak kamu akses. Agregator tidak menyimpan video atau memverifikasi ketersediaan stream.</p></div>`;
  $("#detail-save").addEventListener("click", () => {
    toggleSaved(title);
    $("#detail-save").innerHTML =
      `${icon("bookmark")}${isSaved(title) ? "Hapus dari daftar" : "Simpan judul"}`;
  });
  $("#retry-detail")?.addEventListener("click", () =>
    showDetails(title, season, episode),
  );
  $("#episode-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    showDetails(title, Number(data.get("season")), Number(data.get("episode")));
  });
}
async function showDetails(title, season = 1, episode = 1) {
  if (!title) return;
  detailController?.abort();
  detailController = new AbortController();
  const controller = detailController;
  renderDetails(title, null, null, season, episode);
  openDialog();
  try {
    const data = await api(
      `/api/title?type=${title.type}&id=${encodeURIComponent(title.id)}&season=${season}&episode=${episode}`,
      AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]),
    );
    if (!controller.signal.aborted)
      renderDetails(
        data.title,
        data.sources.filter((s) => {
          try {
            return new URL(s.url).protocol === "https:";
          } catch {
            return false;
          }
        }),
        null,
        season,
        episode,
      );
  } catch (error) {
    if (!controller.signal.aborted)
      renderDetails(title, null, error.message, season, episode);
  }
}
hydrateIcons();
$("#grid").addEventListener("click", (event) => {
  const detail = event.target.closest("[data-detail]");
  const save = event.target.closest("[data-save]");
  if (detail) showDetails(findTitle(detail.dataset.detail));
  if (save) {
    const title = findTitle(save.dataset.save);
    if (title) toggleSaved(title);
  }
});
document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-view]");
  if (
    link &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    event.button === 0
  ) {
    event.preventDefault();
    setView(link.dataset.view);
  }
});
document.querySelectorAll("[data-type]").forEach((button) =>
  button.addEventListener("click", () => {
    state.type = button.dataset.type;
    document.querySelectorAll("[data-type]").forEach((b) => {
      const active = b === button;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    renderGrid();
    if (
      state.view !== "saved" &&
      !state.titles.some((t) => state.type === "all" || t.type === state.type)
    )
      loadCatalog();
  }),
);
$("#search").addEventListener("input", (event) => {
  state.query = event.target.value.trim();
  renderGrid();
});
$("#genre").addEventListener("change", (event) => {
  state.genre = event.target.value;
  renderGrid();
});
$("#sort").addEventListener("change", (event) => {
  state.sort = event.target.value;
  renderGrid();
});
$("#load-more").addEventListener("click", loadCatalog);
$("#hero-detail").addEventListener("click", () => showDetails(state.hero));
$("#hero-save").addEventListener("click", () => toggleSaved(state.hero));
$("#close-dialog").addEventListener("click", () => $("#detail-dialog").close());
$("#detail-dialog").addEventListener("close", () => {
  if (!$("#detail-dialog").open) {
    detailController?.abort();
    dialogOpener?.focus();
  }
});
$("#detail-dialog").addEventListener("click", (event) => {
  if (event.target === $("#detail-dialog")) {
    const r = event.target.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      event.target.close();
  }
});
$("#about").addEventListener("click", () => {
  $("#detail-body").innerHTML =
    `<div class="detail-content"><span class="feature-label">Tentang Agregator</span><h2 id="detail-title">Banyak sumber. Satu tempat.</h2><p>Agregator membantu kamu menjelajahi metadata film dan serial, menyimpan daftar pilihan di browser, dan menemukan tautan provider.</p><h3>Sumber</h3><p>Arsitektur provider berdasarkan <a href="https://github.com/FrinceNacion/movie-gallery-API" target="_blank" rel="noopener noreferrer">Movie Gallery API oleh FrinceNacion</a>. Metadata berasal dari API 2Embed. Poster dan backdrop ditampilkan langsung dari TMDB; hak cipta dimiliki pemegang hak masing-masing. Produk ini tidak berafiliasi dengan TMDB.</p><h3>Privasi</h3><p>Daftar saya disimpan di localStorage browser ini. Tidak ada akun, pelacakan analitik, atau sinkronisasi lintas perangkat. Gambar dimuat dari TMDB. Jika kamu membuka provider, kebijakan situs tersebut berlaku.</p><h3>Ketersediaan</h3><p>Pencarian berlaku untuk judul yang sudah dimuat. Kualitas metadata dan ketersediaan tautan mengikuti provider; tautan belum diperiksa untuk hak penayangan atau ketersediaan. Agregator tidak menyimpan atau memutar video.</p></div>`;
  openDialog();
});
function focusSearch() {
  if (state.view === "news") setView("home");
  $("#search").focus();
  $("#search").scrollIntoView({
    block: "center",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
}
$("#search-focus").addEventListener("click", focusSearch);
document.addEventListener("keydown", (event) => {
  if (
    event.key === "/" &&
    !$("#detail-dialog").open &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
  ) {
    event.preventDefault();
    focusSearch();
  }
});
$("#releases").innerHTML = releases
  .map(
    (r) =>
      `<article class="release"><time datetime="${esc(r.date)}">${esc(r.date)}</time> <span class="feature-label">${esc(r.category)} / v${esc(r.version)}</span><h2>${esc(r.title)}</h2><p>${esc(r.summary)}</p><ul>${r.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></article>`,
  )
  .join("");
const locationView = () =>
  location.pathname === "/whats-new"
    ? "news"
    : new URLSearchParams(location.search).get("view") || "home";
window.addEventListener("popstate", () => setView(locationView(), false));
setView(locationView(), false);
