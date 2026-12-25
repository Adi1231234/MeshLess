# Undoes an install that failed on a PC without the service: what it made goes, and what was there before
# (a kept key, a program without its service) stays. A failed update has an undo of its own (swap.ps1).

# The folders of MeshLess and what lies in them, as they are now.
function Get-PipeFootprint {
    foreach ($folder in $PipeHome, $MeshLessData) {
        if (-not (Test-Path -LiteralPath $folder)) { continue }
        $folder
        Get-ChildItem -LiteralPath $folder -Force | ForEach-Object FullName
    }
}

# $Before is Get-PipeFootprint's answer from before the install, and $Update its folder, which holds the
# earlier program and scripts. The service goes first, while its program is here: when Windows refuses,
# the files it needs stay. Whatever fails here must not hide why the install failed.
function Undo-PipeInstall([string[]] $Before, [string] $Update) {
    try {
        Remove-PipeService
        if ($Update) { Copy-Item "$Update\old\*" $PipeHome -Force }
        foreach ($path in @(Get-PipeFootprint)) {
            if ($path -notin $Before -and (Test-Path -LiteralPath $path)) { Remove-Item -LiteralPath $path -Recurse -Force }
        }
    } catch { Write-Warning "Not everything this install made could be removed: $_" }
}
