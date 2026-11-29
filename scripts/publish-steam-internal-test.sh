#!/usr/bin/env bash
set -euo pipefail

steamcmd_dir=${1:?Provide the SteamCMD installation directory.}
: "${STEAM_USERNAME:?Set STEAM_USERNAME in the GitHub steam environment.}"
: "${STEAM_CONFIG_VDF:?Set STEAM_CONFIG_VDF in the GitHub steam environment.}"
[[ ${STEAM_APP_ID:-} =~ ^[1-9][0-9]{0,9}$ && ${GITHUB_SHA:-} =~ ^[0-9a-f]{40}$ ]]

manifest="$PWD/desktop-dist/steampipe/app_${STEAM_APP_ID}_internal_test.vdf"
grep -Fxq $'\t"SetLive" "internal-test"' "$manifest"
umask 077
# Valve's Linux bootstrap reads this from its runtime state, not its install directory.
config_dir="$HOME/Steam/config"
mkdir -p "$config_dir"
config="$config_dir/config.vdf"
if [[ -e $config || -L $config ]]; then
	echo 'Refusing to replace an existing SteamCMD config. Run this on the publishing runner.' >&2
	exit 1
fi
log="$steamcmd_dir/upload.log"
trap 'rm -f "$config" "$log"' EXIT
printf '%s' "$STEAM_CONFIG_VDF" | base64 --decode > "$config"
unset STEAM_CONFIG_VDF
test -s "$config"

"$steamcmd_dir/steamcmd.sh" +login "$STEAM_USERNAME" +run_app_build "$manifest" +quit </dev/null 2>&1 | tee "$log"
if grep -q 'ERROR!' "$log"; then
	echo 'SteamCMD reported an error. Check the log and the Steamworks branch before retrying.' >&2
	exit 1
fi
build_id=$(sed -nE "s/.*Successfully finished.*AppID ${STEAM_APP_ID}[^0-9].*BuildID ([1-9][0-9]*).*/\1/p" "$log" | tail -n 1)
if [[ -z $build_id ]]; then
	echo 'SteamCMD did not confirm a successful upload with a Build ID.' >&2
	exit 1
fi
printf 'Steam `internal-test` · commit `%s` · Build ID `%s`\n' "$GITHUB_SHA" "$build_id" >> "$GITHUB_STEP_SUMMARY"
