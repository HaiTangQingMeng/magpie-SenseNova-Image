param(
    [string]$Repo = "HaiTangQingMeng/magpie-SenseNova-Image",
    [string]$Agents = "codex,claude,opencode,antigravity",
    [int]$StartupTimeout = 180,
    [int]$CallTimeout = 300,
    [string]$Ref = "",
    [string]$Magpie = "",
    [ValidateSet("auto", "bunx", "npx")]
    [string]$Launcher = "auto",
    [switch]$Force,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$serverName = "SenseNova-Image"

function Find-Magpie {
    param([string]$Explicit)

    if ($Explicit) {
        if (-not (Test-Path -LiteralPath $Explicit -PathType Leaf)) {
            throw "Magpie executable not found: $Explicit"
        }
        return (Resolve-Path -LiteralPath $Explicit).Path
    }

    $command = Get-Command magpie.exe -ErrorAction SilentlyContinue
    if ($command) {
        return $command.Source
    }

    $known = @(
        "C:\Softwares\magpie\magpie.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\magpie\magpie.exe")
    )
    foreach ($candidate in $known) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return $candidate
        }
    }

    throw "Could not find magpie.exe. Pass -Magpie <path>."
}

function Get-LibraryEntry {
    param(
        [string]$MagpiePath,
        [string]$Name,
        [int]$Attempts = 1
    )

    for ($attempt = 0; $attempt -lt $Attempts; $attempt += 1) {
        $oldPreference = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            $output = & $MagpiePath library mcp show $Name 2>&1 | Out-String
        } finally {
            $ErrorActionPreference = $oldPreference
        }
        if ($output.TrimStart().StartsWith("{")) {
            try {
                return ($output | ConvertFrom-Json)
            } catch {
                if ($attempt -eq ($Attempts - 1)) {
                    throw "Could not parse the Magpie library entry."
                }
            }
        }
        if ($attempt -lt ($Attempts - 1)) {
            Start-Sleep -Milliseconds 300
        }
    }
    return $null
}

if ($Launcher -eq "auto") {
    if (Get-Command bunx.exe -ErrorAction SilentlyContinue) {
        $Launcher = "bunx"
    } elseif (Get-Command npx.cmd -ErrorAction SilentlyContinue) {
        $Launcher = "npx"
    } else {
        throw "Neither bunx nor npx is on PATH. Install Bun or Node.js 20+."
    }
}

if ($Launcher -eq "bunx") {
    if (-not (Get-Command bunx.exe -ErrorAction SilentlyContinue)) {
        throw "bunx is not on PATH. Install Bun or use -Launcher npx."
    }
} else {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $node) {
        throw "Node.js 20 or newer is required for npx, but node.exe is not on PATH."
    }
    $nodeVersion = (& $node.Source --version).TrimStart("v")
    $nodeMajor = [int]($nodeVersion.Split(".")[0])
    if ($nodeMajor -lt 20) {
        throw "Node.js 20 or newer is required for npx; found $nodeVersion."
    }
    if (-not (Get-Command npx.cmd -ErrorAction SilentlyContinue)) {
        throw "npx is not on PATH. Install Node.js or use -Launcher bunx."
    }
}

$repoSpec = $Repo.Trim()
$repoSpec = $repoSpec -replace "^https?://github\.com/", ""
$repoSpec = $repoSpec -replace "^github:", ""
$repoSpec = $repoSpec -replace "\.git$", ""
$repoSpec = $repoSpec.Trim("/")
if ($repoSpec -notmatch "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$") {
    throw "Repo must look like owner/name or github:owner/name."
}

$packageSpec = "github:$repoSpec"
if ($Ref) {
    $packageSpec += "#$Ref"
}

$magpiePath = Find-Magpie -Explicit $Magpie
$existing = Get-LibraryEntry -MagpiePath $magpiePath -Name $serverName

if ($existing -and -not $Force) {
    throw "$serverName already exists in the Magpie library. " +
        "Use -Force to replace it with the syncable GitHub entry."
}

$launcherArgs = if ($Launcher -eq "bunx") {
    @("--bun", "-y", $packageSpec)
} else {
    @("-y", $packageSpec)
}
$addArgs = @(
    "library", "mcp", "add", $serverName, $Launcher,
    "agents=$Agents",
    "timeout=$StartupTimeout",
    "call-timeout=$CallTimeout",
    "--"
) + $launcherArgs

if ($DryRun) {
    Write-Output ("magpie path: {0}" -f $magpiePath)
    Write-Output ("command: {0} {1}" -f $magpiePath, ($addArgs -join " "))
    Write-Output ("package: {0}" -f $packageSpec)
    Write-Output ("launcher: {0}" -f $Launcher)
    Write-Output ("launcher args: {0}" -f ($launcherArgs -join " "))
    Write-Output ("sync: on (--local is not set)")
    return
}

if ($existing -and $Force) {
    & $magpiePath library mcp rm $serverName
    if ($LASTEXITCODE -ne 0) {
        throw "Could not remove the existing $serverName library entry."
    }
}

& $magpiePath @addArgs
if ($LASTEXITCODE -ne 0) {
    throw "Magpie failed to register $serverName."
}

$entry = Get-LibraryEntry -MagpiePath $magpiePath -Name $serverName -Attempts 15
if (-not $entry) {
    throw "Magpie did not write the $serverName library entry."
}
if ($entry.local -eq $true) {
    throw "The $serverName entry is marked local and will not sync."
}
if ($entry.command -ne $Launcher -or $entry.args -notcontains $packageSpec) {
    throw "The registered command does not use the GitHub $Launcher package."
}
if ($Launcher -eq "bunx" -and $entry.args -notcontains "--bun") {
    throw "The registered bunx command does not force the Bun runtime."
}

Write-Output ""
Write-Output "$serverName is registered as a syncable Magpie Library MCP."
Write-Output "  package: $packageSpec"
Write-Output "  agents:  $($entry.agents -join ', ')"
Write-Output "  command: $Launcher $($launcherArgs -join ' ')"
Write-Output ""
Write-Output "Turn on Magpie Library sync to carry this entry to other computers."
Write-Output "Each computer needs the same launcher on PATH, Magpie, and a SenseNova login."
Write-Output "Restart Codex and the other selected agents to reload the tool list."
