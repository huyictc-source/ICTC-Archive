$ErrorActionPreference = "Stop"

$hkcu = [Microsoft.Win32.Registry]::CurrentUser
$subKeys = @(
    "Software\Classes\*\shell\ICTCArchive.Compress",
    "Software\Classes\Directory\shell\ICTCArchive.Compress",
    "Software\Classes\Applications\ictc-archive.exe"
)

foreach ($ext in @(".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".zst", ".zstd", ".tzst")) {
    $subKeys += "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive"
    $subKeys += "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.Open"
    $subKeys += "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractSmart"
    $subKeys += "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractHere"
    $subKeys += "Software\Classes\SystemFileAssociations\$ext\shell\ICTCArchive.ExtractFolder"
}

foreach ($k in $subKeys) {
    $hkcu.DeleteSubKeyTree($k, $false)
}

Write-Host "Removed ICTC Archive per-user Explorer context menu entries from HKCU."
