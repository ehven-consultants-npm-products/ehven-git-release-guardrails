import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
function fixture(t) {
  const f = inspectionFixture(t), file = join(f.directory, 'config.json');
  const { cwd, ...config } = f.options;
  const save = (changes = {}) => writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config, ...changes }));
  save();
  const invoke = (command, ...flags) => spawnSync(process.execPath, [cli, command, '--config', file, '--cwd', f.root, ...flags],
    { cwd: f.directory, env: f.env, encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024 });
  return { ...f, file, save, invoke };
}
test('explain derives protected branches, ancestry, exact reviews and local alignment from the accepted preview', t => {
  const f = fixture(t), before = f.git('show-ref'), index = readFileSync(join(f.root, '.git', 'index')), config = readFileSync(f.file);
  const r = f.invoke('explain', '--json');
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stderr, '');
  const data = JSON.parse(r.stdout), result = data.result;
  assert.equal(data.command, 'explain'); assert.equal(result.explanationOnly, true);
  assert.equal(result.remoteFreshness, 'unverified-local-cache'); assert.equal(result.networkAccess, false);
  assert.equal(result.executionAuthorized, false); assert.equal(result.refMutations, false);
  assert.equal(result.branches.length, 8);
  assert.deepEqual(result.branches.filter(x => x.disposition === 'protected').map(x => [x.scope, x.branch, x.alignment]),
    [['remote','live','none'],['remote','main','none'],['local','live','advance'],['local','main','none']]);
  const preview = f.invoke('preview', '--json'); assert.equal(preview.status, 0, preview.stderr);
  const plan = JSON.parse(preview.stdout).result.plan;
  for (const scope of ['remote', 'local']) assert.deepEqual(result.branches.filter(x => x.scope === scope && x.disposition === 'candidate')
    .map(x => [x.branch,x.sha,x.reason]), plan[scope].map(x => [x.branch,x.sha,x.basis === 'ancestry' ? 'integrated-ancestry' : 'exact-reviewed-head']));
  assert.ok(!r.stdout.includes('fixture/squash-review')); assert.ok(!r.stdout.includes(f.url)); assert.ok(!r.stdout.includes(f.root));
  assert.equal(Object.hasOwn(result,'planId'), false);
  assert.match(f.invoke('explain').stdout, /No execution authorization/);
  assert.equal(f.git('show-ref'), before); assert.deepEqual(readFileSync(join(f.root,'.git','index')), index);
  assert.deepEqual(readFileSync(f.file), config);
  f.git('branch', '-D', 'live');
  const missing = f.invoke('explain','--json'); assert.equal(missing.status, 0, missing.stderr);
  const entry = JSON.parse(missing.stdout).result.branches.find(x=>x.scope==='local'&&x.branch==='live');
  assert.deepEqual(entry, {scope:'local',branch:'live',sha:null,disposition:'protected',reason:'permanent-branch',alignment:'create'});
});
test('explain preserves whole-plan refusal without partial candidate output', t => {
  const f = fixture(t);
  const refusal = code => {
    const r = f.invoke('explain','--json'); assert.equal(r.status,1,r.stderr); assert.equal(r.stdout,'');
    assert.equal(JSON.parse(r.stderr).error.code,code);
    const preview = f.invoke('preview','--json'); assert.equal(preview.stderr,r.stderr);
  };
  f.save({reviewedHeads:[]}); refusal('ERR_UNREVIEWED_WORK'); f.save();
  f.git('branch','unknown'); refusal('ERR_UNKNOWN_BRANCH'); f.git('branch','-D','unknown');
  f.git('update-ref','refs/remotes/origin/live',f.base); refusal('ERR_PERMANENT_ALIGNMENT');
  f.git('update-ref','refs/remotes/origin/live',f.target);
  const r = f.invoke('explain','--directory','new','--json'); assert.equal(r.status,2); assert.equal(r.stdout,'');
  assert.equal(JSON.parse(r.stderr).error.code,'ERR_CLI_USAGE');
});
