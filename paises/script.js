const COUNTRIES_URL = "https://api.restcountries.com/countries/v5";
const WEATHER_URL = "https://api.openweathermap.org/data/2.5/weather";
const CACHE_KEY = "countries-cache-v3";
const CACHE_TTL = 24 * 60 * 60 * 1000;

const app = document.getElementById("app");
const input = document.getElementById("search");
const results = document.getElementById("results");
const themeBtn = document.getElementById("theme"); // Agregado: faltaba declarar themeBtn antes de applyTheme
const normalize = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function applyTheme(t) { document.body.classList.toggle("light", t === "light"); if (themeBtn) themeBtn.textContent = t === "light" ? "🌞" : "🌙"; }
const savedTheme = localStorage.getItem("theme") || "dark";
applyTheme(savedTheme);
if (themeBtn) themeBtn.addEventListener("click", () => {
  const next = document.body.classList.contains("light") ? "dark" : "light";
  localStorage.setItem("theme", next);
  applyTheme(next);
});

let countries = [];
let timer;
let renderId = 0;
let weatherController = null;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (!ts || !Array.isArray(data) || Date.now() - ts > CACHE_TTL) return null;
    return data;
  } catch { localStorage.removeItem(CACHE_KEY); return null; }
}

function writeCache(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); }
  catch { localStorage.removeItem(CACHE_KEY); }
}

async function fetchPage(offset, intento = 1) {
  try {
    const res = await fetch(`${COUNTRIES_URL}?limit=100&offset=${offset}`, {
      headers: { Authorization: `Bearer ${CONFIG.COUNTRIES_API_KEY}` },
    });
    if (!res.ok) throw new Error("Error " + res.status);
    return (await res.json()).data.objects;
  } catch (err) {
    if (intento >= 3) throw err;
    await new Promise((r) => setTimeout(r, 1000 * intento));
    return fetchPage(offset, intento + 1);
  }
}

async function loadCountries() {
  const saved = readCache();
  if (saved) { countries = saved; return; }

  const all = [];
  let offset = 0;
  for (let i = 0; i < 50 && offset < 10000; i++) {
    let batch;
    try { batch = await fetchPage(offset); }
    catch (err) { if (i === 0) throw err; break; }
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    const next = offset + batch.length;
    if (next === offset) break;
    offset = next;
  }

  countries = all
    .map((c) => {
      const name = c.names?.common;
      if (!name) return null;
      const capital = Array.isArray(c.capitals) ? c.capitals[0] : c.capitals;
      const capitalName = typeof capital === "object" ? capital?.name : capital;
      const terms = [
        c.names?.spanish,
        c.translations?.spa?.common,
        c.translations?.spa?.official,
        c.names?.common,
        c.names?.official,
      ]
        .filter(Boolean)
        .map((v) => normalize(v));
      const searchTerms = [...new Set(terms)];
      return {
        name: name,
        nameEs: c.names?.spanish || c.translations?.spa?.common || name,
        searchTerms,
        flag: c.flag?.url_svg || c.flag?.url_png,
        capital: capitalName || "Sin capital",
        region: c.region ?? "",
        subregion: c.subregion ?? "",
        population: c.population ?? 0,
        timezone: c.timezones?.[0] ?? "",
      };
    })
    .filter(Boolean)
    .filter((c) => c.flag);

  writeCache(countries);
}

const ICONS = {
  capital: '<svg class="icon" viewBox="0 0 24 24"><path d="M3 21V7l9-4 9 4v14H3zm2-2h4v-4H5v4zm0-6h4v-4H5v4zm6 6h4v-4h-4v4zm0-6h4v-4h-4v4zm6 6h4v-4h-4v4zm0-6h4v-4h-4v4z" fill="currentColor"/></svg>',
  people: '<svg class="icon" viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" fill="currentColor"/></svg>',
  region: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" fill="currentColor"/></svg>',
  place: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="currentColor"/></svg>',
  time: '<svg class="icon" viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" fill="currentColor"/></svg>',
};

async function getWeather(city, signal) {
  const url = `${WEATHER_URL}?q=${encodeURIComponent(city)}&appid=${CONFIG.WEATHER_API_KEY}&units=metric&lang=es`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Sin clima");
  return res.json();
}

function showCards(list) {
  if (!results) return;
  results.innerHTML = `<div class="grid">${list.map((c) => `
    <article class="card" data-name="${esc(c.nameEs)}">
      <img src="${esc(c.flag)}" alt="Bandera de ${esc(c.nameEs)}" loading="lazy">
      <h2>${esc(c.nameEs)}</h2>
    </article>`).join("")}</div>`;
}

async function showDetail(c) {
  if (!results) return;
  const id = ++renderId;
  if (weatherController) weatherController.abort();
  weatherController = new AbortController();

  results.innerHTML = `
    <article class="detail">
      <div class="flag">
        <img src="${esc(c.flag)}" alt="Bandera de ${esc(c.nameEs)}">
        <div class="weather" id="weather">Cargando clima…</div>
      </div>
      <div class="info">
        <h2>${esc(c.nameEs)}</h2>
        <p>${ICONS.capital} ${esc(c.capital)}</p>
        <p>${ICONS.people} ${c.population.toLocaleString("es-VE")} habitantes</p>
        <p>${ICONS.region} ${esc(c.region)}</p>
        <p>${ICONS.place} ${esc(c.subregion)}</p>
        <p>${ICONS.time} ${esc(c.timezone)}</p>
      </div>
    </article>`;

  if (!c.capital || c.capital === "Sin capital") {
    const el = document.getElementById("weather");
    if (el) el.textContent = "Sin capital";
    return;
  }

  try {
    const w = await getWeather(c.capital, weatherController.signal);
    if (id !== renderId) return;
    const info = w.weather?.[0];
    if (!info || typeof w.main?.temp !== "number") throw new Error("Sin clima");
    const el = document.getElementById("weather");
    if (el) el.innerHTML = `<img src="https://openweathermap.org/img/wn/${esc(info.icon)}@2x.png" alt="Icono del clima ${esc(info.description)}"><span>${esc(info.description)} | ${w.main.temp.toFixed(1)} °C</span>`;
  } catch (err) {
    if (err.name === "AbortError") return;
    if (id === renderId) {
      const el = document.getElementById("weather");
      if (el) el.textContent = "Clima no disponible";
    }
  }
}

function render() {
  if (!input || !app || !results) return;
  const text = normalize(input.value);
  renderId++;
  app.classList.toggle("home", text === "");
  if (text === "") return;

  const matches = countries.filter((c) =>
    c.searchTerms.some((term) => term.includes(text))
  );
  const exact = matches.find((c) =>
    c.searchTerms.some((term) => term === text)
  );

  matches.sort((a, b) => {
    const aStarts = a.searchTerms.some((t) => t.startsWith(text)) ? 0 : 1;
    const bStarts = b.searchTerms.some((t) => t.startsWith(text)) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.nameEs.localeCompare(b.nameEs, "es");
  });

  if (matches.length === 0) results.innerHTML = `<p class="message">No se encontró ningún país</p>`;
  else if (exact || matches.length === 1) showDetail(exact || matches[0]);
  else if (matches.length > 10) results.innerHTML = `<p class="message">Demasiados países, especifica mejor tu búsqueda</p>`;
  else showCards(matches);
}

if (input) input.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(render, 250);
});

if (results) results.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (card) { clearTimeout(timer); input.value = card.dataset.name; render(); }
});

loadCountries().then(() => {
  if (input && input.value) render();
}).catch((err) => {
  console.error(err);
  if (app) app.classList.remove("home");
  if (results) results.innerHTML = `<p class="message">${esc(err.message)}</p>`;
});