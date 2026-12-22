// Every FirebaseExtended/action-hosting-deploy step pins `firebaseToolsVersion` to the firebase-tools version in
// package-lock.json: the input defaults to `latest`, so an unpinned deploy runs whatever CLI was released last, and a
// dependency bump that leaves the pin behind would deploy with another CLI than `npm run deploy` and the tests use.
// The workflows are read as text: each deploy step must carry one pin line (the input exists on that action only).
// Run by `npm run test:gates`, part of `npm run lint`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = import.meta.dirname;
const workflowsDir = join(root, '.github/workflows');
const deployStep = /^\s*(?:-\s+)?uses:\s*['"]?FirebaseExtended\/action-hosting-deploy@/gim;
const pinLine = /^\s*firebaseToolsVersion:\s*(?:'([^']*)'|"([^"]*)"|([^\s#]+))/gm;

/** The deploy steps a workflow's text has, and the firebaseToolsVersion values it pins. */
export const deploysAndPins = workflow => ({
  deploys: [...workflow.matchAll(deployStep)].length,
  pins: [...workflow.matchAll(pinLine)].map(m => m[1] ?? m[2] ?? m[3])
});

/** What is wrong with a workflow's pins against the lockfile's firebase-tools version; empty when nothing is. */
export function pinProblems(workflow, version) {
  const { deploys, pins } = deploysAndPins(workflow);
  return [
    ...(pins.length === deploys ? [] : [`${deploys} deploy step(s) but ${pins.length} firebaseToolsVersion pin(s)`]),
    ...pins.filter(pin => pin !== version).map(pin => `firebaseToolsVersion ${pin}, lockfile has ${version}`)
  ];
}

const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const lockVersion = lock.packages['node_modules/firebase-tools']?.version;
const workflows = readdirSync(workflowsDir).filter(name => /\.ya?ml$/.test(name));

test('package-lock.json has firebase-tools', () => assert.match(lockVersion ?? '', /^\d+\.\d+\.\d+$/));

test('both Hosting workflows deploy with the action', () => {
  for (const name of ['firebase-hosting-merge.yml', 'firebase-hosting-pull-request.yml']) {
    const { deploys } = deploysAndPins(readFileSync(join(workflowsDir, name), 'utf8'));
    assert.ok(deploys > 0, `${name} has no action-hosting-deploy step: update this test`);
  }
});

for (const name of workflows) {
  test(`${name}: firebaseToolsVersion matches package-lock.json`, () => {
    assert.deepEqual(pinProblems(readFileSync(join(workflowsDir, name), 'utf8'), lockVersion), []);
  });
}

// probes: a stale pin, a missing pin and `latest` must fail; a quoted or unquoted match must pass
const step = pin =>
  `    steps:\n      - name: Deploy\n        uses: FirebaseExtended/action-hosting-deploy@0123 # v0.12.0\n        with:\n          projectId: p\n${pin}`;

test('a pin that differs from the lockfile fails', () => {
  assert.deepEqual(pinProblems(step('          firebaseToolsVersion: 15.9.0\n'), '16.0.1'), [
    'firebaseToolsVersion 15.9.0, lockfile has 16.0.1'
  ]);
  assert.deepEqual(pinProblems(step('          firebaseToolsVersion: "latest"\n'), '16.0.1'), [
    'firebaseToolsVersion latest, lockfile has 16.0.1'
  ]);
});
test('a deploy step without a pin fails', () => {
  assert.deepEqual(pinProblems(step(''), '16.0.1'), ['1 deploy step(s) but 0 firebaseToolsVersion pin(s)']);
  const twoSteps = step('          firebaseToolsVersion: 16.0.1\n') + step('').replace('    steps:\n', '');
  assert.deepEqual(pinProblems(twoSteps, '16.0.1'), ['2 deploy step(s) but 1 firebaseToolsVersion pin(s)']);
});
test('a matching pin passes, quoted or not', () => {
  for (const pin of ['16.0.1', '"16.0.1"', "'16.0.1'", '16.0.1 # package-lock.json']) {
    assert.deepEqual(pinProblems(step(`          firebaseToolsVersion: ${pin}\n`), '16.0.1'), [], pin);
  }
  assert.deepEqual(pinProblems('on: push\n', '16.0.1'), []);
});
