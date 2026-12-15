#!/usr/bin/env node
/**
 * Builds the Windows NSIS release, signs it when credentials are available,
 * validates the auto-update metadata and writes SHA256SUMS.
 *
 * Signing modes (checked in this order):
 *   1. Azure Trusted Signing — AZURE_TRUSTED_SIGNING_ENDPOINT,
 *      AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE, AZURE_TRUSTED_SIGNING_ACCOUNT,
 *      AZURE_TRUSTED_SIGNING_PUBLISHER_NAME (plus Azure credential env vars).
 *   2. PFX certificate — CSC_LINK (or WIN_CSC_LINK) + CSC_KEY_PASSWORD.
 *   3. Unsigned — allowed for local builds unless --require-signing is passed.
 *
 * Usage:
 *   node scripts/build-release.mjs [--skip-compile] [--require-signing]
 *                                  [--allow-untrusted-signature] [--out <dir>]
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import yaml from 'js-yaml'

const root = process.cwd()
const argv = process.argv.slice(2)
const flags = new Set(argv)
const skipCompile = flags.has('--skip-compile')
const requireSigning = flags.has('--require-signing')
const allowUntrustedSignature = flags.has('--allow-untrusted-signature')
const outIndex = argv.indexOf('--out')
const outDir = outIndex >= 0 ? path.resolve(argv[outIndex + 1]) : path.join(root, 'release')

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const exeName = `Glastra-${version}-setup-x64.exe`
const checksumName = `Glastra-${version}-SHA256SUMS.txt`

function fail(message) {
  console.error(`build-release: ${message}`)
  process.exit(1)
}

function run(command, args, extra = {}) {
  console.log(`\n> ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
    env: process.env,
    ...extra
  })
  if (result.error) fail(result.error.message)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function runNpmScript(script) {
  console.log(`\n> npm run ${script}`)
  const result =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `npm run ${script}`], {
          cwd: root,
          stdio: 'inherit',
          env: process.env
        })
      : spawnSync('npm', ['run', script], { cwd: root, stdio: 'inherit', env: process.env })
  if (result.error) fail(result.error.message)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function sha512Base64(file) {
  return createHash('sha512').update(fs.readFileSync(file)).digest('base64')
}

function readSignature(file) {
  if (process.platform !== 'win32') return null
  const escaped = file.replace(/'/g, "''")
  const script = [
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
    `$s = Get-AuthenticodeSignature -LiteralPath '${escaped}'`,
    '$cert = $s.SignerCertificate',
    '[pscustomobject]@{',
    '  Status = [string]$s.Status',
    '  StatusMessage = [string]$s.StatusMessage',
    '  Subject = if ($cert) { $cert.Subject } else { $null }',
    '  Thumbprint = if ($cert) { $cert.Thumbprint } else { $null }',
    "  NotAfter = if ($cert) { $cert.NotAfter.ToString('o') } else { $null }",
    '} | ConvertTo-Json -Compress'
  ].join('\n')
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd: root,
    encoding: 'utf8'
  })
  if (result.status !== 0) {
    console.warn(`build-release: could not read Authenticode signature: ${result.stderr ?? result.error}`)
    return null
  }
  const line = (result.stdout ?? '').trim().split(/\r?\n/).pop()
  try {
    return JSON.parse(line)
  } catch {
    console.warn(`build-release: unexpected signature output: ${line}`)
    return null
  }
}

const pfxLink = process.env.CSC_LINK || process.env.WIN_CSC_LINK
const azure = {
  endpoint: process.env.AZURE_TRUSTED_SIGNING_ENDPOINT,
  certificateProfileName: process.env.AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE,
  codeSigningAccountName: process.env.AZURE_TRUSTED_SIGNING_ACCOUNT,
  publisherName: process.env.AZURE_TRUSTED_SIGNING_PUBLISHER_NAME
}
const azureRequested = Object.values(azure).some(Boolean)
if (azureRequested && !Object.values(azure).every(Boolean)) {
  fail(
    'Azure Trusted Signing needs AZURE_TRUSTED_SIGNING_ENDPOINT, ' +
      'AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE, AZURE_TRUSTED_SIGNING_ACCOUNT and ' +
      'AZURE_TRUSTED_SIGNING_PUBLISHER_NAME.'
  )
}
if (azureRequested && pfxLink) fail('Choose either Azure Trusted Signing or CSC_LINK, not both.')
const signingMode = azureRequested ? 'azure' : pfxLink ? 'pfx' : 'none'
if (requireSigning && signingMode === 'none') {
  fail('Signing was required, but no CSC_LINK or Azure Trusted Signing configuration was provided.')
}

console.log(`build-release: Glastra ${version} → ${outDir}`)
console.log(
  signingMode === 'azure'
    ? 'build-release: signing via Azure Trusted Signing'
    : signingMode === 'pfx'
      ? `build-release: signing via PFX (${process.env.CSC_LINK ? 'CSC_LINK' : 'WIN_CSC_LINK'})`
      : 'build-release: building unsigned (no certificate configured)'
)

if (!skipCompile) {
  runNpmScript('build')
}

fs.mkdirSync(outDir, { recursive: true })
let tempConfig = null
const builderArgs = ['--win', 'nsis', `--config.directories.output=${outDir}`]
try {
  if (azureRequested) {
    tempConfig = path.join(root, '.electron-builder.azure.tmp.json')
    fs.writeFileSync(
      tempConfig,
      `${JSON.stringify({ extends: './electron-builder.yml', win: { azureSignOptions: azure } }, null, 2)}\n`,
      'utf8'
    )
    builderArgs.push('--config', tempConfig)
  }
  run(process.execPath, [path.join(root, 'node_modules', 'electron-builder', 'cli.js'), ...builderArgs])
} finally {
  if (tempConfig) fs.rmSync(tempConfig, { force: true })
}

// ── Validate auto-update metadata & asset pairing ────────────────────────────
const latestPath = path.join(outDir, 'latest.yml')
const exePath = path.join(outDir, exeName)
const blockmapPath = `${exePath}.blockmap`
for (const file of [exePath, latestPath, blockmapPath]) {
  if (!fs.existsSync(file)) fail(`expected build artifact is missing: ${path.relative(root, file)}`)
}

const latest = yaml.load(fs.readFileSync(latestPath, 'utf8'))
if (latest.version !== version) fail(`latest.yml version ${latest.version} != package ${version}`)
const latestFile = (latest.files ?? []).find((entry) => entry.url === exeName)
if (!latestFile) fail(`latest.yml has no entry for ${exeName}`)
if (latestFile.size !== fs.statSync(exePath).size) fail('latest.yml size does not match the installer')
if (latestFile.sha512 !== sha512Base64(exePath)) fail('latest.yml sha512 does not match the installer')
if (latest.path !== exeName) fail('latest.yml path does not match the installer')

const appUpdatePath = path.join(outDir, 'win-unpacked', 'resources', 'app-update.yml')
if (!fs.existsSync(appUpdatePath)) fail('win-unpacked/resources/app-update.yml is missing')
const appUpdate = yaml.load(fs.readFileSync(appUpdatePath, 'utf8'))
if (appUpdate?.provider !== 'github' || appUpdate?.owner !== 'onlyryx' || appUpdate?.repo !== 'Glastra') {
  fail(`unexpected app-update.yml feed: ${JSON.stringify(appUpdate)}`)
}

// ── Signature verification ───────────────────────────────────────────────────
const signature = readSignature(exePath)
if (signature) console.log(`build-release: signature ${JSON.stringify(signature)}`)
if (signature?.Subject && !appUpdate.publisherName) {
  fail(
    'the installer is signed but app-update.yml has no publisherName — auto-update would skip signature verification'
  )
}
if (signingMode !== 'none') {
  if (!signature || signature.Status === 'NotSigned' || !signature.Subject) {
    fail('signing was configured but the installer has no Authenticode signature')
  }
  if (signature.Status !== 'Valid') {
    if (!allowUntrustedSignature) {
      fail(
        `signature status is ${signature.Status} (${signature.StatusMessage}). ` +
          'A trusted certificate is required for a release build; use --allow-untrusted-signature only for local pipeline checks.'
      )
    }
    console.warn(`build-release: WARNING — signature is present but not trusted (${signature.Status}); test build only`)
  }
} else if (signature && signature.Status !== 'NotSigned') {
  console.warn(`build-release: unexpected signature state on unsigned build: ${signature.Status}`)
}

// ── SHA-256 checksum file & summary ─────────────────────────────────────────
const hash256 = sha256(exePath)
fs.writeFileSync(
  path.join(outDir, checksumName),
  `${hash256}  ${exeName}\n`,
  'ascii'
)

const publishAssets = [
  exeName,
  path.basename(blockmapPath),
  'latest.yml',
  checksumName
]
console.log('\nbuild-release summary')
console.log(`  version:      ${version}`)
console.log(`  installer:    ${path.relative(root, exePath)} (${fs.statSync(exePath).size} bytes)`)
console.log(`  sha256:       ${hash256}`)
console.log(`  signing:      ${signingMode}${signature?.Status ? ` (${signature.Status})` : ''}`)
console.log(`  publisher:    ${signature?.Subject ?? appUpdate.publisherName ?? '(unsigned)'}`)
console.log(`  update feed:  ${appUpdate.provider}/${appUpdate.owner}/${appUpdate.repo}`)
console.log(`  publish:      ${publishAssets.join(', ')}`)
console.log('\nbuild-release: OK')
