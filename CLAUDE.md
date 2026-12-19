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
- `apps/svelte` uses vitest (5) for unit tests and Playwright for end-to-end tests. `vi.mock` of a package applies to the test file's static imports too (see `src/services.test.ts`). Only to run a module's top-level code again, such as with another config, call `vi.resetModules()` and import it with `await import()` (see `src/firebase.test.ts`).
- Types: `npm run check` at the root (turbo builds `packages/core` first: the app resolves core through its `build/`, so svelte-check run alone on a fresh checkout fails). `pre-deploy`, so CI and pre-push, runs it after the app build and before the tests: svelte-kit sync, `vite build` and the Playwright web server all rewrite `.svelte-kit/`, so these must not overlap.
- A save of the same cue while its POST is in flight is skipped (double-click guard, `apps/svelte/src/save.ts`). An e2e test that saves twice must wait until the first POST has settled; when nothing on the page shows that, retry the save (`expect(...).toPass()`).

## The app (Svelte 5, SvelteKit 3)

- Every component of the app compiles in runes mode (`compilerOptions.runes` in `apps/svelte/vite.config.ts`): `$props`, `$state`, `$derived`, `$effect`, `onclick=`, callback props and `{@render children()}`. Legacy syntax (`export let`, `$:`, `on:`, `<slot>`, `createEventDispatcher`) fails `npm run lint`, and all of it but `createEventDispatcher` fails `npm run check` too; only `export let` and `$:` fail `vite build`. Which check catches which: see "Lint and format".
- SvelteKit 3 has no `svelte.config.js`: the Kit options, the adapter (`adapter-static`, written to `apps/svelte/public`) and the preprocessor are passed to `sveltekit()` in `vite.config.ts`. `tsconfig.json` extends `$app/tsconfig`, which `svelte-kit sync` writes to `apps/svelte/node_modules/$app`.
- The form shows the cue it is mounted with: "Load my prev Cue" remounts it through a `{#key}` bumped on every load (`src/routes/+page.svelte`), since Svelte 5 does not re-apply an unchanged prop. Side effects of the remount:
  - Focus: Svelte 5's `autofocus` only focuses when nothing else has focus, and after a click or Enter the load button has it, so `+page.svelte` focuses `#performer` itself after each remount (`tests/prev-cue.test.ts` checks both). The `autofocus` attribute still focuses Performer on page load.
  - Analytics: each load starts a new timing-warning tracker, so `timing_warning_shown` fires again on every load of a cue with a timing warning (on Svelte 4 it fired on the first load only).
- TypeScript: the app declares 6 (SvelteKit 3 wants it), `packages/core` 5.9 (ts-jest 29 wants < 6). The root `node_modules` holds core's 5.9, and svelte-check, hoisted there, type-checks the app with it.

## Lint and format

- `npm run lint` at the root (turbo) runs each workspace's `lint`: `prettier --check . && eslint .`. Both are part of `pre-deploy`, so CI and pre-push fail on either.
- ESLint 10 with one flat config for both workspaces, `eslint.config.mjs` at the root; there is no `.eslintrc*` or `.eslintignore` (ignores are in the config). ESLint looks the config up from each linted file's directory, so `eslint .` run in a workspace finds it. All ESLint packages are root `devDependencies`, since the config imports them from there. turbo's `globalDependencies` lists the config, so a change to it re-runs every lint.
  - Both workspaces lint `.js`, `.mjs`, `.cjs`, `.ts`, `.mts` and `.cts` (`.cjs` and core's `.js` as CommonJS, `require()` allowed); the app also `.svelte` and rune modules (`.svelte.ts`, parsed with the TypeScript parser).
  - `apps/svelte` (tests and configs included): `@eslint/js` recommended, typescript-eslint recommended, eslint-plugin-svelte recommended (`.svelte` parsed in runes mode with the TypeScript parser) plus `svelte/valid-compile` and a ban on importing `createEventDispatcher` (see below). Plain `href="/..."` links are allowed (`no-navigation-without-resolve` with `ignoreLinks`): the site has no base path, and `resolve()` would prerender them as `./...`.
  - `packages/core`: `@eslint/js` recommended, eslint-plugin-import-x (resolved with eslint-import-resolver-typescript against core's `tsconfig.json`) and typescript-eslint's adjustments of the core rules; `@typescript-eslint/no-unused-vars` only warns. No type-aware rules.
  - eslint-config-prettier last, for both: Prettier owns formatting, quotes included.
- Legacy Svelte syntax, by the check that catches it:
  - `export let`, `$:`: compile errors in runes mode, so `vite build`, `npm run check` (svelte-check) and ESLint's `svelte/valid-compile` all fail.
  - `on:click` (any `on:` directive), `<slot />`: only compiler warnings (`event_directive_deprecated`, `slot_element_deprecated`). `npm run lint` fails on them (`svelte/valid-compile` set to error, which makes every compiler warning an error), and so does `npm run check` (`svelte-check --fail-on-warnings`, so any svelte-check warning fails it). `vite build` does not.
  - `createEventDispatcher`: compiles with no warning; only `npm run lint` catches it (`no-restricted-imports` of it from `svelte`).
- Prettier 3 in both workspaces, each with its own config, as their styles differ: the app's `.prettierrc` (no trailing commas, `arrowParens: avoid`, prettier-plugin-svelte, so `.svelte` files are checked and formatted) and core's `.prettierrc.js` (Prettier 2's `trailingComma: es5`, kept explicitly). Prettier also skips what each workspace's `.gitignore` lists.
- TypeScript: the app declares 6, `packages/core` 5.9 (see above); typescript-eslint parses both with the hoisted 5.9.

## Where code goes

- All timing and parsing logic belongs in `packages/core`, with tests. The app only renders what core returns.
- The API base URL comes from `apps/svelte/.env.*` (`VITE_API_BASE_URL`).
- Firebase is initialised once, in `apps/svelte/src/firebase.ts`: `firebaseApp`, from the `VITE_APP_*` config in `.env.production`, and `undefined` without it (development and test builds). Every Firebase service (analytics in `src/services.ts`, ...) is created on that app; nothing else calls `initializeApp`, and nothing logs the config.

## Conventions

- Conventional Commit messages (`fix: …`, `feat: …`, `test: …`, `docs: …`).
