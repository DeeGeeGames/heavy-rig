# Heavy Rig on Steam

The Steam builds package the same offline game as the web build, without the
browser-only studies or development pages. Linux and Windows use the same
Electron release and Gamepad API. The app does not require a browser, Bun,
Node, Steamworks runtime libraries, or a network connection to play.

## Build both Steam depots

Run [Steam Packages](../.github/workflows/steam-packages.yml) for the revision
you want to test. Download the Windows and Linux artifacts from the same run
and extract their inner ZIP and tar.gz into `desktop-dist/`. The Linux tar
preserves executable permissions. Build locally with Bun 1.3.14 and Node 24:

```sh
git lfs pull --include='public/**' --exclude=''
bun install --frozen-lockfile
bun run desktop:package:windows
bun run desktop:package:linux
```

| Target | Content directory inside `desktop-dist/` | Steam launch executable |
| --- | --- | --- |
| Windows x64 | `heavy-rig-win32-x64/` | `heavy-rig.exe` |
| Linux x64 / SteamOS | `heavy-rig-linux-x64/` | `heavy-rig` |

Launch from the unpacked directory to test outside Steam. F11 toggles
fullscreen. `--fullscreen` forces fullscreen at startup. The app also starts
fullscreen when Steam sets `SteamDeck=1`. Quit is available in the title menu
and uses the existing keyboard and controller navigation.
Run `bun run desktop:smoke` on a desktop with a display to check startup,
local assets and Quit against its unpacked package using a temporary profile.

Desktop saves and settings persist in the Heavy Rig application profile
(`%APPDATA%\heavy-rig` on Windows, `${XDG_CONFIG_HOME:-$HOME/.config}/heavy-rig`
on Linux). Browser and desktop storage remain separate. Use Companies →
Back up / Restore to move a company between them. Steam Cloud is not enabled.
Do not point Auto-Cloud at Chromium's Local Storage database. If cross-device
sync is added, use a versioned portable company file and keep device settings
local.

## First SteamPipe build

Create or locate Heavy Rig's Steamworks App ID and the actual IDs of its
Windows and Linux depots. In Steamworks, assign each depot to its OS and the
packages entitled to use it, including Developer Comp. Configure the launch
options above, one per OS, then save and publish the app configuration with
the appropriate Steamworks permissions. For Linux, start by testing Valve's
recommended [Steam Linux Runtime 4.0](https://github.com/ValveSoftware/steam-runtime)
before making it the shipping runtime.

```sh
bun run steam:prepare <APP_ID> <WINDOWS_DEPOT_ID> <LINUX_DEPOT_ID>
```

This writes `desktop-dist/steampipe/app_<APP_ID>_preview.vdf`. Keep that file
with the two sibling build directories. From an authorized SteamCMD builder
session, run `run_app_build <absolute-path-to-preview.vdf>` and inspect its
manifest for both executables at the depot roots and for the bundled
`resources/app.asar`. SteamCMD requires the real app and an authorized account
for this check. No Steam credentials are needed in GitHub Actions.

After the preview mappings pass, add `--upload` to produce the separate upload
VDF. Running that VDF in SteamCMD uploads a build. It does not set it live.
In Steamworks, assign the returned build ID to a password-protected test branch
and install through Steam before promoting any build. See Valve's
[SteamPipe guide](https://partner.steamgames.com/doc/sdk/uploading).

## Automatic updates to `internal-test`

On a push to `master`, CI runs first, then builds and smoke-tests both desktop
packages from that commit. The publishing job uploads both depots in one
SteamPipe build with `SetLive` fixed to `internal-test`. Pull requests and
manual Steam Packages runs still package only. The public Steam branch and
the web deployment are separate.

In the GitHub Actions `steam` environment, keep deployment restricted to
protected branches and set these variables and secrets:

- Variables `STEAM_APP_ID`, `STEAM_WINDOWS_DEPOT_ID`, and `STEAM_LINUX_DEPOT_ID`
  are Heavy Rig's Steamworks IDs.
- Secret `STEAM_USERNAME` is a Steam build account with **Edit App Metadata**
  and **Publish App Changes To Steam** permissions for Heavy Rig.
- Secret `STEAM_CONFIG_VDF` is the single-line base64 of that builder's
  SteamCMD `config/config.vdf`, saved after authorizing Steam Guard. Confirm
  `steamcmd +login <builder-username> +quit` works without prompting before
  saving the config. Use the SteamCMD config, not the Steam desktop client config.

Enable publishing by setting the **repository** Actions variable
`STEAM_INTERNAL_TEST_ENABLED` to `true`. Unset it to pause future publishes.
After a run, check the CI summary for the SHA and Steam Build ID and confirm
the Build ID is assigned to `internal-test` in Steamworks. Install through
Steam before treating the build as tested.

## Before release

- Test the Steam-installed Windows and native SteamOS builds. Confirm Linux
  launches with unmodified depot permissions and the sandbox enabled. Check a
  fresh start and first run in Offline Mode, menu and sortie audio, controller
  detection, autosave across exit and restart, backup/restore, and returning
  from a sortie. A host Linux launch does not establish Steam Runtime support.
- In Deck Gaming Mode at 1280 × 800, use the built-in controls from first launch
  through the ship, a live sortie, and Quit. Check grip/remapping expectations,
  prompt glyphs, menu and HUD text, and the Steam overlay. Repeat after sleep,
  dock/undock, and a handoff to an external controller. Check the default preset
  delivers Valve's 30 fps minimum at 800p in a busy sortie. If Steam Input's
  gamepad template does not give usable input and matching prompts, address
  that before claiming Verified. See the [Deck compatibility criteria](https://partner.steamgames.com/doc/steamhardware/compat).
- Set the release version and settle the existing alpha notice and save
  compatibility messaging. Finish the store page, platform requirements and
  controller disclosures from tested builds, then submit the store and build
  checklists for Valve review. macOS, Steam Cloud, achievements, and native
  Steam Input actions are outside this packaging baseline.
