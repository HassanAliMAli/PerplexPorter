const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');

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

  // Test XHR directly in the page context
  const testXHR = `
    (function() {
      var results = {};
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send(JSON.stringify({limit: 5, offset: 0, ascending: false}));
        var data = JSON.parse(xhr.responseText);
        results.offset0 = data.length;
        results.firstTitle = data[0] ? data[0].title : 'none';
      } catch(e) {
        results.error = e.message;
      }

      try {
        var xhr2 = new XMLHttpRequest();
        xhr2.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
        xhr2.setRequestHeader('Content-Type', 'application/json');
        xhr2.send(JSON.stringify({limit: 5, offset: 800, ascending: false}));
        var data2 = JSON.parse(xhr2.responseText);
        results.offset800 = data2.length;
      } catch(e) {
        results.offset800_error = e.message;
      }

      return JSON.stringify(results);
    })()
  `;

  const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testXHR, returnByValue: true });
  console.log('XHR Test Results:');
  console.log(result.result ? result.result.value : 'none');
}

main();