param([Parameter(Mandatory=$true)][string]$Installer)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path ([IO.Path]::GetTempPath()) ('ELYN installer test ' + [guid]::NewGuid().ToString('N'))
$before = [Environment]::GetEnvironmentVariable('Path','User')
try {
    $process = Start-Process -FilePath $Installer -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/TASKS=addtopath',('/DIR="' + $app + '"')) -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installer exited $($process.ExitCode)" }
    & (Join-Path $PSScriptRoot 'test-windows-package.ps1') -PackageDirectory $app
    if (-not (Test-Path -LiteralPath (Join-Path $app '.elyn-path-owned'))) { throw 'Missing PATH ownership marker' }
    $after = [Environment]::GetEnvironmentVariable('Path','User')
    if (-not (@($after.Split(';')) -contains $app)) { throw 'Installer did not add its user PATH entry' }
    $uninstaller = Join-Path $app 'unins000.exe'
    $process = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Uninstaller exited $($process.ExitCode)" }
    $restored = [Environment]::GetEnvironmentVariable('Path','User')
    if ($restored -ne $before) { throw 'Uninstaller did not restore the previous user PATH' }
    if (Test-Path -LiteralPath (Join-Path $app 'elyn.cmd')) { throw 'Installed launcher remains after uninstall' }
    Write-Output 'Installer, bundled runtime, native execution, PATH ownership and uninstall passed.'
} finally {
    [Environment]::SetEnvironmentVariable('Path',$before,'User')
    if (Test-Path -LiteralPath $app) { Remove-Item -LiteralPath $app -Recurse -Force }
}
