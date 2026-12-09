import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import metadata from '../package.json' with { type:'json' };
import { commands } from '../src/node/cli-spec.mjs';
import { inspectionFixture } from './helpers/inspection-fixture.mjs';

import { packageFixture, source, sha256 } from './helpers/package-fixture.mjs';
const exe = 'ehven-git-release-guardrails';
const walk = (root,prefix)=>readdirSync(join(root,prefix),{withFileTypes:true}).flatMap(item=>{
  const name=prefix+'/'+item.name;
  assert.ok(item.isFile()||item.isDirectory(),'unexpected source entry '+name);
  return item.isDirectory()?walk(root,name):[name];
});

test('offline packed candidate installs exact allowlisted bytes and exercises installed CLI and public API', t=>{
  const f=inspectionFixture(t), {call,pack,installArtifact,install,root,entry}=packageFixture(f);
  const {packed,artifact,bytes}=pack();
  assert.equal(packed.name,metadata.name);assert.equal(packed.version,metadata.version);
  const expected=['package.json','README.md','LICENSE','CHANGELOG.md','SECURITY.md',
    ...['src','bin','completions','man'].flatMap(dir=>walk(source,dir))].sort();
  assert.deepEqual(packed.files.map(x=>x.path).sort(),expected);
  const listing=call('tar',['-tzf',artifact]).stdout.trim().split('\n').sort();
  assert.deepEqual(listing,expected.map(name=>'package/'+name).sort());
  installArtifact(artifact);
  const installed=JSON.parse(readFileSync(join(root,'package.json')));
  assert.equal(installed.version,metadata.version);
  for(const key of ['dependencies','optionalDependencies','peerDependencies','bundledDependencies','bundleDependencies']){
    assert.ok(!installed[key]||Object.keys(installed[key]).length===0,key);
  }
  for(const name of expected)assert.deepEqual(readFileSync(join(root,name)),readFileSync(join(source,name)),name);
  assert.ok(statSync(entry).mode&0o111);
  assert.equal(call(entry,['--version']).stdout.trim(),metadata.name+'@'+metadata.version);
  const help=call(entry,['--help']).stdout;
  for(const command of commands)assert.ok(help.includes(exe+' '+command+' '),command);
  const {cwd,...config}=f.options, file=join(f.directory,'policy.json');
  writeFileSync(file,JSON.stringify({schemaVersion:1,...config}));
  function invoke(args,expected=0){
    const r=call(entry,[...args,'--json'],f.directory,expected);
    if(expected!==0){assert.equal(r.stdout,'');return JSON.parse(r.stderr).error;}
    assert.equal(r.stderr,'');
    const value=JSON.parse(r.stdout);assert.equal(value.ok,true);assert.equal(value.schemaVersion,1);return value.result;
  }
  const args=['--config',file,'--cwd',f.root], before=f.git('show-ref');
  assert.equal(invoke(['config','validate','--config',file]).valid,true);
  assert.equal(invoke(['config','init','--repository',config.repository,'--integration-branch','main','--permanent','["main","live"]','--cwd',f.root]).validConfiguration,false);
  const preview=invoke(['preview',...args]);
  assert.equal(preview.plan.local.length,2);assert.equal(preview.networkAccess,false);
  assert.equal(invoke(['doctor',...args]).executionAuthorized,false);
  assert.equal(invoke(['explain',...args]).branches.length,8);
  assert.equal(invoke(['validate-deployment',...args,'--target','main','--expect-sha',f.target]).valid,true);
  assert.equal(invoke(['validate-deployment',...args,'--target','main','--expect-sha',f.base],1).code,'ERR_DEPLOYMENT_COMMIT');
  const directory=join(f.directory,'verified backup'),destination=join(f.directory,'restored.git');
  const backup=invoke(['backup',...args,'--directory',directory]);
  assert.equal(backup.verified,true);
  assert.equal(invoke(['verify-backup','--directory',directory]).bundleSha256,backup.bundleSha256);
  assert.equal(invoke(['restore-backup','--directory',directory,'--destination',destination]).verified,true);
  assert.equal(call('git',['rev-parse','--is-bare-repository'],destination).stdout.trim(),'true');
  assert.equal(call('git',['rev-parse','refs/heads/fix/squashed'],destination).stdout.trim(),f.squashed);
  assert.equal(f.git('show-ref'),before);assert.equal(f.git('status','--porcelain'),'');
  const api=call(process.execPath,['--input-type=module','-e',
    "import * as p from '@ehven/git-release-guardrails'; import * as n from '@ehven/git-release-guardrails/node'; console.log(JSON.stringify({portable:Object.keys(p).sort(),node:Object.keys(n).sort()}))"],install);
  const actual=JSON.parse(api.stdout);
  assert.deepEqual(actual.portable,['planRetirements','assertDeploymentSource','GitReleaseGuardError','DEFAULT_TEMPORARY_PREFIXES','normalizeRemoteUrl','assertRemoteDestinations'].sort());
  assert.ok(actual.node.includes('recoverRetirement'));assert.ok(actual.node.includes('inspectRetirements'));
  t.diagnostic('unpublished packed candidate '+packed.filename+' bytes='+bytes.length+' sha256='+sha256(bytes)+' files='+expected.length);
});
