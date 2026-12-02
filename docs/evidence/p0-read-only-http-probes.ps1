param([Parameter(Mandatory=$true)][string]$Endpoint)
$ErrorActionPreference = 'Stop'
$parsedEndpoint = [uri]$Endpoint
if ($parsedEndpoint.Scheme -ne 'https' -or $parsedEndpoint.Host -ne 'script.google.com' -or $parsedEndpoint.AbsolutePath -notmatch '^/macros/s/[A-Za-z0-9_-]+/exec$' -or $parsedEndpoint.Query -or $parsedEndpoint.Fragment) {
    throw 'Expected a deployed Apps Script HTTPS /exec URL without query or fragment.'
}
# All requests use get_catalogue; its source path has no Sheet/Drive writes.
# No raw body, Google redirect query, cookie, request credential or secret is printed or saved.
$cases = @(
    @{ label = 'catalogue'; request = @{ action = 'get_catalogue' } },
    @{ label = 'business_error'; request = @{ action = 'get_catalogue'; _test_hook = 'business_error' } },
    @{ label = 'simulate_busy'; request = @{ action = 'get_catalogue'; _test_hook = 'simulate_busy' } },
    @{ label = 'throw_unhandled'; request = @{ action = 'get_catalogue'; _test_hook = 'throw_unhandled' } }
)
foreach ($case in $cases) {
    $payload = ConvertTo-Json -Compress -InputObject $case.request
    $combined = & curl.exe --silent --show-error --location --max-time 45 --header 'Content-Type: text/plain;charset=UTF-8' --header 'Origin: https://csv-test-page.pages.dev' --data-raw $payload --write-out '\n__P0_META__%{json}' $Endpoint
    $exit = $LASTEXITCODE
    $text = $combined -join "`n"
    $split = $text.LastIndexOf("`n__P0_META__")
    if ($split -lt 0) { Write-Output "$($case.label): curl exit $exit; no transport metadata"; continue }
    $body = $text.Substring(0, $split)
    $metadata = $text.Substring($split + "`n__P0_META__".Length) | ConvertFrom-Json
    $final = [uri]$metadata.url_effective
    $result = [ordered]@{
        case = $case.label; timestamp_utc = [DateTime]::UtcNow.ToString('o'); curl_exit = $exit
        http_status = $metadata.http_code; content_type = $metadata.content_type
        redirect_count = $metadata.num_redirects; final_host = $final.Host; final_path = $final.AbsolutePath
        classification = 'non-JSON'
    }
    if ($exit -ne 0) {
        $result.classification = 'transport failure / unknown outcome'
        ConvertTo-Json -Compress -InputObject $result
        continue
    }
    try {
        if ([string]::IsNullOrWhiteSpace($body)) { throw 'Empty body' }
        $parsed = $body | ConvertFrom-Json -ErrorAction Stop
        if ($parsed.ok -eq $true -and $null -ne $parsed.data) {
            $result.classification = 'success envelope'
            $items = @($parsed.data.items)
            $result.item_count = $items.Count
            $allowlist = 'available,image_url,name_en,name_zh,price_sen,sku_id'
            $result.exact_item_allowlist = @($items | Where-Object { ($_.PSObject.Properties.Name | Sort-Object) -join ',' -ne $allowlist }).Count -eq 0
            $result.integer_sen = @($items | Where-Object { $_.price_sen -isnot [long] -and $_.price_sen -isnot [int] }).Count -eq 0
        } elseif ($parsed.ok -eq $false -and $null -ne $parsed.error) {
            $result.classification = 'business error envelope'
            $result.error_code = $parsed.error.code
            $result.has_error_message = $parsed.error.message -is [string]
            $result.has_error_detail = $null -ne $parsed.error.detail
        } else { $result.classification = 'JSON with unexpected envelope' }
    } catch { $result.classification = if ($body -match '(?i)<(?:!doctype|html)') { 'HTML / unknown outcome' } else { 'non-JSON / unknown outcome' } }
    ConvertTo-Json -Compress -InputObject $result
}
