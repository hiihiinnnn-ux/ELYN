$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$helper = Join-Path $root 'packaging\windows\user-path.ps1'
$app = Join-Path ([IO.Path]::GetTempPath()) ('ELYN PATH test ' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $app | Out-Null
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
$original = $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$originalKind = if ($null -eq $original) { $null } else { $key.GetValueKind('Path') }
function Invoke-Helper([string]$action) {
    & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $helper -Action $action -InstallDirectory $app
    if ($LASTEXITCODE -ne 0) { throw "PATH helper $action failed" }
}
function Raw-Path { return $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) }
try {
    $base = 'C:\Existing One;%LOCALAPPDATA%\Other'
    $key.SetValue('Path',$base,[Microsoft.Win32.RegistryValueKind]::ExpandString)
    Invoke-Helper 'Add'
    Invoke-Helper 'Add'
    if ((Raw-Path) -ne "$base;$app") { throw 'Add was not idempotent or changed unrelated PATH data' }
    $key.SetValue('Path',((Raw-Path) + ';C:\Added Later'),[Microsoft.Win32.RegistryValueKind]::ExpandString)
    Invoke-Helper 'Remove'
    if ((Raw-Path) -ne "$base;C:\Added Later") { throw 'Remove changed unrelated PATH entries' }
    $preexisting = "$base;$app"
    $key.SetValue('Path',$preexisting,[Microsoft.Win32.RegistryValueKind]::String)
    Invoke-Helper 'Add'
    Invoke-Helper 'Remove'
    if ((Raw-Path) -ne $preexisting -or $key.GetValueKind('Path') -ne [Microsoft.Win32.RegistryValueKind]::String) { throw 'Pre-existing PATH ownership/type was not preserved' }
    $key.DeleteValue('Path',$false)
    Invoke-Helper 'Add'
    Invoke-Helper 'Remove'
    if ($null -ne (Raw-Path)) { throw 'Originally absent PATH was not restored' }
    $key.SetValue('Path','',[Microsoft.Win32.RegistryValueKind]::String)
    Invoke-Helper 'Add'
    Invoke-Helper 'Remove'
    if ((Raw-Path) -ne '' -or $key.GetValueKind('Path') -ne [Microsoft.Win32.RegistryValueKind]::String) { throw 'Empty string PATH/type was not restored' }
    Write-Output 'PATH helper passed idempotence, upgrades, ownership, absent/empty values and preservation checks.'
} finally {
    if ($null -eq $original) { $key.DeleteValue('Path',$false) }
    else { $key.SetValue('Path',$original,$originalKind) }
    $key.Dispose()
    Remove-Item -LiteralPath $app -Recurse -Force
}
