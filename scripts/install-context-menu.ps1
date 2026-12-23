param(
    [Parameter(Mandatory = $false)]
    [string]$ExecutablePath = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($ExecutablePath)) {
    $candidates = @(
        (Join-Path $PSScriptRoot "..\target\release\ictc-archive.exe"),
        (Join-Path $PSScriptRoot "..\target\debug\ictc-archive.exe"),
        (Join-Path $PSScriptRoot "..\ictc-archive.exe")
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) {
            $ExecutablePath = (Resolve-Path -LiteralPath $c).Path
            break
        }
    }
}

if ([string]::IsNullOrWhiteSpace($ExecutablePath) -or -not (Test-Path -LiteralPath $ExecutablePath)) {
    throw "ICTC Archive executable not found. Build the project first or pass -ExecutablePath."
}

$hkcu = [Microsoft.Win32.Registry]::CurrentUser
$icon = "$ExecutablePath,0"

function Set-ShellCommand([string]$subKey, [string]$label, [string]$cmd) {
    $key = $hkcu.CreateSubKey($subKey, $true)
    $key.SetValue("", $label)
    $key.SetValue("Icon", $icon)
    $key.Dispose()

    $cmdKey = $hkcu.CreateSubKey("$subKey\command", $true)
    $cmdKey.SetValue("", $cmd)
    $cmdKey.Dispose()
}

Set-ShellCommand "Software\Classes\*\shell\ICTCArchive.Compress" "Compress with ICTC Archive" "`"$ExecutablePath`" create `"%1.zip`" `"%1`""
Set-ShellCommand "Software\Classes\Directory\shell\ICTCArchive.Compress" "Compress with ICTC Archive" "`"$ExecutablePath`" create `"%1.zip`" `"%1`""

# Register in Windows native "Open with..." dialog for archive extensions
$appKey = $hkcu.CreateSubKey("Software\Classes\Applications\ictc-archive.exe", $true)
$appKey.SetValue("FriendlyAppName", "ICTC Archive")
$appKey.Dispose()
$appIcon = $hkcu.CreateSubKey("Software\Classes\Applications\ictc-archive.exe\DefaultIcon", $true)
$appIcon.SetValue("", $icon)
$appIcon.Dispose()
$appCmd = $hkcu.CreateSubKey("Software\Classes\Applications\ictc-archive.exe\shell\open\command", $true)
$appCmd.SetValue("", "`"$ExecutablePath`" `"%1`"")
$appCmd.Dispose()
Set-ShellCommand "Software\Classes\Applications\ictc-archive.exe\shell\ICTCArchive.ExtractSmart" "Smart Extract (ICTC Archive)" "`"$ExecutablePath`" extract --smart `"%1`""
Set-ShellCommand "Software\Classes\Applications\ictc-archive.exe\shell\ICTCArchive.ExtractHere" "Extract Here (ICTC Archive)" "`"$ExecutablePath`" extract --here `"%1`""
Set-ShellCommand "Software\Classes\Applications\ictc-archive.exe\shell\ICTCArchive.ExtractFolder" "Extract to Folder (ICTC Archive)" "`"$ExecutablePath`" extract --to-folder `"%1`""
$supKey = $hkcu.CreateSubKey("Software\Classes\Applications\ictc-archive.exe\SupportedTypes", $true)

foreach ($ext in @(".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".zst")) {
    $supKey.SetValue($ext, "")
    Set-ShellCommand "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.Open" "Open with ICTC Archive" "`"$ExecutablePath`" `"%1`""
    Set-ShellCommand "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractSmart" "Smart Extract (ICTC Archive)" "`"$ExecutablePath`" extract --smart `"%1`""
    Set-ShellCommand "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractHere" "Extract Here (ICTC Archive)" "`"$ExecutablePath`" extract --here `"%1`""
    Set-ShellCommand "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractFolder" "Extract to Folder (ICTC Archive)" "`"$ExecutablePath`" extract --to-folder `"%1`""
}
$supKey.Dispose()

Write-Host "Registered ICTC Archive per-user Explorer context menus & Open With (HKCU) using $ExecutablePath"
