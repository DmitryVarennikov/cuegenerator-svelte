// The workflows deploy with the lockfile's firebase-tools, and a job that can get Google credentials runs no dependency
// code but that CLI's.
// - No step uses a Firebase action (FirebaseExtended/action-hosting-deploy fetched its CLI by version, `latest` by
//   default), no run script names `firebase-tools` (`npx firebase-tools@16`, `npm i -g firebase-tools`) or the
//   standalone installer (`curl https://firebase.tools | bash`), and every `firebase` command is `npx --no firebase`
//   after an `npm ci` in the same job: the CLI npm ci installed from package-lock.json, which `npx --no` never swaps
//   for a registry download.
// - A job with `id-token: write` (it can mint the GitHub OIDC token that Workload Identity Federation exchanges for the
//   deploy service account) runs no npm, npx, node, yarn, pnpm, bun or Playwright command but `npm ci --ignore-scripts`
//   and `npx --no firebase`: no install script, no test, no build. Those run in a job without id-token.
// - No workflow reads a stored secret (`secrets.*`) or passes a key to google-github-actions/auth (`credentials_json`):
//   deploys authenticate through Workload Identity Federation, with no service account key.
// - firebase.json's Hosting config has no predeploy or postdeploy hook (the deploy job would run it) and a public dir
//   below the repo root, where google-github-actions/auth writes its credentials file (gha-creds-*.json).
// The workflows are read as text, with the repo's two-space indentation. Run by `npm run test:gates` (`npm run lint`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = import.meta.dirname;
const workflowsDir = join(root, '.github/workflows');

/** The workflow's text before `jobs:` and each job's text, by job id. */
export function splitJobs(workflow) {
  const [header, body = ''] = workflow.split(/^jobs:[ \t]*(?:#.*)?$/m);
  const jobs = {};
  let current;
  for (const line of body.split('\n')) {
    const id = /^ {2}([\w-]+):[ \t]*(?:#.*)?$/.exec(line);
    if (id) jobs[(current = id[1])] = '';
    else if (current) jobs[current] += `${line}\n`;
  }
  return { header, jobs };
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
const anyTool = /(?<![\w./@-])(?:npm|npx|node|yarn|pnpm|bunx?|corepack|playwright)(?![\w.@/-])/g;
const allowedInOidcJob = [/^npm ci --ignore-scripts(?![\w-])/, /^npx --no firebase(?![\w.@/-])/];

/** What a workflow does against the rules above; empty when nothing. */
export function workflowProblems(workflow) {
  const problems = [];
  for (const m of workflow.matchAll(/^[^#\n]*?(\$\{\{\s*secrets\.[\w-]+|credentials_json)/gm)) {
    problems.push(`${m[1]}: a stored secret or key (deploys are keyless; the GitHub token is github.token)`);
  }
  for (const m of workflow.matchAll(/^\s*(?:-\s+)?uses:\s*['"]?([^\s'"#]+)/gm)) {
    if (/firebase/i.test(m[1])) problems.push(`uses ${m[1]}: deploy with \`${lockfileCli}\` instead`);
  }
  const { header, jobs } = splitJobs(workflow);
  const oidcEverywhere = /^\s*(?:permissions:\s*write-all|id-token:\s*write)\b/m.test(header);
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
    if (oidcEverywhere || /^\s*(?:permissions:\s*write-all|id-token:\s*write)\b/m.test(job)) {
      for (const line of script.split('\n')) {
        const commands = [...line.matchAll(anyTool)].map(m => line.slice(m.index));
        if (commands.some(command => !allowedInOidcJob.some(allowed => allowed.test(command)))) {
          problems.push(`${id} can mint OIDC tokens but runs \`${line.trim()}\``);
        }
      }
    }
  }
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

const workflows = readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name));
const read = name => readFileSync(join(workflowsDir, name), 'utf8');

for (const name of workflows) {
  test(`${name}: lockfile CLI only, nothing else in an OIDC job`, () =>
    assert.deepEqual(workflowProblems(read(name)), []));
}

test('firebase.json: no deploy hooks, public dir below the root', () => {
  assert.deepEqual(hostingProblems(JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'))), []);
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
    run('npm ci --ignore-scripts') +
    '      - name: Deploy\n        run: |\n          # a comment naming firebase and npm run build\n' +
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
});

test('a stored secret or a key for auth fails', () => {
  const key = "          firebaseServiceAccount: '${{ secrets.FIREBASE_SERVICE_ACCOUNT_CUEGENERATOR }}'\n";
  assert.deepEqual(workflowProblems(workflow(job(good + key))), [
    '${{ secrets.FIREBASE_SERVICE_ACCOUNT_CUEGENERATOR: a stored secret or key (deploys are keyless; the GitHub token is github.token)'
  ]);
  const auth = '      - uses: google-github-actions/auth@0123 # v3\n        with:\n          credentials_json: x\n';
  assert.deepEqual(workflowProblems(workflow(job(auth + good))), [
    'credentials_json: a stored secret or key (deploys are keyless; the GitHub token is github.token)'
  ]);
  // a comment may name them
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

test('install scripts, tests or a build in a job that can mint OIDC tokens fail', () => {
  for (const command of [
    'npm ci',
    'npm run pre-deploy',
    'npm test',
    'npx playwright install --with-deps',
    'node build.js'
  ]) {
    assert.deepEqual(
      workflowProblems(workflow(job(run(command) + good))),
      [`deploy can mint OIDC tokens but runs \`${command}\``],
      command
    );
  }
  // id-token granted to every job from the workflow's permissions
  assert.deepEqual(
    workflowProblems(
      workflow(job(run('npm ci') + good, '      contents: read\n'), 'on: push\npermissions:\n  id-token: write\n')
    ),
    ['deploy can mint OIDC tokens but runs `npm ci`']
  );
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
