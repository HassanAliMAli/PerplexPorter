const http = require('http');
const WebSocket = require('ws');

async function cdpSend(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;
    const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, 10000);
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

  // Enable console logging
  await cdpSend(wsUrl, 'Log.enable', {});

  // Check console messages
  const checkConsole = `
    (function() {
      return JSON.stringify({
        errors: console.errors ? console.errors.slice(-5) : [],
        logs: console.logs ? console.logs.slice(-10) : []
      });
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: checkConsole, returnByValue: true });
    console.log('Console:', result.result ? result.result.value : 'no result');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();