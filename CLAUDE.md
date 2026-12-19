# CLAUDE.md

Monorepo (npm workspaces): `packages/core` turns a tracklist and an optional Timings box into a .cue file; `apps/svelte` is the SvelteKit site that consumes core's TypeScript source.

The root scripts (`lint`, `check`, `test`, `format`, `build`, `pre-deploy`, `dev`) call the workspaces' scripts directly (`npm run <script> --workspaces --if-present`, or `-w <workspace>`); there is no task runner and no cache, so each run does all the work.

## Node

- Node 24, pinned in `.nvmrc` at the repo root (`24.24`, the newest 24.x installed with nvm): run `nvm use` there before `npm ci` or any script. Both GitHub workflows use the same major (`actions/setup-node`, `node-version: 24`, which gives the newest 24.x); change them and `.nvmrc` together.
- The floor is Node 24.12.0: firebase 13's `@firebase/*` packages declare `engines.node >=24.12.0`, so the root `package.json` declares it too, and the root `.npmrc` sets `engine-strict=true`: `npm ci` on an older Node fails with `EBADENGINE` instead of warning. A few optional dependencies of firebase-tools (`re2`, through `superstatic`) want 24.15 or later; below that npm skips them and still installs.
- Node only builds and tests the site; the deployed site is static (SvelteKit `adapter-static` on Firebase Hosting).

## Deploys

- Every push to `main` deploys the site live (`.github/workflows/firebase-hosting-merge.yml`).
- Each same-repo pull request gets a Firebase preview channel URL (`.github/workflows/firebase-hosting-pull-request.yml`). Try UI changes there.
  - A preview calls the production API and Firestore (the `/api` rewrite applies on preview channels too). Read freely, but don't save from a preview unless you mean to write production data: Save increments the public counter and writes a real `savedCues` document, tagged with the PR build's `appVersion`.
- Every page is served as its prerendered file: `cleanUrls` serves `public/help.html` at `/help` (the help page's own HTML and chunks, as `vite preview` serves it to the e2e tests) and 301s `/help.html` → `/help` and `/index.html` → `/`. `firebase.json` also redirects `/help/` → `/help` (301), where the page's relative `./_app/...` assets would load from `/help/_app/...` and render blank. Any other path falls through to the `**` → `/index.html` catch-all. Check routing changes with the Hosting emulator on a demo project, which never reaches production: put `firebase.json` (with an `emulators.hosting.port`) and a copy of `apps/svelte/public` in a scratch folder, then `firebase emulators:start --only hosting --project demo-cuegenerator`. Its `/api` rewrite goes to the non-existent demo project's function and gives a 404.
- Both workflows deploy with `FirebaseExtended/action-hosting-deploy` (pinned by SHA). The root's `firebase-tools` (16, needs Node 22 or later) serves only the local `npm run deploy` (`pre-deploy`, then `firebase deploy --only hosting:cuegenerator-v3`) and `npm run preview` (a `tmp` preview channel).

## Git hooks (simple-git-hooks, installed by `npm ci`)

- pre-commit runs `npm run format`.
- pre-push runs the full `npm run pre-deploy`: lint, type checks and all tests, Playwright included. Pushes are slow and fail on lint errors.
- The hooks live in the main checkout's `.git/hooks`, shared by every worktree, and the root `postinstall` (`npx simple-git-hooks`, then `npx playwright install --with-deps` for the e2e browsers) rewrites them on every `npm ci`. `SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 npm ci` leaves them alone.

## Tests

- Both workspaces use Vitest 5. Its tests import `describe`, `it`, `expect`, `vi`, ... from `vitest`; there are no globals.
- `packages/core` has an enforced 100% coverage threshold (statements, branches, functions, lines; v8 coverage, `vitest.config.mts`: `.mts`, as core's package.json has no "type"): `npm test` there (`vitest run --coverage`) fails below it. v8 counts an `if`'s implicit `else` as a branch, so a test must reach the case where the condition is false. A partial run (`npx vitest run src/parser.test.ts`, `-t`, watch) skips coverage, so it does not trip the threshold.
- `apps/svelte` uses Vitest for unit tests and Playwright for end-to-end tests. `vi.mock` of a package applies to the test file's static imports too (see `src/services.test.ts`). Only to run a module's top-level code again, such as with another config, call `vi.resetModules()` and import it with `await import()` (see `src/firebase.test.ts`).
- Types: `npm run check` at the root runs svelte-check in the app (it type-checks the core source the app imports too) and `tsc --noEmit` in core. Nothing has to be built first, on a fresh checkout either.
- `npm test` at the root runs core's tests, then the app's: Vitest, then Playwright, whose web server (`npm run build && npm run preview`) builds the site into `apps/svelte/public`, the folder both workflows deploy. That is the site's only build in `pre-deploy`; the web server's stdout is piped (`playwright.config.ts`), so the `vite build` output shows in the log, prefixed `[WebServer]`.
- `pre-deploy` (CI and pre-push) runs `lint`, then `check`, then `test`, one after another: svelte-kit sync (in `check`), `vite build` and the Playwright web server all rewrite `.svelte-kit/`, so they must not overlap. Keep it sequential.
- `apps/svelte/tests/analytics.test.ts` is the golden master of the GA4 hits (event names, `ep.*` params, `tid`), as the analytics experiment reads them: the unit tests mock the Firebase SDK, so only it notices an SDK upgrade that changes what reaches GA. It runs on the Playwright build, which has the Firebase config of `.env.production`. Only gtag.js itself is loaded from googletagmanager.com (it makes the hits). The test answers the hits (`/g/collect`) with a 204, fakes Firebase Installations and the SDK's `webConfig` fetch, stubs the counter API and aborts any other request off the site. gtag sends the batched events some seconds after they are logged, so the test polls for them. When a change to the hits is intended, update the expected events there.
- A save of the same cue while its POST is in flight is skipped (double-click guard, `apps/svelte/src/save.ts`). An e2e test that saves twice must wait until the first POST has settled; when nothing on the page shows that, retry the save (`expect(...).toPass()`).

## The app (Svelte 5, SvelteKit 3)

- Every component of the app compiles in runes mode (`compilerOptions.runes` in `apps/svelte/vite.config.ts`): `$props`, `$state`, `$derived`, `$effect`, `onclick=`, callback props and `{@render children()}`. Legacy syntax (`export let`, `$:`, `on:`, `<slot>`, `createEventDispatcher`) fails `npm run lint`, and all of it but `createEventDispatcher` fails `npm run check` too; only `export let` and `$:` fail `vite build`. Which check catches which: see "Lint and format".
- SvelteKit 3 has no `svelte.config.js`: the Kit options, the adapter (`adapter-static`, written to `apps/svelte/public`) and the preprocessor are passed to `sveltekit()` in `vite.config.ts`. `tsconfig.json` extends `$app/tsconfig`, which `svelte-kit sync` writes to `apps/svelte/node_modules/$app`.
- The form shows the cue it is mounted with: "Load my prev Cue" remounts it through a `{#key}` bumped on every load (`src/routes/+page.svelte`), since Svelte 5 does not re-apply an unchanged prop. Side effects of the remount:
  - Focus: Svelte 5's `autofocus` only focuses when nothing else has focus, and after a click or Enter the load button has it, so `+page.svelte` focuses `#performer` itself after each remount (`tests/prev-cue.test.ts` checks both). The `autofocus` attribute still focuses Performer on page load.
  - Analytics: each load starts a new timing-warning tracker, so `timing_warning_shown` fires again on every load of a cue with a timing warning (on Svelte 4 it fired on the first load only).
- `@cuegenerator-v2/core` is consumed from source: core's `package.json` `exports` (and `types`) point at `src/index.ts`, so the app's Vite build, its Vitest and svelte-check compile core's TypeScript directly. Core has no build step and no `build/` output. A checkout from before (built core or ran Turbo) may still hold the old output, which the `.gitignore`s and ESLint still ignore; remove it with `rm -rf packages/core/build .turbo apps/svelte/.turbo packages/core/.turbo`. Import core only through `@cuegenerator-v2/core` (its `index.ts`), not its internal files.
- TypeScript 6.0.3 for the whole repo: both workspaces declare `^6.0.3`, hoisted once to the root `node_modules`. Core's `tsconfig.json` is type-check only (`noEmit`, ES2022, `module: preserve` with bundler resolution, strict, `verbatimModuleSyntax`, so type-only imports use `import type`).

## Lint and format

- `npm run lint` at the root first checks the root's own config files (`lint:root`: `prettier --check` and `eslint` on `*.{js,mjs,cjs,ts,mts,cts}`, so `eslint.config.mjs` itself, with the root `.prettierrc`), then runs each workspace's `lint`: `prettier --check . && eslint .`. `npm run format` covers the same files. Both are part of `pre-deploy`, so CI and pre-push fail on either.
- ESLint 10 with one flat config for both workspaces, `eslint.config.mjs` at the root; there is no `.eslintrc*` or `.eslintignore` (ignores are in the config). ESLint looks the config up from each linted file's directory, so `eslint .` run in a workspace finds it. All ESLint packages are root `devDependencies`, since the config imports them from there.
  - Both workspaces lint `.js`, `.mjs`, `.cjs`, `.ts`, `.mts` and `.cts` (`.cjs` and core's `.js` as CommonJS, `require()` allowed); the app also `.svelte` and rune modules (`.svelte.ts`, parsed with the TypeScript parser).
  - `apps/svelte` (tests and configs included): `@eslint/js` recommended, typescript-eslint recommended, eslint-plugin-svelte recommended (`.svelte` parsed in runes mode with the TypeScript parser) plus `svelte/valid-compile` and a ban on importing `createEventDispatcher` (see below). Plain `href="/..."` links are allowed (`no-navigation-without-resolve` with `ignoreLinks`): the site has no base path, and `resolve()` would prerender them as `./...`.
  - `packages/core`: `@eslint/js` recommended, eslint-plugin-import-x (resolved with eslint-import-resolver-typescript against core's `tsconfig.json`) and typescript-eslint's adjustments of the core rules; `@typescript-eslint/no-unused-vars` only warns. No type-aware rules.
  - The root's config files (`eslint.config.mjs`): `@eslint/js` recommended and typescript-eslint recommended.
  - eslint-config-prettier last, for both: Prettier owns formatting, quotes included.
- Legacy Svelte syntax, by the check that catches it:
  - `export let`, `$:`: compile errors in runes mode, so `vite build`, `npm run check` (svelte-check) and ESLint's `svelte/valid-compile` all fail.
  - `on:click` (any `on:` directive), `<slot />`: only compiler warnings (`event_directive_deprecated`, `slot_element_deprecated`). `npm run lint` fails on them (`svelte/valid-compile` set to error, which makes every compiler warning an error), and so does `npm run check` (`svelte-check --fail-on-warnings`, so any svelte-check warning fails it). `vite build` does not.
  - `createEventDispatcher`: compiles with no warning; only `npm run lint` catches it (`no-restricted-imports` of it from `svelte`).
- Prettier 3 in both workspaces, each with its own config, as their styles differ: the app's `.prettierrc` (no trailing commas, `arrowParens: avoid`, prettier-plugin-svelte, so `.svelte` files are checked and formatted) and core's `.prettierrc.js` (Prettier 2's `trailingComma: es5`, kept explicitly). The root `.prettierrc` (the app's style, without the Svelte plugin) is for the root's own files; Prettier uses the nearest config, so it does not reach the workspaces. Prettier also skips what each workspace's `.gitignore` lists.
- TypeScript: typescript-eslint parses everything with the repo's one TypeScript (6.0.3; typescript-eslint 8.76 supports < 6.1).

## Where code goes

- All timing and parsing logic belongs in `packages/core`, with tests. The app only renders what core returns.
- The app calls its API on its own origin, with relative URLs (`/api` for the token, `/api/counter`), built in `ApiService` (`apps/svelte/src/services.ts`). Never put the function's `cloudfunctions.net` URL in app code.
  - Production: Firebase Hosting rewrites `/api` and `/api/**` to the `api` Cloud Function (2nd gen, `us-central1`) in `firebase.json`, before the `**` → `/index.html` catch-all. Both rules are needed: `/api/**` does not match `/api` itself. Preview channels apply the same rewrites, so previews use the production API (see "Deploys"). The function gets the full path (`/api/counter`) and query string; its server strips a leading `/api`, so it also still serves `/counter` and keeps CORS for the old React site and localhost callers. Hosting cuts a request to a function at 60 s (504), and does not cache its responses on the CDN unless they send `Cache-Control: public` (the token response must never do that).
  - `vite dev`: the dev server proxies `/api`, `/api/...` and `/api?...` (not `/api-something`) unchanged to `https://us-central1-cuegenerator.cloudfunctions.net` (`server.proxy` in `apps/svelte/vite.config.ts`), so dev talks to the production API, same-origin. `vite preview` proxies nothing (`preview.proxy: {}`; it would otherwise inherit `server.proxy`): it only serves Playwright, whose tests stub `**/api` and `**/api/counter` with `page.route` and must never reach the real API; an unstubbed call gets the preview server's 404.
  - `VITE_API_BASE_URL` in `apps/svelte/.env.*` is empty (unset means empty too). Set an origin there only to call an API cross-origin instead (the server's CORS must allow the page's origin).
- Firebase is initialised once, in `apps/svelte/src/firebase.ts`: `firebaseApp`, from the `VITE_APP_*` config in `.env.production`, and `undefined` without it (development and test builds). Every Firebase service (analytics in `src/services.ts`, ...) is created on that app; nothing else calls `initializeApp`, and nothing logs the config.
- The Firebase web SDK is `firebase` 13, used only for Analytics (`initializeAnalytics`, `logEvent`); it ships in its own chunk of about 45 kB (15 kB gzip). Since 11.8 a `FirebaseApp`'s `automaticDataCollectionEnabled` defaults to `true`; only App Check and AI Logic read it. Its packages need Node 24.12 or later (see "Node").

## Conventions

- Conventional Commit messages (`fix: …`, `feat: …`, `test: …`, `docs: …`).
