# Local verification of the Windows code-signing + auto-update metadata pipeline.
# Uses a temporary SELF-SIGNED certificate only (not trusted; never shipped) and
# writes a test build to artifacts/signing-check/ so release/ is untouched.
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$certDir = Join-Path $root 'artifacts\signing-check'
$outDir = Join-Path $certDir 'release'
$pfx = Join-Path $certDir 'GlastraLocalTest.pfx'
$publisher = 'Glastra Local Signing Test'
$cert = $null
$success = $false

New-Item -ItemType Directory -Force -Path $certDir | Out-Null

try {
  Write-Host "== Creating temporary self-signed code-signing certificate =="
  $cert = New-SelfSignedCertificate `
    -Type CodeSigningCert `
    -Subject "CN=$publisher" `
    -CertStoreLocation 'Cert:\CurrentUser\My' `
    -KeyExportPolicy Exportable `
    -KeyUsage DigitalSignature `
    -NotAfter (Get-Date).AddDays(2)
  $passwordPlain = [Guid]::NewGuid().ToString('N') + 'Aa1!'
  $securePassword = ConvertTo-SecureString -String $passwordPlain -AsPlainText -Force
  Export-PfxCertificate -Cert $cert -FilePath $pfx -Password $securePassword | Out-Null
  Write-Host "certificate thumbprint: $($cert.Thumbprint)"

  $env:CSC_LINK = $pfx
  $env:CSC_KEY_PASSWORD = $passwordPlain

  Write-Host "== Building signed test installer (release/ is not touched) =="
  & node (Join-Path $root 'scripts\build-release.mjs') --skip-compile --allow-untrusted-signature --out $outDir
  if ($LASTEXITCODE -ne 0) { throw "build-release.mjs failed with exit code $LASTEXITCODE" }

  $exe = Join-Path $outDir "Glastra-$version-setup-x64.exe"
  foreach ($required in @(
    $exe,
    "$exe.blockmap",
    (Join-Path $outDir 'latest.yml'),
    (Join-Path $outDir "Glastra-$version-SHA256SUMS.txt")
  )) {
    if (-not (Test-Path $required)) { throw "Missing expected artifact: $required" }
  }

  $signature = Get-AuthenticodeSignature -LiteralPath $exe
  Write-Host "signature status: $($signature.Status)"
  Write-Host "signer subject:   $($signature.SignerCertificate.Subject)"
  if (-not $signature.SignerCertificate -or $signature.SignerCertificate.Subject -notlike "*$publisher*") {
    throw 'Installer is not signed by the temporary test certificate.'
  }
  if ([string]$signature.Status -eq 'NotSigned') { throw 'Installer has no Authenticode signature.' }
  if ([string]$signature.Status -eq 'HashMismatch') { throw 'Installer signature hash mismatch.' }

  $appUpdatePath = Join-Path $outDir 'win-unpacked\resources\app-update.yml'
  $appUpdate = Get-Content $appUpdatePath -Raw
  Write-Host "app-update.yml:`n$($appUpdate.Trim())"
  if ($appUpdate -notmatch 'publisherName:') {
    throw 'Signed build did not record publisherName in app-update.yml.'
  }
  if ($appUpdate -notmatch [regex]::Escape($publisher)) {
    throw 'app-update.yml publisherName does not match the signing certificate.'
  }
  $latest = Get-Content (Join-Path $outDir 'latest.yml') -Raw
  if ($latest -notmatch [regex]::Escape("version: $version")) {
    throw 'latest.yml does not contain the built version.'
  }

  $success = $true
  Write-Host ''
  Write-Host 'SIGNING PIPELINE VERIFIED'
  Write-Host "  signed test installer: $exe"
  Write-Host "  Authenticode status:   $($signature.Status) (self-signed test cert; untrusted by design)"
  Write-Host "  publisherName in app-update.yml: present"
  Write-Host '  note: this test build is NOT a release artifact.'
}
finally {
  Remove-Item Env:CSC_LINK -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_KEY_PASSWORD -ErrorAction SilentlyContinue
  if ($cert) {
    Remove-Item -Path "Cert:\CurrentUser\My\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
  }
  Remove-Item -Path $pfx -Force -ErrorAction SilentlyContinue
  if (-not $success) {
    Write-Warning 'Signing pipeline verification failed.'
  }
}
