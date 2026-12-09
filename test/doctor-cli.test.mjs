import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
function fixture(t) {
  const f = inspectionFixture(t), file = join(f.directory, 'config.json');
  const { cwd, ...config } = f.options;
  writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config }));
  const args = ['doctor', '--config', file, '--cwd', f.root];
  function invoke(flags = args, env = f.env) {
    return spawnSync(process.execPath, [cli, ...flags], { cwd: f.directory, env, encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024 });
  }
  function refuse(code, flags = args, env = f.env, status = 1) {
    const r = invoke([...flags, '--json'], env);
    assert.equal(r.status, status, r.stderr); assert.equal(r.stdout, '');
    assert.equal(JSON.parse(r.stderr).error.code, code);
    return r.stderr;
  }
  return { ...f, config, file, args, invoke, refuse };
}

test('doctor reports cached preview and explicit unchecked gates without exposing a plan or repository data', t => {
  const f = fixture(t), before = f.git('show-ref'), index = readFileSync(join(f.root, '.git', 'index')), bytes = readFileSync(f.file);
  const r = f.invoke([...f.args, '--json']);
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stderr, '');
  const data = JSON.parse(r.stdout);
  assert.equal(data.schemaVersion, 1); assert.equal(data.ok, true); assert.equal(data.command, 'doctor');
  const result = data.result;
  assert.equal(result.diagnosticOnly, true);
  assert.equal(result.runtime.node, process.versions.node);
  assert.match(result.runtime.git, /^\d+\.\d+\.\d+$/u);
  assert.deepEqual(result.checks, { runtime: 'passed', configuration: 'passed', retirementPreview: 'passed', remoteAdvertisement: 'not-requested' });
  assert.equal(result.remoteFreshness, 'unverified-local-cache');
  assert.deepEqual(result.counts, { localRetirements: 2, remoteRetirements: 2, localPermanentAlignments: 1 });
  assert.equal(result.executionAuthorized, false); assert.equal(result.backupVerified, false);
  assert.equal(result.atomicPushCapability, 'not-checked');
  assert.equal(result.networkAccess, false); assert.equal(result.refMutations, false);
  assert.equal(Object.hasOwn(result, 'plan'), false); assert.equal(Object.hasOwn(result, 'planId'), false);
  assert.ok(!r.stdout.includes(f.url)); assert.ok(!r.stdout.includes(f.root)); assert.ok(!r.stdout.includes('fixture/squash-review'));
  assert.match(f.invoke().stdout, /No execution authorization/);
  assert.equal(f.git('show-ref'), before); assert.deepEqual(readFileSync(join(f.root, '.git', 'index')), index);
  assert.deepEqual(readFileSync(f.file), bytes); assert.equal(f.git('status', '--porcelain'), '');
});

test('doctor fails closed on invalid configuration, dirty source, missing review and unsafe remote', t => {
  const f = fixture(t), before = f.git('show-ref');
  writeFileSync(join(f.root, 'untracked'), 'keep');
  f.refuse('ERR_DIRTY_SOURCE'); unlinkSync(join(f.root, 'untracked'));
  writeFileSync(f.file, JSON.stringify({ schemaVersion: 2, ...f.config })); f.refuse('ERR_CONFIG_SCHEMA');
  writeFileSync(f.file, JSON.stringify({ schemaVersion: 1, ...f.config, reviewedHeads: [] })); f.refuse('ERR_UNREVIEWED_WORK');
  writeFileSync(f.file, JSON.stringify({ schemaVersion: 1, ...f.config, expectedRemoteUrls: ['https://wrong.example.test/repo.git'] }));
  f.refuse('ERR_REMOTE_DESTINATION');
  assert.equal(f.git('show-ref'), before);
});

test('doctor refuses missing Git, unsupported or malformed version, and strict command misuse', t => {
  const f = fixture(t), bin = join(f.directory, 'version-bin'); mkdirSync(bin);
  f.refuse('ERR_GIT_START', f.args, { ...f.env, PATH: '/nonexistent' });
  for (const version of ['git version 2.56.0\n', 'git version 2.56.1-rc0\n', 'not-a-version-secret\n']) {
    writeFileSync(join(bin, 'git'), '#!' + process.execPath + '\nprocess.stdout.write(' + JSON.stringify(version) + ');\n', { mode: 0o700 });
    const error = f.refuse('ERR_GIT_VERSION', f.args, { ...f.env, PATH: bin });
    assert.doesNotMatch(error, /not-a-version-secret/);
  }
  for (const flags of [['doctor'], [...f.args, '--directory', 'new'], [...f.args, '--expect-plan', 'a'.repeat(64)],
    [...f.args, '--target', 'main'], [...f.args, '--config', f.file], [...f.args, '--https-auth-endpoint', f.url],
    [...f.args, '--https-auth-endpoint', f.url, '--https-auth-env', 'TOKEN']]) f.refuse('ERR_CLI_USAGE', flags, f.env, 2);
  assert.equal(f.invoke(['doctor', '--help']).status, 0);
});
