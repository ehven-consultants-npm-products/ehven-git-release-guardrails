import { realpath, lstat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { assertDeploymentSource } from '../deployment.mjs';
import { assertRemoteDestinations } from '../remote.mjs';
import { fields, text, branch, objectFormat, objectId } from '../validation.mjs';
import { fail } from '../errors.mjs';
import { gitReader } from './process.mjs';

const line = value => value.endsWith('\n') ? value.slice(0, -1) : value;
const lines = value => value === '' ? [] : line(value).split('\n');

/** Internal CLI adapter. Config comes from the existing bounded parser.
 * A local point-in-time inspection, not deployment or provider attestation.
 */
export async function inspectDeploymentSource(config, input) {
  const options = fields(input, ['cwd', 'target', 'expectedSha', 'ci', 'signal'], 'Deployment inspection options');
  const cwd = text(options.cwd, 'Repository root', 4096);
  const target = branch(options.target, 'Deployment target');
  if (!config.permanent.includes(target)) fail('ERR_DEPLOYMENT_TARGET', 'Choose a configured permanent branch as the deployment target.');
  if (options.signal?.aborted) fail('ERR_ABORTED', 'Deployment inspection was cancelled.');
  const ci = options.ci === undefined ? undefined : fields(options.ci, ['branch', 'sha'], 'CI identity');
  let root;
  try { root = await realpath(resolve(cwd)); }
  catch { fail('ERR_REPOSITORY_PATH', 'The supplied repository root is unavailable.'); }
  const deadline = AbortSignal.timeout(config.timeoutMs);
  const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;
  const run = gitReader({ cwd: root, timeoutMs: config.timeoutMs, maxOutputBytes: config.maxOutputBytes, signal });
  if (line((await run(['rev-parse', '--is-inside-work-tree'])).stdout) !== 'true'
      || line((await run(['rev-parse', '--is-bare-repository'])).stdout) !== 'false') fail('ERR_REPOSITORY', 'Require a non-bare Git working tree.');
  let top;
  try { top = await realpath(line((await run(['rev-parse', '--show-toplevel'])).stdout)); }
  catch (error) { if (error.code?.startsWith('ERR_')) throw error; fail('ERR_REPOSITORY_PATH', 'The Git working tree root is unavailable.'); }
  if (top !== root) fail('ERR_REPOSITORY_ROOT', 'Run deployment validation from the repository root.');
  const format = objectFormat(line((await run(['rev-parse', '--show-object-format'])).stdout));
  const expectedSha = objectId(options.expectedSha, format, 'Expected commit ID');
  async function preflight() {
    if (line((await run(['rev-parse', '--is-shallow-repository'])).stdout) !== 'false') fail('ERR_SHALLOW_HISTORY', 'Full Git history is required for this deployment check.');
    if ((await run(['for-each-ref', '--format=%(refname)', 'refs/replace/'])).stdout) fail('ERR_REPLACED_HISTORY', 'Replacement refs require review.');
    const graft = resolve(root, line((await run(['rev-parse', '--git-path', 'info/grafts'])).stdout));
    try { const info = await lstat(graft); if (!info.isFile() || info.size !== 0) fail('ERR_REPLACED_HISTORY', 'Grafted or uncertain history requires review.'); }
    catch (error) { if (error.code?.startsWith('ERR_')) throw error; if (error.code !== 'ENOENT') fail('ERR_INSPECTION_FS', 'Git history metadata could not be inspected.'); }
    const partial = await run(['config', '--get', 'extensions.partialClone'], [0, 1]);
    const promisors = await run(['config', '--type=bool', '--get-regexp', '^remote\\..*\\.promisor$'], [0, 1]);
    if (partial.status === 0 || lines(promisors.stdout).some(value => !value.endsWith(' false'))) fail('ERR_PARTIAL_HISTORY', 'Partial/promisor repositories are unsupported.');
    const filters = await run(['config', '--get-regexp', '^filter\\..*\\.(clean|process|smudge)$'], [0, 1]);
    if (filters.stdout) fail('ERR_EXTERNAL_FILTER', 'Executable content filters need review before status inspection.');
    const entries = (await run(['ls-files', '--stage', '-z'])).stdout.split('\0').filter(Boolean);
    if (entries.some(entry => entry.startsWith('160000 '))) fail('ERR_DEPLOYMENT_SUBMODULE', 'Submodule worktrees require a separate deployment check.');
    const flags = (await run(['ls-files', '-v', '-z'])).stdout.split('\0').filter(Boolean);
    if (flags.some(entry => !/^[A-Z] /u.test(entry) || entry.startsWith('S '))) fail('ERR_DEPLOYMENT_INDEX', 'Skip-worktree or assume-unchanged index entries require review.');
  }
  async function snapshot() {
    await preflight();
    const current = await run(['symbolic-ref', '--quiet', '--short', 'HEAD'], [0, 1]);
    const localBranch = current.status === 1 ? '' : line(current.stdout);
    const sha = objectId(line((await run(['rev-parse', '--verify', 'HEAD^{commit}'])).stdout), format);
    const fetchUrls = lines((await run(['remote', 'get-url', '--all', config.remote])).stdout);
    const pushUrls = lines((await run(['remote', 'get-url', '--push', '--all', config.remote])).stdout);
    const destinations = assertRemoteDestinations({ expectedRemoteUrls: config.expectedRemoteUrls, fetchUrls, pushUrls });
    const status = (await run(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=none'])).stdout;
    if (sha !== expectedSha) fail('ERR_DEPLOYMENT_COMMIT', 'The checkout does not match the explicitly expected commit.');
    const verified = assertDeploymentSource({ target, targets: config.permanent, sha, localBranch, status, ci, objectFormat: format });
    return { ...verified, localBranch, destinations };
  }
  const before = await snapshot();
  if (JSON.stringify(before) !== JSON.stringify(await snapshot())) fail('ERR_INSPECTION_CHANGED', 'Git source changed during deployment inspection; retry after review.');
  return { valid: true, target: before.target, sha: before.sha, objectFormat: format,
    source: before.localBranch === '' ? 'detached-ci-assertion' : 'attached',
    repositoryChecked: true, remoteDestinationChecked: true, remoteFreshness: 'not-checked',
    ciIdentity: ci === undefined ? 'not-supplied' : 'caller-asserted', networkAccess: false, refMutations: false };
}
