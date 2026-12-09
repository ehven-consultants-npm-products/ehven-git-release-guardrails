import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
function fixture(t, format = 'sha1') {
  const f = inspectionFixture(t, format), file = join(f.directory, 'config.json');
  const { cwd, ...config } = f.options;
  writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config }));
  const args = ['validate-deployment', '--config', file, '--cwd', f.root, '--target', 'main', '--expect-sha', f.target];
  const invoke = (...flags) => spawnSync(process.execPath, [cli, ...flags], { cwd: f.directory, env: f.env,
    encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024 });
  function refusal(code, flags = args, status = 1) {
    const r = invoke(...flags, '--json');
    assert.equal(r.status, status, r.stderr); assert.equal(r.stdout, '');
    assert.equal(JSON.parse(r.stderr).error.code, code);
  }
  return { ...f, file, args, invoke, refusal };
}

test('deployment validation checks actual attached source, exact commit and destinations without mutations', async t => {
  for (const format of ['sha1', 'sha256']) await t.test(format, t => {
    const f = fixture(t, format), before = f.git('show-ref'), bytes = readFileSync(f.file);
    const r = f.invoke(...f.args, '--json');
    assert.equal(r.status, 0, r.stderr); assert.equal(r.stderr, '');
    assert.deepEqual(JSON.parse(r.stdout), { schemaVersion: 1, ok: true, command: 'validate-deployment',
      result: { valid: true, target: 'main', sha: f.target, objectFormat: format, source: 'attached',
        repositoryChecked: true, remoteDestinationChecked: true, remoteFreshness: 'not-checked',
        ciIdentity: 'not-supplied', networkAccess: false, refMutations: false } });
    assert.equal(f.git('show-ref'), before); assert.deepEqual(readFileSync(f.file), bytes);
    assert.equal(f.git('status', '--porcelain'), '');
    assert.match(f.invoke(...f.args).stdout, /No deployment performed/);
  });
});

test('detached checkout requires matching explicit CI assertion; attached identity must agree', t => {
  const f = fixture(t), ci = ['--ci-branch', 'main', '--ci-sha', f.target];
  let r = f.invoke(...f.args, ...ci, '--json');
  assert.equal(r.status, 0, r.stderr);
  f.refusal('ERR_CI_IDENTITY', [...f.args, '--ci-branch', 'live', '--ci-sha', f.target]);
  f.git('checkout', '--detach', f.target);
  f.refusal('ERR_DEPLOYMENT_SOURCE');
  f.refusal('ERR_CI_IDENTITY', [...f.args, '--ci-branch', 'main', '--ci-sha', f.base]);
  r = f.invoke(...f.args, ...ci, '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).result.source, 'detached-ci-assertion');
  assert.equal(JSON.parse(r.stdout).result.ciIdentity, 'caller-asserted');
});

test('deployment validation refuses wrong branch, target, expected commit, dirty and redirected destination', t => {
  const f = fixture(t), replace = (flag, value) => f.args.map((x, i) => i > 0 && f.args[i-1] === flag ? value : x);
  f.refusal('ERR_DEPLOYMENT_TARGET', replace('--target', 'feat/merged'));
  f.refusal('ERR_DEPLOYMENT_COMMIT', replace('--expect-sha', f.base));
  f.git('checkout', 'live'); f.refusal('ERR_DEPLOYMENT_COMMIT');
  f.git('checkout', 'main');
  f.git('branch', 'other', f.target); f.git('checkout', 'other'); f.refusal('ERR_DEPLOYMENT_SOURCE');
  f.git('checkout', 'main');
  writeFileSync(join(f.root, 'untracked.txt'), 'dirty'); f.refusal('ERR_DIRTY_SOURCE'); unlinkSync(join(f.root, 'untracked.txt'));
  f.git('config', 'remote.origin.pushurl', 'https://wrong.example.test/repo.git');
  f.refusal('ERR_REMOTE_DESTINATION');
});

test('deployment validation refuses hidden index entries, external filters, partial history and subdirectories', t => {
  const f = fixture(t);
  for (const flag of ['assume-unchanged', 'skip-worktree']) {
    f.git('update-index', '--' + flag, 'base.txt'); f.refusal('ERR_DEPLOYMENT_INDEX');
    f.git('update-index', '--no-' + flag, 'base.txt');
  }
  f.git('config', 'filter.fixture.clean', 'false'); f.refusal('ERR_EXTERNAL_FILTER'); f.git('config', '--unset', 'filter.fixture.clean');
  f.git('config', 'remote.origin.promisor', 'true'); f.refusal('ERR_PARTIAL_HISTORY'); f.git('config', '--unset', 'remote.origin.promisor');
  mkdirSync(join(f.root, 'subdir'));
  f.refusal('ERR_REPOSITORY_ROOT', f.args.map((x,i) => f.args[i-1] === '--cwd' ? join(f.root,'subdir') : x));
  f.git('update-index', '--add', '--cacheinfo', '160000,' + f.target + ',submodule');
  f.refusal('ERR_DEPLOYMENT_SUBMODULE');
});

test('deployment validation retains strict command usage and paired CI arguments', t => {
  const f = fixture(t);
  for (const flags of [f.args.slice(0,-2), [...f.args, '--ci-branch', 'main'],
    [...f.args, '--ci-sha', f.target], [...f.args, '--live'], [...f.args, '--target', 'main'],
    [...f.args, '--directory', 'new']]) f.refusal('ERR_CLI_USAGE', flags, 2);
  assert.equal(f.invoke('validate-deployment', '--help').status, 0);
});
