#Requires -Version 5.1
<#
.SYNOPSIS
  One-shot: new EcomSniper unpack + your IMPORTANT overlays, auto-wired.

.EXAMPLE
  Drag the new unpacked folder onto UPDATE-FROM-VENDOR.bat
  or:  .\update-from-vendor.ps1 "C:\Users\You\Desktop\44.5"
#>
param(
  [Parameter(Mandatory = $false, Position = 0)]
  [string]$NewVendorPath
)

$ErrorActionPreference = 'Stop'

function Write-Step($msg) { Write-Host "  → $msg" -ForegroundColor Cyan }
function Write-Ok($msg) { Write-Host "  ✓ $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "  ! $msg" -ForegroundColor Yellow }

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  $enc = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Text, $enc)
}

$ImportantDir = $PSScriptRoot
$SourceProject = Split-Path -Parent $ImportantDir

if (-not $NewVendorPath) {
  Write-Host ''
  Write-Host 'EcomSniper overlay updater' -ForegroundColor White
  Write-Host 'Paste path to the NEW unpacked extension (folder with manifest.json):' -ForegroundColor Gray
  Write-Host ''
  $NewVendorPath = Read-Host 'New vendor folder'
}

$NewVendorPath = $NewVendorPath.Trim().Trim('"')
if (-not (Test-Path -LiteralPath $NewVendorPath)) {
  throw "Folder not found: $NewVendorPath"
}
$NewVendorPath = (Resolve-Path -LiteralPath $NewVendorPath).Path
$manifestPath = Join-Path $NewVendorPath 'manifest.json'
if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw 'No manifest.json there. Unzip the CRX/ZIP first, then point at that folder.'
}
if ($NewVendorPath -eq $SourceProject) {
  throw 'Point at a DIFFERENT folder (fresh 44.5 unpack), not this project.'
}

Write-Host ''
Write-Host "Overlays from: $ImportantDir" -ForegroundColor DarkGray
Write-Host "Install into:  $NewVendorPath" -ForegroundColor DarkGray
Write-Host ''

# --- 1) Copy overlays + stubs ---
Write-Step 'Copying IMPORTANT/ + AGENTS.md + .cursor'
$destImportant = Join-Path $NewVendorPath 'IMPORTANT'
if (Test-Path -LiteralPath $destImportant) {
  Remove-Item -LiteralPath $destImportant -Recurse -Force
}
Copy-Item -LiteralPath $ImportantDir -Destination $destImportant -Recurse -Force

$srcAgents = Join-Path $SourceProject 'AGENTS.md'
if (Test-Path -LiteralPath $srcAgents) {
  Copy-Item -LiteralPath $srcAgents -Destination (Join-Path $NewVendorPath 'AGENTS.md') -Force
}

$srcCursor = Join-Path $SourceProject '.cursor'
$dstCursor = Join-Path $NewVendorPath '.cursor'
if (Test-Path -LiteralPath $srcCursor) {
  if (Test-Path -LiteralPath $dstCursor) {
    Remove-Item -LiteralPath $dstCursor -Recurse -Force
  }
  Copy-Item -LiteralPath $srcCursor -Destination $dstCursor -Recurse -Force
}
Write-Ok 'Overlays copied'

# --- 2) bootstrap → bg_*.js ---
Write-Step 'Patching bootstrap.js'
$bgFiles = @(Get-ChildItem -LiteralPath $NewVendorPath -Filter 'bg_*.js' -File -ErrorAction SilentlyContinue)
$bootPath = Join-Path $destImportant 'overlays\bg\bootstrap.js'
if ($bgFiles.Count -eq 0) {
  Write-Warn 'No bg_*.js at root — check bootstrap.js by hand'
} else {
  $bgName = $bgFiles[0].Name
  $boot = @"
// Overlay service-worker bootstrap.
// Loads our overlays first, then the vendor background script untouched.
importScripts('ungate.js');
importScripts('openai-title.js');
importScripts('product-hunter-return.js');
importScripts('side-panel.js');
importScripts('discord-reminder.js');
importScripts('hunt-chrome.js');
importScripts('../competitor-cloner/background.js');
importScripts('../../../$bgName');
"@
  Write-Utf8NoBom $bootPath $boot
  Write-Ok "bootstrap → $bgName"
}

# --- 3) Manifest (surgical; backup first) ---
Write-Step 'Wiring manifest.json'
$bak = Join-Path $NewVendorPath 'manifest.json.vendor-bak'
Copy-Item -LiteralPath $manifestPath -Destination $bak -Force
$raw = [System.IO.File]::ReadAllText($manifestPath)

$swTarget = '"service_worker": "IMPORTANT/overlays/bg/bootstrap.js"'
if ($raw -match '"service_worker"\s*:\s*"[^"]*"') {
  $raw = [regex]::Replace($raw, '"service_worker"\s*:\s*"[^"]*"', $swTarget)
} else {
  Write-Warn 'No service_worker key found — add bootstrap path manually'
}

if ($raw -notmatch 'IMPORTANT/overlays/content/ungate\.js') {
  $ungateBlock = @'
    {
      "matches": [
        "<all_urls>"
      ],
      "js": [
        "IMPORTANT/overlays/content/ungate.js"
      ],
      "run_at": "document_start",
      "all_frames": true
    },
'@
  if ($raw -match '"content_scripts"\s*:\s*\[') {
    $raw = [regex]::Replace(
      $raw,
      '("content_scripts"\s*:\s*\[)',
      ('$1' + "`r`n" + $ungateBlock),
      1
    )
    Write-Ok 'Inserted document_start ungate content_script'
  } else {
    Write-Warn 'No content_scripts array — add ungate manually'
  }
} else {
  Write-Ok 'ungate already referenced in manifest'
}

if ($raw -notmatch 'IMPORTANT/overlays/content/chatgpt-autofill\.js') {
  $chatgptBlock = @'
    {
      "matches": [
        "https://chatgpt.com/*",
        "https://chat.openai.com/*"
      ],
      "js": [
        "IMPORTANT/overlays/shared/constants.js",
        "IMPORTANT/overlays/content/chatgpt-autofill.js"
      ],
      "run_at": "document_idle"
    },
'@
  if ($raw -match '"content_scripts"\s*:\s*\[') {
    $raw = [regex]::Replace(
      $raw,
      '("content_scripts"\s*:\s*\[)',
      ('$1' + "`r`n" + $chatgptBlock),
      1
    )
    Write-Ok 'Inserted ChatGPT autofill content_script'
  } else {
    Write-Warn 'No content_scripts array — add chatgpt-autofill manually'
  }
} else {
  Write-Ok 'chatgpt-autofill already in manifest'
}

# Prepend opti-title on Amazon DP content_scripts js arrays (if missing)
if ($raw -notmatch 'IMPORTANT/overlays/content/opti-title\.js') {
  $optiNeedle = '"IMPORTANT/overlays/content/opti-title.js",'
  $ungateNeedle = '"IMPORTANT/overlays/content/ungate.js",'
  # Insert after first amazon.com/*dp* match block's "js": [
  $pattern = '(?s)("\*://\*\.amazon\.com/\*dp\*".{0,800}?"js"\s*:\s*\[)'
  if ($raw -match $pattern) {
    $raw = [regex]::Replace(
      $raw,
      $pattern,
      ('$1' + "`r`n        " + $ungateNeedle + "`r`n        " + $optiNeedle),
      1
    )
    Write-Ok 'Prepended ungate + opti-title on Amazon DP scripts'
  } else {
    Write-Warn 'Could not find Amazon DP content_scripts js — add opti-title.js manually if needed'
  }
} else {
  Write-Ok 'opti-title already in manifest'
}

Write-Utf8NoBom $manifestPath $raw
Write-Ok 'manifest saved (backup: manifest.json.vendor-bak)'

$clonerWire = Join-Path $destImportant 'wire-competitor-cloner.ps1'
if (Test-Path -LiteralPath $clonerWire) {
  & $clonerWire $NewVendorPath
  Write-Ok 'Competitor Cloner content scripts wired'
}

# --- 4) HTML hooks (find by page content; hashed folders may rename) ---
function Ensure-Link([string]$html, [string]$href) {
  if ($html -like "*$href*") { return $html }
  $tag = "  <link rel=`"stylesheet`" href=`"$href`">"
  if ($html -match '</head>') {
    return $html -replace '</head>', ($tag + "`r`n</head>")
  }
  return $tag + "`r`n" + $html
}

function Ensure-Script([string]$html, [string]$src) {
  if ($html -like "*$src*") { return $html }
  $tag = "    <script src=`"$src`"></script>"
  if ($html -match '</body>') {
    return $html -replace '</body>', ($tag + "`r`n</body>")
  }
  return $html + "`r`n" + $tag
}

Write-Step 'Hooking popup + Competitor Research + Bulk Poster + Product Hunter HTML'
$htmlFiles = Get-ChildItem -LiteralPath $NewVendorPath -Filter '*.html' -Recurse -File -ErrorAction SilentlyContinue
$popup = $null
$competitor = $null
$bulkPoster = $null
$priceTracker = $null
$productHunter = $null
foreach ($f in $htmlFiles) {
  if ($f.FullName -like '*\IMPORTANT\*') { continue }
  $t = [System.IO.File]::ReadAllText($f.FullName)
  if (-not $popup -and ($t -match 'open_competitor_research' -or ($t -match 'Bulk List Feature' -and $t -match 'open_bulk_lister'))) {
    $popup = $f
  }
  if (-not $competitor -and ($t -match 'id="competitorInput"' -or $t -match 'Competitor x Scanner')) {
    $competitor = $f
  }
  if (-not $bulkPoster -and ($t -match 'id="amazon-links"' -and $t -match 'Bulk Poster Settings')) {
    $bulkPoster = $f
  }
  if (-not $priceTracker -and ($t -match 'id="start_tracking"' -and $t -match 'tracking_filters_title')) {
    $priceTracker = $f
  }
  if (-not $productHunter -and ($t -match 'id="searchTerms"' -and $t -match 'id="productTable"' -and $t -match 'Product')) {
    $productHunter = $f
  }
}

if ($popup) {
  $html = [System.IO.File]::ReadAllText($popup.FullName)
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/openai-key.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/paste-toast.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/popup-simplify.css'
  $html = Ensure-Script $html '../IMPORTANT/overlays/content/ungate.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/openai-key.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/paste-toast.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/popup-simplify.js'
  Write-Utf8NoBom $popup.FullName $html
  $rel = $popup.FullName.Substring($NewVendorPath.Length + 1)
  Write-Ok "popup → $rel"
} else {
  Write-Warn 'popup.html not found by content scan'
}

if ($competitor) {
  $html = [System.IO.File]::ReadAllText($competitor.FullName)
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/paste-toast.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/competitor-dashboard.css'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/paste-toast.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/competitor-dashboard.js'
  Write-Utf8NoBom $competitor.FullName $html
  $rel = $competitor.FullName.Substring($NewVendorPath.Length + 1)
  Write-Ok "competitor → $rel"
} else {
  Write-Warn 'Competitor Research HTML not found by content scan'
}

if ($bulkPoster) {
  $html = [System.IO.File]::ReadAllText($bulkPoster.FullName)
  $html = Ensure-Link $html '../IMPORTANT/overlays/content/bulk-poster.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/paste-toast.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/shared/celebrate.css'
  $html = Ensure-Script $html '../IMPORTANT/overlays/shared/constants.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/shared/celebrate.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/content/bulk-poster.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/paste-toast.js'
  Write-Utf8NoBom $bulkPoster.FullName $html
  $rel = $bulkPoster.FullName.Substring($NewVendorPath.Length + 1)
  Write-Ok "bulk poster → $rel"
} else {
  Write-Warn 'Bulk Poster HTML not found by content scan'
}

if ($priceTracker) {
  $html = [System.IO.File]::ReadAllText($priceTracker.FullName)
  $html = Ensure-Link $html '../IMPORTANT/overlays/content/price-tracker.css'
  $html = Ensure-Script $html '../IMPORTANT/overlays/content/price-tracker.js'
  Write-Utf8NoBom $priceTracker.FullName $html
  $rel = $priceTracker.FullName.Substring($NewVendorPath.Length + 1)
  Write-Ok "price tracker → $rel"
} else {
  Write-Warn 'Price Tracker HTML not found by content scan'
}

if ($productHunter) {
  $html = [System.IO.File]::ReadAllText($productHunter.FullName)
  $html = Ensure-Link $html '../IMPORTANT/overlays/content/product-hunter.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/popup/paste-toast.css'
  $html = Ensure-Link $html '../IMPORTANT/overlays/shared/celebrate.css'
  $html = Ensure-Script $html '../IMPORTANT/overlays/shared/constants.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/content/product-hunter.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/shared/celebrate.js'
  $html = Ensure-Script $html '../IMPORTANT/overlays/popup/paste-toast.js'
  Write-Utf8NoBom $productHunter.FullName $html
  $rel = $productHunter.FullName.Substring($NewVendorPath.Length + 1)
  Write-Ok "product hunter → $rel"
} else {
  Write-Warn 'Product Hunter HTML not found by content scan'
}

Write-Host ''
Write-Host 'DONE — almost zero headache.' -ForegroundColor Green
Write-Host ''
Write-Host 'Load / reload this folder in Chrome:' -ForegroundColor White
Write-Host "  $NewVendorPath" -ForegroundColor Yellow
Write-Host ''
Write-Host 'chrome://extensions → Load unpacked (or Reload)' -ForegroundColor Gray
Write-Host 'Quick check: unlock, Opti titles, paste toast, More Options' -ForegroundColor Gray
Write-Host ''
