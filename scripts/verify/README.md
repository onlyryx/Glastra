# Maintainer visual checks

These Playwright scripts drive the built Electron app (`npm run build` first) and
assert layout metrics in addition to saving screenshots to `artifacts/`.

They are **not** part of the portable CI suite — `tests/e2e` is. They expect a
prepared local profile under `artifacts/integration` and a Windows desktop:

- instances such as `NeoForge 测试`, `Forge 测试`, `Fabulously Optimized`,
  `FPS Modpack Renamed`, `FPS Modpack`, `Fabulously Optimized (2)`
- a server entry named `Local Test`
- for the skin scripts, a local Microsoft account in Glastra's real profile
  (`%APPDATA%\Glastra\accounts.json`); only public fields are copied to a
  throwaway profile and tokens are never read or copied
- internet access for the skin texture and Modrinth / CurseForge checks

Run from the repository root:

```powershell
npm run build
node scripts/verify/verify-ui-refresh.mjs
node scripts/verify/verify-covers-background.mjs
node scripts/verify/verify-skin-avatar.mjs
node scripts/verify/verify-skin-refresh.mjs
node scripts/verify/verify-launch-target.mjs
node scripts/verify/verify-mod-install.mjs
node scripts/verify/verify-quick-instance.mjs
node scripts/verify/verify-local-import.mjs
node scripts/verify/verify-migration.mjs
node scripts/verify/verify-instance-settings.mjs
```

`verify-skin-refresh.mjs` exercises the refresh button's error path with a
fresh throwaway profile (no stored tokens). The success path is covered by
`tests/unit/microsoft-auth.test.ts`.

`verify-launch-target.mjs` uses the integration profile as-is: it selects a
version on Versions, checks Home's launch target and menu (including internal
scrolling), verifies Discover's fallback instance and restores the original
active instance at the end.

`verify-mod-install.mjs` temporarily adds a Fabric test instance to the
integration profile, installs a Modrinth mod version, switches to another
version and installs a mod with an already-present dependency; it asserts the
single-toast behaviour and on-disk replacement, then restores `instances.json`
and removes the test instance. It needs internet access to Modrinth.

`verify-quick-instance.mjs` selects `26.3` on Versions and launches it for real
with the integration profile. It asserts that a reusable quick instance is
created, inspects the running Java process `--gameDir`, and checks that
`logs/latest.log` + `options.txt` land inside the instance. It stops the game,
restores `instances.json` and removes the quick instance.

`verify-local-import.mjs` builds a tiny `.mrpack` that downloads one public
HTTPS file, checks the drag overlay, feeds the archive through the Library's
real file input, asserts the preview details, installs it, verifies the mod /
override files and `source: local` tracker + status, then removes the test
instance and restores `instances.json`. It needs internet access.

`verify-migration.mjs` creates a temporary "game directory" with two worlds,
mods, packs and `options.txt`, stubs the native directory picker, previews and
migrates content into a temporary instance, and asserts that same-name worlds /
mods are skipped while new content is copied and the source stays untouched.
It restores `instances.json` and removes both temporary folders.

`verify-instance-settings.mjs` temporarily creates the `26.3` quick instance,
sets memory 2 GB / resolution 1600×900 / Temurin 25 / auto-backup on through
the edit dialog, adds a test world and launches the game for real. It inspects
the Java process executable + `-Xmx2048M` / `--width 1600` / `--height 900` /
`--gameDir` arguments and checks the `glastra-auto-*.zip` created before launch
contains the world. It stops the game and removes the temporary instance,
backups and state changes. Requires the integration profile's cached 26.3 data.

Code-signing pipeline check (temporary self-signed certificate, test build only;
does not touch `release/` or publish anything):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify\verify-signing-pipeline.ps1
```

Real auto-update check (needs the installed Glastra older than the latest
GitHub Release **with** `latest.yml`; run after publishing a newer version):

```powershell
node scripts/verify/verify-update-e2e.mjs --to=0.33.1
```

It launches the installed app in a dedicated profile, waits for the automatic
check → download → "Restart & install", verifies the installed `app.asar`
version changed, then opens the updated app to confirm the UI. It never touches
the user's real profile and closes only Glastra processes it started.

Close other Glastra windows first so the NSIS update installer is not blocked by
the running-app check. After the silent update the relaunched app may use the
default profile (environment variables are not inherited through the installer);
that is why the script closes only processes it started and performs its UI
check in a fresh throwaway profile.
