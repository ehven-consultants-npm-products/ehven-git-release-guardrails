import { readRetirementConfig } from './config.mjs';
import { inspectRetirements, validateLiveRetirement } from './inspect.mjs';
import { runBounded } from './process.mjs';
import { fail } from '../errors.mjs';

function versionParts(value, pattern, code, message) {
  const match = pattern.exec(value);
  if (!match) fail(code, message);
  const parts = match.slice(1, 4).map(Number);
  if (!parts.every(Number.isSafeInteger)) fail(code, message);
  return parts;
}
function atLeast(parts, minimum) {
  for (let i = 0; i < minimum.length; i++) {
    if (parts[i] !== minimum[i]) return parts[i] > minimum[i];
  }
  return true;
}

/** Internal CLI diagnostic. Reuse exactly the preview checks, not apply.
 * Fail at the first refusal; do not emit a partial or executable plan.
 */
export async function diagnoseRetirement({ configFile, cwd, live = false, httpsAuthorization, signal }) {
  if (signal?.aborted) fail('ERR_ABORTED', 'Diagnostic inspection was cancelled.');
  const node = versionParts(process.versions.node, /^(\d+)\.(\d+)\.(\d+)$/u,
    'ERR_NODE_VERSION', 'Require a supported stable Node.js 24 release (24.19.0 or later).');
  if (node[0] !== 24 || !atLeast(node, [24, 19, 0])) {
    fail('ERR_NODE_VERSION', 'Require a supported stable Node.js 24 release (24.19.0 or later).');
  }
  if (!['linux', 'darwin'].includes(process.platform)) fail('ERR_PLATFORM', 'Require a supported Linux or macOS environment.');
  const config = await readRetirementConfig(configFile, { signal });
  const git = await runBounded('git', ['--version'], { timeoutMs: config.timeoutMs,
    maxOutputBytes: config.maxOutputBytes, signal, isolatedConfig: true });
  if (git.status !== 0 || git.stderrBytes) fail('ERR_GIT_VERSION', 'Git version could not be verified.');
  const gitParts = versionParts(git.stdout, /^git version (\d+)\.(\d+)\.(\d+)(?: \([^\r\n]*\))?\n?$/u,
    'ERR_GIT_VERSION', 'Require a supported stable Git version (2.56.1 or later).');
  if (!atLeast(gitParts, [2, 56, 1])) fail('ERR_GIT_VERSION', 'Require Git 2.56.1 or later.');
  const options = { ...config, cwd, signal };
  const preview = live ? await validateLiveRetirement({ ...options, httpsAuthorization }) : await inspectRetirements(options);
  return {
    diagnosticOnly: true,
    runtime: { node: node.join('.'), git: gitParts.join('.'), platform: process.platform, architecture: process.arch },
    checks: { runtime: 'passed', configuration: 'passed', retirementPreview: 'passed',
      remoteAdvertisement: live ? 'passed' : 'not-requested' },
    remoteFreshness: preview.remoteFreshness,
    counts: { localRetirements: preview.plan.local.length, remoteRetirements: preview.plan.remote.length,
      localPermanentAlignments: preview.plan.align.length },
    ...(live ? { observation: preview.observation } : {}),
    executionAuthorized: false, backupVerified: false, atomicPushCapability: 'not-checked',
    networkAccess: preview.networkAccess, refMutations: false,
  };
}
