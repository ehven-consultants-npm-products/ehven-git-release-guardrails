import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, lstatSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { packageFixture, baselineSha256, sha256 } from '../test/helpers/package-fixture.mjs';
import metadata from '../package.json' with { type: 'json' };

// Synthetic committed snapshot only; no consumer credentials or private data.
// Measure both exact installed versions on the same Linux runner.
const baseline=process.env.GRG_V1_BASELINE_TARBALL;
assert.ok(baseline&&isAbsolute(baseline),'Require an absolute verified baseline artifact');
assert.equal(sha256(readFileSync(baseline)),baselineSha256);
const directory=mkdtempSync(join(tmpdir(),'grg-workload-'));
const limits={tarball:65536,'cli-start':1000,'cli-preview':10000,backup:30000,
  'rss-growth':33554432,'heap-growth':12582912,'abort-listeners':0,'child-processes':0};
const timed=fn=>{const start=performance.now();const value=fn();return {value,ms:performance.now()-start};};
const repeatedSource=String.raw`
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { inspectRetirements } from '@ehven/git-release-guardrails/node';
const [cwd,configPath]=process.argv.slice(1);
const {schemaVersion,...config}=JSON.parse(readFileSync(configPath,'utf8'));
assert.equal(schemaVersion,1);
const {signal}=new AbortController();
const memory=[];
let maxListeners=0;
for(let i=0;i<32;i++){
  const result=await inspectRetirements({...config,cwd,signal});
  assert.equal(result.plan.remote.length,1000);
  assert.equal(result.networkAccess,false);assert.equal(result.refMutations,false);
  maxListeners=Math.max(maxListeners,getEventListeners(signal,'abort').length);
  globalThis.gc();
  const {rss,heapUsed}=process.memoryUsage();
  memory.push({rss,heapUsed});
}
await setTimeout(250);
console.log(JSON.stringify({memory,maxListeners,children:process.getActiveResourcesInfo().filter(x=>x==='ProcessWrap').length}));
`;
try {
  const global=join(directory,'empty-git-config'),repo=join(directory,'synthetic checkout');
  writeFileSync(global,'');mkdirSync(repo);
  const env={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:global,
    GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.test',
    GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'fixture@example.test',
    GIT_AUTHOR_DATE:'2026-01-01T00:00:00Z',GIT_COMMITTER_DATE:'2026-01-01T00:00:00Z'};
  const p=packageFixture({directory,env});
  const git=(...args)=>p.call('git',['-C',repo,'-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]).stdout.trim();
  git('init','--quiet','--initial-branch=main','--object-format=sha1');
  git('config','core.autocrlf','false');
  // Deterministic, incompressible synthetic payload near the prior 2.27 MB
  // verified bundle size, with a single reachable commit.
  const payload=createHash('shake256',{outputLength:2274000}).update('guardrails synthetic workload v1').digest();
  writeFileSync(join(repo,'synthetic.bin'),payload);
  git('add','synthetic.bin');git('commit','--quiet','-m','Synthetic committed workload');
  const head=git('rev-parse','HEAD'),endpoint='https://example.test/owner/site.git';
  git('remote','add','origin',endpoint);
  for(const name of ['main','prerelease','production'])git('update-ref','refs/remotes/origin/'+name,head);
  git('symbolic-ref','refs/remotes/origin/HEAD','refs/remotes/origin/main');
  for(let i=0;i<1000;i++)git('update-ref','refs/remotes/origin/feat/benchmark-'+String(i).padStart(4,'0'),head);
  const config=join(directory,'policy.json');
  writeFileSync(config,JSON.stringify({schemaVersion:1,repository:'example.test/owner/site',
    integrationBranch:'main',permanent:['main','prerelease','production'],expectedRemoteUrls:[endpoint],temporaryPrefixes:['feat/']}));
  const before=git('show-ref'),index=readFileSync(join(repo,'.git','index')),policy=readFileSync(config);
  const {artifact,packed,bytes}=p.pack();assert.equal(packed.version,metadata.version);
  const context={platform:process.platform,architecture:process.arch,node:process.version,
    git:git('--version'),npm:p.call('npm',['--version']).stdout.trim(),head,
    reachableCommits:Number(git('rev-list','--count','HEAD')),syntheticTrackingRefs:1000,
    payloadBytes:payload.length,payloadSha256:sha256(payload),warmupIterations:4,
    memoryScope:'Node parent after explicit GC, not in-flight peaks or Git child RSS'};
  console.log('WORKLOAD_CONTEXT '+JSON.stringify(context));
  assert.equal(context.reachableCommits,1);
  const observations=[];
  for(const [version,archive] of [['1.0.0',baseline],[metadata.version,artifact]]){
    const archiveBytes=readFileSync(archive), install=timed(()=>p.installArtifact(archive));
    const cli=(...args)=>p.call(p.entry,args).stdout.trim();
    const startup=Array.from({length:5},()=>timed(()=>cli('--version')));
    for(const x of startup)assert.equal(x.value,metadata.name+'@'+version);
    const flags=['--config',config,'--cwd',repo,'--json'];
    const previews=Array.from({length:3},()=>timed(()=>JSON.parse(cli('preview',...flags)).result));
    for(const x of previews){
      assert.equal(x.value.plan.remote.length,1000);
      assert.equal(x.value.networkAccess,false);assert.equal(x.value.refMutations,false);
    }
    const backupDir=join(directory,'backup-'+version);
    const backup=timed(()=>JSON.parse(cli('backup',...flags,'--directory',backupDir)).result);
    assert.equal(backup.value.verified,true);assert.ok(backup.value.refCount>=1003);
    const backupNames=['manifest.json','repository.bundle'];
    const originalBackup=backupNames.map(name=>[name,sha256(readFileSync(join(backupDir,name)))]);
    const repeated=timed(()=>JSON.parse(p.call(process.execPath,['--expose-gc','--input-type=module','-e',repeatedSource,repo,config],p.install).stdout));
    const {memory,maxListeners,children}=repeated.value;assert.equal(memory.length,32);
    const growth=key=>Math.max(0,...memory.slice(4).map(x=>x[key]-memory[4][key]));
    const metrics={tarball:archiveBytes.length,'cli-start':Math.max(...startup.map(x=>x.ms)),
      'cli-preview':Math.max(...previews.map(x=>x.ms)),backup:backup.ms,
      'rss-growth':growth('rss'),'heap-growth':growth('heapUsed'),'abort-listeners':maxListeners,'child-processes':children};
    const uninstall=timed(()=>p.call('npm',['uninstall','--offline','--ignore-scripts','--no-audit','--no-fund','--no-package-lock',
      '--prefix',p.install,metadata.name],p.install));
    assert.equal(existsSync(p.root),false);
    assert.throws(()=>lstatSync(p.entry),{code:'ENOENT'});
    for(const [name,digest] of originalBackup)assert.equal(sha256(readFileSync(join(backupDir,name))),digest);
    assert.equal(git('show-ref'),before);
    assert.deepEqual(readFileSync(join(repo,'.git','index')),index);
    assert.deepEqual(readFileSync(config),policy);assert.equal(git('status','--porcelain'),'');
    const results=Object.entries(limits).map(([id,maximum])=>({id,maximum,value:metrics[id],pass:metrics[id]<=maximum}));
    const observation={version,sha256:sha256(archiveBytes),results,installMs:install.ms,
      versionMs:startup.map(x=>x.ms),previewMs:previews.map(x=>x.ms),backupBundleBytes:backup.value.bundleBytes,
      backupRefCount:backup.value.refCount,repeatedMs:repeated.ms,memoryAfterGc:memory,
      uninstallMs:uninstall.ms,uninstallPreservedRefsIndexPolicyBackup:true};
    observations.push(observation);console.log('WORKLOAD_RESULT '+JSON.stringify(observation));
  }
  for(const observation of observations)assert.ok(observation.results.every(r=>r.pass),
    observation.version+' exceeded workload budget: '+observation.results.filter(r=>!r.pass).map(r=>r.id).join(','));
  console.log('Both exact artifacts passed all eight workload budgets and clean uninstall.');
} finally {rmSync(directory,{recursive:true,force:true});}
