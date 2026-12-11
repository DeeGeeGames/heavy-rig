#!/usr/bin/env bash
set -euo pipefail

steamcmd_dir=${1:?Provide the SteamCMD installation directory.}
target=${2:?Specify internal-test, upload-only, or demo-private.}
: "${STEAM_USERNAME:?Set STEAM_USERNAME in the GitHub steam environment.}"
: "${STEAM_CONFIG_VDF:?Set STEAM_CONFIG_VDF in the GitHub steam environment.}"
case "$target" in
	internal-test)
		app_id=${STEAM_APP_ID:?Set the paid Steam app ID.}
		revision=${GITHUB_SHA:?Missing paid build revision.}
		suffix=internal_test
		;;
	upload-only|demo-private)
		app_id=${STEAM_DEMO_APP_ID:?Set the demo Steam app ID.}
		revision=${STEAM_SOURCE_REVISION:?Missing demo build revision.}
		if [[ "$target" == demo-private ]]; then suffix=demo_private; else suffix=demo_upload; fi
		;;
	*)
		echo 'Unsupported Steam upload target.' >&2
		exit 1
		;;
esac
[[ "$app_id" =~ ^[1-9][0-9]{0,9}$ && "$revision" =~ ^[0-9a-f]{40}$ ]]

manifest="$PWD/desktop-dist/steampipe/app_${app_id}_${suffix}.vdf"
grep -Fxq $'\t"AppID" "'"$app_id"'"' "$manifest"
mapfile -t live_settings < <(grep -iE '^[[:space:]]*"SetLive"' "$manifest")
if [[ "$target" == upload-only ]]; then
	[[ ${#live_settings[@]} -eq 0 ]] || { echo 'Upload-only manifest must not set a live branch.' >&2; exit 1; }
elif [[ ${#live_settings[@]} -ne 1 || "${live_settings[0]}" != $'\t"SetLive" "'"$target"'"' ]]; then
	echo 'SteamPipe manifest does not match the authorized test branch.' >&2
	exit 1
fi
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
build_id=$(sed -nE "s/.*Successfully finished.*AppID ${app_id}[^0-9].*BuildID ([1-9][0-9]*).*/\1/p" "$log" | tail -n 1)
if [[ -z $build_id ]]; then
	echo 'SteamCMD did not confirm a successful upload with a Build ID.' >&2
	exit 1
fi
printf 'Steam `%s` · commit `%s` · Build ID `%s`\n' "$target" "$revision" "$build_id" >> "$GITHUB_STEP_SUMMARY"
