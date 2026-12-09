#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import metadata from '../package.json' with { type: 'json' };
import { inspectRetirements, validateLiveRetirement, readRetirementConfig, createRetirementBackup, verifyRetirementBackup, restoreRetirementBackup, applyRetirement, recoverRetirement } from '../src/node/index.mjs';
import { inspectDeploymentSource } from '../src/node/deployment.mjs';
import { diagnoseRetirement } from '../src/node/doctor.mjs';
import { inspectRecovery } from '../src/node/retire.mjs';
import { explainRetirement } from '../src/node/explain.mjs';
import { proposeRetirementConfig, unambiguousJson } from '../src/node/config.mjs';
import { GitReleaseGuardError } from '../src/errors.mjs';

const commands = ['preview', 'backup', 'verify-backup', 'restore-backup', 'apply', 'recover', 'config validate', 'validate-deployment', 'doctor', 'recovery inspect', 'explain', 'config init'];
const help = `Usage: ehven-git-release-guardrails config validate --config FILE [--json]
       ehven-git-release-guardrails config init --repository ID --integration-branch BRANCH --permanent JSON_ARRAY [--remote NAME] [--cwd ROOT] [--json]
       ehven-git-release-guardrails validate-deployment --config FILE --target BRANCH --expect-sha SHA [--cwd ROOT] [--ci-branch BRANCH --ci-sha SHA] [--json]
       ehven-git-release-guardrails doctor --config FILE [--cwd ROOT] [--live] [--json]
       ehven-git-release-guardrails recovery inspect --config FILE --expect-plan ID --directory DIR [--cwd ROOT] [--live] [--json]
       ehven-git-release-guardrails explain --config FILE [--cwd ROOT] [--live] [--json]
       ehven-git-release-guardrails preview --config FILE [--cwd ROOT] [--live] [--json]
       ehven-git-release-guardrails backup --config FILE --directory NEW [--cwd ROOT] [--json]
       ehven-git-release-guardrails verify-backup --directory DIR [--json]
       ehven-git-release-guardrails restore-backup --directory DIR --destination NEW [--json]
       ehven-git-release-guardrails apply --config FILE --expect-plan ID --directory NEW [--cwd ROOT] [--json]
       ehven-git-release-guardrails recover --config FILE --expect-plan ID --directory DIR [--cwd ROOT] [--json]
       ehven-git-release-guardrails --help
       ehven-git-release-guardrails --version

Config init proposes configuration with caller-selected permanent branches.
Observed endpoints are not approved: expectedRemoteUrls remains empty.
No configuration file is written. Review the proposal before using it.
Explain describes protected branches, candidate evidence and local permanent
alignment in an accepted preview. Refused previews return the usual first
error, not a partial list of candidates. No execution authorization.
Recovery inspect checks a recorded journal, verified backup and local refs.
--live additionally compares remote refs with the recorded before/after states.
No recovery execution or lock acquisition. Temporary backup proof only.
Doctor checks runtime, configuration and the existing retirement preview.
--live additionally checks remote advertisements. No execution authorization,
backup verification or atomic-push capability check is provided.
Validate-deployment checks the actual local checkout against a configured
permanent target and explicit full commit ID. No deployment or remote query.
Detached HEAD requires explicitly supplied CI branch and commit assertions.
Config validate checks the declarative configuration file without Git, network
access or repository inspection; success does not establish retirement readiness.
Preview integrated temporary branches using local Git and cached remote refs.
Backup creates a new private directory outside source; it verifies isolated bare
restoration before writing its completion manifest. Verify-backup repeats that
proof. Restore-backup creates a fresh bare repository, never an existing target.
Preview uses the local cache by default. --live compares that cache with the
branches advertised by the approved endpoints and prints a point-in-time plan ID.
Apply requires that reviewed ID and writes a verified backup and journal before
changing refs. Recover continues the exact recorded plan after an interruption.

--config FILE          SchemaVersion 1 regular JSON file (at most 1 MiB).
--cwd ROOT             Source root for preview/backup; default invocation directory.
--live                 Request read-only live remote validation.
--https-auth-endpoint URL  Exact approved HTTPS endpoint for authorization.
--https-auth-env NAME      Environment variable containing Basic or Bearer value.
--expect-plan ID           Full plan ID from the reviewed live preview.
--directory DIR        New backup output or existing backup input, by command.
--destination NEW      New bare recovery directory for restore-backup.
--timeout-ms N         Backup stage deadline, 1..30000; default 30000.
--max-backup-bytes N   Bundle limit, 1024..1073741824; default 268435456.
--json                 JSON success on stdout; JSON refusals on stderr.

Paths resolve from the invocation directory. Configuration is data only. Backup
preserves ref-reachable Git history, not working files, configuration, reflogs or
unreachable objects. Keep backup history private. Parent filesystems/writers are
trusted; native filesystem calls are not preempted by the Git-process deadline.
The apply/recover commands can delete committed branches. See the README for
the separate remote and local transaction guarantees and recovery procedure.
`;

const args = process.argv.slice(2);
let json = args.includes('--json');
const controller = new AbortController();
let interrupted;
const onInterrupt = signal => { interrupted = signal; controller.abort(); };
const onSigint = () => onInterrupt('SIGINT'), onSigterm = () => onInterrupt('SIGTERM');
process.on('SIGINT', onSigint); process.on('SIGTERM', onSigterm);
const usage = () => { throw new GitReleaseGuardError('ERR_CLI_USAGE', 'Select a supported command with its required arguments, or use --help.'); };
try {
  let parsed;
  try {
    parsed = parseArgs({ args, strict: true, allowPositionals: true, tokens: true, options: {
      config: { type: 'string' }, cwd: { type: 'string' }, json: { type: 'boolean' },
      help: { type: 'boolean' }, version: { type: 'boolean' }, directory: { type: 'string' },
      destination: { type: 'string' }, 'timeout-ms': { type: 'string' }, 'max-backup-bytes': { type: 'string' },
      live: { type: 'boolean' }, 'https-auth-endpoint': { type: 'string' }, 'https-auth-env': { type: 'string' },
      'expect-plan': { type: 'string' }, target: { type: 'string' }, 'expect-sha': { type: 'string' },
      'ci-branch': { type: 'string' }, 'ci-sha': { type: 'string' },
      repository: { type: 'string' }, 'integration-branch': { type: 'string' }, permanent: { type: 'string' }, remote: { type: 'string' },
    } });
    const names = parsed.tokens.filter(token => token.kind === 'option').map(token => token.name);
    if (new Set(names).size !== names.length) throw new Error();
  } catch { throw new GitReleaseGuardError('ERR_CLI_USAGE', 'Unsupported or repeated command-line arguments. Use --help.'); }
  const { values, positionals } = parsed;
  json = values.json === true;
  const command = positionals.length === 2 && positionals[0] === 'config' && positionals[1] === 'validate'
    ? 'config validate' : positionals.length === 2 && positionals[0] === 'config' && positionals[1] === 'init'
      ? 'config init' : positionals.length === 2 && positionals[0] === 'recovery' && positionals[1] === 'inspect'
      ? 'recovery inspect' : positionals.length === 1 && !['config validate', 'config init', 'recovery inspect'].includes(positionals[0]) ? positionals[0] : undefined;
  if (values.help && Object.keys(values).length === 1
      && (!positionals.length || commands.includes(command))) {
    process.stdout.write(help);
  } else if (values.version && Object.keys(values).length === 1 && positionals.length === 0) {
    process.stdout.write(`${metadata.name}@${metadata.version}\n`);
  } else {
    if (!commands.includes(command)) usage();
    const configurationOnly = command === 'config validate';
    const initialization = command === 'config init';
    const deployment = command === 'validate-deployment';
    const diagnostic = command === 'doctor';
    const explanation = command === 'explain';
    const recoveryInspection = command === 'recovery inspect';
    const execution = command === 'apply' || command === 'recover';
    const hasSource = ['preview', 'backup', 'apply', 'recover', 'recovery inspect', 'explain'].includes(command);
    const allowed = configurationOnly ? ['config', 'json']
      : initialization ? ['repository', 'integration-branch', 'permanent', 'remote', 'cwd', 'json']
      : deployment ? ['config', 'cwd', 'target', 'expect-sha', 'ci-branch', 'ci-sha', 'json']
      : (command === 'preview' || diagnostic || explanation) ? ['config', 'cwd', 'json', 'live', 'https-auth-endpoint', 'https-auth-env']
      : command === 'backup' ? ['config', 'cwd', 'directory', 'json', 'timeout-ms', 'max-backup-bytes']
      : command === 'verify-backup' ? ['directory', 'json', 'timeout-ms', 'max-backup-bytes']
      : recoveryInspection ? ['config', 'cwd', 'directory', 'json', 'timeout-ms', 'max-backup-bytes', 'expect-plan', 'live', 'https-auth-endpoint', 'https-auth-env']
      : execution ? ['config', 'cwd', 'directory', 'json', 'timeout-ms', 'max-backup-bytes', 'expect-plan', 'https-auth-endpoint', 'https-auth-env']
      : ['directory', 'destination', 'json', 'timeout-ms', 'max-backup-bytes'];
    if (Object.keys(values).some(name => !allowed.includes(name))) usage();
    if (((hasSource || configurationOnly || deployment || diagnostic) && !values.config) || ((execution || recoveryInspection) && !values['expect-plan'])
        || (!configurationOnly && !initialization && !deployment && !diagnostic && !explanation && command !== 'preview' && !values.directory) || (command === 'restore-backup' && !values.destination)) usage();
    if (initialization && (!values.repository || !values['integration-branch'] || !values.permanent)) usage();
    if (deployment && (!values.target || !values['expect-sha']
        || ((values['ci-branch'] !== undefined || values['ci-sha'] !== undefined) && (!values['ci-branch'] || !values['ci-sha'])))) usage();
    const authEndpoint = values['https-auth-endpoint'], authEnv = values['https-auth-env'];
    let httpsAuthorization;
    if (authEndpoint !== undefined || authEnv !== undefined) {
      if ((!values.live && !execution) || !authEndpoint || !/^[A-Za-z_][A-Za-z0-9_]*$/u.test(authEnv ?? '')) usage();
      httpsAuthorization = { endpoint: authEndpoint, value: process.env[authEnv] };
    }
    const options = { signal: controller.signal };
    if (values.directory) options.directory = values.directory;
    for (const [flag, name] of [['timeout-ms', 'timeoutMs'], ['max-backup-bytes', 'maxBackupBytes']]) {
      if (values[flag] !== undefined) {
        if (!/^[1-9][0-9]*$/u.test(values[flag]) || !Number.isSafeInteger(Number(values[flag]))) usage();
        options[name] = Number(values[flag]);
      }
    }
    let result;
    if (configurationOnly) {
      await readRetirementConfig(values.config, { signal: controller.signal });
      result = { valid: true, configSchemaVersion: 1, repositoryChecked: false, networkAccess: false, refMutations: false };
    } else if (initialization) {
      if (Buffer.byteLength(values.permanent) > 128 * 1024) usage();
      result = await proposeRetirementConfig({ cwd: resolve(values.cwd ?? process.cwd()), repository: values.repository,
        integrationBranch: values['integration-branch'], permanent: unambiguousJson(values.permanent), remote: values.remote, signal: controller.signal });
    } else if (diagnostic) {
      result = await diagnoseRetirement({ configFile: values.config, cwd: resolve(values.cwd ?? process.cwd()),
        live: values.live === true, httpsAuthorization, signal: controller.signal });
    } else if (deployment) {
      const config = await readRetirementConfig(values.config, { signal: controller.signal });
      result = await inspectDeploymentSource(config, { cwd: resolve(values.cwd ?? process.cwd()), target: values.target,
        expectedSha: values['expect-sha'], ci: values['ci-branch'] === undefined ? undefined : { branch: values['ci-branch'], sha: values['ci-sha'] }, signal: controller.signal });
    } else if (hasSource) {
      const config = await readRetirementConfig(values.config, { signal: controller.signal });
      const inspection = { ...config, cwd: resolve(values.cwd ?? process.cwd()) };
      if (command === 'backup') result = await createRetirementBackup({ ...options, inspection });
      else if (explanation) {
        result = await explainRetirement({ ...inspection, signal: controller.signal,
          ...(values.live ? { httpsAuthorization } : {}) }, { live: values.live === true });
      } else if (recoveryInspection) {
        result = await inspectRecovery({ ...options, inspection: { ...inspection, httpsAuthorization },
          expectedPlanId: values['expect-plan'] }, { live: values.live === true });
      } else if (execution) {
        const execute = command === 'apply' ? applyRetirement : recoverRetirement;
        result = await execute({ ...options, inspection: { ...inspection, httpsAuthorization },
          expectedPlanId: values['expect-plan'] });
      }
      else if (values.live) result = await validateLiveRetirement({ ...inspection, signal: controller.signal, httpsAuthorization });
      else result = await inspectRetirements({ ...inspection, signal: controller.signal });
    } else if (command === 'verify-backup') result = await verifyRetirementBackup(options);
    else result = await restoreRetirementBackup({ ...options, destination: values.destination });
    if (json) process.stdout.write(JSON.stringify({ schemaVersion: 1, ok: true, command, result }) + '\n');
    else if (configurationOnly) {
      process.stdout.write('Configuration valid (schemaVersion 1). Repository and remote not checked. No network or ref changes.\n');
    } else if (initialization) {
      process.stdout.write('Configuration proposal only. Verify the observed destinations independently; no endpoints approved.\n');
      process.stdout.write(`Observed: ${JSON.stringify(result.observed)}\n`);
      process.stdout.write(JSON.stringify(result.configuration, null, 2) + '\n');
      process.stdout.write('Supply approved expectedRemoteUrls, save to a new file, and run config validate. No file written.\n');
    } else if (explanation) {
      process.stdout.write(`Explanation only; remote freshness: ${result.remoteFreshness}.\n`);
      for (const entry of result.branches) {
        process.stdout.write(`  ${entry.scope} ${entry.branch}: ${entry.disposition} (${entry.reason})${entry.alignment === 'none' ? '' : '; local alignment: ' + entry.alignment}\n`);
      }
      process.stdout.write('No execution authorization or ref changes. Review normal live preview before apply.\n');
    } else if (recoveryInspection) {
      process.stdout.write(`Recovery inspection: ${result.status}; local: ${result.localPhase}; remote: ${result.remotePhase}.\n`);
      process.stdout.write(`Journal and backup verified. Retirement lock observed: ${result.lockPresence}. No recovery executed or authorized.\n`);
    } else if (diagnostic) {
      process.stdout.write(`Doctor: Node ${result.runtime.node}, Git ${result.runtime.git} — runtime and configuration passed.\n`);
      process.stdout.write(`Retirement preview passed; remote freshness: ${result.remoteFreshness}.\n`);
      process.stdout.write(`Candidates: ${result.counts.localRetirements} local, ${result.counts.remoteRetirements} remote; permanent alignments: ${result.counts.localPermanentAlignments}.\n`);
      process.stdout.write('No execution authorization, backup verification or atomic-push capability check. Review preview before apply. No ref changes.\n');
    } else if (deployment) {
      process.stdout.write(`Deployment source validated: ${result.target} ${result.sha}. Local checkout only; remote freshness and CI attestation not verified. No deployment performed.\n`);
    } else if (command === 'preview') {
      if (result.networkAccess) {
        process.stdout.write(`Preview only. Live advertisements matched at ${result.observation.checkedAt}. No ref changes.\n`);
        process.stdout.write(`Plan ID: ${result.planId}\n`);
      } else {
        process.stdout.write('Preview only. Remote freshness: unverified local cache. No network or ref changes.\n');
      }
      process.stdout.write(`Target: ${result.plan.target}\n`);
      for (const scope of ['remote', 'local']) {
        process.stdout.write(`${scope} temporary branches: ${result.plan[scope].length}\n`);
        for (const entry of result.plan[scope]) process.stdout.write(`  ${entry.branch} ${entry.sha} (${entry.basis})\n`);
      }
      process.stdout.write(`Local permanent branches needing alignment: ${result.plan.align.length}\n`);
      for (const name of result.plan.align) process.stdout.write(`  ${name}\n`);
    } else if (execution) {
      process.stdout.write(`Retirement verified. Remote retired: ${result.remoteRetired}; local retired: ${result.localRetired}; aligned: ${result.localAligned}.\n`);
      if (result.directory) process.stdout.write(`Backup and recovery journal: ${result.directory}\n`);
    } else {
      process.stdout.write(`Verified ${command}: ${result.refCount} refs, ${result.bundleBytes} bundle bytes.\n`);
      process.stdout.write(`Backup: ${result.directory}\nSHA256: ${result.bundleSha256}\n`);
      if (result.destination) process.stdout.write(`Fresh bare recovery: ${result.destination}\n`);
      process.stdout.write('No network access or original source ref changes.\n');
    }
  }
} catch (cause) {
  const error = cause instanceof GitReleaseGuardError ? cause : new GitReleaseGuardError('ERR_CLI_FAILURE', 'The command failed; inspect and preserve repository state before retrying.');
  if (json) process.stderr.write(JSON.stringify({ schemaVersion: 1, ok: false, error: { code: error.code, message: error.message } }) + '\n');
  else process.stderr.write(`${error.code}: ${error.message}\n`);
  process.exitCode = interrupted === 'SIGINT' ? 130 : interrupted === 'SIGTERM' ? 143 : error.code === 'ERR_CLI_USAGE' ? 2 : 1;
} finally {
  process.removeListener('SIGINT', onSigint); process.removeListener('SIGTERM', onSigterm);
}
