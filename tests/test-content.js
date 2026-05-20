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
  console.log('Tab ID:', perpTab.id);

  const wsUrl = perpTab.webSocketDebuggerUrl;

  // Get page errors
  const getErrors = `
    (function() {
      return document.querySelector('#console') ? document.querySelector('#console').innerText : 'No errors div found';
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: getErrors, returnByValue: true });
    console.log('Page errors:', result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error getting errors:', e.message);
  }

  // Try calling ping on content script
  const pingCode = `
    (function() {
      if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage({ action: 'ping' }, function(response) {
          console.log('PING RESPONSE:', response);
          return response;
        });
      } else {
        return 'chrome.runtime not available';
      }
    })()
  `;

  try {
    const pingResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: pingCode, returnByValue: true });
    console.log('Ping result:', pingResult.result ? pingResult.result.value : 'none');
  } catch(e) {
    console.log('Ping error:', e.message);
  }
}

main();