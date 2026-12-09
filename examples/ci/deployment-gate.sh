#!/usr/bin/env bash
# Reference gate only. Run from a trusted, reviewed workflow and tool installation.
# No network, deployment, automatic authorization, or ref mutation by this wrapper.
set -euo pipefail
if [[ $# != 7 && $# != 9 ]]; then
  printf '%s\n' 'Usage: deployment-gate.sh NODE CLI_ENTRY VERSION CONFIG ROOT TARGET EXPECTED_SHA [CI_BRANCH CI_SHA]' >&2
  exit 2
fi
node=$1 entry=$2 version=$3 config=$4 root=$5 target=$6 expected=$7
for path in "$node" "$entry" "$config" "$root"; do
  if [[ "$path" != /* ]]; then
    printf '%s\n' 'Require absolute tool, configuration and checkout paths.' >&2
    exit 2
  fi
done
if [[ ! -x "$node" || ! -f "$entry" ]]; then
  printf '%s\n' 'Require an independently verified local tool installation.' >&2
  exit 1
fi
# Version is an identity sanity check only, not integrity or provenance evidence.
if [[ "$("$node" "$entry" --version)" != "@ehven/git-release-guardrails@$version" ]]; then
  printf '%s\n' 'Installed guardrails version differs from the approved version.' >&2
  exit 1
fi
"$node" "$entry" config validate --config "$config" --json >/dev/null
args=(validate-deployment --config "$config" --cwd "$root" --target "$target" --expect-sha "$expected" --json)
if [[ $# == 9 ]]; then
  args+=(--ci-branch "$8" --ci-sha "$9")
fi
exec "$node" "$entry" "${args[@]}"
