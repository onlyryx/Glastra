# Glastra Architecture

## 1. Process model

```
┌─────────────────────────────────────────────────────────────┐
│ Electron main process                                       │
│  window · settings · accounts · version manifest · Java     │
│  Minecraft installer / launcher · game process manager      │
└───────────────▲─────────────────────────────┬───────────────┘
                │ typed IPC (whitelisted)     │ webContents.send
┌───────────────┴─────────────────────────────▼───────────────┐
│ Preload (contextBridge, sandboxed)                          │
│  window.glastra = { app, settings, versions, java, accounts,│
│                     game, system, window }                   │
└───────────────▲─────────────────────────────┬───────────────┘
                │                             │
┌───────────────┴─────────────────────────────▼───────────────┐
│ Renderer (React, no Node.js, no direct network/filesystem)   │
│  UI · i18n · Zustand · progress/log events                   │
└─────────────────────────────────────────────────────────────┘
```

- **Main** owns all privileged work: filesystem, network, child processes, dialogs.
- **Preload** exposes a small, typed API with `contextBridge`; it never exposes `ipcRenderer` itself.
- **Renderer** is treated as untrusted web content. `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.
- All IPC payloads are validated with Zod in the main process, and only the app's own window/frame is accepted as sender.

## 2. Main-process modules

| Module | Responsibility |
| --- | --- |
| `src/main/window.ts` | BrowserWindow, frameless/titlebar platform differences, window state persistence, navigation guards |
| `src/main/ipc.ts` | Whitelisted handlers, sender checks, error envelopes, progress events |
| `services/settings.ts` | Atomic JSON persistence and schema validation |
| `services/accounts.ts` | Offline profiles, deterministic UUIDs, active profile |
| `services/game-directory.ts` | Configurable game directory, official `.minecraft` detection, installed-version scan |
| `services/instances.ts` | Instance metadata, isolated instance folders, create/rename/remove/touch |
| `services/servers.ts` | Server list persistence and address parsing |
| `services/server-ping.ts` | Minecraft Server List Ping over TCP with timeout and status parsing |
| `services/fabric.ts` | Fabric Meta lookup, profile merge, Maven libraries and launch setup |
| `services/neoforge.ts` | NeoForge version discovery, headless installer, inherited profile merge and install cache |
| `services/forge.ts` | Forge version discovery, headless installer, inherited profile merge and install cache |
| `services/instance-archive.ts` | `.glastra.zip` export/import, manifest validation, traversal protection and rollback |
| `services/mrpack.ts` | Modrinth `.mrpack` index parsing, loader resolution and override extraction |
| `services/archive-path.ts` | Shared zip entry path validation for instance and modpack archives |
| `services/mirror.ts` | Download source policy, verified BMCLAPI rewrites and per-file fallback |
| `services/diagnostics.ts` | Pure log classifier turning launch failures into actionable diagnoses |
| `services/save-backups.ts` | Per-world zip backups under userData/backups with safe restore |
| `services/modpack-tracker.ts` | `.glastra-modpack.json` provenance stored inside each instance |
| `services/instance-usage.ts` | Cached recursive size scan of every instance directory, bucketed by content type |
| `services/server-metrics.ts` | Atomic, serialised latency sample store for server sparklines |
| `services/instance-cleanup.ts` | Safe cleanup proposals/execution for logs, stale backups and disabled packs |
| `services/curseforge.ts` | CurseForge v1 API via a configurable keyless proxy (MCIM by default) |
| `services/curseforge-manifest.ts` | `.zip` `manifest.json` parser for CurseForge modpacks |
| `services/instance-content.ts` | Fabric mod metadata, enable/disable/delete, resource/shader pack listing |
| `services/modrinth.ts` | Modrinth search/projects/versions, dependency planning and verified installs |
| `services/microsoft-auth.ts` | Device code flow, Xbox/Minecraft auth chain, encrypted tokens and refresh |
| `services/versions/` | Mojang manifest fetch, validation, 30-minute cache, stale fallback |
| `services/java/` | Java discovery (PATH, JAVA_HOME, vendor dirs, Minecraft runtimes, managed Temurin) and `-XshowSettings` probing |
| `services/runtime/java-provisioner.ts` | Temurin download, safe extraction, marker-based runtime discovery |
| `services/minecraft/engine.ts` | Vanilla installation and process launch |
| `services/game.ts` | Orchestrates install → Java → launch, progress/log state, stop handling |

### User media (covers & background)

- `MediaAssetService` normalises user-picked PNG / JPG images with Electron `nativeImage` and stores compact JPEG copies: instance covers as `<instance dir>/cover.jpg` (max 960px wide), the launcher background as `<userData>/custom-background.jpg` (max 1920px wide).
- The renderer reads them as `data:image/jpeg` URLs through `instances:cover` and `app:custom-background`; choosing/removing goes through trusted IPC handlers with a native open dialog.
- Because covers live inside the instance directory, duplicates, archive export and import carry them automatically. The background is applied as an extra CSS layer under the theme overlay in `AppShell`.

### Microsoft session & skin refresh

- `MicrosoftAuthService` owns device-code login, token refresh and the `refreshSkin(profileId)` action. Profile rows in the account dialog call `accounts:refresh-skin`; no device code is required.
- A successful refresh rotates the stored refresh/Minecraft tokens, updates the profile's name, UUID and `skinUrl`, and returns `{ accounts, skinChanged }` so the renderer can choose between the “updated” and “already up to date” toasts. `AUTH_EXPIRED` errors get a dedicated localised message.
- Tokens remain encrypted through `safeStorage`; the renderer only ever sees public profile fields and the normalised `https://textures.minecraft.net/...` skin URL.

### Download engine

- Version JSON and asset index are validated before use.
- Libraries are planned from Mojang rules (OS, arch, features) and Maven coordinates.
- Natives are extracted with path-traversal protection and `META-INF` exclusions.
- Downloads use bounded concurrency, three retries, atomic `.part` files, SHA-1/size verification where available, and skip files that are already complete.
- Asset objects are content-addressed (`assets/objects/<xx>/<sha1>`); virtual/legacy indexes are materialized when required.
- Overall progress is weighted by stage (version 2%, libraries 18%, assets 70%, natives 10%) and throttled to avoid IPC flooding.

### Launch

- Java is selected as the lowest installed 64-bit runtime satisfying the version's `javaVersion.majorVersion`; if unavailable, a matching Temurin JRE is provisioned.
- The command builder supports both modern `arguments.jvm/game` and legacy `minecraftArguments`, expands Mojang placeholders, deduplicates `-cp`/`-Djava.library.path`, and adds launcher-owned memory flags.
- Offline sessions use `accessToken = "0"`, `userType = "legacy"` and a local UUID.
- The game process is spawned directly (no shell), stdout/stderr are streamed into a bounded log buffer, and exit codes update the UI. Windows stop uses `taskkill /T /F`.
- Version files, libraries, assets and natives are installed once in the active game directory. An instance launch points Minecraft's `--gameDir` at `userData/instances/<id>`, so saves, mods, resource packs, options and logs are isolated per instance.
- CurseForge support goes through a configurable keyless proxy (`curseForgeProxyUrl`, MCIM by default) because the official API requires a key; responses are mapped to the same project/file shapes the UI uses.
- Modpack update checks and update targets honour the global `modpackUpdateChannel` setting: `release` keeps only release builds, `beta` also allows beta/alpha. Installed versions record their publish date (`versionDate`) so switching to a stricter channel never proposes a downgrade.
- A server quick-connect launch appends `--quickPlayMultiplayer <host:port>` for modern clients (with legacy `--server`/`--port` fallback). Server status is obtained separately through the Minecraft Server List Ping protocol (handshake → status request → JSON), with a bounded timeout and response size.
- A Fabric instance resolves a loader from Fabric Meta, merges the loader profile with the base Mojang version (libraries, main class, JVM/game arguments), writes the merged JSON under `versions/<fabricId>/`, and then reuses the normal install/launch pipeline.

## 3. Storage

```
userData/
├─ settings.json
├─ accounts.json
├─ instances.json            # instance metadata
├─ instances/<id>/           # saves, mods, resourcepacks, config, logs per instance
├─ servers.json              # saved server list
├─ server-metrics.json       # recent latency samples per server
├─ window-state.json
├─ minecraft/                # default game directory (configurable)
│  ├─ versions/<id>/
│  ├─ libraries/
│  ├─ assets/
│  └─ logs/
├─ runtime/temurin-<major>-<os>-<arch>/
├─ cache/version_manifest_v2.json
└─ logs/main.log, game-<version>-<time>.log
```

Settings and account writes use a temporary file + rename, so a crash cannot leave half-written JSON.

The game directory can point at the official launcher's folder (`%APPDATA%\.minecraft` on Windows, `~/Library/Application Support/minecraft` on macOS, `~/.minecraft` on Linux). Glastra reads that layout directly and writes only the version/native/resource artifacts it needs; saves and options are left alone. Installed versions are detected by the presence of both `<id>.json` and `<id>.jar`.

## 4. IPC surface

| Channel | Direction | Notes |
| --- | --- | --- |
| `app:bootstrap` / `app:clipboard-write` | invoke | settings + system info; main-process clipboard writes |
| `settings:update` | invoke | validated partial settings |
| `versions:manifest` | invoke | cached Mojang manifest |
| `java:scan` / `java:choose` | invoke | runtime discovery / file picker |
| `accounts:get` / `save-offline` / `set-active` | invoke | offline profiles |
| `instances:get` / `create` / `rename` / `remove` / `set-active` / `open-directory` | invoke | isolated instances |
| `instances:export` / `instances:import` / `instances:rename` / `instances:update` / `instances:duplicate` | invoke | instance lifecycle |
| `instances:saves` / `backup-save` / `restore-save` / `remove-save-backup` / `open-save-backups` | invoke | world backups |
| `modrinth:search-modpacks` / `modrinth:modpack-versions` / `modrinth:install-modpack` | invoke | Modrinth modpack browsing and installation |
| `modrinth:check-updates` / `modrinth:apply-updates` | invoke | Installed mod update checks and downloads (optionally scoped to folders) |
| `modrinth:modpack-progress` | event | Modpack install/update progress pushed to the renderer (phase, file, bytes) |
| `modrinth:modpack-status` / `modrinth:modpack-update` / `modrinth:modpack-cancel` | invoke | Tracked modpack status, in-place upgrade and cancellation; dispatches to CurseForge for CF-tracked instances |
| `instances:content` / `set-mod-enabled` / `delete-mod` / `open-content` / `set-resource-pack` / `set-shader-pack` | invoke | instance mods and packs |
| `instances:usage` / `instances:cleanup-preview` / `instances:cleanup-run` | invoke | disk usage snapshot and safe cleanup actions |
| `curseforge:search` / `curseforge:project` / `curseforge:install` / `curseforge:install-modpack` | invoke | CurseForge discovery, content and modpack installs through the proxy |
| `accounts:microsoft-configured` / `start-microsoft` / `poll-microsoft` | invoke | Microsoft device-code login |
| `servers:get` / `save` / `remove` / `ping` / `metrics` | invoke | server list, status ping and persisted latency history |
| `fabric:loader-versions` / `neoforge:loader-versions` / `forge:loader-versions` | invoke | Loader versions for a Minecraft version |
| `modrinth:search` / `project` / `versions` / `install` | invoke | Modrinth discovery and verified content install |
| `game:launch` / `stop` / `get-state` | invoke | launch orchestration (optional `instanceId` / `serverId`) |
| `game:directory-info` | invoke | current directory, official path, installed versions |
| `system:choose-game-directory` | invoke | native folder picker |
| `game:state-changed` | main → renderer | phase, percent, logs, exit code |
| `system:open-directory` / `open-external` | invoke | allowlisted side effects |
| `window:*` | invoke/send | minimize, maximize, close, state |

`IpcResult<T>` is returned for fallible calls, so errors keep a stable code instead of relying on serialized Error objects.

## 5. Renderer design system

- Layout: a 52px title bar, a 264px glass sidebar with icon-tile navigation, and a 1280px-max scrollable content column (`px-8 pt-9 pb-16`).
- Visual tokens: cherry-blossom pink, warm ink, moss and wood palettes; glass panels (`glass-panel`, `soft-panel`, `hero-panel`) with large radii (24–32px), generous padding and soft depth shadows.
- Typography: display titles use a fixed scale (`.page-title`, `.hero-title`), with a pink accent bar (`.page-title-mark`) and pixel-font micro labels.
- Account heads use `lib/skin-crop.ts`: the 64-grid skin texture is scaled to `size * 8`, with the face at `-size,-size` and the hat overlay at `-5*size,-size`. Both light and dark themes share the same components; dark overrides live in the `[data-theme='dark']` block in `styles/index.css`.

## 6. Cross-platform notes

- Platform-specific code is isolated to window chrome, path discovery, Java archive selection and process termination.
- The renderer uses Chromium consistently on every platform, preserving the glass/blur design.
- Known gap: Adoptium serves `.tar.gz` for macOS/Linux; the provisioner currently handles ZIP only. Manual Java selection works there. This is the first follow-up for cross-platform runtime support.
- Linux packaging uses AppImage/deb; `safeStorage`/OAuth will need a keyring-aware design when Microsoft accounts are added.

## 7. Deliberate non-goals for 0.7

No CurseForge provider, modpack parsing, NeoForge/Forge installers, Microsoft OAuth, auto-update, skin rendering or public server discovery. Modrinth content discovery, dependency install and instance management are in place; CurseForge remains an explicit later provider decision.
