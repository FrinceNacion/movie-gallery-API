# Agregator web — v0.1.0

Responsive Indonesian catalog for Movie Gallery API, targeting `https://agregator.icxhnk.com`.

## Architecture

- `public/`: original HTML, CSS and vanilla JavaScript, plus `_headers` for direct static responses. No framework or client API secrets.
- `edge/worker.mjs`: Cloudflare Worker adapter using the same primary metadata source and provider URL conventions as the original PHP API. PHP does not run in Workers. The existing PHP backend and endpoints remain available for PHP deployments.
- `tests/api.test.mjs`: deterministic tests using synthetic metadata and no network.
- `public/releases.js`: single source of What's New entries, available at `/whats-new` from desktop and mobile navigation.
- `wrangler.jsonc`: static asset deployment, API routing and the custom domain.

The web uses `/api/catalog?type=movie|show&page=1` and `/api/title?type=movie|show&id=tt1234567&season=1&episode=1`. Provider requests have a 12-second timeout; the browser has an 18-second timeout. Successful metadata is cached at the edge for ten minutes. Errors are not cached. IDs and pagination are validated; arbitrary URL fetching is unavailable. Normalization excludes unnecessary upstream fields.

Provider links open only after the visitor chooses them. The application does not fetch or play videos. Links are generated from the configured upstream conventions; their existence is not proof of stream availability, security or rights. VidLink and CinemaOS are offered only when a TMDB ID is available. TV season and episode selections are forwarded to all generated provider URLs.

## Run and verify

Requires Node.js 22+ and npm.

```sh
npm ci
npm run build
npm run dev
npm run check
npm test
npx wrangler deploy --dry-run
```

Build before the first development run. Open the local URL printed by Wrangler. Test movie and serial tabs, search, genre and sort, save/remove, reload saved list, title details, season/episode selection, empty states, provider failures, keyboard focus, and `/whats-new` at desktop and mobile widths. Do not open provider players during automated UI checks.

```sh
npm run deploy
curl https://agregator.icxhnk.com/health
curl 'https://agregator.icxhnk.com/api/catalog?type=movie&page=1'
```

Cloudflare authentication must belong to the account owning the DNS zone. The `custom_domain` route provisions DNS and TLS through Cloudflare; deployment should fail if the account cannot attach the hostname. For another host, edit the custom-domain route and canonical URL. Keep secrets in runtime secret storage, never in `public/` or Git.

## Product behavior and limitations

- Search and genre filters operate on loaded catalog pages. Load more expands the searchable set. This is not a global provider search.
- Saved titles use this browser's `localStorage`; no accounts or cross-device synchronization. A blocked/full store falls back to session memory and shows a warning.
- The application has no paid plans or account-gated functions. Identity variables in `.env.example` document a future integration contract only; no OAuth client or callback is provisioned and no login feature is claimed.
- Metadata, ratings, artwork and provider availability are supplied by third parties and are not independently verified. Errors are shown explicitly; no invented fallback catalog is shipped.
- Original repository has no explicit software license at the reviewed commit `95f6330d03ebb96f8fef5a1615e1f0fb175fd4e8`. This addition does not relicense the repository. See `THIRD_PARTY_NOTICES.md` before redistribution.
- Catalog/Identity onboarding into ICXHNK Labs is a separate integration operation and is not implied by a successful standalone deployment.

## Pull request

Branch: `codex/agregator-web`. Review this additive frontend and edge adapter against the upstream `main` branch. Existing PHP code is unchanged. GitHub authentication with fork/push/PR rights is required to publish the review.
