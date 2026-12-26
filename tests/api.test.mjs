import test from "node:test";
import assert from "node:assert/strict";
import {
  handleApi,
  normalizeTitle,
  providerLinks,
  imageUrl,
} from "../edge/worker.mjs";
const fixture = {
  title: "Example film",
  imdb_id: "tt1234567",
  tmdb_id: 1234,
  vote_average: 8.1,
  genres: ["Drama"],
  poster: "https://image.tmdb.org/t/p/original/a123.jpg",
};
const request = (path) => new Request(`https://agregator.example${path}`);
test("catalog preserves IDs, filters invalid entries and caps page count", async () => {
  let target;
  const response = await handleApi(
    request("/api/catalog?type=movie&page=2"),
    async (url) => {
      target = url;
      return Response.json({
        results: [fixture, null, { title: "No ID" }],
        total_pages: 900,
      });
    },
  );
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(target, "https://api.2embed.cc/trending?page=2");
  assert.equal(data.results.length, 1);
  assert.equal(data.results[0].id, "tt1234567");
  assert.equal(data.total_pages, 500);
  assert.match(response.headers.get("cache-control"), /public/);
});
test("serial catalog normalizes name and uses the TV source", async () => {
  const response = await handleApi(
    request("/api/catalog?type=show"),
    async (url) => {
      assert.equal(url, "https://api.2embed.cc/trendingtv?page=1");
      return Response.json({
        results: [{ ...fixture, title: null, name: "Example series" }],
      });
    },
  );
  const data = await response.json();
  assert.equal(data.results[0].title, "Example series");
  assert.equal(data.results[0].type, "show");
});
test("episode selections reach every serial provider with appropriate IDs", async () => {
  const response = await handleApi(
    request("/api/title?type=show&id=tt1234567&season=3&episode=7"),
    async () => Response.json(fixture),
  );
  const data = await response.json();
  assert.equal(data.sources.length, 4);
  assert.equal(
    data.sources.find((s) => s.name === "VidLink").url,
    "https://vidlink.pro/tv/1234/3/7",
  );
  assert.equal(
    data.sources.find((s) => s.name === "CinemaOS").url,
    "https://cinemaos.tech/player/1234/3/7",
  );
  assert.equal(
    data.sources.find((s) => s.name === "2Embed").url,
    "https://www.2embed.cc/embedtv/tt1234567&s=3&e=7",
  );
  assert.equal(
    data.sources.find((s) => s.name === "VidSrc").url,
    "https://vidsrc-embed.ru/embed/tv/tt1234567/3-7",
  );
});
test("movie providers use IMDb and TMDB only where appropriate", () => {
  const links = providerLinks(normalizeTitle(fixture, "movie"));
  assert.equal(
    links.find((s) => s.name === "CinemaOS").url,
    "https://cinemaos.tech/player/1234",
  );
  assert.equal(
    providerLinks(normalizeTitle({ ...fixture, tmdb_id: null }, "movie"))
      .length,
    2,
  );
});
test("invalid route, method, type, ID, page, season and episode never call upstream", async () => {
  const noFetch = () => {
    throw new Error("Must not fetch");
  };
  for (const path of [
    "/api/catalog?type=other",
    "/api/catalog?page=-1",
    "/api/catalog?page=501",
    "/api/catalog?page=1.2",
    "/api/title?id=https://evil.example",
    "/api/title?id=tt1234567&season=0",
    "/api/title?id=tt1234567&episode=10001",
  ])
    assert.equal((await handleApi(request(path), noFetch)).status, 400, path);
  assert.equal((await handleApi(request("/api/missing"), noFetch)).status, 404);
  assert.equal(
    (
      await handleApi(
        new Request("https://example.com/api/catalog", { method: "POST" }),
        noFetch,
      )
    ).status,
    405,
  );
});
test("upstream failure, timeout and malformed data yield safe uncached errors", async () => {
  for (const fetcher of [
    async () => new Response("no", { status: 503 }),
    async () => new Response("<html>bad"),
    async () => Response.json({ error: "private internal error" }),
    async () => Response.json({ results: null }),
    async () => {
      throw new Error("private timeout details");
    },
  ]) {
    const response = await handleApi(request("/api/catalog"), fetcher);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.doesNotMatch(await response.text(), /private|<html>/);
  }
});
test("metadata strips secrets, embed fields and unsafe artwork", () => {
  const title = normalizeTitle(
    {
      ...fixture,
      poster: "javascript:alert(1)",
      embed_imdb: "https://bad.example",
      secret: "private",
      genres: [{ name: "Drama" }, "Drama"],
      vote_average: 100,
    },
    "movie",
  );
  assert.equal(title.poster, "");
  assert.equal(title.rating, null);
  assert.deepEqual(title.genres, ["Drama"]);
  assert.equal(title.secret, undefined);
  assert.equal(title.embed_imdb, undefined);
  assert.equal(
    imageUrl("https://image.tmdb.org.evil.example/t/p/original/a.jpg"),
    "",
  );
  assert.equal(
    imageUrl(fixture.poster),
    "https://image.tmdb.org/t/p/w500/a123.jpg",
  );
});
test("health is local and includes deployed application version", async () => {
  const response = await handleApi(request("/health"), () => {
    throw new Error("offline");
  });
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "agregator",
    version: "0.1.0",
  });
  assert.match(
    response.headers.get("Content-Security-Policy"),
    /frame-ancestors 'none'/,
  );
});
