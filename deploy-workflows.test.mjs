// The workflows deploy with the lockfile's firebase-tools, and a job that can get Google credentials runs no dependency
// code but that CLI's.
// - No step uses a Firebase action (FirebaseExtended/action-hosting-deploy fetched its CLI by version, `latest` by
//   default), no run script names `firebase-tools` (`npx firebase-tools@16`, `npm i -g firebase-tools`) or the
//   standalone installer (`curl https://firebase.tools | bash`), and every `firebase` command is `npx --no firebase`
//   after an `npm ci` in the same job: the CLI npm ci installed from package-lock.json, which `npx --no` never swaps
//   for a registry download.
// - A job that can mint the GitHub OIDC token Workload Identity Federation exchanges for the deploy service account
//   (an OIDC job: its permissions or the workflow's name `id-token` or `write-all`, in any form) runs no dependency
//   code but that CLI's. No line of the job (run scripts, env, inputs; the workflow's header too, whose env and
//   defaults it inherits) names an npm, npx, node, yarn, pnpm, bun, corepack or Playwright command but a bare
//   `npm ci --ignore-scripts` and `npx --no firebase` (and setup-node's `cache: npm`), nor `node_modules` (its .bin
//   tools), no step uses a local action or workflow (`uses: ./...`) or actions/github-script, and no line starts
//   repo code without a named tool (`repoCode` below: a relative path, a command given as a path, a shell or
//   interpreter with an argument, make). What it can't see is a command hidden from a text check (a YAML escape, an
//   expression that builds it): review. Install scripts, tests and builds run in a job without id-token.
// - No workflow reads a stored secret (`secrets` in a `${{ }}` expression, `secrets: inherit`) or passes a key to
//   google-github-actions/auth (`credentials_json`): deploys authenticate through Workload Identity Federation, with
//   no service account key.
// - firebase.json's Hosting config has no predeploy or postdeploy hook (the deploy job would run it) and a public dir
//   below the repo root, where google-github-actions/auth writes its credentials file (gha-creds-*.json).
// - Every job has `timeout-minutes`: GitHub's default is six hours, and a hung job holds the queue of live deploys.
// - firebase.json serves the pages `no-cache` (Hosting's default keeps them an hour, past a release that removed their
//   build files) and leaves /_app/ out of the rewrite to index.html, so a missing build file is a 404 and not the page,
//   kept for a year under that file's address.
// The workflows are read as text, so their layout is fixed, and anything else fails: `jobs:` is the last top-level
// key, a block whose jobs sit at two spaces with bare ids, and there are no YAML anchors (an alias could carry
// id-token into a job that never names it). Only full-line comments are skipped: a trailing comment counts as code.
// Run by `npm run test:gates` (`npm run lint`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = import.meta.dirname;
const workflowsDir = join(root, '.github/workflows');

const isComment = line => /^\s*#/.test(line);
/** A text without its full-line comments. */
const code = text =>
  text
    .split('\n')
    .filter(line => !isComment(line))
    .join('\n');

/** The workflow's text before `jobs:`, each job's text by job id, and the lines after `jobs:` in no job. */
export function splitJobs(workflow) {
  const [header, body, ...more] = workflow.split(/^jobs:[ \t]*(?:#.*)?$/m);
  const jobs = {};
  const unread = body === undefined || more.length ? ['jobs: no single block of jobs'] : [];
  let current;
  for (const line of (body ?? '').split('\n')) {
    const id = /^ {2}([\w-]+):[ \t]*(?:#.*)?$/.exec(line);
    if (id) jobs[(current = id[1])] = '';
    else if (current && (line.trim() === '' || isComment(line) || /^ {3}/.test(line))) jobs[current] += `${line}\n`;
    else if (line.trim() !== '' && !isComment(line)) unread.push(line.trim());
  }
  return { header, jobs, unread };
}

/** A text's `run:` scripts in order, full-line comments dropped. */
export function runScripts(text) {
  const lines = text.split('\n');
  const scripts = [];
  for (let i = 0; i < lines.length; i++) {
    const run = /^(\s*)(?:-\s+)?run:[ \t]*(.*)$/.exec(lines[i]);
    if (!run) continue;
    const indent = run[1].length + (/^\s*-\s/.test(lines[i]) ? 2 : 0);
    let script = [];
    if (/^[|>][-+]?\d*[ \t]*(?:#.*)?$/.test(run[2])) {
      while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].search(/\S/) > indent)) {
        script.push(lines[++i]);
      }
    } else {
      script = [run[2].replace(/^(['"])(.*)\1$/, '$2')];
    }
    scripts.push(script.filter(line => !/^\s*#/.test(line)).join('\n'));
  }
  return scripts;
}

// `firebase` as a word of its own: not firebase.json, firebase-tools, .firebaserc or a path ending in /firebase
const firebaseWord = /(?<![\w./@-])firebase(?![\w.@/-])/g;
const lockfileCli = 'npx --no firebase';
// a path's last part too (/usr/bin/npm), but not ~/.npm or setup-node
const anyTool = /(?<![\w.@-])(?:npm|npx|node|yarn|pnpm|bunx?|corepack|playwright)(?![\w.@/-])/g;
// `--ignore-scripts` bare and last: `--ignore-scripts=false`, or any flag after it, would run install scripts
const allowedInOidcJob = [/^npm ci --ignore-scripts(?=[ \t]*(?:$|[;&|)#]))/, /^npx --no firebase(?![\w.@/-])/];
const setupNodeCache = /^\s*cache:\s*(['"]?)npm\1\s*$/;
const grantsOidc = text => /id-token|write-all/i.test(code(text));
const uses = /(?:^|[\s{,])['"]?uses['"]?\s*:\s*['"]?([^\s'"#,}]+)/gm;

// Repo code started without a named tool. A relative path anywhere (`./build.sh`, `bash ../x`); a command given as a
// path (`scripts/build.sh`, `$GITHUB_WORKSPACE/x`): the line's first word, the `run:` value's, or one after a shell
// separator or `then`, `do`, `exec`, `env` and the like (a path as an argument, as in `test ! -e apps/svelte/public`,
// is fine); a shell or interpreter with any argument (`bash x.sh`, `bash -c '...'`, `. x`; a bare `shell: bash` is
// fine); make; actions/github-script, whose script can require() any file.
const repoCode = [
  /(?:^|[\s;&|(`'"=:<>{,])\.{1,2}\//,
  /(?:^\s*(?:-\s+)?|\brun['"]?\s*:\s*(?:[|>][-+]?\d*\s*)?|[;&|(`]\s*|(?<![\w.@/-])(?:then|do|else|exec|env|xargs|nohup|sudo|command|time|!)\s+)['"]?[^\s:'"]*\//m,
  /(?<![\w.@/-])(?:sh|bash|zsh|dash|ksh|fish|source|python3?|perl|ruby|deno)[ \t]+[^\s#]/,
  /(?:^|[\s;&|(`])\.[ \t]+[^\s#]/,
  /(?<![\w.@/-])make(?![\w.@/-])/
];

/** What a line of an OIDC job, or of the header when a job is one, runs against the rules above; empty when nothing. */
function oidcLineProblems(where, line) {
  if (setupNodeCache.test(line)) return [];
  const commands = [...line.matchAll(anyTool)].map(m => line.slice(m.index));
  const action = [...line.matchAll(uses)].some(m => /^(?:\.{1,2}\/|actions\/github-script(?![\w.-]))/i.test(m[1]));
  return commands.some(command => !allowedInOidcJob.some(allowed => allowed.test(command))) ||
    /node_modules/.test(line) ||
    action ||
    repoCode.some(pattern => pattern.test(line))
    ? [`${where} has \`${line.trim()}\``]
    : [];
}

/** What a workflow does against the rules above; empty when nothing. */
export function workflowProblems(workflow) {
  const problems = [];
  const text = code(workflow);
  for (const m of text.matchAll(/\$\{\{[^}]*?\bsecrets\b[^}]*|\bcredentials_json\b|\bsecrets\s*:\s*inherit\b/g)) {
    problems.push(
      `${m[0].replace(/\s+/g, ' ').trim()}: a stored secret or key (deploys are keyless; the GitHub token is github.token)`
    );
  }
  for (const m of text.matchAll(uses)) {
    if (/firebase/i.test(m[1])) problems.push(`uses ${m[1]}: deploy with \`${lockfileCli}\` instead`);
  }
  for (const m of text.matchAll(/(?:^|[\s[{,])&[\w-]+/gm)) {
    problems.push(`anchor ${m[0].trim()}: the gate reads no YAML anchors or aliases`);
  }
  const { header, jobs, unread } = splitJobs(workflow);
  for (const line of unread) problems.push(`\`${line}\`: not in a job at two spaces after a last \`jobs:\``);
  const oidcEverywhere = grantsOidc(header);
  let anyOidcJob = false;
  for (const [id, job] of Object.entries(jobs)) {
    const script = runScripts(job).join('\n');
    for (const m of script.matchAll(/firebase-tools|firebase\.tools/g)) {
      problems.push(`${id}: runs ${m[0]}, not the lockfile's CLI`);
    }
    for (const m of script.matchAll(firebaseWord)) {
      const call = script.slice(Math.max(0, m.index - lockfileCli.length + 'firebase'.length), m.index + 8);
      if (call !== lockfileCli) problems.push(`${id}: a firebase command not run as \`${lockfileCli}\``);
      else if (!/(?<![\w-])npm ci(?![\w-])/.test(script.slice(0, m.index))) {
        problems.push(`${id}: \`${lockfileCli}\` before any \`npm ci\``);
      }
    }
    if (oidcEverywhere || grantsOidc(job)) {
      anyOidcJob = true;
      problems.push(
        ...code(job)
          .split('\n')
          .flatMap(line => oidcLineProblems(`${id} can mint OIDC tokens but`, line))
      );
    }
  }
  if (anyOidcJob)
    problems.push(
      ...code(header)
        .split('\n')
        .flatMap(line => oidcLineProblems('the header (env, defaults) of a workflow with an OIDC job', line))
    );
  return problems;
}

/** What firebase.json's Hosting config does against the rules above; empty when nothing. */
export function hostingProblems(firebaseJson) {
  return [firebaseJson.hosting ?? []].flat().flatMap(site => {
    const name = site.target ?? site.site ?? 'hosting';
    const publicDir = relative(root, resolve(root, site.public ?? '.'));
    return [
      ...['predeploy', 'postdeploy'].filter(hook => hook in site).map(hook => `${name}: a ${hook} hook`),
      ...(publicDir === '' || publicDir.startsWith('..')
        ? [`${name}: public dir ${site.public} is not below the root`]
        : [])
    ];
  });
}

/** The jobs with no time limit of their own. */
export const unboundedJobs = workflow =>
  Object.entries(splitJobs(workflow).jobs)
    .filter(([, job]) => !/^ {4}timeout-minutes: \d+\s*(?:#.*)?$/m.test(code(job)))
    .map(([id]) => id);

// The pages, and the one Hosting answers a missing file with: without its own rule that 404 goes out under the hashed
// files' header, and a browser keeps it for a year. Not one rule for everything else: it would replace the
// Cache-Control the API function sends.
const revalidated = ['/', '/help', '/404*'];

/** What firebase.json's Hosting config lets a browser keep too long; empty when nothing. */
export function cacheProblems(firebaseJson) {
  const problems = [];
  for (const site of [firebaseJson.hosting].flat()) {
    const cacheControl = source =>
      site.headers?.find(h => h.source === source)?.headers.find(({ key }) => key.toLowerCase() === 'cache-control')
        ?.value ?? '';
    for (const page of revalidated) {
      if (!cacheControl(page).includes('no-cache')) problems.push(`${page}: not served no-cache`);
    }
    if (site.headers?.some(({ source }) => source.startsWith('!'))) {
      problems.push("a header rule for all but some paths: it replaces the API's own headers");
    }
    if (site.rewrites?.some(({ source, destination }) => destination && source !== '!/_app/**')) {
      problems.push('a rewrite answers a missing build file with a page: its source must be !/_app/**');
    }
  }
  return problems;
}

const workflows = readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name));
const read = name => readFileSync(join(workflowsDir, name), 'utf8');

for (const name of workflows) {
  test(`${name}: lockfile CLI only, nothing else in an OIDC job`, () =>
    assert.deepEqual(workflowProblems(read(name)), []));
  test(`${name}: every job has timeout-minutes`, () => assert.deepEqual(unboundedJobs(read(name)), []));
}

test('firebase.json: no deploy hooks, public dir below the root', () => {
  assert.deepEqual(hostingProblems(JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'))), []);
});

test('firebase.json: pages revalidated, a missing build file is a 404', () => {
  assert.deepEqual(cacheProblems(JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'))), []);
});

test('both Hosting workflows deploy with the lockfile CLI from a job that can mint OIDC tokens', () => {
  for (const name of ['firebase-hosting-merge.yml', 'firebase-hosting-pull-request.yml']) {
    const deployJobs = Object.entries(splitJobs(read(name)).jobs).filter(
      ([, job]) => /id-token:\s*write/.test(job) && runScripts(job).some(s => s.includes(lockfileCli))
    );
    assert.equal(deployJobs.length, 1, `${name}: no deploy job of the expected shape: update this test`);
  }
});

// probes: each violation must fail, a deploy job of the expected shape must pass
const workflow = (jobs, header = 'on: push\n') => `${header}jobs:\n${jobs}`;
const job = (steps, permissions = '      contents: read\n      id-token: write\n') =>
  `  deploy:\n    runs-on: ubuntu-latest\n    permissions:\n${permissions}    steps:\n${steps}`;
const run = command => `      - run: ${command}\n`;
const good = run('npm ci --ignore-scripts') + run('npx --no firebase deploy --only hosting:site --non-interactive');

test('a deploy job of the expected shape passes, block scripts and comments included', () => {
  assert.deepEqual(workflowProblems(workflow(job(good))), []);
  const block =
    '      - uses: actions/setup-node@0123 # v7\n        with:\n          node-version-file: .nvmrc\n' +
    '          cache: "npm"\n' +
    run('npm ci --ignore-scripts') +
    '      - name: Deploy\n        run: |\n          # a comment naming firebase, npm run build and node_modules\n' +
    '          if ! out=$(npx --no firebase hosting:channel:deploy "pr-$N" --json); then exit 1; fi\n' +
    "          marker='<!-- firebase-hosting-preview -->'\n";
  assert.deepEqual(workflowProblems(workflow(job(block))), []);
});

test('a Firebase action fails', () => {
  const action =
    '      - uses: FirebaseExtended/action-hosting-deploy@29553fc0f0df023a63adbadd02d89f8e4011932a # v0.12.0\n';
  assert.deepEqual(workflowProblems(workflow(job(action))), [
    'uses FirebaseExtended/action-hosting-deploy@29553fc0f0df023a63adbadd02d89f8e4011932a: deploy with `npx --no firebase` instead'
  ]);
  assert.deepEqual(
    workflowProblems(workflow(job('      - { "uses": FirebaseExtended/action-hosting-deploy@0123 }\n'))),
    ['uses FirebaseExtended/action-hosting-deploy@0123: deploy with `npx --no firebase` instead']
  );
});

test('a stored secret or a key for auth fails', () => {
  const keyless = '(deploys are keyless; the GitHub token is github.token)';
  for (const [line, found] of [
    [
      "          firebaseServiceAccount: '${{ secrets.FIREBASE_SERVICE_ACCOUNT_CUEGENERATOR }}'\n",
      '${{ secrets.FIREBASE_SERVICE_ACCOUNT_CUEGENERATOR'
    ],
    ["          key: ${{ secrets['FIREBASE_SERVICE_ACCOUNT'] }}\n", "${{ secrets['FIREBASE_SERVICE_ACCOUNT']"],
    ['          all: ${{ toJSON(secrets) }}\n', '${{ toJSON(secrets)'],
    ['          k: ${{ x || secrets.K }} # trailing comments count\n', '${{ x || secrets.K'],
    ['    secrets: inherit\n', 'secrets: inherit']
  ]) {
    assert.deepEqual(
      workflowProblems(workflow(job(good + line))),
      [`${found}: a stored secret or key ${keyless}`],
      line
    );
  }
  const auth = '      - uses: google-github-actions/auth@0123 # v3\n        with:\n          credentials_json: x\n';
  assert.deepEqual(workflowProblems(workflow(job(auth + good))), [
    `credentials_json: a stored secret or key ${keyless}`
  ]);
  // a full-line comment may name them
  assert.deepEqual(workflowProblems(workflow(job(good + '      # no credentials_json, no ${{ secrets.X }}\n'))), []);
});

test('a versioned, global or standalone CLI fails', () => {
  for (const command of [
    'npx firebase-tools@16.0.1 deploy',
    'npm install -g firebase-tools',
    'curl -sL https://firebase.tools | bash'
  ]) {
    const problems = workflowProblems(
      workflow(job(run('npm ci --ignore-scripts') + run(command), '      contents: read\n'))
    );
    assert.ok(
      problems.some(p => /runs firebase(?:-tools|\.tools)/.test(p)),
      `${command}: ${problems}`
    );
  }
});

test('a firebase command that is not the lockfile CLI fails', () => {
  for (const command of [
    'npx firebase deploy',
    'firebase deploy',
    'npm exec firebase deploy',
    'npx --yes firebase deploy'
  ]) {
    assert.ok(
      workflowProblems(workflow(job(run('npm ci --ignore-scripts') + run(command)))).includes(
        'deploy: a firebase command not run as `npx --no firebase`'
      ),
      command
    );
  }
});

test('the lockfile CLI before npm ci fails', () => {
  const steps = run('npx --no firebase deploy') + run('npm ci --ignore-scripts');
  assert.deepEqual(workflowProblems(workflow(job(steps))), ['deploy: `npx --no firebase` before any `npm ci`']);
});

test('install scripts, tests, a build or local code in a job that can mint OIDC tokens fail', () => {
  for (const command of [
    'npm ci',
    'npm ci --ignore-scripts=false',
    'npm ci --ignore-scripts=true',
    'npm ci --ignore-scripts --ignore-scripts=false',
    'npm ci --ignore-scripts --foreground-scripts',
    'npm run pre-deploy',
    'npm test',
    'npx playwright install --with-deps',
    'node build.js',
    '/usr/local/bin/node build.js',
    './node_modules/.bin/vite build',
    'node_modules/.bin/playwright test',
    'PATH="$PWD/node_modules/.bin:$PATH" vite build',
    'npm ci --ignore-scripts # trailing comments count: npm test'
  ]) {
    assert.deepEqual(
      workflowProblems(workflow(job(run(command) + good))),
      [`deploy can mint OIDC tokens but has \`- run: ${command}\``],
      command
    );
  }
  for (const step of [
    '      - uses: ./.github/actions/build\n',
    "      - uses: '../build'\n",
    '      - { uses: ./build }\n',
    '      - { run: npm test }\n',
    '      - name: Build\n        env:\n          BUILD: npm run build\n        run: $BUILD\n',
    '      - name: Build\n        shell: node {0}\n        run: require("./build")\n',
    // a plain scalar run on more lines than one
    '      - run: echo built\n          && npm run build\n'
  ]) {
    const problems = workflowProblems(workflow(job(step + good)));
    assert.ok(problems.length > 0, step);
    for (const problem of problems) assert.match(problem, /^deploy can mint OIDC tokens but has /, step);
  }
  // a reusable workflow of the repo, called by an OIDC job
  assert.deepEqual(
    workflowProblems(
      workflow('  deploy:\n    permissions:\n      id-token: write\n    uses: ./.github/workflows/deploy.yml\n')
    ),
    ['deploy can mint OIDC tokens but has `uses: ./.github/workflows/deploy.yml`']
  );
});

test('repo code started without a named tool in a job that can mint OIDC tokens fails', () => {
  for (const command of [
    './scripts/build-and-test.sh',
    '../build.sh',
    'scripts/build.sh --all',
    '"$GITHUB_WORKSPACE/scripts/build.sh"',
    'true && scripts/test.sh',
    'exec scripts/test.sh',
    'bash scripts/e2e.sh',
    'sh -c "make test"',
    'bash < build.sh',
    'source scripts/env.sh',
    '. scripts/env.sh',
    'python3 build.py',
    'make',
    'make test'
  ]) {
    assert.deepEqual(
      workflowProblems(workflow(job(good + run(command)))),
      [`deploy can mint OIDC tokens but has \`- run: ${command}\``],
      command
    );
  }
  const script =
    '      - uses: actions/github-script@60a0d83039c74a4aee543508d2ffcb1c3799cdea # v7.0.1\n' +
    '        with:\n          script: return 1\n';
  assert.deepEqual(workflowProblems(workflow(job(script + good))), [
    'deploy can mint OIDC tokens but has `- uses: actions/github-script@60a0d83039c74a4aee543508d2ffcb1c3799cdea # v7.0.1`'
  ]);
  // a path as an argument, a bare shell, a URL: not repo code
  const fine =
    run('test ! -e apps/svelte/public') + '      - shell: bash\n        run: curl -fsS https://x.web.app/api\n';
  assert.deepEqual(workflowProblems(workflow(job(good + fine))), []);
});

test('id-token in any form, the job’s or the workflow’s, makes a job an OIDC job', () => {
  const npmCi = 'deploy can mint OIDC tokens but has `- run: npm ci`';
  for (const permissions of [
    '      id-token: write\n',
    '      "id-token": write\n',
    "      'id-token': 'write'\n",
    '      id-token: read\n'
  ]) {
    assert.deepEqual(workflowProblems(workflow(job(run('npm ci') + good, permissions))), [npmCi], permissions);
  }
  // permissions in flow style, or all of them
  for (const jobText of [
    `  deploy:\n    runs-on: ubuntu-latest\n    permissions: { id-token: write, contents: read }\n    steps:\n${run('npm ci')}`,
    `  deploy:\n    permissions: {"id-token": "write"}\n    steps:\n${run('npm ci')}`,
    `  deploy:\n    permissions: write-all\n    steps:\n${run('npm ci')}`
  ]) {
    assert.deepEqual(workflowProblems(workflow(jobText)), [npmCi], jobText);
  }
  // granted to every job from the workflow's permissions, block or flow
  for (const header of [
    'on: push\npermissions:\n  id-token: write\n',
    'on: push\npermissions: { id-token: write }\n',
    'on: push\npermissions: write-all\n'
  ]) {
    assert.deepEqual(
      workflowProblems(workflow(job(run('npm ci') + good, '      contents: read\n'), header)),
      [npmCi],
      header
    );
  }
  // the workflow's env and defaults reach the OIDC job
  assert.deepEqual(workflowProblems(workflow(job(good), 'on: push\ndefaults:\n  run:\n    shell: node {0}\n')), [
    'the header (env, defaults) of a workflow with an OIDC job has `shell: node {0}`'
  ]);
});

test('a layout the gate cannot read fails', () => {
  const layout = line => `\`${line}\`: not in a job at two spaces after a last \`jobs:\``;
  // jobs at four spaces, the first job's lines before any job id, a quoted job id
  assert.deepEqual(workflowProblems(`on: push\njobs:\n    deploy:\n      steps:\n${run('npm ci')}`), [
    layout('deploy:'),
    layout('steps:'),
    layout('- run: npm ci')
  ]);
  assert.deepEqual(
    workflowProblems(workflow(`  "deploy":\n    permissions:\n      id-token: write\n    steps:\n${run('npm ci')}`)),
    [layout('"deploy":'), layout('permissions:'), layout('id-token: write'), layout('steps:'), layout('- run: npm ci')]
  );
  // a top-level key after jobs (the workflow's permissions), jobs in flow style
  assert.deepEqual(
    workflowProblems(
      workflow(job(run('npm ci') + good, '      contents: read\n')) + 'permissions:\n  id-token: write\n'
    ),
    [layout('permissions:'), layout('id-token: write')]
  );
  assert.deepEqual(workflowProblems('on: push\njobs: { deploy: { runs-on: x } }\n'), [
    layout('jobs: no single block of jobs')
  ]);
  // an anchor, whose alias could carry id-token into another job
  const anchored =
    `  test:\n    permissions: &deploy\n      contents: read\n    steps:\n${run('npm ci')}` +
    `  deploy:\n    permissions: *deploy\n    steps:\n${good}`;
  assert.deepEqual(workflowProblems(workflow(anchored)), ['anchor &deploy: the gate reads no YAML anchors or aliases']);
});

test('install scripts and tests in a job without id-token pass', () => {
  const steps = run('npm ci') + run('npm run pre-deploy') + run('npx --no firebase --version');
  assert.deepEqual(workflowProblems(workflow(job(steps, '      contents: read\n'))), []);
});

test('a Hosting deploy hook or a public dir at the root fails', () => {
  assert.deepEqual(hostingProblems({ hosting: [{ target: 't', public: 'apps/svelte/public' }] }), []);
  assert.deepEqual(hostingProblems({ hosting: { site: 's', public: 'dist', predeploy: ['npm run build'] } }), [
    's: a predeploy hook'
  ]);
  assert.deepEqual(hostingProblems({ hosting: [{ target: 't', public: '.', postdeploy: 'x' }] }), [
    't: a postdeploy hook',
    't: public dir . is not below the root'
  ]);
  assert.deepEqual(hostingProblems({ hosting: [{ target: 't', public: '../site' }] }), [
    't: public dir ../site is not below the root'
  ]);
});

test('a job without its own time limit fails', () => {
  const bounded = '  a:\n    timeout-minutes: 5\n    steps:\n      - run: x\n';
  const stepOnly = '  b:\n    steps:\n      - run: x\n        timeout-minutes: 5\n';
  assert.deepEqual(unboundedJobs(workflow(bounded + stepOnly)), ['b']);
});

test('the Hosting config of before December 2026 fails: default caching, every path rewritten', () => {
  const before = { hosting: [{ site: 's', rewrites: [{ source: '**', destination: '/index.html' }] }] };
  assert.deepEqual(cacheProblems(before), [
    ...revalidated.map(page => `${page}: not served no-cache`),
    'a rewrite answers a missing build file with a page: its source must be !/_app/**'
  ]);
});

const noCache = source => ({ source, headers: [{ key: 'Cache-Control', value: 'no-cache' }] });

test('no rule for the 404 page fails: a missing build file would be kept for a year', () =>
  assert.deepEqual(cacheProblems({ hosting: [{ headers: [noCache('/'), noCache('/help')] }] }), [
    '/404*: not served no-cache'
  ]));

test('a header rule for all but some paths fails: it reaches the API', () =>
  assert.deepEqual(cacheProblems({ hosting: [{ headers: [...revalidated, '!/_app/immutable/**'].map(noCache) }] }), [
    "a header rule for all but some paths: it replaces the API's own headers"
  ]));
