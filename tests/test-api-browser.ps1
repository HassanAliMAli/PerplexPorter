# This script runs JavaScript in the browser to make API calls

$sessions = Invoke-RestMethod -Uri "http://localhost:9222/json" -UseBasicParsing
$perpTab = $sessions | Where-Object { $_.type -eq "page" -and $_.url -like "*perplexity*" } | Select-Object -First 1

if (-not $perpTab) {
    Write-Output "No Perplexity tab found"
    exit
}

Write-Output "Tab ID: $($perpTab.id)"
Write-Output "URL: $($perpTab.url)"

# Create a function to call the API from within the browser context
$jsCode = @"
(async () => {
    // Test API call from within authenticated session
    try {
        const response = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                limit: 10,
                offset: 0,
                ascending: false,
                search_term: '',
                exclude_asi: false
            })
        });
        
        const data = await response.json();
        console.log('API Response length:', data.length);
        console.log('First thread:', data[0] ? data[0].title : 'none');
        
        // Try with offset 300
        const response2 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                limit: 10,
                offset: 300,
                ascending: false,
                search_term: '',
                exclude_asi: false
            })
        });
        
        const data2 = await response2.json();
        console.log('API offset=300 Response length:', data2.length);
        console.log('First thread offset=300:', data2[0] ? data2[0].title : 'none');
        
        return { count0: data.length, count300: data2.length };
    } catch (e) {
        console.error('Error:', e.message);
        return { error: e.message };
    }
})();
"@

$jsJson = $jsCode | ConvertTo-Json -Depth 10

$response = Invoke-RestMethod -Uri "http://localhost:9222/json/session/$($perpTab.id)/eval" `
    -Method POST `
    -Body "{\"id\":1,\"method\":\"Runtime.evaluate\",\"params\":{\"expression\":$jsJson,\"returnByValue\":true}}" `
    -ContentType "application/json" `
    -UseBasicParsing

Write-Output ""
Write-Output "=== Results ==="
if ($response.result.result) {
    $result = $response.result.result
    if ($result.description) {
        Write-Output $result.description
    }
    if ($result.value) {
        Write-Output "Result: $($result.value)"
    }
}