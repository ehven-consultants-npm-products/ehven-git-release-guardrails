// Shared internal command/flag inventory. Contextual and required-argument checks remain in the CLI parser.
export const commandFlags = Object.freeze(Object.fromEntries(Object.entries({
  "preview": [
    "config",
    "cwd",
    "json",
    "live",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "backup": [
    "config",
    "cwd",
    "directory",
    "json",
    "timeout-ms",
    "max-backup-bytes"
  ],
  "verify-backup": [
    "directory",
    "json",
    "timeout-ms",
    "max-backup-bytes"
  ],
  "restore-backup": [
    "directory",
    "destination",
    "json",
    "timeout-ms",
    "max-backup-bytes"
  ],
  "apply": [
    "config",
    "cwd",
    "directory",
    "json",
    "timeout-ms",
    "max-backup-bytes",
    "expect-plan",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "recover": [
    "config",
    "cwd",
    "directory",
    "json",
    "timeout-ms",
    "max-backup-bytes",
    "expect-plan",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "config validate": [
    "config",
    "json"
  ],
  "validate-deployment": [
    "config",
    "cwd",
    "target",
    "expect-sha",
    "ci-branch",
    "ci-sha",
    "json"
  ],
  "doctor": [
    "config",
    "cwd",
    "json",
    "live",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "recovery inspect": [
    "config",
    "cwd",
    "directory",
    "json",
    "timeout-ms",
    "max-backup-bytes",
    "expect-plan",
    "live",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "explain": [
    "config",
    "cwd",
    "json",
    "live",
    "https-auth-endpoint",
    "https-auth-env"
  ],
  "config init": [
    "repository",
    "integration-branch",
    "permanent",
    "remote",
    "cwd",
    "json"
  ]
}).map(([name,flags]) => [name,Object.freeze(flags)])));
export const commands = Object.freeze(Object.keys(commandFlags));
export const booleanFlags = Object.freeze(['json','live','help','version']);
