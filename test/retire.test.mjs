import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyRetirement, recoverRetirement, validateLiveRetirement, verifyRetirementBackup } from '../src/node/index.mjs';
import { inspectRecovery } from '../src/node/retire.mjs';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';
import { packageFixture, baselineSha256, sha256 } from './helpers/package-fixture.mjs';
import metadata from '../package.json' with { type: 'json' };

function fixture(t, format = 'sha1') {
  const f = inspectionFixture(t, format);
  const target = join(f.directory, 'remote.git'), directory = join(f.directory, 'operation');
  const bin = join(f.directory, 'bin'), mode = join(f.directory, 'fixture-mode'), log = join(f.directory, 'pushes');
  const oldPath = process.env.PATH;
  const git = oldPath.split(delimiter).map(d => join(d, 'git')).find(existsSync);
  const server = (...args) => execFileSync(git, ['--git-dir=' + target, ...args], { env: f.env, encoding: 'utf8' }).trim();
  execFileSync(git, ['clone', '--quiet', '--bare', '--no-local', '--', f.root, target], { env: f.env });
  server('update-ref', 'refs/heads/live', f.target);
  const endpoint = 'git@remote.example.test:owner/repo.git';
  f.git('remote', 'set-url', 'origin', endpoint);
  mkdirSync(bin);
  process.env.PATH = bin + delimiter + oldPath;
  t.after(() => { process.env.PATH = oldPath; });

  writeFileSync(join(bin, 'ssh'), `#!${process.execPath}\n
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const git=${JSON.stringify(git)}, repo=${JSON.stringify(target)}, mode=${JSON.stringify(mode)}, log=${JSON.stringify(log)};
const args=process.argv.slice(2);
if(!args.includes('git@remote.example.test'))process.exit(91);
const command=args.at(-1);
const receive=command===\"git-receive-pack 'owner/repo.git'\";
if(!receive&&command!==\"git-upload-pack 'owner/repo.git'\")process.exit(92);
const fault=fs.existsSync(mode)?fs.readFileSync(mode,'utf8'):'';
if(receive){
 fs.appendFileSync(log,'receive\\n');
 if(!fs.existsSync(${JSON.stringify(join(directory, 'retirement.json'))}))process.exit(93);
 if(fault==='move-remote') {
   const r=spawnSync(git,['--git-dir='+repo,'update-ref','refs/heads/feat/merged',${JSON.stringify(f.target)}]);
   if(r.status!==0)process.exit(94);
 }
}
const result=spawnSync(git,[receive?'receive-pack':'upload-pack',repo],{stdio:'inherit'});
process.exit(result.status??1);
`, { mode: 0o700 });

  const options = { ...f.options, expectedRemoteUrls: [endpoint], timeoutMs: 20000 };
  function refuseLocal() {
    writeFileSync(join(bin, 'git'), `#!${process.execPath}\n
const {spawnSync}=require('node:child_process');
const args=process.argv.slice(2);
if(args.includes('update-ref')&&args.includes('--stdin'))process.exit(99);
const child=spawnSync(${JSON.stringify(git)},args,{env:process.env,stdio:'inherit'});process.exit(child.status??1);
`, { mode: 0o700 });
  }
  function moveLocalDuringTransaction() {
    writeFileSync(join(bin, 'git'), `#!${process.execPath}\n
const {spawnSync}=require('node:child_process');
const args=process.argv.slice(2), git=${JSON.stringify(git)};
if(args.includes('update-ref')&&args.includes('--stdin')){
 const moved=spawnSync(git,['update-ref','refs/heads/feat/merged',${JSON.stringify(f.target)}],{stdio:'ignore'});
 if(moved.status!==0)process.exit(97);
}
const child=spawnSync(git,args,{env:process.env,stdio:'inherit'});process.exit(child.status??1);
`, { mode: 0o700 });
  }
  function injectAtGitCommand(code) {
    writeFileSync(join(bin, 'git'), `#!${process.execPath}\n
const {spawnSync}=require('node:child_process');
const args=process.argv.slice(2), git=${JSON.stringify(git)};
${code}
const child=spawnSync(git,args,{env:process.env,stdio:'inherit'});process.exit(child.status??1);
`, { mode: 0o700 });
  }
  return { ...f, options, server, directory, endpoint, bin, mode, log, refuseLocal, moveLocalDuringTransaction, injectAtGitCommand };
}

async function prepare(f) {
  const preview = await validateLiveRetirement(f.options);
  assert.match(preview.planId, /^[a-f0-9]{64}$/u);
  assert.equal((await validateLiveRetirement(f.options)).planId, preview.planId);
  return { inspection: f.options, directory: f.directory, expectedPlanId: preview.planId };
}

function remoteNames(f) {
  return f.server('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n');
}
function localNames(f) { return f.git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n'); }
function trackingNames(f) { return f.git('for-each-ref', '--format=%(refname)', 'refs/remotes').split('\n'); }

for (const format of ['sha1', 'sha256']) test(`atomic retirement/recovery end to end in ${format}`, async t => {
  const f = fixture(t, format), request = await prepare(f);
  const index = readFileSync(join(f.root, '.git', 'index'));
  const result = await applyRetirement(request);
  assert.deepEqual(result, { completed: true, recovered: false, planId: request.expectedPlanId, directory: f.directory,
    remoteRetired: 2, localRetired: 2, localAligned: 1 });
  assert.deepEqual(remoteNames(f), ['live', 'main']);
  assert.deepEqual(localNames(f), ['live', 'main']);
  assert.deepEqual(trackingNames(f), ['refs/remotes/origin/HEAD', 'refs/remotes/origin/live', 'refs/remotes/origin/main']);
  assert.deepEqual(readFileSync(join(f.root, '.git', 'index')), index);
  assert.equal(f.git('rev-parse', 'refs/heads/live'), f.target);
  assert.ok((await verifyRetirementBackup({ directory: f.directory })).verified);
  assert.equal((await recoverRetirement(request)).recovered, true);
  assert.equal(readFileSync(f.log, 'utf8'), 'receive\n');
  assert.equal(existsSync(join(f.root, '.git', 'ehven-retirement.lock')), false);
});

test('stale or incorrect plan ID and a competing lock refuse before backup or push', async t => {
  const f = fixture(t), request = await prepare(f);
  await assert.rejects(applyRetirement({ ...request, expectedPlanId: '0'.repeat(64) }), { code: 'ERR_RETIREMENT_PLAN' });
  const lock = join(f.root, '.git', 'ehven-retirement.lock');
  writeFileSync(lock, 'test lock');
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_LOCK' });
  assert.equal(readFileSync(lock, 'utf8'), 'test lock');
  assert.equal(existsSync(f.directory), false); assert.equal(existsSync(f.log), false);
});

test('movement of one leased branch rejects the whole atomic deletion', async t => {
  const f = fixture(t), request = await prepare(f);
  writeFileSync(f.mode, 'move-remote');
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_PUSH' });
  assert.equal(f.server('rev-parse', 'refs/heads/feat/merged'), f.target);
  assert.ok(remoteNames(f).includes('fix/squashed')); assert.ok(localNames(f).includes('feat/merged'));
  assert.ok(existsSync(join(f.directory, 'retirement.json')));
  await assert.rejects(recoverRetirement(request), { code: 'ERR_RETIREMENT_CHANGED' });
});

test('server without atomic capability preserves all branches and allows exact recovery after capability returns', async t => {
  const f = fixture(t), request = await prepare(f);
  f.server('config', 'receive.advertiseAtomic', 'false');
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_PUSH' });
  assert.equal(remoteNames(f).length, 4); assert.equal(localNames(f).length, 4);
  f.server('config', 'receive.advertiseAtomic', 'true');
  assert.equal((await recoverRetirement(request)).recovered, true);
  assert.deepEqual(remoteNames(f), ['live', 'main']);
});

test('journal resumes a completed remote push after the local transaction is interrupted', async t => {
  const f = fixture(t), request = await prepare(f);
  f.refuseLocal();
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_LOCAL' });
  assert.deepEqual(remoteNames(f), ['live', 'main']);
  assert.equal(localNames(f).length, 4);
  rmSync(join(f.bin, 'git'));
  assert.equal((await recoverRetirement(request)).recovered, true);
  assert.deepEqual(localNames(f), ['live', 'main']);
  assert.equal(readFileSync(f.log, 'utf8'), 'receive\n');
});

test('local compare-and-swap preserves concurrent work and refuses recovery on an unexpected state', async t => {
  const f = fixture(t), request = await prepare(f);
  f.moveLocalDuringTransaction();
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_LOCAL' });
  rmSync(join(f.bin, 'git'));
  assert.equal(f.git('rev-parse', 'refs/heads/feat/merged'), f.target);
  assert.equal(f.git('rev-parse', 'refs/heads/fix/squashed'), f.squashed);
  assert.ok(trackingNames(f).includes('refs/remotes/origin/feat/merged'));
  await assert.rejects(recoverRetirement(request), { code: 'ERR_RETIREMENT_CHANGED' });
});

test('an unacknowledged successful push is reconciled without a second deletion attempt', async t => {
  const f = fixture(t), request = await prepare(f);
  f.injectAtGitCommand(`
if(args.includes('push')){
 const result=spawnSync(git,args,{env:process.env,stdio:'inherit'});
 process.exit(result.status===0?98:97);
}`);
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_PUSH' });
  assert.deepEqual(remoteNames(f), ['live', 'main']);
  assert.equal(localNames(f).length, 4);
  rmSync(join(f.bin, 'git'));
  assert.equal((await recoverRetirement(request)).recovered, true);
  assert.equal(readFileSync(f.log, 'utf8'), 'receive\n');
});

test('the prepared local transaction aborts when HEAD changes before locks are acquired', async t => {
  const f = fixture(t), request = await prepare(f);
  f.injectAtGitCommand(`
if(args.includes('update-ref')&&args.includes('--stdin'))
 spawnSync(git,['symbolic-ref','HEAD','refs/heads/feat/merged']);
`);
  await assert.rejects(applyRetirement(request), { code: 'ERR_SOURCE_BRANCH' });
  rmSync(join(f.bin, 'git'));
  assert.equal(f.git('symbolic-ref', 'HEAD'), 'refs/heads/feat/merged');
  assert.equal(localNames(f).length, 4);
  assert.ok(trackingNames(f).includes('refs/remotes/origin/feat/merged'));
  assert.deepEqual(remoteNames(f), ['live', 'main']);
});

test('installed-style CLI requires the plan ID and validates a finished journal', t => {
  const f = fixture(t);
  const { cwd, ...config } = f.options;
  const file = join(f.directory, '..', 'config.json'); writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config }));
  const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args, '--cwd', cwd, '--config', file, '--json'],
    { env: process.env, encoding: 'utf8', timeout: 30000 });
  const preview = invoke('preview', '--live');
  assert.equal(preview.status, 0, preview.stderr);
  const id = JSON.parse(preview.stdout).result.planId;
  const refused = invoke('apply', '--directory', f.directory);
  assert.equal(refused.status, 2);
  const applied = invoke('apply', '--directory', f.directory, '--expect-plan', id);
  assert.equal(applied.status, 0, applied.stderr);
  const recovered = invoke('recover', '--directory', f.directory, '--expect-plan', id);
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.equal(JSON.parse(recovered.stdout).result.completed, true);
  assert.equal(readFileSync(f.log, 'utf8'), 'receive\n');
});

test('recovery inspection classifies prepared, remote-complete and completed states without performing recovery', async t => {
  const f = fixture(t), request = await prepare(f);
  const { cwd, ...config } = f.options;
  const file = join(f.directory, '..', 'inspect-config.json'); writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...config }));
  const cli = fileURLToPath(new URL('../bin/git-release-guardrails.mjs', import.meta.url));
  const flags = ['--config', file, '--cwd', cwd, '--directory', f.directory, '--expect-plan', request.expectedPlanId];
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { env: process.env, encoding: 'utf8', timeout: 30000 });
  const inspect = (...extra) => {
    const before = f.git('show-ref'), remote = f.server('show-ref'), index = readFileSync(join(f.root, '.git', 'index'));
    const journal = readFileSync(join(f.directory, 'retirement.json')), manifest = readFileSync(join(f.directory, 'manifest.json'));
    const bundle = readFileSync(join(f.directory, 'repository.bundle'));
    const pushes = existsSync(f.log) ? readFileSync(f.log, 'utf8') : '';
    const child = invoke('recovery', 'inspect', ...flags, '--json', ...extra);
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stderr, '');
    const result = JSON.parse(child.stdout);
    assert.equal(result.command, 'recovery inspect'); assert.equal(result.ok, true);
    assert.equal(result.result.backupVerified, true); assert.equal(result.result.journalVerified, true);
    assert.equal(result.result.recoveryAuthorized, false);
    assert.equal(result.result.sourceRefMutations, false); assert.equal(result.result.remoteRefMutations, false);
    assert.equal(f.git('show-ref'), before); assert.equal(f.server('show-ref'), remote);
    assert.deepEqual(readFileSync(join(f.root, '.git', 'index')), index);
    assert.deepEqual(readFileSync(join(f.directory, 'retirement.json')), journal);
    assert.deepEqual(readFileSync(join(f.directory, 'manifest.json')), manifest);
    assert.deepEqual(readFileSync(join(f.directory, 'repository.bundle')), bundle);
    assert.equal(existsSync(f.log) ? readFileSync(f.log, 'utf8') : '', pushes);
    return result.result;
  };
  f.injectAtGitCommand("if(args.includes('push'))process.exit(98);");
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_PUSH' });
  rmSync(join(f.bin, 'git'));
  assert.deepEqual(inspect(), { inspectionOnly: true, status: 'local-inspected', localPhase: 'before', remotePhase: 'not-checked',
    journalVerified: true, backupVerified: true, lockPresence: 'absent', recoveryAuthorized: false, networkAccess: false,
    sourceRefMutations: false, remoteRefMutations: false });
  assert.equal(inspect('--live').status, 'prepared');
  const lock = join(f.root, '.git', 'ehven-retirement.lock');
  writeFileSync(lock, 'existing lock'); assert.equal(inspect().lockPresence, 'present');
  assert.equal(readFileSync(lock, 'utf8'), 'existing lock'); rmSync(lock);
  f.refuseLocal();
  await assert.rejects(recoverRetirement(request), { code: 'ERR_RETIREMENT_LOCAL' });
  rmSync(join(f.bin, 'git'));
  assert.equal(inspect('--live').status, 'remote-complete-local-pending');
  assert.equal(inspect().localPhase, 'before');
  assert.equal((await recoverRetirement(request)).completed, true);
  const completed = inspect('--live'); assert.equal(completed.status, 'completed');
  assert.equal(completed.localPhase, 'after'); assert.equal(completed.remotePhase, 'after');
  assert.equal(inspect().status, 'local-inspected'); assert.equal(inspect().localPhase, 'after');
  assert.equal(readFileSync(f.log, 'utf8'), 'receive\n');
  assert.match(invoke('recovery', 'inspect', ...flags).stdout, /No recovery executed or authorized/);
  assert.equal(invoke('recovery', 'inspect', '--help').status, 0);
  for (const args of [['recovery inspect', ...flags], ['recovery', 'inspect', ...flags.slice(0,-2)],
    ['recovery', 'inspect', ...flags, '--destination', 'new'], ['recovery', 'inspect', ...flags, '--https-auth-endpoint', f.endpoint]]) {
    const child = invoke(...args, '--json'); assert.equal(child.status, 2, child.stderr);
    assert.equal(child.stdout, ''); assert.equal(JSON.parse(child.stderr).error.code, 'ERR_CLI_USAGE');
  }
  f.server('update-ref', 'refs/heads/feat/unexpected', f.target);
  const divergent = invoke('recovery', 'inspect', ...flags, '--live', '--json');
  assert.equal(divergent.status, 1, divergent.stderr); assert.equal(divergent.stdout, '');
  assert.equal(JSON.parse(divergent.stderr).error.code, 'ERR_RETIREMENT_CHANGED');
  const journalPath = join(f.directory, 'retirement.json'), original = readFileSync(journalPath);
  writeFileSync(journalPath, '{}');
  const invalid = invoke('recovery', 'inspect', ...flags, '--json');
  assert.equal(invalid.status, 1, invalid.stderr); assert.equal(JSON.parse(invalid.stderr).error.code, 'ERR_RETIREMENT_JOURNAL');
  writeFileSync(journalPath, original);
  const bundle = join(f.directory, 'repository.bundle'); writeFileSync(bundle, Buffer.concat([readFileSync(bundle), Buffer.from('tamper')]));
  const corrupt = invoke('recovery', 'inspect', ...flags, '--json');
  assert.equal(corrupt.status, 1, corrupt.stderr); assert.equal(corrupt.stdout, '');
  assert.equal(JSON.parse(corrupt.stderr).error.code, 'ERR_BACKUP_INTEGRITY');
});

test('recovery inspection handles local-only retirement with unchanged remote refs and detects concurrent local movement', async t => {
  const f = fixture(t);
  for (const name of ['feat/merged', 'fix/squashed']) {
    f.server('update-ref', '-d', 'refs/heads/' + name);
    f.git('update-ref', '-d', 'refs/remotes/origin/' + name);
  }
  const request = await prepare(f), remote = f.server('show-ref');
  f.refuseLocal();
  await assert.rejects(applyRetirement(request), { code: 'ERR_RETIREMENT_LOCAL' });
  rmSync(join(f.bin, 'git'));
  const before = f.git('show-ref');
  const prepared = await inspectRecovery(request, { live: true });
  assert.equal(prepared.status, 'prepared'); assert.equal(prepared.localPhase, 'before');
  assert.equal(prepared.remotePhase, 'unchanged');
  assert.equal(f.git('show-ref'), before); assert.equal(f.server('show-ref'), remote);
  assert.equal(existsSync(f.log), false);
  // Introduce a concurrent local ref movement only inside the disposable fixture
  // when the live read begins. Inspection itself must refuse rather than repair.
  f.injectAtGitCommand('if(args.includes("ls-remote")) { const moved=spawnSync(git, ["-C",'+
    JSON.stringify(f.root)+',"update-ref","refs/heads/feat/merged",'+JSON.stringify(f.target)+']); if(moved.status!==0)process.exit(97); }');
  await assert.rejects(inspectRecovery(request, { live: true }), { code: 'ERR_RETIREMENT_CHANGED' });
  rmSync(join(f.bin, 'git'));
  assert.equal(f.git('rev-parse', 'refs/heads/feat/merged'), f.target);
  assert.equal(f.server('show-ref'), remote); assert.equal(existsSync(f.log), false);
  // Restore the synthetic fixture to its original approved state before recovery.
  f.git('update-ref', 'refs/heads/feat/merged', f.base);
  assert.equal((await recoverRetirement(request)).completed, true);
  const completed = await inspectRecovery(request, { live: true });
  assert.equal(completed.status, 'completed'); assert.equal(completed.localPhase, 'after');
  assert.equal(completed.remotePhase, 'unchanged');
  assert.equal(f.server('show-ref'), remote); assert.equal(existsSync(f.log), false);
});

for (const format of ['sha1', 'sha256']) test(`verified v1.0.0 ${format} installation upgrades to packed candidate with preview parity and original journal recovery`, async t => {
  const baseline=process.env.GRG_V1_BASELINE_TARBALL;
  if(!baseline){
    if(process.env.GRG_REQUIRE_BASELINE==='1')assert.fail('Verified v1.0.0 baseline required');
    t.skip('Set GRG_V1_BASELINE_TARBALL to the verified release artifact; CI requires this test.');
    return;
  }
  assert.equal(sha256(readFileSync(baseline)),baselineSha256,'baseline artifact identity');
  const f=fixture(t,format),p=packageFixture({...f,directory:join(f.directory,'..')});
  const {artifact,packed,bytes}=p.pack();
  assert.equal(packed.name,metadata.name);assert.equal(packed.version,metadata.version);
  p.installArtifact(baseline);
  const run=(args,status=0)=>p.call(p.entry,args,join(f.directory,'..'),status,{PATH:process.env.PATH});
  // The fixture's operation directory does not exist before apply. Use its parent.
  assert.equal(run(['--version']).stdout.trim(),metadata.name+'@1.0.0');
  const api=()=>JSON.parse(p.call(process.execPath,['--input-type=module','-e',
    "import * as p from '@ehven/git-release-guardrails'; import * as n from '@ehven/git-release-guardrails/node'; console.log(JSON.stringify({portable:Object.keys(p).sort(),node:Object.keys(n).sort()}))"],p.install).stdout);
  const baselineApi=api(), types=['src/index.d.mts','src/node/index.d.mts'].map(name=>[name,readFileSync(join(p.root,name))]);
  const {cwd,...config}=f.options, policy=join(f.directory,'..','v1-policy.json');
  writeFileSync(policy,JSON.stringify({schemaVersion:1,...config}));
  const flags=['--config',policy,'--cwd',cwd];
  const invoke=(args,status=0)=>{
    const child=run([...args,'--json'],status);
    if(status!==0){assert.equal(child.stdout,'');return JSON.parse(child.stderr).error;}
    assert.equal(child.stderr,'');
    const envelope=JSON.parse(child.stdout);assert.equal(envelope.ok,true);assert.equal(envelope.schemaVersion,1);
    return envelope.result;
  };
  const cached=invoke(['preview',...flags]);
  const prior=invoke(['preview',...flags,'--live']);
  assert.match(prior.planId,/^[a-f0-9]{64}$/u);
  assert.equal(prior.source.objectFormat,format);
  const compareDir=join(f.directory,'..','independent candidate');
  mkdirSync(compareDir);
  const candidate=packageFixture({...f,directory:compareDir});
  candidate.installArtifact(artifact);
  const next=(args,status=0)=>candidate.call(candidate.entry,args,join(f.directory,'..'),status,{PATH:process.env.PATH});
  assert.equal(next(['--version']).stdout.trim(),metadata.name+'@'+metadata.version);
  const nextCached=JSON.parse(next(['preview',...flags,'--json']).stdout);
  assert.deepEqual(nextCached,{schemaVersion:1,ok:true,command:'preview',result:cached});
  const nextLive=JSON.parse(next(['preview',...flags,'--live','--json']).stdout);
  assert.equal(nextLive.schemaVersion,1);assert.equal(nextLive.ok,true);assert.equal(nextLive.command,'preview');
  assert.equal(nextLive.result.planId,prior.planId);
  const withoutTime=({observation,...rest})=>{
    const {checkedAt,...details}=observation;
    assert.ok(Number.isFinite(Date.parse(checkedAt)));
    return {...rest,observation:details};
  };
  assert.deepEqual(withoutTime(nextLive.result),withoutTime(prior));
  // Compare exact stderr envelopes and status on independently installed versions.
  const refusal=(args,status,code)=>{
    const old=run([...args,'--json'],status), newer=next([...args,'--json'],status);
    assert.equal(old.stdout,'');assert.equal(newer.stdout,'');
    assert.equal(JSON.parse(old.stderr).error.code,code);
    assert.deepEqual(JSON.parse(newer.stderr),JSON.parse(old.stderr));
  };
  refusal(['preview',...flags,'--directory','new'],2,'ERR_CLI_USAGE');
  refusal(['apply',...flags,'--directory',f.directory],2,'ERR_CLI_USAGE');
  refusal(['apply',...flags,'--directory',f.directory,'--expect-plan','0'.repeat(64)],1,'ERR_RETIREMENT_PLAN');
  assert.equal(existsSync(f.directory),false);assert.equal(existsSync(f.log),false);
  const invalid=join(f.directory,'..','invalid-policy.json');
  writeFileSync(invalid,'{}');
  refusal(['preview','--config',invalid,'--cwd',cwd],1,'ERR_CONFIG_SCHEMA');
  const dirty=join(f.root,'untracked-fixture');
  writeFileSync(dirty,'keep');
  try{refusal(['preview',...flags],1,'ERR_DIRTY_SOURCE');}
  finally{rmSync(dirty);}
  f.git('branch','unknown');
  try{refusal(['preview',...flags],1,'ERR_UNKNOWN_BRANCH');}
  finally{f.git('branch','-D','unknown');}
  const reviewed=readFileSync(policy);
  writeFileSync(policy,JSON.stringify({schemaVersion:1,...config,reviewedHeads:[]}));
  try{refusal(['preview',...flags],1,'ERR_UNREVIEWED_WORK');}
  finally{writeFileSync(policy,reviewed);}
  assert.equal(run(['--version']).stdout.trim(),metadata.name+'@1.0.0');
  assert.equal(existsSync(f.log),false);
  const before=f.git('show-ref'), index=readFileSync(join(f.root,'.git','index'));
  // Old released executable performs the real synthetic remote transaction,
  // while the fixture interrupts the local update-ref transaction.
  f.refuseLocal();
  const operation=['--directory',f.directory,'--expect-plan',prior.planId];
  try {assert.equal(invoke(['apply',...flags,...operation],1).code,'ERR_RETIREMENT_LOCAL');}
  finally {rmSync(join(f.bin,'git'),{force:true});}
  assert.deepEqual(remoteNames(f),['live','main']);assert.equal(f.git('show-ref'),before);
  const names=['retirement.json','manifest.json','repository.bundle'];
  const originals=names.map(name=>[name,readFileSync(join(f.directory,name))]);
  const checkOriginals=()=>{for(const [name,value] of originals)assert.deepEqual(readFileSync(join(f.directory,name)),value,name);};
  const verified=invoke(['verify-backup','--directory',f.directory]);
  p.installArtifact(artifact);
  assert.equal(run(['--version']).stdout.trim(),metadata.name+'@'+metadata.version);
  assert.deepEqual(api(),baselineApi);
  for(const [name,value] of types)assert.deepEqual(readFileSync(join(p.root,name)),value,name);
  checkOriginals();assert.equal(f.git('show-ref'),before);
  assert.equal(invoke(['config','validate','--config',policy]).valid,true);
  assert.deepEqual(invoke(['verify-backup','--directory',f.directory]),verified);
  const observation=invoke(['recovery','inspect',...flags,...operation,'--live']);
  assert.equal(observation.status,'remote-complete-local-pending');assert.equal(observation.recoveryAuthorized,false);
  assert.equal(f.git('show-ref'),before);checkOriginals();
  assert.equal(readFileSync(f.log,'utf8'),'receive\n');
  const restored=join(f.directory,'..','old-journal-restored.git');
  assert.equal(invoke(['restore-backup','--directory',f.directory,'--destination',restored]).bundleSha256,verified.bundleSha256);
  assert.equal(p.call('git',['rev-parse','refs/heads/fix/squashed'],restored).stdout.trim(),f.squashed);
  const result=invoke(['recover',...flags,...operation]);
  assert.equal(result.completed,true);assert.equal(result.recovered,true);assert.equal(result.planId,prior.planId);
  assert.deepEqual(remoteNames(f),['live','main']);assert.deepEqual(localNames(f),['live','main']);
  assert.equal(f.git('rev-parse','refs/heads/live'),f.target);
  assert.deepEqual(readFileSync(join(f.root,'.git','index')),index);
  assert.equal(readFileSync(f.log,'utf8'),'receive\n');
  assert.equal(invoke(['recovery','inspect',...flags,...operation,'--live']).status,'completed');
  checkOriginals();
  t.diagnostic('verified v1.0.0 '+format+' sha256='+baselineSha256+' upgraded to '+metadata.version+' sha256='+sha256(bytes)+'; independent live plan IDs, refusal envelopes and original journal recovery without second push verified');
});
