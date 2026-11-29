# Heavy Rig on Steam

The Steam builds package the same offline game as the web build, without the
browser-only studies or development pages. Linux and Windows use the same
Electron release and Gamepad API. The app does not require a browser, Bun,
Node, Steamworks runtime libraries, or a network connection to play.

## Build both Steam depots

Run [Steam Packages](../.github/workflows/steam-packages.yml) on the revision you
want to test. Both jobs launch their own platform's package before archiving
it. The default artifacts contain an inner Windows ZIP and Linux tar.gz.
Extract both into `desktop-dist/` on a POSIX host to prepare a SteamCMD upload.
The Linux tar preserves executable permissions. To build locally, use Bun
1.3.14 and Node 24.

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

## Upload with the partner dashboard

Steamworks requires published depot configuration for the first upload. Check
the OS restrictions and the matching launch executables in the table above.
Include both depots in the appropriate packages, including Developer Comp for
tester installs. Open Heavy Rig from the [Steamworks dashboard](https://partner.steamgames.com/dashboard).

1. Run **Steam Packages** with **Create depot-root ZIPs for Steamworks Web Uploads**
   selected. Download the two `steam-web-…` artifacts bearing the same commit
   SHA and extract the inner `heavy-rig-windows-depot.zip` and
   `heavy-rig-linux-depot.zip`.
2. In **SteamPipe → Web Uploads**,
   choose **Standard** for each depot and upload its inner ZIP. Each contains
   that OS's complete install, with the launch executable at the root.
3. Once both files finish processing, include both depot manifests in one
   build. Put the source SHA in the description and leave **Set build live for
   branch** on **None** before selecting **Commit**. Verify the resulting Build
   ID and both depot manifests in **SteamPipe → Builds**. If one depot fails,
   retry that depot and confirm both manifests are ready before committing.

To inspect an unassigned build, sign in to a Steam client that owns the app
through Developer Comp. Run `download_depot <app-id> <depot-id> <manifest-id>`
in its console for each manifest listed on the build. Steam prints the local
download directory. Compare its files with the source package and check that
the Linux executable and its Chromium helpers can run straight from that
directory. A regular Library install additionally requires a branch assignment.
For a new app Steamworks requires an initial build on `default` before it
allows creating a password-protected test branch.

To generate the same web ZIPs from unpacked packages, run
`python3 scripts/steam-web-zip.py windows` and
`python3 scripts/steam-web-zip.py linux`. The files are written to
`desktop-dist/web/`. Create the Linux ZIP on a POSIX host to retain its
executable bits. Valve's web uploader accepts up to 2048 MB compressed per
depot. Use SteamCMD for larger builds.

## Upload with SteamCMD

The `steam` GitHub environment holds the app and depot identifiers. From a
checkout with collaborator access, pass the values to the preparation command.

```sh
export STEAM_APP_ID="$(gh variable get STEAM_APP_ID --env steam)"
export STEAM_WINDOWS_DEPOT_ID="$(gh variable get STEAM_WINDOWS_DEPOT_ID --env steam)"
export STEAM_LINUX_DEPOT_ID="$(gh variable get STEAM_LINUX_DEPOT_ID --env steam)"
bun run steam:prepare
```

This writes `desktop-dist/steampipe/app_<APP_ID>_preview.vdf`. Keep that file
with the two sibling build directories. From an authorized SteamCMD builder
session, run `run_app_build <absolute-path-to-preview.vdf>` and inspect its
manifest for both executables at the depot roots and for the bundled
`resources/app.asar`. SteamCMD requires the real app and an authorized account
for this check. No Steam credentials are needed in GitHub Actions.

After the preview mappings pass, run `bun run steam:prepare --upload` to
produce `app_<APP_ID>_upload.vdf`. Running that VDF in SteamCMD uploads an
unassigned build. Existing builders can also pass three explicit numeric IDs
(app, Windows depot and Linux depot) before the optional `--upload` flag.
In Steamworks, assign the returned build ID to a password-protected test branch
and install through Steam before promoting any build. See Valve's
[SteamPipe guide](https://partner.steamgames.com/doc/sdk/uploading).

## Before release

- Steamworks uses Steam Linux Runtime 3.0 (sniper) for the native Linux build.
  On the initial private upload, the Steam client downloaded the Linux depot
  with executable permissions on the game, crash handler and sandbox. That
  copy launched in sniper with sandboxing enabled, loaded its bundled font
  and model, and quit from the title menu. Runtime
  4.0 lacked `libatk-bridge-2.0.so.0` with this Electron package.
- Test the Steam-installed Windows and native SteamOS builds. Confirm Linux
  launches with unmodified depot permissions and the sandbox enabled. Check a
  fresh start and first run in Offline Mode, menu and sortie audio, controller
  detection, autosave across exit and restart, backup/restore, and returning
  from a sortie.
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
