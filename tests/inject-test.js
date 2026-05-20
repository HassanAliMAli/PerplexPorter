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

  // Read content script
  const contentJs = fs.readFileSync('./perplexity-exporter/content.js', 'utf8');

  // Inject content script
  console.log('Injecting content script...');
  const injectResult = await cdpSend(wsUrl, 'Page.addScriptToEvaluateOnNewDocument', { script: contentJs });
  console.log('Inject result:', injectResult);

  // Wait a bit and check if chrome.runtime is available
  await new Promise(r => setTimeout(r, 1000));

  const checkCode = `
    (function() {
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
          return 'chrome.runtime available: ' + chrome.runtime.id;
        }
        return 'chrome.runtime NOT available';
      } catch(e) {
        return 'Error: ' + e.message;
      }
    })()
  `;

  const checkResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: checkCode, returnByValue: true });
  console.log('Check result:', checkResult.result ? checkResult.result.value : 'none');
}

main();