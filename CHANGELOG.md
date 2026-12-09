# Changelog

## 1.1.0

- Add read-only `config validate --config FILE [--json]` using the existing bounded configuration parser. No Git, network, repository checks or changes; no configuration values echoed.

- Add read-only `validate-deployment` against an explicitly expected checkout commit and configured permanent target, with paired caller-asserted CI identity, effective destination validation and fail-closed inspection boundaries.

- Add read-only `doctor` runtime/configuration/preview diagnostics, optional live advertisement checks, counts and explicit unchecked execution gates.

- Add read-only `recovery inspect` with journal/backup verification, recorded local phase, optional live remote classification and observed lock presence; no recovery execution.

- Add read-only `explain` reporting protected branches, candidate basis and local alignment from the accepted preview; preserve complete-plan refusal and omit executable plan IDs.

- Add read-only `config init` producing an intentionally unapproved configuration proposal from explicit branch policy and observed local effective destinations. No file writes or inferred trust.

- Add tested portable CI source-gate wrapper and inert GitHub Actions reference for pinned artifact installation and read-only deployment validation.

- Add generated Bash, Zsh and Fish command-first completions, Unix manual page and shared CLI command flag inventory. Include completion and manual assets in npm package.

## 1.0.0

- Portable guards for retirement planning, remote identity and deployment source checks.
- Read-only local and live preview, verified Git backups, and restoration into a new bare repository.
- Explicit retirement bound to a reviewed live plan ID, with exact ref leases, local compare-and-swap and journal recovery.
- Node and CLI entrypoints with TypeScript declarations and zero npm runtime dependencies.

The package follows [Semantic Versioning](https://semver.org/). A prepared
version section is not evidence of publication; consult the registry and
corresponding release record for actual availability. Re-run preview after
upgrading, and preserve the original package version and verified backup until
any open recovery operation has been resolved.
