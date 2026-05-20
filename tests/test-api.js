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
  // Get tabs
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

  const testCode = `
    (async () => {
      const results = {};
      const errors = [];
      
      try {
        // Offset 0
        try {
          const r0 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({limit: 5, offset: 0, ascending: false})
          });
          const d0 = await r0.json();
          results.offset0 = d0.length || d0.data?.length || 'unknown';
          if (!d0.length && !d0.data) results.offset0_detail = JSON.stringify(d0).slice(0, 200);
        } catch(e) { errors.push('offset0: ' + e.message); }

        // Offset 100
        try {
          const r100 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({limit: 5, offset: 100, ascending: false})
          });
          const d100 = await r100.json();
          results.offset100 = d100.length || d100.data?.length || 'unknown';
          if (!d100.length && !d100.data) results.offset100_detail = JSON.stringify(d100).slice(0, 200);
        } catch(e) { errors.push('offset100: ' + e.message); }

        // Offset 200
        try {
          const r200 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({limit: 5, offset: 200, ascending: false})
          });
          const d200 = await r200.json();
          results.offset200 = d200.length || d200.data?.length || 'unknown';
          if (!d200.length && !d200.data) results.offset200_detail = JSON.stringify(d200).slice(0, 200);
        } catch(e) { errors.push('offset200: ' + e.message); }

        // Offset 300
        try {
          const r300 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({limit: 5, offset: 300, ascending: false})
          });
          const d300 = await r300.json();
          results.offset300 = d300.length || d300.data?.length || 'unknown';
          if (!d300.length && !d300.data) results.offset300_detail = JSON.stringify(d300).slice(0, 200);
        } catch(e) { errors.push('offset300: ' + e.message); }

        // Offset 500
        try {
          const r500 = await fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({limit: 5, offset: 500, ascending: false})
          });
          const d500 = await r500.json();
          results.offset500 = d500.length || d500.data?.length || 'unknown';
          if (!d500.length && !d500.data) results.offset500_detail = JSON.stringify(d500).slice(0, 200);
        } catch(e) { errors.push('offset500: ' + e.message); }

      } catch(e) {
        results.error = e.message;
      }
      
      results.errors = errors;
      return JSON.stringify(results);
    })();
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testCode, returnByValue: true });
    if (result && result.result && result.result.value) {
      console.log('Results:', result.result.value);
    } else {
      console.log('Result:', JSON.stringify(result, null, 2));
    }
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();