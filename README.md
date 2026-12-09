# @ehven/git-release-guardrails

Portable guards for retiring integrated Git branches and checking deployment
source identity. MIT licensed; zero npm runtime dependencies.

## Install and preview

```sh
npm install --save-dev --save-exact @ehven/git-release-guardrails@1.0.0
npm exec -- ehven-git-release-guardrails --help
```

The example installs the currently published v1.0.0; the sections marked
unreleased describe the development candidate, not commands available in that
release. For the published version use its versioned README. Start with a [retirement configuration](#retirement-cli-and-configuration) for
the repository. Run `preview` and inspect the result before requesting live
validation. Use `apply` only with the reviewed plan ID from `preview --live`.

The Node package is ESM and requires Node 24.19.0 or later in the Node 24 line.
The CLI and Node subpath are supported on Linux and macOS with Git 2.56.1 or
later and a local filesystem with the documented POSIX protections. The release
tests exercise Linux with Node 24.19.0 and macOS 26 ARM64 with Node 24.22.3,
using Git 2.56.1.
The portable entrypoint does not require Git.

Use [GitHub Issues](https://github.com/ehven-consultants-npm-products/ehven-git-release-guardrails/issues)
for reproducible bugs. Report suspected vulnerabilities privately as described
in [SECURITY.md](https://github.com/ehven-consultants-npm-products/ehven-git-release-guardrails/blob/main/SECURITY.md).

## Configuration validation (unreleased)

```sh
ehven-git-release-guardrails config validate --config /path/to/config.json
ehven-git-release-guardrails config validate --config /path/to/config.json --json
```

This command uses the same bounded, non-executable schemaVersion 1 parser as
preview and apply. No Git executable, repository inspection, network access or
writes are needed. Success verifies the parser's configuration contract, not
repository readiness, integration evidence, remote identity or authorization to
retire branches. The JSON result contains only `valid: true`,
`configSchemaVersion: 1`, `repositoryChecked: false`, `networkAccess: false`
and `refMutations: false` within the existing success envelope, with command
`"config validate"`. Configuration values are not echoed. Refusals retain
the existing error envelope and exit-code rules (1 for invalid data, 2 for
invalid invocation). Only `--config` and optional `--json` are accepted
for this command; help is available with `config validate --help`.

## Deployment-source validation (unreleased)

```sh
ehven-git-release-guardrails validate-deployment --config /path/to/config.json \
  --cwd /path/to/checkout --target main --expect-sha FULL_COMMIT_ID --json
```

Supply a target explicitly listed among the configuration's permanent branches
and a full, independently selected expected commit. This local, read-only check
verifies actual HEAD, attached branch (or explicitly asserted detached CI
identity), clean Git status and approved effective fetch and push destinations.
For detached CI, supply both `--ci-branch BRANCH` and `--ci-sha SHA`. These
are caller assertions, not provider authentication. No network access,
remote freshness verification, branch-alignment check, build verification or
deployment is performed. Permanent branch membership is necessary, not proof
of external deployment authorization.

The check refuses shallow/partial/replaced history, external content filters,
submodule index entries, and assume-unchanged/skip-worktree entries. It uses
the bounded Git reader and existing deployment-source guard; snapshots are
compared for consistency, not locked. Ignored files, filesystem races and
content outside Git's status contract are not certified. Use a trusted
checkout and configuration. JSON success identifies target, commit, object
format, local source type and explicit limitations. No credentials or raw
Git output are emitted on refusal.

## Repository diagnostics (unreleased)

```sh
ehven-git-release-guardrails doctor --config /path/to/config.json --cwd /path/to/checkout --json
ehven-git-release-guardrails doctor --config /path/to/config.json --cwd /path/to/checkout --live --json
```

Doctor verifies the declared runtime minimums (stable Node 24.19.0 or later
in the Node 24 line, Git 2.56.1 or later), validates the configuration and
runs the existing read-only retirement preview. Git version output must be
a numeric three-component stable version, optionally followed by a
parenthesized vendor suffix; the version check does not independently
certify an executable or platform. The default uses cached remote refs only.
Explicit `--live` reuses the live advertisement checks and supports the same
paired HTTPS authorization flags as preview. A successful diagnostic reports
runtime versions, completed stages, candidate counts and remote freshness.
It omits the plan, plan ID, paths, endpoint URLs and review evidence.

Doctor stops at the first refusal and retains the ordinary CLI error
envelope and exit codes; it does not report a partial pass as success.
A diagnostic pass means preview checks passed, not that execution is
authorized. Backup/journal creation, backup verification, atomic-push
capability, execution-specific preconditions and actual operation completion
are not certified. Run and review the normal live preview before apply.
The existing preview's trusted checkout, filesystem and concurrency
limitations still apply. No refs are changed.

## Recovery-state inspection (unreleased)

```sh
ehven-git-release-guardrails recovery inspect --config /path/to/config.json \
  --cwd /path/to/checkout --expect-plan ORIGINAL_PLAN_ID \
  --directory /path/to/original-backup --json
```

Use the original reviewed plan ID and journal directory; no discovery of
unapproved operations. The command validates the journal binding, verifies
the backup by temporary isolated restoration and checks the recorded local
before/after states using the existing recovery safeguards. By default no
remote query occurs; local inspection cannot establish remote completion.
Explicit `--live` checks the approved effective endpoint and classifies the
observed states as prepared, remote-complete-local-pending or completed.
A phase of unchanged means the plan required no change in that scope.
Unexpected states, invalid journal or backup and changed snapshots refuse
using the existing error envelope. The optional backup limits and paired
HTTPS authorization flags (live only) have their usual meanings.

This diagnostic does not acquire, remove or resolve the retirement lock;
it reports its observed presence (not whether the lock owner is alive).
It does not push, update source or remote refs, modify the backup, or
execute recovery. Backup verification creates and removes a private
temporary proof repository. The observations are not atomic or locked,
do not prove no other process is active and do not authorize recovery.
Preserve the original backup, journal and executable. Review the result
and obtain explicit authorization before invoking the separate recover
command. No automatic rollback.

## Retirement explanations (unreleased)

```sh
ehven-git-release-guardrails explain --config /path/to/config.json --cwd /path/to/checkout --json
```

Explain uses the same complete accepted snapshot and plan as preview. It
lists remote (cached unless live verified) and local branch decisions in
deterministic order: protected permanent branches, candidates backed by
ancestry or exact reviewed-head evidence, and required local permanent
alignment (advance an existing ref or create a missing one). The report
contains branch names and commit IDs, but not review evidence text, remote
URLs, paths or executable plan IDs. Treat branch information as private
when appropriate. Explicit `--live` uses the same advertisement checks
and paired HTTPS authorization options as preview.

If any part of the preview refuses, explain returns the existing first
error and no partial candidate list. It does not independently classify
every rejected branch, authenticate reviews or infer missing integration
evidence. A candidate is not an execution authorization. No changes to
source or remote refs; use normal live preview for the approved plan ID.

## Configuration initialization (unreleased)

```sh
ehven-git-release-guardrails config init --repository example.test/team/repo \
  --integration-branch main --permanent '["main","live"]' \
  --cwd /path/to/checkout --json
```

Specify the repository identity, integration branch and complete permanent
branch list yourself. The permanent argument is a JSON array, with the
same name and count limits as the configuration schema. The remote name
defaults to origin; use `--remote NAME` to select another. No guessing of
permanent branches, repository identity, reviews or trusted destinations.

The command inspects the explicit local repository root and reports the
current branch (null when detached) and exact effective fetch/push URL
spellings, after existing endpoint syntax validation. It compares these
observations twice; this is not a lock or a remote-identity check.
The proposal's `configuration.expectedRemoteUrls` is intentionally empty,
so the proposal cannot pass configuration validation. The command writes
no file, does not contact the network, and does not assess retirement
readiness or create integration evidence. JSON output is the ordinary
success envelope containing the separate observed data and proposed
configuration. Repository identities, branch names and endpoint paths
may be private; do not put secrets in URLs or public logs.

Independently verify the intended endpoints and branch policy; populate
`expectedRemoteUrls` with the approved exact endpoint spellings, then
save only the configuration object to a new file and run
`config validate`. Follow with doctor and preview as appropriate.
A valid configuration is not execution authorization.

## CI/CD reference integrations (unreleased)

See [CI/CD reference integrations](https://github.com/ehven-consultants-npm-products/ehven-git-release-guardrails/tree/8f605bd20fd328b14b33c0cb0c7edff263f0ce57/examples/ci) in the versioned source checkout (not included in the npm tarball) for a portable
deployment-source gate and an inert GitHub Actions example. These reuse
the new CLI commands, pin the exact approved tool version/artifact, and
perform no deployment or authorization. The workflow example intentionally
requires final release digest and consumer-specific review before use.

## Shell completions and manual (unreleased)

The npm package includes static Bash, Zsh and Fish completions and a Unix
manual page under `completions/` and `man/man1/`. Completion suggests
commands and contextual flags in command-first syntax; it does not inspect
repositories, credentials, remote destinations or approved plans. It is
not an argument validator and does not infer values for security-sensitive
flags. Shell-native path suggestions are available for file/directory flags
where supported. Repeated flags and conditional flag constraints are still
enforced by the CLI.

After obtaining and verifying the package, set PACKAGE_ROOT to its actual
installed directory. To use the Bash completion in the current shell:

```sh
source "$PACKAGE_ROOT/completions/bash/ehven-git-release-guardrails"
```

For Zsh, add the package's completions/zsh directory to fpath before
initializing compinit. For Fish, source completions/fish/ehven-git-release-guardrails.fish
from the verified package, or copy it to the user completion directory.
No shell profiles or completion directories are modified automatically.
Use `man -l "$PACKAGE_ROOT/man/man1/ehven-git-release-guardrails.1"`
where supported, or install the manual in a directory on MANPATH.
Homebrew installation of these assets will be verified separately for v1.1.

Maintainers regenerate completion files with
`node scripts/generate-completions.mjs` in the source checkout.
The test suite checks their exact parity with shared CLI command definitions
and command/option coverage in the manual.

## CLI command and JSON reference

Use command-first syntax. All commands accept only the flags in this table;
`--help` alone or with a recognized command prints help. Use `--version`
alone. Neither help nor version emits a JSON envelope. Values for named
options follow the flag; repeated flags and extra positionals are refused.

| Command | Accepted flags |
| --- | --- |
| `preview` | `--config`, `--cwd`, `--json`, `--live`, `--https-auth-endpoint`, `--https-auth-env` |
| `backup` | `--config`, `--cwd`, `--directory`, `--json`, `--timeout-ms`, `--max-backup-bytes` |
| `verify-backup` | `--directory`, `--json`, `--timeout-ms`, `--max-backup-bytes` |
| `restore-backup` | `--directory`, `--destination`, `--json`, `--timeout-ms`, `--max-backup-bytes` |
| `apply` | `--config`, `--cwd`, `--directory`, `--json`, `--timeout-ms`, `--max-backup-bytes`, `--expect-plan`, `--https-auth-endpoint`, `--https-auth-env` |
| `recover` | `--config`, `--cwd`, `--directory`, `--json`, `--timeout-ms`, `--max-backup-bytes`, `--expect-plan`, `--https-auth-endpoint`, `--https-auth-env` |
| `config validate` | `--config`, `--json` |
| `validate-deployment` | `--config`, `--cwd`, `--target`, `--expect-sha`, `--ci-branch`, `--ci-sha`, `--json` |
| `doctor` | `--config`, `--cwd`, `--json`, `--live`, `--https-auth-endpoint`, `--https-auth-env` |
| `recovery inspect` | `--config`, `--cwd`, `--directory`, `--json`, `--timeout-ms`, `--max-backup-bytes`, `--expect-plan`, `--live`, `--https-auth-endpoint`, `--https-auth-env` |
| `explain` | `--config`, `--cwd`, `--json`, `--live`, `--https-auth-endpoint`, `--https-auth-env` |
| `config init` | `--repository`, `--integration-branch`, `--permanent`, `--remote`, `--cwd`, `--json` |

Required arguments appear in the command examples and synopsis. For
`config init`, explicitly supply repository, integration branch and permanent
JSON array. For `validate-deployment`, supply config, target and expected
full SHA; the two CI flags must be supplied together and are mandatory
for detached HEAD. For `apply`, `recover` and `recovery inspect`, supply
config, directory and original reviewed plan ID. Backup and verification
require directory; backup also requires config, restoration also requires a
new destination. All other preview/diagnostic commands require config.
`--cwd` defaults to the invocation directory. HTTPS authorization flags
must be paired and are allowed only on live requests or apply/recover.
Backup limit flags are separate from config inspection limits. A syntactically
allowed flag combination is not necessarily a valid invocation.

### JSON contract for the six new commands

All use the version 1 CLI success/error envelopes documented below. Field
names are exact; booleans described as false or true are literal values.
No success report grants authorization. Consumers must check exit status
and envelope identity, not merely a truthy result or absence of stderr.

| Command | Success result fields |
| --- | --- |
| `config validate` | `valid:true`, `configSchemaVersion:1`, `repositoryChecked:false`, `networkAccess:false`, `refMutations:false`. |
| `config init` | `proposalOnly:true`, `requiresReview:true`, `validConfiguration:false`, `observed`, `configuration`, `repositoryReadinessChecked:false`, `remoteFreshness:"not-checked"`, `networkAccess:false`, `refMutations:false`, `configurationWritten:false`. |
| `validate-deployment` | `valid:true`, `target`, `sha`, `objectFormat`, `source`, `repositoryChecked:true`, `remoteDestinationChecked:true`, `remoteFreshness:"not-checked"`, `ciIdentity`, `networkAccess:false`, `refMutations:false`. |
| `doctor` | `diagnosticOnly:true`, `runtime`, `checks`, `remoteFreshness`, `counts`, live-only `observation`, `executionAuthorized:false`, `backupVerified:false`, `atomicPushCapability:"not-checked"`, `networkAccess`, `refMutations:false`. |
| `explain` | `explanationOnly:true`, `target`, `objectFormat`, `remoteFreshness`, `branches`, `executionAuthorized:false`, `networkAccess`, `refMutations:false`. |
| `recovery inspect` | `inspectionOnly:true`, `status`, `localPhase`, `remotePhase`, `journalVerified:true`, `backupVerified:true`, `lockPresence`, `recoveryAuthorized:false`, `networkAccess`, `sourceRefMutations:false`, `remoteRefMutations:false`. |

Nested data and enumerations:

- Configuration proposal: `observed` has `currentBranch` (string or null),
  `fetchUrl`, `pushUrl`. `configuration` is the schemaVersion 1 object below,
  with empty expectedRemoteUrls and reviewedHeads. Inspection limits default
  to 10,000 ms and 4,194,304 bytes. Explicitly approve destinations before
  saving; never pass the whole success envelope as configuration.
- Deployment: `target` is the selected branch name; `sha` is the full
  commit ID; `objectFormat` is `sha1` or `sha256`. `source` is
  `attached` or `detached-ci-assertion`; `ciIdentity` is
  `not-supplied` or `caller-asserted`.
- Doctor: `runtime` contains node, git (numeric version strings), platform
  and architecture. `checks` contains runtime, configuration,
  retirementPreview (all "passed") and remoteAdvertisement
  ("passed" live, "not-requested" otherwise). `counts` contains nonnegative
  integer localRetirements, remoteRetirements, localPermanentAlignments.
  The live-only observation contains checkedAt (ISO timestamp),
  fetchBranchCount, pushBranchCount and distinctEndpointsChecked.
- Doctor and explain: `remoteFreshness` is `unverified-local-cache`
  or `matched-live-advertisement`; networkAccess is true only for live
  verification. Explain target is the full integration commit ID.
  Each branch record contains scope (remote/local), branch (name),
  sha (full ID or null for missing local permanent branch), disposition
  (protected/candidate), reason (permanent-branch/integrated-ancestry/
  exact-reviewed-head), alignment (none/create/advance). Remote records
  precede local records, sorted within each scope by string order.
- Recovery inspection: localPhase is before/after/unchanged; remotePhase
  also permits not-checked. Status is local-inspected without live checks;
  with live checks it is prepared, remote-complete-local-pending or
  completed. LockPresence is present/absent, not process liveness.
  NetworkAccess is true only for live verification. An unexpected state
  refuses rather than returning an additional phase. Preserve the original
  executable, journal and backup until resolution.

### Diagnostic refusal guidance

Existing input, Git, configuration, planner, transport, backup and retirement
errors remain applicable to reused checks. A failed command returns its first
refusal, not a partial success or an exhaustive report. Common additional
diagnostic codes and their interpretation:

| Code | Meaning / action |
| --- | --- |
| `ERR_DEPLOYMENT_COMMIT` | Actual HEAD differs from the explicit expected SHA. Stop; independently review the intended revision. |
| `ERR_DEPLOYMENT_INDEX` | Hidden index flags compromise inspection. Review the checkout separately. |
| `ERR_DEPLOYMENT_SUBMODULE` | Submodule index entries require a separate source-integrity check. |
| `ERR_REPOSITORY_PATH`, `ERR_REPOSITORY`, `ERR_REPOSITORY_ROOT` | Source is unavailable or not the required working-tree root. |
| `ERR_SHALLOW_HISTORY`, `ERR_REPLACED_HISTORY`, `ERR_PARTIAL_HISTORY`, `ERR_EXTERNAL_FILTER`, `ERR_INSPECTION_FS` | Unsupported or uncertain inspection precondition. Investigate rather than bypass. |
| `ERR_INSPECTION_CHANGED`, `ERR_RETIREMENT_CHANGED` | Observed state changed or disagreed with the recorded plan. Preserve state and review again. |
| `ERR_NODE_VERSION`, `ERR_GIT_VERSION`, `ERR_PLATFORM` | Doctor cannot establish supported runtime. Verify the executable and environment. |
| `ERR_GIT_OUTPUT_LIMIT`, `ERR_GIT_TIMEOUT`, `ERR_GIT_START` | Bounded Git subprocess failed. Review limits/environment; do not treat partial output as proof. |
| `ERR_RETIREMENT_JOURNAL`, `ERR_RETIREMENT_BACKUP`, `ERR_BACKUP_INTEGRITY` | Journal or backup validation failed. Preserve originals and investigate before recovery. |

Use the stable error code, not the message text, for automation. Do not
automatically retry a consequential command on nonzero exit or interruption.
The existing live preview, backup and execution contracts remain below.

## Maintenance, support and removal

Ehven Consultants (Ehventerprise LLC) maintains this MIT-licensed package on
a best-effort basis. Report ordinary defects through the public issue tracker;
for private support inquiries use [support@ehven.com](mailto:support@ehven.com).
Report suspected security defects through SECURITY.md instead of public issues.
There is no guaranteed response time, service-level agreement, fixed release
cadence or indefinite support commitment. The supported runtime and platform
scope is the one documented for the installed version; review release notes
before updating. Retain exact known-good package artifacts, config and verified
backups while an operation remains unresolved. Never use a new version merely
to bypass a refusal.

Remove a local npm development installation with
`npm uninstall --save-dev @ehven/git-release-guardrails` from its consumer
directory, or a global npm installation with
`npm uninstall -g @ehven/git-release-guardrails`. Review the resulting
consumer manifest/lockfile changes. Removal does not delete repository history,
external policy files, journals or verified backups. Package-local completion
and manual assets are removed with the package; separately copied assets,
shell startup entries and MANPATH edits are user-managed. Remove only those
entries you added for this package, then reload the relevant shell. For other
distribution channels follow their own uninstall instructions.

## Portable API

The intended ESM entrypoint exports `planRetirements`,
`assertDeploymentSource`, `GitReleaseGuardError`, `DEFAULT_TEMPORARY_PREFIXES`,
`normalizeRemoteUrl` and `assertRemoteDestinations`. Adjacent TypeScript declarations describe the API.
Importing this entrypoint requires no Git executable, credentials, network,
filesystem access, Cloudflare account, Wrangler or pnpm. No process environment
is consulted by these guards.

### planRetirements(options)

Returns a Promise for a complete retirement plan, or rejects the entire plan.
The function does not execute Git or change refs. Its snapshots and ancestry
resolver must come from a trusted caller. It does not prove that arbitrary
supplied commit IDs exist or that a review actually occurred.

| Option | Contract |
| --- | --- |
| `repository` | Bounded nonempty consumer-owned repository identity. Use a canonical, credential-free value. Review matching uses exact string equality. |
| `permanent` | One to 100 distinct permanent short branch names. All corresponding remote heads must exist and identify the same target commit. |
| `remote`, `local` | Plain objects mapping short branch names to full commit IDs; null-prototype data objects are supported. At most 10,000 entries in each map. No accessor properties. |
| `isAncestor(head, target)` | Required trusted resolver returning a boolean or Promise of a boolean. `true` means ancestry was established; `false` means it was not. A thrown/rejected error stops the plan. Bound transport time and cancellation in the resolver. |
| `objectFormat` | `sha1` by default; explicitly select `sha256` for that object format. Mixed formats, abbreviated IDs, uppercase IDs and all-zero IDs are rejected. |
| `temporaryPrefixes` | Distinct literal prefixes ending in `/`. Default: `docs/`, `feat/`, `fix/`, `refactor/`, `chore/`. Nested branch names are supported. This is data, not a regex or callback. |
| `reviewedHeads` | Optional array of at most 10,000 structured review records, described below. Defaults to an empty array. Explicit `null` is invalid. |

Unrecognized fields fail rather than silently changing behavior. Names and
identity text are bounded to 1,024 characters. Branches must be supported short
Git branch names without whitespace, controls, option prefixes, traversal-like
components or Git-reserved sequences. This contract is intentionally narrower
than accepting every possible ref name.

Each squash-review record contains exactly:

```js
{
  repository: 'example.test/team/project',
  branch: 'fix/reviewed-change',
  head: reviewedTemporaryCommit,
  target: acceptedIntegrationCommit,
  evidence: 'review-record/42'
}
```

All five fields are required. `evidence` is nonempty text up to 2,048 characters,
not an executable callback or a URL the package fetches. Duplicate records for
the same repository/branch/head/target are rejected as ambiguous. A review for
another repository, branch, head or target cannot authorize retirement. An older
review may remain in the array but grants no authority to a different tuple.

A review is an assertion supplied by a trusted integrator. The package neither
authenticates the reviewer nor independently verifies equivalent changes. A
reviewed head is never permission to overwrite a divergent permanent branch.

The returned data has this shape:

```js
{
  repository, objectFormat, target,
  remote: [{ branch, sha, basis: 'ancestry' }],
  local: [{ branch, sha, basis: 'reviewed-head', evidence }],
  align: ['local-permanent-branch-needing-alignment']
}
```

Each temporary entry has its actual proof basis. Arrays are sorted by JavaScript
string order, independently of input property order and system locale. Missing
local permanent branches appear in `align`; existing local permanent branches
with unique history stop the plan. Unknown nonpermanent branches stop the plan,
even when they point to the target. Plan inputs are copied and validated before
the first ancestry callback; the original inputs are not mutated.

This is a snapshot plan. Use the [live CLI preview](#live-retirement-preview)
to obtain an execution plan ID. Apply re-inspects relevant live state,
destinations, worktrees and review evidence before changing refs. Remote and
local changes commit in separate transactions.

### assertDeploymentSource(options)

Checks an explicit allowed target, full commit ID, clean source and local/CI
branch identity. Returns `{ target, sha }`; it performs no deployment.

- `targets`: one to 100 distinct allowed short branch names.
- `target`: one of those names.
- `sha`: full nonzero lowercase ID in `objectFormat` (`sha1` by default).
- `status`: exactly `''`, representing clean porcelain output. Include
  untracked files when collecting actual Git status in a caller.
- `localBranch`: a short branch name; use `''` for detached CI only.
- `ci`: optional `{ branch, sha }` from a trusted caller. Its commit must match
  `sha`. An attached local branch must agree with the CI branch. A detached
  checkout requires matching CI metadata.

Plain metadata can be fabricated by a caller. Passing this guard does not prove
remote branch state, successful CI, human approval, the identity of build output
or the revision currently live. The guard works with a caller-owned deploy
command, including a site-owned Cloudflare wrapper.

### Errors

All guard failures use `GitReleaseGuardError` with a stable `code`:

| Code | Meaning |
| --- | --- |
| `ERR_INPUT` | Missing, malformed, unsupported, oversized or ambiguous input. |
| `ERR_PERMANENT_ALIGNMENT` | Remote permanent branches are missing or divergent. |
| `ERR_UNKNOWN_BRANCH` | A nonpermanent branch is outside the configured temporary prefixes. |
| `ERR_LOCAL_UNMERGED` | A local permanent branch has unique history. |
| `ERR_UNREVIEWED_WORK` | A temporary head lacks ancestry or an exact applicable review. |
| `ERR_ANCESTRY_CHECK` | Ancestry inspection failed or returned a nonboolean. |
| `ERR_DEPLOYMENT_TARGET` | The selected target is not allowed. |
| `ERR_DIRTY_SOURCE` | Clean source was not established. |
| `ERR_CI_IDENTITY` | Supplied CI identity conflicts with checkout identity. |
| `ERR_DEPLOYMENT_SOURCE` | The branch does not match the target. |

Messages omit input values. An ancestry failure preserves the original exception
as `cause` for trusted debugging; do not blindly log that cause when it may
contain transport or credential details. Review references and repository IDs
in returned plans remain consumer-controlled data.

## Migration from the local candidate

- Add explicit `repository` to planner input.
- Replace the old `knownHeads: { branch: sha }` map with `reviewedHeads` records.
  Re-review old squash exceptions against the exact accepted target; do not
  mechanically stamp historical entries with the current target.
- The old `knownHeads` option is intentionally rejected.
- Use configured literal prefixes when the default temporary naming convention
  does not fit. Unknown work continues to stop the plan.
- Expect proof metadata and stable sorted arrays in returned plans.
- Supply exact empty porcelain status for deployment checks. Attached local/CI
  conflicts are rejected; trusted detached CI remains supported.
- Install the package normally and redirect all imports and retirement commands
  to the installed version. Keep any provider-specific deployment invocation
  in the consumer and import `assertDeploymentSource` there. Remove the old
  candidate after verifying the replacement on an isolated copy.

## Remote endpoint guard

`assertRemoteDestinations({ expectedRemoteUrls, fetchUrls, pushUrls })` checks the
effective fetch and push endpoints independently. Supply one to eight deliberately
approved HTTPS/SSH URLs; the configured effective fetch and push must each contain
exactly one approved endpoint. Multiple actual destinations are refused.

`normalizeRemoteUrl(url)` canonicalizes equivalent syntax: hostname case, default
ports, and `git@host:path` versus `ssh://git@host/path`. It does not equate HTTPS
with SSH, remove `.git`, fold path case or assume different paths serve the same
repository. Declare each reviewed transport endpoint explicitly. Credential-bearing
HTTPS, SSH passwords, query/fragment URLs, ambiguous encoded paths and local/custom
transports are rejected without echoing their contents.

The consumer owns the relationship between its opaque repository identity, review
records and approved endpoint list. URL matching does not authenticate a server,
resolve SSH host aliases or verify who controls a hostname.

## Optional Node inspection entrypoint

```js
import { inspectRetirements } from '@ehven/git-release-guardrails/node';

const inspection = await inspectRetirements({
  cwd: '/absolute/path/to/repository-root',
  repository: 'example.test/team/project',
  expectedRemoteUrls: [
    'https://example.test/team/project.git',
    'git@example.test:team/project.git',
  ],
  remote: 'origin',
  integrationBranch: 'main',
  permanent: ['main', 'preview', 'live'],
  reviewedHeads: [],
});
```

This explicitly selected API requires Git. The root portable entrypoint does
not import it. Use the supported Node, Git and platform versions listed above.

The inspector runs from a real repository root with an attached integration
branch and clean tracked/untracked source. It requires full local history, no
replacement refs/grafts/promisor state, and exactly one working tree. Linked,
detached, locked or prunable extra worktrees are refused for now. Preserve that
work; the inspector never removes worktrees. Executable content-filter configuration
is refused before status inspection, even if the current files do not use it.

Effective URLs are read through Git, including `insteadOf`/`pushInsteadOf`
rewrites. Require one complete branch fetch refspec such as
`+refs/heads/*:refs/remotes/origin/*`; filtered/negative/additional refspecs are
refused. Mirror, implicit push-refspec and follow-tags configuration is also
refused. Remote names use a conservative ASCII form, up to 64 characters.

Local and remote-tracking heads must align as required by the planner. The
inspector repeats source/ref/worktree/transport reads and refuses observed
changes during inspection. This is not an atomic lock or execution permit;
apply revalidates live state under its own controls.

The result includes `source`, `transport`, `worktrees` and `plan`, plus:

```js
{
  inspectionOnly: true,
  remoteFreshness: 'unverified-local-cache',
  networkAccess: false,
  refMutations: false
}
```

No fetch, remote query, push, pruning, deployment or ref update is performed.
Remote-tracking data may be stale. Refreshing it safely is a separate future
step provided by the opt-in live preview below.

Git commands use no shell, noninteractive input, optional locks disabled and
network protocols/lazy object fetching disabled. Filesystem-monitor hooks are
disabled; subprocess credentials and repository/environment overrides are not
forwarded. Git configuration locations are retained so actual endpoint rewrites
are visible. Use a trusted local repository, Git executable and configuration:
this is not a sandbox for arbitrary Git installations or filesystem mounts.

`timeoutMs` bounds the Git inspection phase and each command (default 10,000;
allowed 1..30,000). An optional `AbortSignal` cancels it. `maxOutputBytes` bounds
combined stdout/stderr per command (default 4 MiB; allowed 1 KiB..16 MiB). UTF-8
output is required. Command output and credential-bearing URLs are not copied
into errors. Native filesystem lookups are not cancelled by this Git-process
deadline; use trusted local filesystem locations.

Additional stable error codes include `ERR_REMOTE_URL`, `ERR_REMOTE_DESTINATION`,
`ERR_REPOSITORY_PATH`, `ERR_REPOSITORY_ROOT`, `ERR_SHALLOW_HISTORY`,
`ERR_REPLACED_HISTORY`, `ERR_PARTIAL_HISTORY`, `ERR_EXTERNAL_FILTER`,
`ERR_FETCH_REFSPEC`, `ERR_PUSH_CONFIGURATION`, `ERR_SOURCE_BRANCH`,
`ERR_SOURCE_ALIGNMENT`, `ERR_DETACHED_SOURCE`, `ERR_SYMBOLIC_REF`,
`ERR_WORKTREE`, `ERR_INSPECTION_CHANGED`, `ERR_INSPECTION_FS`, `ERR_GIT_PARSE`,
`ERR_GIT_START`, `ERR_GIT_COMMAND`, `ERR_GIT_ENCODING`, `ERR_GIT_OUTPUT_LIMIT`,
`ERR_GIT_TIMEOUT` and `ERR_ABORTED`. Inspect and preserve source on any refusal;
do not bypass it with forced cleanup.

## Development verification

`npm test` runs portable contract tests plus disposable local Git-history fixtures.
Fixtures cover ancestral and squashed work, changed target, alternate branches
and both SHA-1/SHA-256 histories. Live preview tests use disposable remotes.
Synthetic fixtures are not a second real consumer or a full security assessment.

## Retirement CLI and configuration

The installed executable is `ehven-git-release-guardrails`. It supports the
commands in the reference above, including preview, backup, restoration,
apply and recovery. Preview uses cached refs
by default. Pass `--live` for a read-only comparison with the approved remote.

```sh
ehven-git-release-guardrails --help
ehven-git-release-guardrails --version
ehven-git-release-guardrails preview --config ../retirement.json --cwd /path/to/repository
ehven-git-release-guardrails preview --config ../retirement.json --cwd /path/to/repository --json
```

Supply a deliberate schemaVersion 1 JSON file:

```json
{
  "schemaVersion": 1,
  "repository": "example.test/team/project",
  "expectedRemoteUrls": ["https://example.test/team/project.git"],
  "remote": "origin",
  "integrationBranch": "main",
  "permanent": ["main"],
  "temporaryPrefixes": ["docs/", "feat/", "fix/", "refactor/", "chore/"],
  "reviewedHeads": [],
  "timeoutMs": 10000,
  "maxOutputBytes": 4194304
}
```

The integration branch must be permanent. A single permanent branch is supported;
multiple permanent remote branches must all identify the same accepted commit.
Remote, temporary prefixes, reviews and inspection limits use the defaults and
contracts described above. Unknown fields, duplicate JSON keys (including escaped
aliases), invalid reviews and unsupported schema versions are refused. Store
only credential-free endpoints and deliberately approved review records.

Both paths resolve from the invocation directory. `--cwd` defaults to that
directory; the config file's directory does not change the selected repository.
Keep an external config outside the working tree, or commit/ignore it deliberately
so the source passes clean-state inspection. The CLI never writes a config file.

Configuration is UTF-8 JSON data only, at most 1 MiB and 32 nesting levels. No
modules, shell commands, environment interpolation or automatic config discovery
are supported. The loader requires a regular file and refuses a symlink at the
final path component, directories and FIFOs. It checks observed file metadata
before/after reading. Parent directories/filesystems and concurrent writers must
be trusted; these checks are not a filesystem sandbox or an atomic path lock.
Platforms without the required file-open protections are refused. Native file
operations are not covered by the Git-process deadline.

`readRetirementConfig(file, { signal? })` is also exported from the optional Node
entrypoint. It returns inspection options without `cwd` or `signal`; supply those
explicitly to `inspectRetirements`. It never runs Git. Review commit formats are
checked internally for consistency and then against the actual repository during
inspection. Cancellation is checked before and between file reads.

With `--json`, success is one JSON object on stdout:

```js
{ schemaVersion: 1, ok: true, command: 'preview', result: inspection }
```

Refusals leave stdout empty and write one JSON object on stderr:

```js
{ schemaVersion: 1, ok: false, error: { code, message } }
```

Exit codes: 0 for success/help/version, 1 for a refused or failed command,
2 for unsupported/repeated/missing CLI arguments, 130 for handled SIGINT and
143 for handled SIGTERM. Help/version do not require Git or a config. Unknown
commands and unrecognized flags are refused. Human output
lists temporary branches and proof bases, plus permanent alignment candidates.
Returned repository data may be sensitive; choose where to retain CLI output.

Configuration adds `ERR_CONFIG_FILE`, `ERR_CONFIG_JSON`, `ERR_CONFIG_SCHEMA`,
`ERR_CONFIG_LIMIT`, `ERR_CONFIG_CHANGED`; the CLI adds `ERR_CLI_USAGE` and
`ERR_CLI_FAILURE`. Raw parser/subprocess input is not echoed in refusal messages.
On POSIX, cancellation/deadlines terminate the subprocess group owned by each
command, including helpers sharing its output pipes. This is not a control for
arbitrary daemonized processes. Executable verification covers the Linux and macOS environments listed above.

## Live retirement preview

```sh
ehven-git-release-guardrails preview --config ../retirement.json --cwd /path/to/repository --live --json
```

Use the package's local preview first. Live mode applies the same source,
worktree, review, refspec and endpoint checks. It runs read-only `git ls-remote`
against each distinct effective fetch and push endpoint, then rechecks the local
snapshot. Each endpoint must advertise exactly the branch names and commit IDs
in the local remote-tracking cache. New, missing and moved heads stop the preview.
No tags are compared. A push endpoint must support read access for this check.

A success reports `remoteFreshness: 'matched-live-advertisement'` and an
`observation` with its completion timestamp, the branch count for each endpoint
and the number of distinct endpoints queried. This is a point-in-time comparison
of visible advertisements. Server permissions or hidden-ref policy can limit
visibility. Endpoints are read separately and may change during or after the
check. A matching advertisement does not prove push access or authorize a
mutation. An executor must obtain its own fresh state and atomic checks.

Live mode supports explicit HTTPS and direct OpenSSH with simple ASCII host and
repository path syntax. For SSH, use the same URL form in the allowlist and Git
configuration. SCP-style relative paths and `ssh://` absolute paths are distinct.
SSH requires established host trust and a default identity or local agent. The
query uses batch mode without SSH config aliases, forwarding or host-key updates.
HTTPS uses verified TLS and disables redirects. Both transports run with isolated
Git configuration, so query-time URL rewrites and credential helpers are bypassed.

For an authenticated HTTPS repository, load a complete `Basic ...` or `Bearer
...` authorization value into an environment variable through your secret
manager or CI configuration. Pass its name with `--https-auth-env` and the
matching approved URL with `--https-auth-endpoint`. Never put the header value in
command arguments or the JSON configuration. Only the child querying that exact
HTTPS endpoint receives the header. The Node API accepts `httpsAuthorization:
{ endpoint, value }` on `validateLiveRetirement(options)` from the Node subpath.
Both interfaces use the same source policy and bounded Git deadline.

A stale preview reports added, missing and moved counts. Inspect and refresh
tracking refs using your normal Git workflow before trying again. This command
does not fetch objects, prune tracking refs, push, or delete branches.

## Verified local backups and fresh bare recovery

```sh
ehven-git-release-guardrails backup --config ../retirement.json --cwd /path/to/repository --directory /private/backups/new-snapshot --json
ehven-git-release-guardrails verify-backup --directory /private/backups/new-snapshot --json
ehven-git-release-guardrails restore-backup --directory /private/backups/new-snapshot --destination /private/recovery/new.git --json
```

The optional Node entrypoint exports the matching functions:

```js
const backup = await createRetirementBackup({
  inspection: { ...config, cwd: '/path/to/repository' },
  directory: '/private/backups/new-snapshot',
});
await verifyRetirementBackup({ directory: backup.directory });
const recovery = await restoreRetirementBackup({
  directory: backup.directory,
  destination: '/private/recovery/new.git',
});
```

Import these functions from `@ehven/git-release-guardrails/node`. Creation requires
an eligible retirement inspection, including clean/full history and the current
worktree, endpoint, ancestry/review and alignment gates. It repeats inspection and
all-ref snapshots after proving restoration. These are local-cache checks, with
no live remote proof and no original ref mutation.

Creation requires a new directory outside the source working tree and Git common
directory. Its parent must already exist. Broken refs and incomplete reachable
history prevent backup creation. It writes a self-contained
`repository.bundle`, then records `manifest.json` only after an actual isolated
bare clone, exact refs/object-format/HEAD comparison and `git fsck --full --strict`
succeed. The complete fsynced manifest is published exclusively with a hard link;
no existing manifest is replaced. Supported filesystem hard links are required.
The two final files are private (requested mode 0600, directory 0700), subject to
a possibly stricter caller umask. Temporary proof repositories are removed.

The bundle contains objects reachable from all recorded refs and HEAD, including
annotated tags and reviewed squash heads. The manifest records full ref names,
object IDs, symbolic aliases and their immediate targets, original attached branch, object format, byte count
and SHA256 digest. Both SHA-1 and SHA-256 repositories are covered by executable
fixtures. Ref/object-format/HEAD preservation was verified after removing the
original fixture repository.

This is **Git history recovery**, with a deliberately bounded scope:

- It excludes working files, index state, repository configuration, credentials,
  hooks, reflogs and unreachable objects. Git LFS content and submodule working
  repositories are not fetched or backed up; committed pointer/gitlink objects
  remain Git objects in the bundle. Preserve those external assets separately.
- Recovery creates a new **bare repository** outside existing Git working trees
  and metadata directories. It does not check out a working
  tree, configure the original remote, reconnect worktrees or change an existing
  repository. Inspect recovered history before separately cloning/using it.
- A backup can contain private historical data. Restrict its storage and access.
  Digests detect mismatched bytes; they do not authenticate an unknown author or
  protect against someone replacing both manifest and bundle consistently.

Verification repeats isolated restoration and fsck; a matching digest alone is
insufficient. Incremental bundles with prerequisites, filtered/unknown bundle
capabilities, extra/missing advertised refs, malformed manifests, duplicate JSON
keys, changed inputs and invalid packs are refused. Manifest/header input is
bounded to 4 MiB; at most 10,000 refs and 100 symbolic aliases are supported.

Restoration first stages the exact regular-file bytes it verifies into a private
temporary directory. Git clones only that staged file, with global/system Git
configuration disabled, empty templates and network protocols disabled except
local file access for this specific clone. It removes the clone's temporary
transport configuration, restores recorded aliases/HEAD, and verifies the result.
Configured URL rewrites and templates cannot redirect this recovery clone.
Original backup files and source refs are left unchanged.

`timeoutMs` is 1..30,000 milliseconds (default 30,000) for the complete Git backup,
verify or restore operation. Native filesystem calls are not preempted; cancellation
is checked between reads/writes/commands. `maxBackupBytes` is 1 KiB..1 GiB (default
256 MiB). Creation/copying stream bundle data rather than buffering the whole
pack; Git's internal memory use is not bounded by this byte limit. The CLI exposes
`--timeout-ms` and `--max-backup-bytes` on these three commands. These are separate
from the source inspection's per-command output limits.

A refusal/interruption can leave the new backup directory incomplete, or leave a
new partial recovery repository. Preserve it for inspection. Retry only with a
new destination; existing paths are never overwritten or automatically removed.
A very late interruption may leave a complete backup; run `verify-backup` before
relying on it. Manifest presence is not a substitute for verification. This is
not a power-loss durability certification. Apply adds its own retirement journal.

Paths, parent filesystems/writers, the installed Git executable and source Git
configuration must be trusted. Final input symlinks, directories/FIFOs used as
files, and a symlinked backup input directory are refused. Parent symlinks are
resolved deliberately, not sandboxed. Observed source/input changes are refused;
checks do not lock out arbitrary concurrent writers or detect every transient
change. Apply revalidates live refs against the approved plan.

Backup and recovery require the documented POSIX protections and are tested
on Linux and macOS. Uncertain
worktree metadata, including separate-Git-dir layouts whose worktree listing
conflicts with the supplied source root, remains refused by inspection.

Backup results include `verified: true`, `repository`, `objectFormat`, `refCount`,
`bundleSha256`, `bundleBytes`, absolute `directory`, `networkAccess: false` and
`sourceRefMutations: false`; restore additionally returns absolute `destination`.
CLI JSON uses the same success/error envelope as preview with its actual command
name. Stable additional errors are `ERR_BACKUP_PLATFORM`, `ERR_BACKUP_PATH`,
`ERR_BACKUP_DESTINATION`, `ERR_BACKUP_FILE`, `ERR_BACKUP_LIMIT`,
`ERR_BACKUP_CHANGED`, `ERR_BACKUP_REFS`, `ERR_BACKUP_MANIFEST`,
`ERR_BACKUP_BUNDLE`, `ERR_BACKUP_INTEGRITY`, `ERR_BACKUP_RESTORE` and
`ERR_BACKUP_IO`, alongside existing input/Git/cancellation codes.

## Apply a reviewed plan

1. Run live preview from the target repository. Confirm the retirement list,
   proof basis, destination, and permanent branches. Save the printed plan ID.
2. Run apply with that exact ID and a new private backup directory outside the
   repository. Use the same source, configuration, and authentication options.
3. Keep the backup and journal. On failure, inspect the source and remote before
   continuing the saved operation. Use the same ID and directory with recover.

```sh
ehven-git-release-guardrails preview --live --config /private/retirement-config.json --json
ehven-git-release-guardrails apply --config /private/retirement-config.json --expect-plan REVIEWED_ID --directory /private/backups/new-operation --json
ehven-git-release-guardrails recover --config /private/retirement-config.json --expect-plan REVIEWED_ID --directory /private/backups/new-operation --json
```

`applyRetirement` and `recoverRetirement` accept
`{ inspection, expectedPlanId, directory, signal?, timeoutMs?, maxBackupBytes? }`
from the Node subpath. `inspection` uses the same inputs as live preview, with
any authorization supplied separately from the JSON configuration. The plan
ID commits to the observed source root, Git endpoint settings, permanent
branch set, exact branch heads and reviewed deletion plan. Fetch and push
must resolve to the same effective endpoint for execution.

Apply creates a private verified backup and fsyncs an immutable
`retirement.json` journal before the first mutation. Remote deletions are a
single atomic push with one exact lease per retired ref. The server must
advertise atomic push support. The package caps each operation at 64 remote
deletions and bounds push argument size. The local ref transaction verifies
original IDs, aligns eligible permanent branches, and removes reviewed local
heads and matching tracking refs. It checks the source again while Git holds
the prepared ref locks. No unrelated ref pruning is performed.

Exclusive apply and recovery commands use `ehven-retirement.lock` in the
repository's Git common directory. Do not run other Git writers or worktree
operations against the same checkout during execution. A hard process death
can leave this lock behind. Inspect its recorded process and directory before
removing it, and remove it only after confirming no process owns the operation.
Keep the bundle and journal available for either path.

Recovery re-verifies the saved bundle and reads both actual Git states. If
both sides still match the approved original state, recovery can retry the
exact leased push. If remote completion is already visible, recovery proceeds
only with the original local ref transaction. A completed operation can be
verified again. Any other ref state requires investigation and retains the
backup. Reconcile unexpected state manually and review a new plan. Recovery
does not restore old refs over concurrent work.

The remote and local transactions commit separately. Git leases guard
the remote refs being deleted. A standard push does not lock unchanged
permanent branches, and server-side visibility policies affect advertisements.
Keep permanent-branch writers coordinated during apply. Rechecks detect
observed divergence, including divergence after a write, but cannot undo or
rule out changes between observations. A host crash can leave a ref store
partly updated. Recovery stops on a mixed state and keeps the verified backup.
No automatic rollback is performed.

Success includes the reviewed plan ID, backup path and verified counts of
remote deletions, local deletions and local alignments. An empty plan succeeds
with zero changes and no new backup directory. SSH and HTTPS use the same
restricted transport settings as live preview.
