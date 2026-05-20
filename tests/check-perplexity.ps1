function Get-CDPResponse {
    param([string]$Url, [string]$Method="GET", [string]$Body=$null)
    
    $params = @{
        Uri = $Url
        Method = $Method
        ContentType = "application/json"
        TimeoutSec = 10
    }
    if ($Body) { $params.Body = $Body }
    
    try {
        return Invoke-RestMethod @params -UseBasicParsing
    } catch {
        return $_.Exception.Message
    }
}

# Get Perplexity tab
$sessions = Invoke-RestMethod -Uri "http://localhost:9222/json" -UseBasicParsing
$perpTab = $sessions | Where-Object { $_.type -eq "page" -and $_.url -like "*perplexity*" } | Select-Object -First 1

Write-Output "=== Current Page ==="
Write-Output "URL: $($perpTab.url)"
Write-Output "Title: $($perpTab.title)"
Write-Output ""

# Enable network tracking
$enableNet = Invoke-RestMethod -Uri "http://localhost:9222/json/session/$($perpTab.id)" -Method POST -Body '{"id":1,"method":"Network.enable"}' -ContentType "application/json" -UseBasicParsing
Write-Output "Network tracking enabled"

# Try to get thread list via API
Write-Output ""
Write-Output "=== Testing Perplexity API ==="

$apiBody = '{"limit":10,"offset":0,"ascending":false,"search_term":"","exclude_asi":false}'
$response = Invoke-RestMethod -Uri "https://www.perplexity.ai/rest/thread/list_ask_threads?version=2.18&source=default" -Method POST -Body $apiBody -ContentType "application/json" -UseBasicParsing

if ($response -is [array]) {
    Write-Output "API returned $($response.Count) threads"
    if ($response.Count -gt 0) {
        Write-Output "First thread: $($response[0].title)"
    }
} else {
    Write-Output "Response: $response"
}

# Try with offset=300
Write-Output ""
Write-Output "=== Testing offset=300 ==="
$apiBody300 = '{"limit":10,"offset":300,"ascending":false,"search_term":"","exclude_asi":false}'
$response300 = Invoke-RestMethod -Uri "https://www.perplexity.ai/rest/thread/list_ask_threads?version=2.18&source=default" -Method POST -Body $apiBody300 -ContentType "application/json" -UseBasicParsing
if ($response300 -is [array]) {
    Write-Output "API offset=300 returned $($response300.Count) threads"
} else {
    Write-Output "Response: $response300"
}