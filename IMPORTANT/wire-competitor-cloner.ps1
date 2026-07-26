#Requires -Version 5.1
param(
  [Parameter(Mandatory = $false, Position = 0)]
  [string]$ProjectPath = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
$ProjectPath = (Resolve-Path -LiteralPath $ProjectPath).Path
$manifestPath = Join-Path $ProjectPath 'manifest.json'
if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw "No manifest.json found in $ProjectPath"
}

$raw = [System.IO.File]::ReadAllText($manifestPath)
$marker = 'IMPORTANT/overlays/competitor-cloner/draft_worker.js'
if ($raw.Contains($marker)) {
  Write-Host 'Competitor Cloner manifest wiring already present.'
  exit 0
}

$entries = @'
    {
      "matches": [
        "*://*.ebay.com/lstng*", "*://*.ebay.ca/lstng*", "*://*.ebay.co.uk/lstng*",
        "*://*.ebay.com.au/lstng*", "*://*.ebay.de/lstng*", "*://*.ebay.fr/lstng*",
        "*://*.ebay.it/lstng*", "*://*.ebay.es/lstng*", "*://*.ebay.nl/lstng*",
        "*://*.ebay.com/sl/list*", "*://*.ebay.ca/sl/list*", "*://*.ebay.co.uk/sl/list*",
        "*://*.ebay.com.au/sl/list*", "*://*.ebay.de/sl/list*", "*://*.ebay.fr/sl/list*",
        "*://*.ebay.it/sl/list*", "*://*.ebay.es/sl/list*", "*://*.ebay.nl/sl/list*",
        "*://*.ebay.com/smart/create*", "*://*.ebay.ca/smart/create*", "*://*.ebay.co.uk/smart/create*",
        "*://bulksell.ebay.com/ws/*", "*://bulksell.ebay.ca/ws/*", "*://bulksell.ebay.co.uk/ws/*",
        "https://bulkedit.ebay.com/msku?draftId=*"
      ],
      "js": [
        "IMPORTANT/overlays/competitor-cloner/support/tracker_sku.js",
        "IMPORTANT/overlays/competitor-cloner/draft_sku_session.js",
        "IMPORTANT/overlays/competitor-cloner/draft_worker.js",
        "IMPORTANT/overlays/competitor-cloner/sku_status_widget.js"
      ],
      "run_at": "document_start"
    },
    {
      "matches": [
        "https://www.ebay.com/itm/*", "https://www.ebay.ca/itm/*", "https://www.ebay.co.uk/itm/*",
        "https://www.ebay.com.au/itm/*", "https://www.ebay.de/itm/*", "https://www.ebay.fr/itm/*",
        "https://www.ebay.it/itm/*", "https://www.ebay.es/itm/*", "https://www.ebay.nl/itm/*"
      ],
      "js": [
        "IMPORTANT/overlays/competitor-cloner/support/tracker_sku.js",
        "IMPORTANT/overlays/competitor-cloner/item_scrape.js"
      ],
      "run_at": "document_start"
    },
    {
      "matches": [
        "https://www.ebay.com/sch/i.html*", "https://www.ebay.ca/sch/i.html*",
        "https://www.ebay.co.uk/sch/i.html*", "https://www.ebay.com.au/sch/i.html*",
        "https://www.ebay.de/sch/i.html*", "https://www.ebay.fr/sch/i.html*",
        "https://www.ebay.it/sch/i.html*", "https://www.ebay.es/sch/i.html*",
        "https://www.ebay.nl/sch/i.html*"
      ],
      "js": ["IMPORTANT/overlays/competitor-cloner/search_scan.js"],
      "run_at": "document_idle"
    },
    {
      "matches": [
        "https://www.ebay.com/bin/purchaseHistory?item=*", "https://www.ebay.ca/bin/purchaseHistory?item=*",
        "https://www.ebay.co.uk/bin/purchaseHistory?item=*", "https://www.ebay.com.au/bin/purchaseHistory?item=*",
        "https://www.ebay.de/bin/purchaseHistory?item=*", "https://www.ebay.fr/bin/purchaseHistory?item=*",
        "https://www.ebay.it/bin/purchaseHistory?item=*", "https://www.ebay.es/bin/purchaseHistory?item=*",
        "https://www.ebay.nl/bin/purchaseHistory?item=*"
      ],
      "js": ["IMPORTANT/overlays/competitor-cloner/sold_history.js"],
      "run_at": "document_start"
    },
    {
      "matches": [
        "https://www.ebay.com/sl/success*", "https://www.ebay.ca/sl/success*",
        "https://www.ebay.co.uk/sl/success*", "https://www.ebay.com.au/sl/success*",
        "https://www.ebay.de/sl/success*", "https://www.ebay.fr/sl/success*",
        "https://www.ebay.it/sl/success*", "https://www.ebay.es/sl/success*",
        "https://www.ebay.nl/sl/success*"
      ],
      "js": ["IMPORTANT/overlays/competitor-cloner/publish_watcher.js"],
      "run_at": "document_start"
    },
    {
      "matches": [
        "https://www.ebay.com/sh/lst/active*", "https://www.ebay.ca/sh/lst/active*",
        "https://www.ebay.co.uk/sh/lst/active*", "https://www.ebay.com.au/sh/lst/active*",
        "https://www.ebay.de/sh/lst/active*", "https://www.ebay.fr/sh/lst/active*",
        "https://www.ebay.it/sh/lst/active*", "https://www.ebay.es/sh/lst/active*"
      ],
      "js": ["IMPORTANT/overlays/competitor-cloner/active_listings.js"],
      "run_at": "document_idle"
    },
'@

$pattern = '("content_scripts"\s*:\s*\[)'
if ($raw -notmatch $pattern) {
  throw 'No content_scripts array found in manifest.json'
}

$backup = Join-Path $ProjectPath 'manifest.json.pre-competitor-cloner.bak'
Copy-Item -LiteralPath $manifestPath -Destination $backup -Force
$patched = [regex]::Replace($raw, $pattern, ('$1' + "`r`n" + $entries), 1)

try {
  $null = $patched | ConvertFrom-Json
} catch {
  throw "Generated manifest is invalid; original remains unchanged. $($_.Exception.Message)"
}

$encoding = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($manifestPath, $patched, $encoding)
Write-Host 'Competitor Cloner content scripts wired successfully.'
