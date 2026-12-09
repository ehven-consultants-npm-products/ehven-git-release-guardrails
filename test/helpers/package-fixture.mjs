import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export const source = fileURLToPath(new URL('../../',import.meta.url));
export const baselineSha256 = '001facacb7861bfb3b2e14d7389ac9e4b3dcee8929a9f5d48ddca8912480b87c';
export const sha256 = bytes=>createHash('sha256').update(bytes).digest('hex');

export function packageFixture(f) {
  const packDir=join(f.directory,'pack'),install=join(f.directory,'install');
  const home=join(f.directory,'npm home'),cache=join(f.directory,'npm cache');
  for(const dir of [packDir,install,home,cache])mkdirSync(dir);
  const userConfig=join(home,'user.npmrc'),globalConfig=join(home,'global.npmrc');
  for(const file of [userConfig,globalConfig])writeFileSync(file,'',{mode:0o600});
  const env={...f.env,HOME:home,NPM_CONFIG_USERCONFIG:userConfig,NPM_CONFIG_GLOBALCONFIG:globalConfig,
    NPM_CONFIG_CACHE:cache,NPM_CONFIG_OFFLINE:'true',NPM_CONFIG_IGNORE_SCRIPTS:'true',
    NPM_CONFIG_AUDIT:'false',NPM_CONFIG_FUND:'false',NPM_CONFIG_UPDATE_NOTIFIER:'false'};
  function call(program,args,cwd=f.directory,expected=0,extraEnv={}){
    const r=spawnSync(program,args,{cwd,env:{...env,...extraEnv},encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
    assert.equal(r.status,expected,program+' '+args[0]+': '+(r.error?.message??r.stderr));
    return r;
  }
  function pack(){
    const [packed]=JSON.parse(call('npm',['pack','--json','--offline','--ignore-scripts','--pack-destination',packDir],source).stdout);
    assert.match(packed.filename,/^ehven-git-release-guardrails-[a-zA-Z0-9.-]+\.tgz$/u);
    const artifact=join(packDir,packed.filename),bytes=readFileSync(artifact);
    assert.equal(packed.size,bytes.length);
    assert.equal(packed.integrity,'sha512-'+createHash('sha512').update(bytes).digest('base64'));
    return {packed,artifact,bytes};
  }
  function installArtifact(artifact){
    call('npm',['install','--offline','--ignore-scripts','--no-audit','--no-fund','--no-package-lock','--prefix',install,artifact],install);
  }
  return {call,pack,installArtifact,install,
    root:join(install,'node_modules','@ehven','git-release-guardrails'),
    entry:join(install,'node_modules','.bin','ehven-git-release-guardrails')};
}
