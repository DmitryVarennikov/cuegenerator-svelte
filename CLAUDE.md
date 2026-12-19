# CLAUDE.md

Monorepo (npm workspaces + turbo): `packages/core` turns a tracklist and an optional Timings box into a .cue file; `apps/svelte` is the SvelteKit site that consumes core's build.

## Node

- Node 24, pinned in `.nvmrc` at the repo root: run `nvm use` there before `npm ci` or any script. Both GitHub workflows use the same major (`actions/setup-node`, `node-version: 24`); change them and `.nvmrc` together.
- Node only builds and tests the site; the deployed site is static (SvelteKit `adapter-static` on Firebase Hosting).

## Deploys

- Every push to `main` deploys the site live (`.github/workflows/firebase-hosting-merge.yml`).
- Each same-repo pull request gets a Firebase preview channel URL (`.github/workflows/firebase-hosting-pull-request.yml`). Try UI changes there.

## Git hooks (simple-git-hooks, installed by `npm ci`)

- pre-commit runs `npm run format`.
- pre-push runs the full `npm run pre-deploy`: lint plus all tests, Playwright included. Pushes are slow and fail on lint errors.

## Tests

- `packages/core` uses jest with an enforced 100% coverage threshold (statements, branches, functions, lines): `npm test` there (`jest --coverage`) fails below it. A partial run (`npx jest src/parser.test.ts`, `-t`, watch) skips coverage, so it does not trip the threshold.
- `apps/svelte` uses vitest (3) for unit tests and Playwright for end-to-end tests. `vi.mock` of a package applies to the test file's static imports too (see `src/services.test.ts`). Only to run a module's top-level code again, such as with another config, call `vi.resetModules()` and import it with `await import()` (see `src/firebase.test.ts`).
- Types: `npm run check` at the root (turbo builds `packages/core` first: the app resolves core through its `build/`, so svelte-check run alone on a fresh checkout fails). `pre-deploy`, so CI and pre-push, runs it after the app build and before the tests: svelte-kit sync, `vite build` and the Playwright web server all rewrite `.svelte-kit/`, so these must not overlap.
- A save of the same cue while its POST is in flight is skipped (double-click guard, `apps/svelte/src/save.ts`). An e2e test that saves twice must wait until the first POST has settled; when nothing on the page shows that, retry the save (`expect(...).toPass()`).

## Where code goes

- All timing and parsing logic belongs in `packages/core`, with tests. The app only renders what core returns.
- The API base URL comes from `apps/svelte/.env.*` (`VITE_API_BASE_URL`).
- Firebase is initialised once, in `apps/svelte/src/firebase.ts`: `firebaseApp`, from the `VITE_APP_*` config in `.env.production`, and `undefined` without it (development and test builds). Every Firebase service (analytics in `src/services.ts`, ...) is created on that app; nothing else calls `initializeApp`, and nothing logs the config.

## Conventions

- Conventional Commit messages (`fix: …`, `feat: …`, `test: …`, `docs: …`).
