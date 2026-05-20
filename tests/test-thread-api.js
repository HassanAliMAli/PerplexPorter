const http = require('http');
const WebSocket = require('ws');

async function cdpSend(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;
    const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, 15000);
    ws.on('open', () => { ws.send(JSON.stringify({ id: msgId, method, params })); });
    ws.on('message', (data) => {
      const resp = JSON.parse(data);
      if (resp.id === msgId) { clearTimeout(timer); ws.close(); resolve(resp.result); }
    });
    ws.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

async function main() {
  const tabsReq = await new Promise((r, e) => {
    http.get('http://localhost:9222/json', (res) => {
      let data = ''; res.on('data', chunk => data += chunk); res.on('end', () => r(JSON.parse(data)));
    }).on('error', e);
  });

  const perpTab = tabsReq.find(t => t.type === 'page' && t.url.includes('perplexity'));
  if (!perpTab) { console.log('No Perplexity tab'); return; }
  console.log('Tab:', perpTab.url);

  const wsUrl = perpTab.webSocketDebuggerUrl;

  // Test different thread API URL formats
  const test = `
    (function() {
      var results = {};
      
      // Try version with source param
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18&source=default', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send();
        
        if (xhr.status === 200) {
          var data = JSON.parse(xhr.responseText);
          results.status1 = 'OK';
          results.entries1 = data.entries ? data.entries.length : 0;
        } else {
          results.status1 = 'HTTP ' + xhr.status;
        }
      } catch(e) {
        results.error1 = e.message;
      }
      
      // Try POST method
      try {
        var xhr2 = new XMLHttpRequest();
        xhr2.open('POST', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18&source=default', false);
        xhr2.setRequestHeader('Content-Type', 'application/json');
        xhr2.send('{}');
        
        if (xhr2.status === 200) {
          var data2 = JSON.parse(xhr2.responseText);
          results.status2 = 'OK';
          results.entries2 = data2.entries ? data2.entries.length : 0;
        } else {
          results.status2 = 'HTTP ' + xhr2.status + ', ' + xhr2.responseText.slice(0, 100);
        }
      } catch(e) {
        results.error2 = e.message;
      }
      
      return JSON.stringify(results, null, 2);
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
    console.log('Thread API format tests:');
    console.log(result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();