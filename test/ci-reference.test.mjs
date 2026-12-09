import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import metadata from '../package.json' with { type: 'json' };
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

const gate = fileURLToPath(new URL('../examples/ci/deployment-gate.sh', import.meta.url));
const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
function fixture(t) {
  const f = inspectionFixture(t), file = join(f.directory, 'policy.json');
  const { cwd, ...config } = f.options;
  writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config }));
  const args = [process.execPath, cli, metadata.version, file, f.root, 'main', f.target];
  const invoke = (...flags) => spawnSync('bash', [gate, ...flags], { cwd: f.directory, env: f.env,
    encoding: 'utf8', timeout: 20000, maxBuffer: 1024 * 1024 });
  return { ...f, file, args, invoke };
}
test('CI reference gate validates attached and detached checkout and preserves repository data', t => {
  const f = fixture(t), before = f.git('show-ref'), index = readFileSync(join(f.root,'.git','index'));
  const r = f.invoke(...f.args);
  assert.equal(r.status,0,r.stderr); assert.equal(r.stderr,'');
  const data = JSON.parse(r.stdout);
  assert.equal(data.command,'validate-deployment'); assert.equal(data.result.sha,f.target);
  assert.equal(data.result.source,'attached'); assert.equal(data.result.networkAccess,false);
  assert.equal(data.result.refMutations,false); assert.equal(f.git('show-ref'),before);
  assert.deepEqual(readFileSync(join(f.root,'.git','index')),index);
  f.git('checkout','--detach',f.target);
  const detached = f.invoke(...f.args,'main',f.target);
  assert.equal(detached.status,0,detached.stderr);
  assert.equal(JSON.parse(detached.stdout).result.source,'detached-ci-assertion');
  assert.equal(f.git('show-ref'),before);
});
test('CI reference gate fails closed for wrong version, commit, configuration, source and usage', t => {
  const f = fixture(t);
  const replace = (i,v) => f.args.map((x,j)=>i===j?v:x);
  function refusal(args,status,code) {
    const r = f.invoke(...args); assert.equal(r.status,status,r.stderr); assert.equal(r.stdout,'');
    if (code) assert.equal(JSON.parse(r.stderr).error.code,code);
  }
  refusal(replace(2,'0.0.0'),1);
  refusal(replace(6,f.base),1,'ERR_DEPLOYMENT_COMMIT');
  refusal([...f.args,'main'],2); refusal(replace(3,'relative.json'),2);
  const saved = readFileSync(f.file); writeFileSync(f.file,'{}');
  refusal(f.args,1,'ERR_CONFIG_SCHEMA'); writeFileSync(f.file,saved);
  writeFileSync(join(f.root,'dirty'),'keep'); refusal(f.args,1,'ERR_DIRTY_SOURCE');
  unlinkSync(join(f.root,'dirty'));
  f.git('checkout','--detach',f.target);
  refusal(f.args,1,'ERR_DEPLOYMENT_SOURCE');
  refusal([...f.args,'live',f.target],1,'ERR_DEPLOYMENT_SOURCE');
  refusal([...f.args,'main',f.base],1,'ERR_CI_IDENTITY');
});
