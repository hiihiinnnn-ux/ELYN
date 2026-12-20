param(
    [Parameter(Mandatory = $true)][ValidateSet('Add', 'Remove')][string]$Action,
    [Parameter(Mandatory = $true)][string]$InstallDirectory
)
$ErrorActionPreference = 'Stop'
$appPath = [IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\')
$marker = Join-Path $appPath '.elyn-path-owned'
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
try {
    $original = $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $kind = if ($null -eq $original) { [Microsoft.Win32.RegistryValueKind]::ExpandString } else { $key.GetValueKind('Path') }
    if ($kind -notin @([Microsoft.Win32.RegistryValueKind]::String, [Microsoft.Win32.RegistryValueKind]::ExpandString)) {
        throw 'The user PATH registry value is not a string; no change was made.'
    }
    $parts = @()
    if ($null -ne $original -and $original -ne '') { $parts = ([string]$original).Split(';') }
    function Matches-AppPath([string]$item) {
        $candidate = [Environment]::ExpandEnvironmentVariables($item.Trim().Trim('"')).TrimEnd('\')
        return [string]::Equals($candidate, $appPath, [StringComparison]::OrdinalIgnoreCase)
    }
    $present = @($parts | Where-Object { Matches-AppPath $_ }).Count -gt 0
    if ($Action -eq 'Add') {
        if ($present) { exit 0 } # Preserve ownership marker during upgrades.
        $next = @($parts) + $appPath
        $key.SetValue('Path', ($next -join ';'), $kind)
        try {
            $state = @{ directory = $appPath; hadPath = ($null -ne $original) } | ConvertTo-Json -Compress
            [IO.File]::WriteAllText($marker, $state)
        } catch {
            if ($null -eq $original) { $key.DeleteValue('Path', $false) }
            else { $key.SetValue('Path', $original, $kind) }
            throw
        }
    } else {
        if (-not (Test-Path -LiteralPath $marker -PathType Leaf)) { exit 0 }
        $state = [IO.File]::ReadAllText($marker) | ConvertFrom-Json
        if (-not [string]::Equals($state.directory, $appPath, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'PATH ownership marker does not match this installation.'
        }
        $next = @($parts | Where-Object { -not (Matches-AppPath $_) })
        if ($next.Count -eq 0 -and -not $state.hadPath) { $key.DeleteValue('Path', $false) }
        else { $key.SetValue('Path', ($next -join ';'), $kind) }
        Remove-Item -LiteralPath $marker
    }
} finally {
    $key.Dispose()
}
