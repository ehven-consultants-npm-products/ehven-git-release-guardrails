import { inspectRetirementState } from './inspect.mjs';

/** Explain only an entirely accepted preview, using its exact inspected refs.
 * No alternative eligibility rules, evidence replay or partial authorization.
 */
export async function explainRetirement(input, { live = false } = {}) {
  const { result, state } = await inspectRetirementState(input, { live });
  const { plan } = result;
  const permanent = new Set(state.permanent), align = new Set(plan.align);
  const branches = [];
  for (const [scope, refs, candidates] of [
    ['remote', state.refs.tracking, plan.remote], ['local', state.refs.local, plan.local],
  ]) {
    const byName = new Map(candidates.map(entry => [entry.branch, entry]));
    const observed = new Map(refs);
    for (const name of [...new Set([...observed.keys(), ...permanent])].sort()) {
      const sha = observed.get(name) ?? null;
      if (permanent.has(name)) {
        branches.push({ scope, branch: name, sha, disposition: 'protected',
          reason: 'permanent-branch', alignment: scope === 'local' && align.has(name)
            ? sha === null ? 'create' : 'advance' : 'none' });
      } else {
        const entry = byName.get(name);
        // Every nonpermanent ref in an accepted snapshot must have a plan entry.
        // This is an internal invariant, not a second retirement planner.
        if (!entry || entry.sha !== sha) throw new Error('Inconsistent accepted preview');
        branches.push({ scope, branch: name, sha, disposition: 'candidate',
          reason: entry.basis === 'ancestry' ? 'integrated-ancestry' : 'exact-reviewed-head',
          alignment: 'none' });
      }
    }
  }
  return { explanationOnly: true, target: plan.target, objectFormat: plan.objectFormat,
    remoteFreshness: result.remoteFreshness, branches,
    executionAuthorized: false, networkAccess: result.networkAccess, refMutations: false };
}
