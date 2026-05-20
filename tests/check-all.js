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

  // Test list_ask_threads with higher limits and offsets
  const offsets = [0, 100, 200, 292, 300, 400, 500, 600, 700, 800];
  
  console.log('Testing list_ask_threads API:');
  for (const offset of offsets) {
    const test = `
      (function() {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send(JSON.stringify({limit: 100, offset: ${offset}, ascending: false}));
        if (xhr.status === 200) {
          var data = JSON.parse(xhr.responseText);
          return 'Offset ' + ${offset} + ': ' + data.length + ' threads';
        }
        return 'Status: ' + xhr.status;
      })()
    `;

    try {
      const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
      console.log(result.result ? result.result.value : 'error');
    } catch(e) {
      console.log('Error at offset', offset, ':', e.message);
    }
  }
}

main();