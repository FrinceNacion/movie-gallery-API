const PRIMARY = "https://api.2embed.cc";
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org; connect-src 'self'; font-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
const json = (body, status = 200, extra = {}) =>
  Response.json(body, {
    status,
    headers: { ...SECURITY, "Cache-Control": "no-store", ...extra },
  });
const text = (value, max = 1000) =>
  typeof value === "string" ? value.slice(0, max) : "";
export function imageUrl(value, size = "w500") {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    if (
      url.origin !== "https://image.tmdb.org" ||
      !/^\/t\/p\/(original|w\d+)\/[a-zA-Z0-9_.-]+$/.test(url.pathname)
    )
      return "";
    return `${url.origin}${url.pathname.replace(/\/t\/p\/[^/]+\//, `/t/p/${size}/`)}`;
  } catch {
    return "";
  }
}
export function normalizeTitle(item, type) {
  const imdb = /^tt\d{5,12}$/.test(item.imdb_id) ? item.imdb_id : "";
  const tmdb = /^\d{1,10}$/.test(String(item.tmdb_id))
    ? String(item.tmdb_id)
    : "";
  const rating = Number(item.vote_average);
  return {
    id: imdb || tmdb,
    imdb_id: imdb,
    tmdb_id: tmdb,
    type,
    title: text(item.title || item.name, 200) || "Tanpa judul",
    year: text(
      String(item.year || item.release_date || item.first_air_date || ""),
      4,
    ),
    overview: text(item.plot || item.overview, 5000),
    rating:
      Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : null,
    genres: Array.isArray(item.genres)
      ? item.genres
          .filter((g) => typeof g === "string")
          .slice(0, 12)
          .map((g) => text(g, 60))
      : [],
    poster: imageUrl(item.poster || item.poster_path),
    backdrop: imageUrl(
      item.backdrops?.[0] || item.backdrop || item.backdrop_path,
      "w1280",
    ),
    language: text(item.original_language, 40),
    cast: (Array.isArray(item.cast_crew?.cast) ? item.cast_crew.cast : [])
      .slice(0, 6)
      .map((p) => ({
        name: text(p.name, 100),
        character: text(p.character, 100),
      })),
  };
}
export function providerLinks(item, season = 1, episode = 1) {
  const id = item.imdb_id || item.tmdb_id;
  if (!id) return [];
  const movie = item.type === "movie";
  const links = [
    {
      name: "2Embed",
      url: movie
        ? `https://www.2embed.cc/embed/${id}`
        : `https://www.2embed.cc/embedtv/${id}&s=${season}&e=${episode}`,
    },
    {
      name: "VidSrc",
      url: movie
        ? `https://vidsrc-embed.ru/embed/movie/${id}`
        : `https://vidsrc-embed.ru/embed/tv/${id}/${season}-${episode}`,
    },
  ];
  if (item.tmdb_id)
    links.push(
      {
        name: "VidLink",
        url: movie
          ? `https://vidlink.pro/movie/${item.tmdb_id}`
          : `https://vidlink.pro/tv/${item.tmdb_id}/${season}/${episode}`,
      },
      {
        name: "CinemaOS",
        url: movie
          ? `https://cinemaos.tech/player/${item.tmdb_id}`
          : `https://cinemaos.tech/player/${item.tmdb_id}/${season}/${episode}`,
      },
    );
  return links;
}
function positive(value, fallback, maximum) {
  if (value === null) return fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > maximum)
    throw new RangeError("Parameter angka tidak valid.");
  return Number(value);
}
async function metadata(path, fetcher) {
  const response = await fetcher(`${PRIMARY}${path}`, {
    signal: AbortSignal.timeout(12000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Provider unavailable");
  const data = await response.json();
  if (!data || typeof data !== "object" || data.error)
    throw new Error("Invalid provider response");
  return data;
}
export async function handleApi(request, fetcher = fetch) {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD")
    return json({ success: false, message: "Metode tidak didukung." }, 405, {
      Allow: "GET, HEAD",
    });
  if (url.pathname === "/health" || url.pathname === "/api/health")
    return json({ status: "ok", service: "agregator", version: "0.1.0" });
  if (!["/api/catalog", "/api/title"].includes(url.pathname))
    return json({ success: false, message: "Endpoint tidak ditemukan." }, 404);
  try {
    const type = url.searchParams.get("type") || "movie";
    if (!["movie", "show"].includes(type))
      return json(
        { success: false, message: "Tipe harus movie atau show." },
        400,
      );
    if (url.pathname === "/api/catalog") {
      const page = positive(url.searchParams.get("page"), 1, 500);
      const data = await metadata(
        `/${type === "movie" ? "trending" : "trendingtv"}?page=${page}`,
        fetcher,
      );
      if (!Array.isArray(data.results)) throw new Error("Invalid catalog");
      return json(
        {
          success: true,
          type,
          page,
          total_pages: Math.min(Number(data.total_pages) || 1, 500),
          results: data.results
            .filter((v) => v && typeof v === "object")
            .map((v) => normalizeTitle(v, type))
            .filter((v) => v.id),
          source: "Movie Gallery API / 2Embed",
        },
        200,
        { "Cache-Control": "public, max-age=120, s-maxage=600" },
      );
    }
    const id = url.searchParams.get("id") || "";
    if (!/^(tt\d{5,12}|\d{1,10})$/.test(id))
      return json(
        { success: false, message: "ID IMDb atau TMDB tidak valid." },
        400,
      );
    const season = positive(url.searchParams.get("season"), 1, 1000);
    const episode = positive(url.searchParams.get("episode"), 1, 10000);
    const data = await metadata(
      `/${type === "movie" ? "movie" : "tv"}?imdb_id=${encodeURIComponent(id)}`,
      fetcher,
    );
    const title = normalizeTitle(data, type);
    if (!title.id) throw new Error("Invalid title");
    return json(
      {
        success: true,
        title,
        sources: providerLinks(title, season, episode),
        season,
        episode,
      },
      200,
      { "Cache-Control": "public, max-age=120, s-maxage=600" },
    );
  } catch (error) {
    if (error instanceof RangeError)
      return json({ success: false, message: error.message }, 400);
    return json(
      {
        success: false,
        message:
          "Katalog dari provider sedang tidak tersedia. Coba lagi beberapa saat.",
      },
      502,
    );
  }
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname === "/health" ||
      url.pathname.startsWith("/endpoints/")
    ) {
      const cache = globalThis.caches?.default;
      if (request.method === "GET" && cache) {
        const hit = await cache.match(request);
        if (hit) return hit;
      }
      const response = await handleApi(request);
      if (
        request.method === "GET" &&
        response.ok &&
        response.headers.get("Cache-Control")?.includes("public") &&
        cache
      )
        ctx.waitUntil(cache.put(request, response.clone()));
      return response;
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(SECURITY))
      response.headers.set(key, value);
    return response;
  },
};
