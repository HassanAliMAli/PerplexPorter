const http = require('http');
const WebSocket = require('ws');

async function cdpSend(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 1;
    const msgId = id++;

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

  // Test with proper async/await that waits for fetch
  const testCode = `
    (async () => {
      const results = {};
      
      // Test offset 0
      try {
        const r = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({limit: 2, offset: 0, ascending: false})
        });
        const txt = await r.text();
        try {
          const json = JSON.parse(txt);
          results.offset0 = Array.isArray(json) ? json.length : (json.data ? json.data.length : 'unknown');
          results.offset0_raw = txt.slice(0, 100);
        } catch(e) {
          results.offset0_error = 'not json: ' + txt.slice(0, 200);
        }
      } catch(e) {
        results.offset0_err = e.message;
      }
      
      // Test offset 300
      try {
        const r = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({limit: 2, offset: 300, ascending: false})
        });
        const txt = await r.text();
        try {
          const json = JSON.parse(txt);
          results.offset300 = Array.isArray(json) ? json.length : (json.data ? json.data.length : 'unknown');
          results.offset300_raw = txt.slice(0, 100);
        } catch(e) {
          results.offset300_error = 'not json: ' + txt.slice(0, 200);
        }
      } catch(e) {
        results.offset300_err = e.message;
      }
      
      // Test offset 500
      try {
        const r = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({limit: 2, offset: 500, ascending: false})
        });
        const txt = await r.text();
        try {
          const json = JSON.parse(txt);
          results.offset500 = Array.isArray(json) ? json.length : (json.data ? json.data.length : 'unknown');
          results.offset500_raw = txt.slice(0, 100);
        } catch(e) {
          results.offset500_error = 'not json: ' + txt.slice(0, 200);
        }
      } catch(e) {
        results.offset500_err = e.message;
      }
      
      return JSON.stringify(results);
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testCode, returnByValue: true });
    if (result && result.result && result.result.value) {
      console.log('\n=== RESULTS ===');
      console.log(result.result.value);
    } else {
      console.log('Result:', JSON.stringify(result, null, 2));
    }
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();