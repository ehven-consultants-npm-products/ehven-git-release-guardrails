# CI/CD reference integrations

These examples are deliberately **not active workflows**. They use the v1.1 CLI
as a local deterministic gate, not an authorization system or deployment engine.

## Preconditions

- Use a trusted runner, reviewed checkout, trusted tool installation and reviewed
  configuration stored outside untrusted input. Independently select the intended
  exact commit and permitted target. Never derive approval from the checkout alone.
- Use a supported Linux/macOS environment, Node >=24.19.0 <25 and Git >=2.56.1.
  Verify the actual runtime; a version label alone is not supply-chain evidence.
- Pin the exact approved release tarball and SHA-256. Verify the digest before
  installation. Do not use latest, npx downloads, install scripts or registry
  credentials in the gate. The example intentionally fails until the approved
  v1.1.0 digest is supplied. Do not use the registry URL until the exact
  stable artifact is published and independently verified.
- The source gate does not authenticate CI identity, verify remote freshness,
  certify ignored/build files, protect against subsequent source changes or
  authorize deployment. Revalidate immediately before the authorized deployment.

## Portable gate

Copy deployment-gate.sh from this directory to the consumer repository under
review. Invoke with absolute paths and an independently verified local Node
and package entry point. It checks the expected package version, runs config
validate, then validate-deployment. Only the final success JSON is written to
stdout; a failure stops the wrapper. Some wrapper-level failures are plain
stderr rather than CLI JSON. Check exit status, not merely stdout.

```bash
bash /reviewed/deployment-gate.sh /absolute/node /absolute/git-release-guardrails.mjs \
  1.1.0 /reviewed/policy.json /trusted/checkout main FULL_REVIEWED_COMMIT
```

For an explicitly detached CI checkout, append the asserted branch and full
commit identity. The caller is responsible for obtaining those claims from
the trusted CI context. The script never infers them or trusts arbitrary env
variables. The same invocation can precede a separately authorized Wrangler,
other deployment workflow or OpenClaw deterministic operation. Do not add a
deploy command to the gate; the orchestrator owns approval and execution.

## GitHub Actions reference

Copy github-actions.yml.example into a reviewed consumer repository as an
actual workflow only after replacing the approved artifact pin, adapting the
target/paths and reviewing the runner and pinned action versions. The example
requires manual dispatch from main at the independently reviewed commit,
read-only contents permission, full history, no persisted checkout credentials,
pinned checkout/setup-node actions, and exact tested runtime versions. It
installs a verified tarball outside the checkout with offline npm and scripts
disabled; no write permissions, secrets, automatic deployment, or PR trigger.
Do not run it on untrusted PR code or use pull_request_target to execute such
code. For private consumers, checkout authorization and configuration access
are separate review requirements. Avoid emitting sensitive results in public logs.

The example YAML is not deployed or run against a consumer. Its portable
wrapper is exercised by test/ci-reference.test.mjs using the tested package
source and disposable attached/detached checkouts. Final release artifact
installation and consumer workflow execution require separate acceptance.
