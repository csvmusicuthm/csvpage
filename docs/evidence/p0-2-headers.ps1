param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_-]{10,200}$')][string]$FileId)
$ErrorActionPreference = 'Stop'
$forms = [ordered]@{
  a = "https://lh3.googleusercontent.com/d/${FileId}=w1000"
  b = "https://drive.google.com/thumbnail?id=${FileId}&sz=w1000"
  c = "https://drive.google.com/uc?export=view&id=${FileId}"
}
foreach ($label in $forms.Keys) {
  "TEST $label — curl -IL, unauthenticated HEAD, no Cookie or Referer supplied"
  "UTC $([DateTime]::UtcNow.ToString('o'))"
  "INPUT $($forms[$label])"
  $lines = & curl.exe -IL --silent --show-error --max-time 40 --max-redirs 10 --proto '=https' --proto-redir '=https' --write-out "FINAL_URL %{url_effective}\nFINAL_STATUS %{http_code}\nFINAL_CONTENT_TYPE %{content_type}\n" $forms[$label] 2>&1
  $exitCode = $LASTEXITCODE
  # Keep only diagnostic headers; never retain Set-Cookie or Google request identifiers.
  $lines | Where-Object { "$_" -match '^(HTTP/|location:|content-type:|cross-origin-resource-policy:|access-control-allow-origin:|content-disposition:|referrer-policy:|FINAL_|curl:)' }
  "CURL_EXIT $exitCode"
  ''
}
