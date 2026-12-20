$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$lock = Get-Content -LiteralPath (Join-Path $repoRoot 'toolchain.lock.json') -Raw | ConvertFrom-Json
$toolsDirectory = Join-Path $repoRoot '.tools'
$archive = Join-Path $toolsDirectory "llvm-$($lock.llvm).tar.xz"
$destination = Join-Path $toolsDirectory $lock.windowsArchive.directory
$completeMarker = Join-Path $destination '.elyn-setup-complete'
if (Test-Path -LiteralPath $completeMarker) {
    Write-Output "LLVM already present: $destination"
    exit 0
}
New-Item -ItemType Directory -Path $toolsDirectory -Force | Out-Null
if (-not (Test-Path -LiteralPath $archive)) {
    & curl.exe --fail --location --retry 2 --output $archive $lock.windowsArchive.url
    if ($LASTEXITCODE -ne 0) { throw 'LLVM download failed. Remove the incomplete archive before retrying.' }
}
$actualDigest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualDigest -ne $lock.windowsArchive.sha256) { throw 'LLVM archive checksum mismatch. Remove the archive before retrying.' }
& tar.exe -xf $archive -C $toolsDirectory "$($lock.windowsArchive.directory)/bin" "$($lock.windowsArchive.directory)/lib/clang"
if ($LASTEXITCODE -ne 0) { throw 'LLVM extraction failed.' }
foreach ($requiredTool in @('llvm-as', 'opt', 'llc', 'clang', 'llvm-nm', 'llvm-readobj')) {
    if (-not (Test-Path -LiteralPath (Join-Path $destination "bin\$requiredTool.exe"))) {
        throw "LLVM archive did not provide $requiredTool."
    }
}
Set-Content -LiteralPath $completeMarker -Value $actualDigest
Write-Output "Portable LLVM $($lock.llvm): $destination"
