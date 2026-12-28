# Heavy Rig on Steam

The Steam builds package the same offline game as the web build, without the
browser-only studies or development pages. Linux and Windows use the same
Electron release. Direct launches use the Gamepad API without a separate
browser, Bun, Node, Steam client, or network connection. Steam depots also
carry an optional native Steam Input adapter.

## Store artwork

The [Company Standard PNGs](store/) are the nine English Store and Library
uploads. Use the filenames to match each Steamworks slot. The Library Hero
and transparent Library Logo are separate images that Steam displays together.

To fetch the artwork locally, run `git lfs pull --include='steam/store/*.png' --exclude=''`.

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
on Linux). Browser and standalone desktop builds still use their own local
storage. When launched through Steam, Campaign and Career use the account-scoped
files below. Actual transfer requires the Steamworks configuration and client
acceptance described here.

## Steam Cloud company saves

The full-game Steam App ID (`5769650`) reads and writes `steam-saves/<64-bit Steam ID>/campaign.json`
and `career.json` beneath the application profile. Both use the versioned company save format. Writes happen at the existing save points,
even offline if Steam can identify the account. The first Steam account on an
existing installation copies only compatible version 9 companies into missing
slots. The original desktop data is left intact. A downloaded Steam file takes
precedence and a later account never inherits the same local data.

Unsupported, malformed and oversized Steam files stay untouched until the
player confirms New Career or New Campaign for that slot. If the file changes
before replacement, the player must review the slot again. These files cannot
be continued or restored over. No version conversion is provided. If Steam identity is unavailable,
the Steam build does not fall back to another account's or the standalone save.

Configure [Steam Auto-Cloud](https://partner.steamgames.com/doc/features/cloud)
for the full-game App ID using two nonrecursive, cross-platform rules. Both
use `WinAppDataRoaming` with subdirectory `heavy-rig/steam-saves/{64BitSteamID}`.
Match `campaign.json` and `career.json` exactly, one pattern per rule. Map the
Windows root to `LinuxXdgConfigHome` with no path change, and check Steamworks'
path preview for both platforms. Allow two files and 8,388,608 bytes per user
(4 MiB per slot). Do not sync temporary files, the installation's
`steam-company-migration.json`, preferences, records, or Chromium storage.

Keep Dynamic Cloud Sync disabled. Close the game before switching devices.
Demo save sharing is not part of this setup. Before public enablement, verify
both slots in both directions using the same Steam account on Windows and
Steam Deck running the Linux build. Test offline play, Steam's conflict flow,
a second Steam account on the same machine, and upgrade from an older build.
A manually transferred file or packaged desktop smoke check does not prove
live Steam transfer.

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

## Heavy Rig Demo

The Steam demo is a separate app associated with Heavy Rig. Its Windows and
Linux depots use the same executable names listed above. Configure the two OS
launch options and developer/test package access on the demo app. Demo packages
are built in demo mode and use a separate desktop profile, including when run
without Steam. Company saves and Steam Cloud sharing are not used by this demo.

In the protected GitHub Actions `steam` environment, set
`STEAM_DEMO_APP_ID`, `STEAM_DEMO_WINDOWS_DEPOT_ID`, and
`STEAM_DEMO_LINUX_DEPOT_ID` to the demo's Steamworks IDs. Leave the three
paid-app variables set to the paid targets. The demo upload rejects any
overlap. It uses the same builder credentials, so the builder must have
permission for the demo app as well.

Dispatch [Steam Demo Upload](../.github/workflows/steam-demo.yml) from
`master` with a full source commit SHA already on `master`. It packages and smoke-tests the
Windows and Linux demos for that SHA before uploading:

- `upload-only` records a Build ID without assigning it to any branch.
  Use this for the first upload or when reviewing the build before assignment.
- `demo-private` uploads and assigns the build to the existing private beta
  of that name on the demo app.

Use [Steam Packages](../.github/workflows/steam-packages.yml) with edition
`demo` to package and smoke-test without uploading. After assigning a build,
confirm its Build ID on the demo's Steamworks Builds page and install the
same build through Steam. The workflow cannot set `default`, submit for
review, or release the demo. It does not update the paid app or the web build.

## Company name entry

In the full Campaign, reach Iona’s company registration after the opening sortie.
Use the D-pad to focus Company name and confirm to open Steam’s floating keyboard.
Check that the field stays visible, text goes into it, and closing the keyboard
lets you continue. Repeat with an empty name and with the overlay disabled.
The keyboard uses the Steam session independently of the controller layout.

## Steam Deck controller layouts

Use Steam Input’s **Gamepad** template as the default. It keeps Heavy Rig’s
twin-stick controls and uses gamepad outputs for all actions. That layout and
Steam Input-off play use the existing Gamepad API and saved Heavy Rig mappings.

### Test the native layout from Steam

Use the exact build on `internal-test`. `steam:prepare --internal-test` stamps
the app identity into unpacked depots before upload. Native input only starts
when that identity matches the Steam launch environment. Browser and direct
desktop play do not load the Steam SDK. The depot carries only the platform's
Steamworks SDK 1.64 redistributable and the controller bridge. No SDK download
or manual install is required on the player machine.

1. Enable Steam Input for Heavy Rig in its Steam controller properties if it
   is disabled. Add `--steam-input-native` to **Launch Options** and start the
   installed game. The flag tells the local Steam client to use the bundled
   manifest without publishing a Steamworks configuration. If needed, turn on
   **Steam Input Layout Dev Mode** in Steam's developer settings to see layout
   errors. See [Valve's manifest guide](https://partner.steamgames.com/doc/features/steam_controller/action_manifest_file#debugging).
2. In **Controller Layout**, select **Heavy Rig - Native Steam Input** if Steam
   retained a personal or Gamepad layout. Look for **Menus** and **Gameplay**
   with named actions. Once using the native layout, the in-game Controller
   mappings screen should point to Steam. If it still offers the game's normal
   remapping buttons, the controller is using the conventional route.
3. Navigate from the title into Frame Training. Drive and aim at the same
   time, try each weapon independently, then pause and resume with a trigger
   held. It must not fire until released and pressed again. Rebind a weapon
   or menu action in Steam and check that its in-game prompt changes. Repeat
   after opening the overlay and after swapping between the Deck and an
   external pad. Disconnecting the active pad should pause the game.
4. Remove the launch option and restart the Steam client to clear the local
   manifest override. Repeat with the Gamepad layout, with Steam Input disabled
   where the controller is available directly, and in a direct launch. Native
   bindings live in Steam and do not change Heavy Rig's saved gamepad mappings.

The test layouts use digital fire actions so Steam can move them to buttons or
triggers. Native gamepad vibration is not connected yet. Use a native layout
or a legacy Gamepad layout per controller. A controller Steam reports as
emulating an Xbox pad is handled by the conventional path.

After verifying the native layout, Steamworks can select **Custom Configuration
(Bundled with Game)** and `resources/steam-input/game_actions.vdf` for both
depots. Do not change the app-wide template or controller opt-ins just to try
this test.

To try an optional **Heavy Rig – Precision Aim** layout in Steam's Controller
Layout editor, start with Gamepad and make these changes:

| Physical input | Steam Input output |
| --- | --- |
| Right trackpad motion | As Mouse. Leave the trackpad click unbound to avoid accidental shots. |
| Gyro (optional) | Gyro to Mouse, active while touching the right trackpad. Try it separately before combining it with trackpad motion. |
| L4 / upper left grip | Gamepad A, the default Stop in combat and Confirm in menus. |
| R4 / upper right grip | Gamepad Y, unassigned by default in combat and Help where offered in menus. |

Leave the right stick and all standard buttons bound. If you remapped A or Y
in Heavy Rig, those grips will mirror the new in-game combat actions. Try the
alternate layout with the Steam-installed build before exporting or publishing
it. Keep Gamepad as the default. See Valve’s [gamepad emulation guide](https://partner.steamgames.com/doc/features/steam_controller/steam_input_gamepad_emulation_bestpractices).

### Input diagnostics

On Steam Deck, set **Launch Options** temporarily to:

```sh
HEAVY_RIG_INPUT_DIAGNOSTICS=1 %command% >> /home/deck/heavy-rig-input.log 2>&1
```

Use `HEAVY_RIG_INPUT_DIAGNOSTICS=1 %command% --steam-input-native` to include
the local native manifest override in the same Deck diagnostic session. The
`steam-route` records distinguish native controllers from the browser path.

The `[controller-input]` lines identify the packaged revision, gamepad IDs and
indices exposed by Chromium, raw buttons and axes, focus, ownership, neutral
gating, sampled actions, and current prompts. Button, ownership and focus changes
are recorded immediately, analog-only updates at most five times a second, and
unchanged state once a second when the game is rendering. At the 4 MiB per-process
sample limit the renderer log records a limit marker and stops. Diagnostics
do not alter controller routing.

In Gaming Mode, start with the built-in controls and play from the title
through the Starmap, a sortie, and Quit without using touch or a keyboard.
Repeat after sleep and the Steam overlay. Dock with an external wireless pad,
press a face button to take control without changing the Steam controller
order, and switch back using a button on the Deck. Repeat with the external
pad in each Steam slot and undock while it stays connected. If a pad first
appears when its button is pressed, that press only claims control. Release
it before pressing again to confirm or resume. If one slot still does not
respond, compare the raw gamepad inputs in the log before and after reordering
to see whether Steam is delivering the external pad's input. Also disconnect
the active pad mid-sortie and verify it pauses without driving or firing on the
replacement pad's claim.
Check the displayed glyphs against the active controller with the default
layout. Capture undocking in a separate fresh launch if needed and repeat
separately with the precision layout. Note the installed Build
ID and remove Launch Options after recording.

If controller IDs are virtual or ambiguous and the glyphs don't match, first
check what device and bindings Steam can resolve while retaining gamepad
emulation. Do not use the Deck fullscreen flag to label external controllers.

## Before release

- Test the Steam-installed Windows and native SteamOS builds. Confirm Linux
  launches with unmodified depot permissions and the sandbox enabled. Check a
  fresh start and first run in Offline Mode, menu and sortie audio, controller
  detection, autosave across exit and restart, and returning
  from a sortie. A host Linux launch does not establish Steam Runtime support.
- In Deck Gaming Mode at 1280 × 800, use the built-in controls from first launch
  through the ship, a live sortie, and Quit. Check grip/remapping expectations,
  prompt glyphs, menu and HUD text, and the Steam overlay. Repeat after sleep,
  dock/undock, and automatic handoff in both directions without reordering
  controllers in Steam. Check the default preset
  delivers Valve's 30 fps minimum at 800p in a busy sortie. If Steam Input's
  gamepad template does not give usable input and matching prompts, address
  that before claiming Verified. See the [Deck compatibility criteria](https://partner.steamgames.com/doc/steamhardware/compat).
- Set the release version and settle the existing alpha notice and save
  compatibility messaging. Finish the store page, platform requirements and
  controller disclosures from tested builds, then submit the store and build
  checklists for Valve review. macOS and achievements are outside this packaging
  baseline. Verify live Steam Cloud transfer before claiming it on the store.
