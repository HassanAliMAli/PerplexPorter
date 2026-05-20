function Invoke-CDP {
    param(
        [string]$SessionId,
        [string]$Method,
        [string]$Params = "{}"
    )
    
    $body = @{
        id = 1
        method = $Method
        params = $Params | ConvertFrom-Json
    } | ConvertTo-Json -Depth 10
    
    $response = Invoke-RestMethod -Uri "http://localhost:9222/json/session/$SessionId" `
        -Method POST `
        -Body $body `
        -ContentType "application/json" `
        -TimeoutSec 5
    
    return $response
}

# Get sessions
$sessions = Invoke-RestMethod -Uri "http://localhost:9222/json" -UseBasicParsing

# Find Perplexity page
$perpTab = $sessions | Where-Object { $_.type -eq "page" -and $_.url -like "*perplexity*" } | Select-Object -First 1

if ($perpTab) {
    Write-Output "Found Perplexity tab: $($perpTab.title)"
    Write-Output "URL: $($perpTab.url)"
    
    # Try to navigate to library
    $navigate = Invoke-RestMethod -Uri "http://localhost:9222/json/session/$($perpTab.id)" -Method POST -Body '{"id":1,"method":"Page.navigate","params":{"url":"https://www.perplexity.ai/library"}}' -ContentType "application/json" -TimeoutSec 10
    Write-Output "Navigation result: $navigate"
    
    Start-Sleep -Seconds 3
    
    # Get updated tab info
    $sessions2 = Invoke-RestMethod -Uri "http://localhost:9222/json" -UseBasicParsing
    $perpTab2 = $sessions2 | Where-Object { $_.type -eq "page" -and $_.url -like "*perplexity*" } | Select-Object -First 1
    Write-Output "After navigation - URL: $($perpTab2.url)"
} else {
    Write-Output "No Perplexity tab found"
    $sessions | ForEach-Object { Write-Output "  - $($_.title): $($_.url)" }
}