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
$supKey = $hkcu.CreateSubKey("Software\Classes\Applications\ictc-archive.exe\SupportedTypes", $true)

$subItems = @(
    @{ Id = "01_Open"; Label = "Open with ICTC Archive"; Cmd = "`"$ExecutablePath`" `"%1`"" },
    @{ Id = "02_ExtractSmart"; Label = "Smart Extract"; Cmd = "`"$ExecutablePath`" extract --smart `"%1`"" },
    @{ Id = "03_ExtractHere"; Label = "Extract Here"; Cmd = "`"$ExecutablePath`" extract --here `"%1`"" },
    @{ Id = "04_ExtractFolder"; Label = "Extract to Folder"; Cmd = "`"$ExecutablePath`" extract --to-folder `"%1`"" }
)

foreach ($ext in @(".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".zst", ".zstd", ".tzst")) {
    $supKey.SetValue($ext, "")
    # Remove any legacy flat entries
    foreach ($legacy in @("Open", "ExtractSmart", "ExtractHere", "ExtractFolder")) {
        $hkcu.DeleteSubKeyTree("Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.$legacy", $false)
    }

    # Create clean Cascade Submenu ("ICTC Archive >")
    $menuRoot = "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive"
    $rk = $hkcu.CreateSubKey($menuRoot, $true)
    $rk.SetValue("MUIVerb", "ICTC Archive")
    $rk.SetValue("Icon", $icon)
    $rk.SetValue("SubCommands", "")
    $rk.Dispose()

    foreach ($item in $subItems) {
        $sk = $hkcu.CreateSubKey("$menuRoot\shell\$($item.Id)", $true)
        $sk.SetValue("MUIVerb", $item.Label)
        $sk.SetValue("Icon", $icon)
        $sk.Dispose()
        $ck = $hkcu.CreateSubKey("$menuRoot\shell\$($item.Id)\command", $true)
        $ck.SetValue("", $item.Cmd)
        $ck.Dispose()
    }
}
$supKey.Dispose()

Write-Host "Registered ICTC Archive Cascade Submenu & Open With (HKCU) using $ExecutablePath"
