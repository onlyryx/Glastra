# Roadmap

> 本文件按版本保留开发清单，早期版本中标注为 "Later" 的条目反映的是当时的计划；
> 当前功能与限制请以 [README](../README.md) 和 [CHANGELOG](../CHANGELOG.md) 为准。
> 版本 0.30.0 起已完成开源准备，下一步为自动更新与代码签名。

## 0.1 — Foundation & first launch (done)

- [x] Electron + React + TypeScript shell
- [x] Cherry-blossom glass design system + pixel art
- [x] Custom window chrome, navigation, settings, i18n
- [x] Mojang manifest with cache and stale fallback
- [x] Offline profiles
- [x] Java discovery + managed Temurin runtime (Windows ZIP)
- [x] Vanilla client/libraries/assets/natives install
- [x] Launch, log streaming, stop, exit handling
- [ ] macOS/Linux tar.gz Java extraction
- [ ] Installer packaging and signing verified on a clean machine

## 0.2 — Everyday launcher polish (done)

- [x] Configurable game directory
- [x] Detect and use the official `.minecraft` folder
- [x] Detect already installed versions and show their status
- [ ] Offline profile improvements: rename, delete, skinless avatars
- [x] Memory allocation UI and per-version launch options (per-instance overrides in v0.34.0)
- [ ] Crash report ribbon, “copy diagnostic info”, log viewer
- [ ] Auto-update (electron-updater) with signature verification
- [ ] Download cache repair and install verification

## 0.3 — Instances (done)

- [x] Instance model with isolated save/mod/config directories
- [x] Shared versions, libraries and assets across instances
- [x] Instance library: create, launch, open folder, delete

## Later — Microsoft accounts

Microsoft/Xbox Live/Minecraft authentication is intentionally a **later** goal.
It requires Glastra's own Azure app registration and a Client ID; do not block
current development on it.

- Official OAuth 2.0 device-code flow, no password handling
- `safeStorage`-encrypted token vault; keyring strategy for Linux
- Player skin/head avatars, account switcher, offline + Microsoft accounts
- Refresh-token rotation and clear consent / sign-out flows

The launcher remains fully usable with offline profiles before this lands.
No authentication bypass will be implemented.

## 0.4 — Servers (done)

- [x] Server list with add, edit and delete
- [x] Minecraft Server List Ping (status, MOTD, players, latency)
- [x] Quick connect with `--quickPlayMultiplayer` / legacy `--server`
- [ ] Server discovery and community features (long-term direction)
- [ ] PvP-related content and creator tooling

## 0.5 — Fabric & mod loaders (done)

- [x] Fabric loader version discovery
- [x] Fabric profile merge, libraries and launch
- [x] Instance loader details and Fabric badge

## 0.6 — Instance content (done)

- [x] Fabric mod metadata (name, version, id, authors)
- [x] Enable/disable mods with `.jar` / `.jar.disabled`
- [x] Delete mods and open content folders
- [x] Resource pack and shader pack listing

## 0.7 — Modrinth discovery (done)

- [x] Modrinth search by instance game version/loader
- [x] Project details and compatible version selection
- [x] Mods, resource packs and shaders
- [x] Required dependency resolution and optional dependency prompt
- [x] SHA-1 verification, atomic install and duplicate detection

## 0.8 — Content controls & accounts (done)

- [x] Resource pack enable/disable via instance `options.txt`
- [x] Shader pack selection via Iris config
- [x] Microsoft device-code authentication foundation
- [x] Encrypted token storage, refresh and Microsoft launch parameters

## 0.9 — NeoForge (done)

- [x] NeoForge version discovery for the selected Minecraft version
- [x] Headless installer, inherited profile merge and cached relaunch
- [x] NeoForge instance launch and Modrinth loader filtering

## 0.10 — Forge (done)

- [x] Forge version discovery for the selected Minecraft version
- [x] Headless installer, inherited profile merge and cached relaunch
- [x] Local installer-generated client JAR support in library planning
- [x] Forge instance launch and Modrinth loader filtering

## 0.11 — Instance lifecycle (done)

- [x] Rename instances
- [x] Export instances as `.glastra.zip` without logs
- [x] Import archives with manifest validation, path traversal protection and rollback
- [x] Auto-copy and one-click copy for Microsoft device codes
- [x] Mojang Client ID approval

## 0.12 — Modpacks & duplication (done)

- [x] Browse and search Modrinth modpacks without an active instance
- [x] Install `.mrpack` packs as new isolated instances
- [x] Parse pack index, resolve loader/version, skip client-unsupported files
- [x] Apply `overrides/` and `client-overrides/` with path traversal protection
- [x] Duplicate instances (content copied, logs skipped)

## 0.12.1 — Motion polish (done)

- [x] Shared easing tokens (`--ease-glass`, `--ease-spring`, `--ease-exit`)
- [x] Staggered card entrance, card hover lift and button press feedback
- [x] Modal enter/exit with delayed unmount
- [x] Toast slide-in/slide-out with animated dismissal
- [x] Skeleton loading cards for Discover instead of a spinner
- [x] Reduced-motion honoured for every animation and transition

## 0.13 — Reliability & launch settings (done)

- [x] Download source setting: auto / mirror-first / official-only
- [x] BMCLAPI mirror for libraries, assets, Forge Maven and Fabric Meta
- [x] Semantic BMCLAPI endpoints for version metadata and client jar
- [x] Per-file fallback to the official host, POST requests never rewritten
- [x] Game memory setting (auto or 1–16 GB) applied to the JVM
- [x] Window resolution setting (presets or custom) applied to launch args

## 0.14 — Progress & updates (done)

- [x] Modpack install progress events (pack / instance / files / overrides)
- [x] Progress panel on the Discover page with live percentage
- [x] SHA-1 based installed-mod identification against Modrinth
- [x] Update check reporting current → latest versions
- [x] Single and bulk mod updates; old jar removed only after the new one lands

## 0.15 — Editing & diagnostics (done)

- [x] Edit an instance's name, Minecraft version and loader after creation
- [x] Loader version lists inside the edit dialog
- [x] Launch failure diagnosis (Java, memory, dependencies, conflicts, mixins, drivers)
- [x] Concurrent update checks (4 workers)

## 0.16 — World backups & pack updates (done)

- [x] List worlds per instance with size and last-modified time
- [x] Back up a world to a zip outside the instance
- [x] Restore a listed backup or an external archive without overwriting worlds
- [x] Delete backups; open the backups folder
- [x] Update checks now cover mods, resource packs and shaders

## 0.17 — Scoped updates & dark theme (done)

- [x] Update checks run only for the active content tab
- [x] Switching tabs clears stale update results
- [x] Dark theme with inverted palette and dark glass surfaces
- [x] Theme persisted in settings and mirrored to localStorage for boot
- [x] DANGER status colours moved to semantic classes that adapt to theme

## 0.18 — Skins & per-file progress (done)

- [x] Microsoft account head rendered from the 64x64 skin texture
- [x] Hat overlay layer, pixelated scaling and placeholder fallback
- [x] Skin URLs normalised to HTTPS on Mojang's texture host; CSP updated
- [x] Modpack install reports current file, file count and byte totals

## 0.19 — Modpack updates (done)

- [x] Record pack provenance in `.glastra-modpack.json` inside the instance
- [x] Content dialog shows the tracked pack and available update
- [x] In-place update: replace changed files, add new ones, drop removed ones
- [x] Preserve files the user edited; never touch saves or user-added mods
- [x] Sync instance game version/loader when the pack changes them

## 0.20 — Cancellable installs (done)

- [x] Cancel an in-flight modpack install or update from the progress panel
- [x] Cancelled install removes the half-created instance
- [x] Cancelled update removes temporary files and keeps the old pack intact
- [x] Detail dialog closes when an install starts so progress stays visible
- [x] Distinct "cancelled" feedback instead of a generic failure message

## 0.21 — Server details (done)

- [x] Status parsing exposes protocol number and player sample
- [x] Server detail dialog: MOTD, version, players, address, last check
- [x] Latency history sparkline on the card and in the dialog
- [x] Copy address to clipboard and join from the dialog
- [x] Clipboard writes moved to the main process (sandboxed preloads cannot use it)

## 0.22 — Storage & metrics (done)

- [x] Per-instance disk usage and a total on the instance page
- [x] Usage cache invalidated by content, instance and modpack mutations
- [x] Latency history persisted to `server-metrics.json` (24 samples)
- [x] Metrics pruned when a server is deleted

## 0.23 — Storage breakdown (done)

- [x] Disk usage bucketed into mods, worlds, packs, shader packs, config, logs, other
- [x] Storage dialog with per-category sizes, shares and progress bars
- [x] Open the instance folder from the storage dialog
- [x] Unit tests cover category bucketing and cache invalidation

## 0.24 — Cleanup & CurseForge proxy (done)

- [x] Cleanup actions for instance logs, old backups (keep 3) and disabled packs
- [x] Two-step confirmation with reclaimable size preview
- [x] Configurable CurseForge proxy (keyless MCIM mirror by default)
- [x] CurseForge search, project details and mod install from Discover
- [x] Files sorted by the active instance's MC version and loader

## 0.25 — CurseForge packs & modpacks (done)

- [x] CurseForge resource packs and shaders on their own tabs
- [x] Install target chosen from the project class id; zip type and SHA-1 checked
- [x] Forge CDN fallback URL when the proxy returns no download URL
- [x] CurseForge modpack `.zip` manifest parsing (Fabric / NeoForge / Forge)
- [x] Bulk metadata lookups, per-file progress, overrides and cancellation
- [x] Provenance tracker records `source: curseforge`

## 0.26 — CurseForge modpack updates (done)

- [x] Status compares the installed file id with the newest published pack file
- [x] Update banner reports the new version, MC version change warning and failures
- [x] In-place upgrade: replace/added/removed files, preserved user edits, overrides
- [x] Instance game version/loader synced when the new manifest changes them
- [x] Cancellable updates with temp-file cleanup and untouched old pack
- [x] Modrinth and CurseForge modpack updates share the same UI flow

## 0.27 — Update channel (done)

- [x] Global release/beta setting for modpack update checks and default installs
- [x] Release channel ignores beta/alpha builds on both catalogs
- [x] Beta channel includes beta and alpha builds
- [x] Publish date recorded in the tracker so switching channels never offers downgrades
- [x] Settings UI segmented control plus migration default for older settings files

## 0.28 — Interface refresh (done)

- [x] Wider sidebar with icon-tile navigation and larger account card
- [x] Bigger page titles with a blossom accent and a taller hero panel
- [x] Larger launch controls; richer primary button gradient and depth
- [x] Larger cards, search fields, tabs, spacing and modal panels across pages
- [x] Dark theme parity for the new nav tiles and hero panel
- [x] Verified layouts at 1320px and the 1080px minimum window width

## 0.29 — Covers & custom background (done)

- [x] Instance cover images: pick a local image, normalised to a 960px-wide JPEG at `instances/<id>/cover.jpg`
- [x] Cover banner on Library cards with replace/remove controls
- [x] Active instance cover shown in the Home hero panel
- [x] Cover survives duplicate and archive export/import (unit-tested)
- [x] Custom launcher background in Settings → Appearance (≤1920px JPEG, light/dark overlays)
- [x] Readability pass for content, storage, account and launch dialogs plus server details

## 0.29.1 — Cover feedback (done)

- [x] Hide the default cover banner entirely; cards stay compact until a real cover exists
- [x] Move the empty-state entry to a small「设置封面」chip beside the instance title
- [x] Once a cover is set, the banner exposes replace and remove controls
- [x] Pin action rows to the bottom so mixed cover / no-cover cards in a row stay aligned
- [x] Re-verified default, covered, removed and 1080px states

## 0.29.2 — Skin avatar fix (done)

- [x] Fix the head-layer geometry: scale the 64-grid texture to `size * 8` (was `size`) and offset the face to `-size,-size` and hat to `-5*size,-size` (was `-size/8`)
- [x] Extract `skinAvatarLayers()` and unit-test face / hat alignment across avatar sizes
- [x] Pixel-verify the 40px sidebar avatar against the raw 64×64 skin crop (exact match)
- [x] Verify the 28px avatar in the account dialog and add a subtle ring / rounded corners

## 0.30.0 — Skin refresh, final UI polish & open source (done)

- [x] Refresh Microsoft skin from the account dialog using the stored refresh token (no new device-code login)
- [x] Localised refreshed / unchanged / session-expired feedback and immediate avatar refresh
- [x] Shared `refreshMinecraftSession` helper plus unit tests (success, unchanged, offline, missing session)
- [x] Dark theme: readable active segmented controls (language, download source, update channel, version filter)
- [x] Discover toolbar: fixed source switch in the tab row, full-width search row, stronger result cards
- [x] Settings: About card spans both columns; instance icon tiles darken in dark theme; sidebar shows「就绪」
- [x] Library: cover chip collapses to an icon at ≤1180px so titles stay readable
- [x] Open source: Apache-2.0 LICENSE + NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG
- [x] Repository published at https://github.com/onlyryx/Glastra
- [x] GitHub: issue/PR templates, Windows CI (typecheck + unit tests + build)
- [x] Repo cleanup: temporary logs and personal verification scripts removed; 4 maintainer checks kept under `scripts/verify/`
- [ ] Auto-update channel + code signing (next; requires a published GitHub repository and signing certificate)

## 0.31.0 — Zero-config Microsoft sign-in (done)

- [x] Bundle Glastra's public Azure client ID as the default (`DEFAULT_MICROSOFT_CLIENT_ID`)
- [x] Remove the Client ID card from Settings and the configure-first prompt from the account dialog
- [x] Account dialog always offers device-code sign-in with a short privacy hint
- [x] Keep overrides working: `GLASTRA_MS_CLIENT_ID` env > legacy `microsoftClientId` setting > bundled default
- [x] Unit tests for default / env / legacy priority (127 total); docs split into user and fork sections
- [x] Published to https://github.com/onlyryx/Glastra with Apache-2.0 and a green Windows CI run
- [x] Published v0.31.0 on GitHub Releases with installer, checksum file and release notes

## 0.32.0 — Launch target & mod version fixes (current)

- [x] Home launch-target picker: choose an instance or a game version from one menu; clicking no longer navigates to Instances
- [x] Portal-rendered picker so the hero's `overflow-hidden` cannot clip it; internal wheel scrolling no longer closes it; the active section is listed first
- [x] Selecting a version on Versions (or Home) clears the active instance and becomes Home's launch target; choosing an instance restores instance mode
- [x] Plain-version mode survives restart; Discover falls back to the first instance; library launch / Discover instance change keep the active target in sync
- [x] Mod detail marks only the version whose file is installed; other versions offer「切换到此版本」and replace the old jar in place
- [x] Mod provenance tracker (`.glastra-mods.json`) plus legacy fallbacks (Fabric mod id, historical Modrinth file names)
- [x] Single install toast: existing dependency skips are quiet; repeated installs show one「这个版本已经安装」message
- [x] Read Forge / NeoForge `mods.toml` metadata; mark installed resource packs and shaders by exact version
- [x] Unit tests now 131; `npm run test:e2e` 4 passing; two new Playwright checks cover the reported bugs
- [x] Published v0.32.0 on GitHub Releases: https://github.com/onlyryx/Glastra/releases/tag/v0.32.0
- [x] Auto-update channel + signing pipeline delivered in 0.33.0

## 0.33.0 — Auto-update, code-signing pipeline & isolated quick instances (done)

- [x] `electron-updater` + GitHub Releases stable channel: startup auto-check, background download, install on quit
- [x] Settings → Application updates card (check / progress / restart & install / release link); sidebar downloading & ready chip
- [x] Guard installing while the game is busy; update state machine + unit tests
- [x] `scripts/build-release.mjs`: build, optional signing, `latest.yml` integrity + `app-update.yml` + Authenticode checks, SHA256SUMS
- [x] PFX (`CSC_LINK`) and Azure Trusted Signing (`AZURE_TRUSTED_SIGNING_*`) support; `publisherName` wired into update signature verification
- [x] Self-signed pipeline verification (`verify-signing-pipeline.ps1`); docs for automatic updates and code signing
- [x] Fix: launching a version from Versions / Home now uses a reusable isolated quick instance instead of the shared `.minecraft`
- [x] Real Minecraft launch verified: process `--gameDir`, `logs/latest.log` and `options.txt` all land in the quick instance
- [x] Real auto-update verified: installed v0.33.0 → GitHub Release v0.33.1 → silent restart → v0.33.1
- [x] 138 unit tests, 4 E2E; new Playwright checks for quick instances, update E2E and signing pipeline
- [ ] Obtain a trusted Windows code-signing certificate (OV/EV or Azure Trusted Signing) to sign public releases
- [ ] GitHub Actions release workflow with signing secrets (local release procedure documented for now)

## 0.33.1 — Auto-update validation release (done)

- [x] Show live download speed in Settings → Application updates
- [x] First release delivered through Glastra's own auto-update channel (v0.33.0 → v0.33.1)
- [x] End-to-end verification: launch check → background download → ready chip/toast → restart & install → updated app version
- [x] 138 unit tests, 4 E2E; verify-update-e2e.mjs / verify-quick-instance.mjs / verify-signing-pipeline.ps1 documented
- [ ] Trusted Windows code-signing certificate for public releases

## 0.34.0 — Local import, migration, instance launch settings & automatic backups (current)

- [x] Import a local Modrinth `.mrpack` or CurseForge modpack zip from a file picker or drag-and-drop; preview name / version / loader / file count before creating an isolated instance
- [x] Reuse the download, per-file progress, cancel and rollback pipeline; keep a `source: "local"` tracker and show that local packs do not check online updates
- [x] Migrate worlds, enabled/disabled mods, resource packs, shader packs and `options.txt` from the official `.minecraft` or any game directory; preview counts/sizes, skip same-name conflicts, never write to the source
- [x] Per-instance memory, resolution and Java runtime overrides with instance → global → default precedence; launch dialog shows the effective values and marks instance overrides
- [x] Auto-backup changed worlds before launch and before modpack upgrades; detect changes across the whole world folder, keep three automatic snapshots per world, skip unchanged worlds, label automatic backups in the save dialog; storage cleanup leaves automatic backups alone
- [x] Preserve launch overrides and the auto-backup setting through duplicate, export and import
- [x] Debug: globally configured Java is now preferred over lower-major runtimes (previously sorted away); shared Java selection helper with unit tests
- [x] Debug: update badges for resource packs / shaders use proper localized labels; plain-version launch dialogs resolve an existing quick instance's overrides; the Java "recommended" badge uses the highest installed major
- [x] 153 unit tests, 4 E2E; verify-local-import.mjs / verify-migration.mjs / verify-instance-settings.mjs; real launch checked `-Xmx2048M`, `--width 1600`, `--height 900`, selected Java executable and the pre-launch automatic backup
- [ ] Trusted Windows code-signing certificate (deferred by request; pipeline stays ready)

## 0.9 — Modpacks & migration

- [x] Modrinth `.mrpack` import (catalog + local file, v0.34.0)
- [x] CurseForge pack import (catalog + local zip, v0.34.0)
- [x] Instance import/export
- [x] Installed content update checks

## 1.0 — Cross-platform release

- Windows, macOS (Apple Silicon + Intel), Linux (Ubuntu LTS, Fedora)
- Signed installers, delta updates, rollback channel
- Accessibility and localisation review
- Performance budget and bundle-size work
