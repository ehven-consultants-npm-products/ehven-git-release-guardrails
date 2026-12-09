import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { packageFixture, source, baselineSha256, sha256 } from '../test/helpers/package-fixture.mjs';
import metadata from '../package.json' with { type: 'json' };

// Compile the same consumer contract against the actual installed packages.
// Never execute the consumer source: it includes illustrative mutating calls.
const baseline=process.env.GRG_V1_BASELINE_TARBALL;
const compiler=process.env.GRG_TSC_ENTRY;
assert.ok(baseline&&isAbsolute(baseline),'Require absolute verified baseline path');
assert.ok(compiler&&isAbsolute(compiler),'Require absolute pinned compiler entry');
assert.equal(sha256(readFileSync(baseline)),baselineSha256);
const directory=mkdtempSync(join(tmpdir(),'grg-installed-types-'));
try {
  const p=packageFixture({directory,env:{PATH:process.env.PATH}});
  assert.equal(p.call(process.execPath,[compiler,'--version']).stdout.trim(),'Version 5.9.3');
  const fixture=readFileSync(join(source,'test/types.mts'),'utf8')
    .replaceAll("'../src/index.mjs'","'@ehven/git-release-guardrails'")
    .replaceAll("'../src/node/index.mjs'","'@ehven/git-release-guardrails/node'");
  assert.ok(!fixture.includes('../src/'));
  const file=join(p.install,'consumer.mts'),typeRoots=join(p.install,'empty-type-roots');
  mkdirSync(typeRoots);
  writeFileSync(file,fixture);
  const negative=join(p.install,'negative.mts');
  writeFileSync(negative,"import { readRetirementConfig } from '@ehven/git-release-guardrails/node';\nreadRetirementConfig(() => ({}));\n");
  const options=['--noEmit','--strict','--skipLibCheck','false','--module','NodeNext','--moduleResolution','NodeNext',
    '--target','ES2022','--lib','ES2022,DOM','--typeRoots',typeRoots,'--pretty','false'];
  const {artifact,packed,bytes}=p.pack();
  assert.equal(packed.version,metadata.version);
  for(const [version,archive] of [['1.0.0',baseline],[metadata.version,artifact]]){
    p.installArtifact(archive);
    assert.equal(JSON.parse(readFileSync(join(p.root,'package.json'),'utf8')).version,version);
    const success=p.call(process.execPath,[compiler,...options,file],p.install);
    assert.equal(success.stdout,'');assert.equal(success.stderr,'');
    // The original fixture also contains @ts-expect-error assertions.
    // Separate negative control proves the compiler rejects an unsafe call.
    const failure=p.call(process.execPath,[compiler,...options,negative],p.install,2);
    assert.match(failure.stdout,/error TS2345:/u);
    assert.equal(failure.stderr,'');
    console.log('Installed consumer strict compilation and negative control passed: '+version);
  }
  console.log('Candidate SHA256 '+sha256(bytes)+'; compiler 5.9.3; no emit or consumer execution.');
} finally {
  rmSync(directory,{recursive:true,force:true});
}
