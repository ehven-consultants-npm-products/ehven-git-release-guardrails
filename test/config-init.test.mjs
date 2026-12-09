import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
function fixture(t) {
  const f = inspectionFixture(t);
  const args = ['config', 'init', '--repository', f.options.repository, '--integration-branch', 'main',
    '--permanent', '["main","live"]', '--cwd', f.root];
  const invoke = (...flags) => spawnSync(process.execPath, [cli, ...flags], {
    cwd: f.directory, env: f.env, encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024 });
  const replace = (flag, value) => args.map((x,i) => args[i-1] === flag ? value : x);
  function refusal(code, flags = args, status = 1) {
    const r = invoke(...flags, '--json'); assert.equal(r.status,status,r.stderr); assert.equal(r.stdout,'');
    assert.equal(JSON.parse(r.stderr).error.code,code);
    return r.stderr;
  }
  return { ...f, args, invoke, replace, refusal };
}

test('config init proposes explicit policy and observes endpoints without approving or writing configuration', t => {
  const f = fixture(t), refs = f.git('show-ref'), index = readFileSync(join(f.root,'.git','index')),
    config = readFileSync(join(f.root,'.git','config')), files = readdirSync(f.directory);
  const r = f.invoke(...f.args,'--json');
  assert.equal(r.status,0,r.stderr); assert.equal(r.stderr,'');
  const envelope = JSON.parse(r.stdout), result = envelope.result;
  assert.equal(envelope.command,'config init'); assert.equal(envelope.schemaVersion,1);
  assert.equal(result.proposalOnly,true); assert.equal(result.requiresReview,true);
  assert.equal(result.validConfiguration,false);
  assert.deepEqual(result.observed,{currentBranch:'main',fetchUrl:f.url,pushUrl:f.url});
  assert.deepEqual(result.configuration.permanent,['main','live']);
  assert.deepEqual(result.configuration.expectedRemoteUrls,[]);
  assert.deepEqual(result.configuration.reviewedHeads,[]);
  assert.equal(result.configuration.repository,f.options.repository);
  assert.equal(result.configuration.integrationBranch,'main');
  assert.equal(result.configuration.remote,'origin');
  assert.equal(result.repositoryReadinessChecked,false); assert.equal(result.remoteFreshness,'not-checked');
  assert.equal(result.networkAccess,false); assert.equal(result.refMutations,false); assert.equal(result.configurationWritten,false);
  assert.match(f.invoke(...f.args).stdout,/no endpoints approved/);
  assert.equal(f.git('show-ref'),refs); assert.deepEqual(readFileSync(join(f.root,'.git','index')),index);
  assert.deepEqual(readFileSync(join(f.root,'.git','config')),config); assert.deepEqual(readdirSync(f.directory),files);
  const file = join(f.directory,'proposal.json'); writeFileSync(file,JSON.stringify(result.configuration));
  let checked = f.invoke('config','validate','--config',file,'--json');
  assert.equal(checked.status,1,checked.stderr); assert.equal(checked.stdout,'');
  result.configuration.expectedRemoteUrls = [f.url];
  writeFileSync(file,JSON.stringify(result.configuration));
  checked = f.invoke('config','validate','--config',file,'--json'); assert.equal(checked.status,0,checked.stderr);
  assert.equal(JSON.parse(checked.stdout).result.valid,true);
});

test('config init retains exact SSH spelling, observes effective rewrites and never infers approval', t => {
  const f = fixture(t), fetch = 'git@pull.example.test:owner/repo.git', push = 'ssh://git@push.example.test/owner/repo.git';
  f.git('remote','add','alternate','https://alias.example.test/owner/repo.git');
  f.git('config','url.'+fetch+'.insteadOf','https://alias.example.test/owner/repo.git');
  f.git('remote','set-url','--push','alternate',push);
  const r = f.invoke(...f.args,'--remote','alternate','--json'); assert.equal(r.status,0,r.stderr);
  const result = JSON.parse(r.stdout).result;
  assert.equal(result.configuration.remote,'alternate');
  assert.deepEqual(result.observed,{currentBranch:'main',fetchUrl:fetch,pushUrl:push});
  assert.deepEqual(result.configuration.expectedRemoteUrls,[]);
  f.git('checkout','--detach',f.target);
  const detached = f.invoke(...f.args,'--json'); assert.equal(detached.status,0,detached.stderr);
  assert.equal(JSON.parse(detached.stdout).result.observed.currentBranch,null);
});

test('config init refuses credential-bearing, multiple or invalid endpoints without disclosure', t => {
  const f = fixture(t);
  f.git('remote','set-url','origin','https://user:fixture-secret@example.test/repo.git');
  assert.doesNotMatch(f.refusal('ERR_REMOTE_URL'),/fixture-secret/);
  f.git('remote','set-url','origin',f.url);
  f.git('remote','set-url','--add','origin','https://other.example.test/repo.git');
  f.refusal('ERR_REMOTE_DESTINATION');
  f.git('remote','set-url','--delete','origin','https://other.example.test/repo.git');
  f.git('remote','set-url','origin','file:///tmp/fixture.git');
  f.refusal('ERR_REMOTE_URL');
});

test('config init requires explicit permanent policy and strict arguments', t => {
  const f = fixture(t);
  for (const value of ['[]','["live"]','["main","main"]','["-bad"]','"main"']) f.refusal('ERR_INPUT',f.replace('--permanent',value));
  f.refusal('ERR_CONFIG_JSON',f.replace('--permanent','['));
  f.refusal('ERR_CLI_USAGE',f.replace('--repository',''),2);
  mkdirSync(join(f.root,'subdirectory'));
  f.refusal('ERR_REPOSITORY_ROOT',f.replace('--cwd',join(f.root,'subdirectory')));
  for (const flags of [['config','init'],['config init',...f.args.slice(2)], [...f.args,'--live'],
    [...f.args,'--config','out.json'], [...f.args,'--directory','new'], [...f.args,'--remote','origin','--remote','origin']]) {
    f.refusal('ERR_CLI_USAGE',flags,2);
  }
  assert.equal(f.invoke('config','init','--help').status,0);
});
