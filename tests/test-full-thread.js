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

  // Get a thread with multiple messages
  const test = `
    (function() {
      // Try different API endpoint for full content
      var xhr = new XMLHttpRequest();
      xhr.open('GET', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send();
      
      if (xhr.status === 200) {
        var data = JSON.parse(xhr.responseText);
        return JSON.stringify({
          entries_count: data.entries ? data.entries.length : 0,
          has_content: !!data.content,
          keys: Object.keys(data).slice(0, 20)
        }, null, 2);
      }
      return 'Status: ' + xhr.status + ', ' + xhr.responseText.slice(0, 200);
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
    console.log('Full thread API response:');
    console.log(result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();