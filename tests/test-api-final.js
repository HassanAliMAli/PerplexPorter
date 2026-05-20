const http = require('http');
const WebSocket = require('ws');

async function cdpSend(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;

    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('timeout'));
    }, 15000);

    ws.on('open', () => {
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });

    ws.on('message', (data) => {
      const resp = JSON.parse(data);
      if (resp.id === msgId) {
        clearTimeout(timer);
        ws.close();
        resolve(resp.result);
      }
    });

    ws.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

async function main() {
  const tabsReq = await new Promise((r, e) => {
    http.get('http://localhost:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => r(JSON.parse(data)));
    }).on('error', e);
  });

  const perpTab = tabsReq.find(t => t.type === 'page' && t.url.includes('perplexity'));
  if (!perpTab) {
    console.log('No Perplexity tab found');
    return;
  }
  console.log('Tab URL:', perpTab.url);

  const wsUrl = perpTab.webSocketDebuggerUrl;

  // Test multiple offsets
  const offsets = [0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
  
  for (const offset of offsets) {
    const apiTest = `
      (function() {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send(JSON.stringify({limit: 10, offset: ${offset}, ascending: false}));
        if (xhr.status === 200) {
          try {
            var data = JSON.parse(xhr.responseText);
            return data.length;
          } catch(e) {
            return 'parse error';
          }
        }
        return 'status ' + xhr.status;
      })()
    `;

    try {
      const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: apiTest, returnByValue: true });
      const count = result.result ? result.result.value : 'no result';
      console.log(`Offset ${offset}: ${count} threads`);
    } catch(e) {
      console.log(`Offset ${offset}: error - ${e.message}`);
    }
  }
}

main();