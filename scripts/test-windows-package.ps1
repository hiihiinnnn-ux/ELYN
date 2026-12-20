param([Parameter(Mandatory=$true)][string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackageDirectory).Path
$root = Split-Path -Parent $PSScriptRoot
$expectedVersion = 'ELYN ' + ((Get-Content -LiteralPath (Join-Path $package 'package.json') -Raw | ConvertFrom-Json).version)
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('ELYN package test ' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary | Out-Null
$savedPath = $env:PATH
$savedLLVM = $env:ELYN_LLVM_BIN
try {
    $env:ELYN_LLVM_BIN = Join-Path $root '.tools\clang+llvm-21.1.8-x86_64-pc-windows-msvc\bin'
    $env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
    $launcher = Join-Path $package 'elyn.cmd'
    $version = ((& $launcher --version) -join "`n").Trim()
    if ($LASTEXITCODE -ne 0 -or $version -ne $expectedVersion) { throw "Unexpected version: $version" }
    $source = Join-Path $temporary 'hello file.elyn'
    $llvm = Join-Path $temporary 'hello file.ll'
    $object = Join-Path $temporary 'hello file.o'
    $exe = Join-Path $temporary 'hello file.exe'
    [IO.File]::WriteAllText($source, 'fn main() -> i32 { let value: i32 = 6 * 7; return value; }')
    & $launcher check $source
    if ($LASTEXITCODE -ne 0) { throw 'Packaged source check failed' }
    & $launcher build $source --emit llvm -o $llvm
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $llvm)) { throw 'Packaged LLVM emission failed' }
    & $launcher build $source --emit obj -o $object
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $object)) { throw 'Packaged object emission failed' }
    & (Join-Path $env:ELYN_LLVM_BIN 'clang.exe') (Join-Path $package 'examples\harness.c') $object -o $exe
    if ($LASTEXITCODE -ne 0) { throw 'Packaged native link failed' }
    $answer = ((& $exe) -join "`n").Trim()
    if ($LASTEXITCODE -ne 0 -or $answer -ne '42') { throw "Expected native 42; received $answer" }
    Write-Output 'Portable package passed with Node/npm absent from PATH and paths containing spaces.'
} finally {
    $env:PATH = $savedPath
    $env:ELYN_LLVM_BIN = $savedLLVM
    Remove-Item -LiteralPath $temporary -Recurse -Force
}
