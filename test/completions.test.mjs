import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { commandFlags, commands, booleanFlags } from '../src/node/cli-spec.mjs';
import { renderCompletions } from '../scripts/generate-completions.mjs';
const root = new URL('../',import.meta.url);
const exe = 'ehven-git-release-guardrails';
const cli = fileURLToPath(new URL('bin/git-release-guardrails.mjs',root));
const path = name => fileURLToPath(new URL(name,root));
test('completion assets are exact shared-inventory projections and manual covers every command and option', () => {
  for (const [name,content] of Object.entries(renderCompletions(commandFlags,booleanFlags))) {
    assert.equal(readFileSync(path(name),'utf8'),content,name);
  }
  const help = spawnSync(process.execPath,[cli,'--help'],{encoding:'utf8',timeout:5000});
  assert.equal(help.status,0,help.stderr);
  const man = readFileSync(path('man/man1/'+exe+'.1'),'utf8');
  for (const c of commands) {
    assert.ok(help.stdout.includes(exe+' '+c+' '),c);
    assert.ok(man.includes('.B '+c+'\n'),c);
    const h=spawnSync(process.execPath,[cli,...c.split(' '),'--help'],{encoding:'utf8',timeout:5000});
    assert.equal(h.status,0,h.stderr);
  }
  for (const flag of new Set([...Object.values(commandFlags).flat(),'help','version'])) {
    assert.ok(man.includes('.B \\-\\-'+flag),flag);
  }
});
test('Bash completion selects command context without executing Git or the CLI', () => {
  const file=path('completions/bash/'+exe);
  const query=(words)=>{
    const result=spawnSync('bash',['--noprofile','--norc','-c',
      'source "$1"; shift; COMP_WORDS=("$@"); COMP_CWORD=$(($#-1)); _ehven_git_release_guardrails; printf "%s\\n" "${COMPREPLY[@]}"',
      'bash',file,...words],{encoding:'utf8',timeout:5000});
    assert.equal(result.status,0,result.stderr);return result.stdout.trim().split('\n').filter(Boolean);
  };
  assert.deepEqual(query([exe,'config','']),['init','validate']);
  assert.deepEqual(query([exe,'recovery','']),['inspect']);
  for(const c of commands) assert.deepEqual(query([exe,...c.split(' '),'--']).sort(),
    [...commandFlags[c],'help'].map(f=>'--'+f).sort(),c);
  assert.deepEqual(query([exe,'apply','--expect-plan','']),[]);
  assert.ok(query([exe,'']).includes('doctor'));
});
test('Zsh and Fish completion syntax and available native checks', t => {
  for(const [shell,asset] of [['zsh','completions/zsh/_'+exe],['fish','completions/fish/'+exe+'.fish']]){
    const result=spawnSync(shell,['-n',path(asset)],{encoding:'utf8',timeout:5000});
    if(result.error?.code==='ENOENT'){if(process.env.GRG_REQUIRE_NATIVE_TOOLS==='1') assert.fail(shell+' required');t.diagnostic(shell+' unavailable; native acceptance remains pending');continue;}
    assert.equal(result.status,0,result.stderr);
    t.diagnostic(shell+' syntax verified');
    if(shell==='fish'){
      const r=spawnSync('fish',['--no-config','-c','source $argv[1]; complete -C "ehven-git-release-guardrails config "',
        path(asset)],{encoding:'utf8',timeout:5000});
      assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/^init(?:\t.*)?$/m);assert.match(r.stdout,/^validate(?:\t.*)?$/m);
    }
  }
});

test('Zsh completion context and rendered manual where tooling is available', t => {
  const asset=path('completions/zsh/_'+exe);
  const query=(words)=>spawnSync('zsh',['-f','-c',
    'file=$1; shift; words=("$@"); CURRENT=$#; compadd() { print -rl -- "$'+'{choices[@]}"; }; source "$file"',
    'zsh',asset,...words],{encoding:'utf8',timeout:5000});
  const nested=query([exe,'config','']);
  if(nested.error?.code==='ENOENT'){
    if(process.env.GRG_REQUIRE_NATIVE_TOOLS==='1') assert.fail('zsh required');
    t.diagnostic('zsh unavailable; context acceptance pending');
  } else {
    assert.equal(nested.status,0,nested.stderr);
    assert.deepEqual(nested.stdout.trim().split('\n'),['init','validate']);
    for(const c of commands) {
      const r=query([exe,...c.split(' '),'--']);
      assert.equal(r.status,0,r.stderr);
      assert.deepEqual(r.stdout.trim().split('\n').sort(),[...commandFlags[c],'help'].map(f=>'--'+f).sort(),c);
    }
    t.diagnostic('zsh native function context verified with compadd test double; interactive UI not exercised');
  }
  const manual=spawnSync('groff',['-Tascii','-P-c','-man',path('man/man1/'+exe+'.1')],{encoding:'utf8',timeout:5000,maxBuffer:1024*1024});
  if(manual.error?.code==='ENOENT'){
    if(process.env.GRG_REQUIRE_NATIVE_TOOLS==='1') assert.fail('groff required');
    t.diagnostic('groff unavailable; rendered manual acceptance pending');
  } else {
    assert.equal(manual.status,0,manual.stderr);
    assert.equal(manual.stderr,'');
    const output=manual.stdout.replace(/.\x08/g,'');
    for(const c of ['config init','validate-deployment','recovery inspect','EXIT STATUS','SAFETY'])assert.ok(output.includes(c),c);
    t.diagnostic('manual rendered by groff and required sections verified');
  }
});

// The shipped README flag table must agree with every command inventory entry.
test('README command flag reference matches the shared CLI inventory', () => {
  const readme=readFileSync(path('README.md'),'utf8');
  for (const c of commands) {
    const row='| '+String.fromCharCode(96)+c+String.fromCharCode(96)+' | '+commandFlags[c].map(f=>String.fromCharCode(96)+'--'+f+String.fromCharCode(96)).join(', ')+' |';
    assert.ok(readme.split('\n').includes(row),c);
  }
});


test('README installation version matches package metadata', () => {
  const readme=readFileSync(path('README.md'),'utf8');
  const metadata=JSON.parse(readFileSync(path('package.json'),'utf8'));
  assert.ok(readme.includes('npm install --save-dev --save-exact '+metadata.name+'@'+metadata.version));
  assert.ok(readme.includes('This documentation targets version '+metadata.version+'.'));
  assert.ok(!/^## .*\(unreleased\)$/mi.test(readme));
  const changelog=readFileSync(path('CHANGELOG.md'),'utf8');
  assert.ok(changelog.split('\n').includes('## '+metadata.version));
});
