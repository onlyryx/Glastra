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
```

`verify-skin-refresh.mjs` exercises the refresh button's error path with a
fresh throwaway profile (no stored tokens). The success path is covered by
`tests/unit/microsoft-auth.test.ts`.
