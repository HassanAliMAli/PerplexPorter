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

  // Simple test - just console.log
  const testCode1 = `console.log('TEST OK'); 'done'`;
  try {
    const result1 = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testCode1 });
    console.log('Simple test result:', result1);
  } catch(e) {
    console.log('Simple test error:', e.message);
  }

  // Test fetch
  const testCode2 = `
    fetch('/rest/thread/list_ask_threads?version=2.18&source=default', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({limit: 2, offset: 0, ascending: false})
    }).then(r => r.text()).then(t => console.log('FETCH RESULT:', t.slice(0, 500)))
  `;
  try {
    const result2 = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testCode2 });
    console.log('Fetch test result:', result2);
  } catch(e) {
    console.log('Fetch test error:', e.message);
  }

  // Check console messages
  try {
    const result3 = await cdpSend(wsUrl, 'Log.enable', {});
    console.log('Log enable:', result3);
  } catch(e) {
    console.log('Log enable error:', e.message);
  }

  // Get console messages
  setTimeout(async () => {
    try {
      const result4 = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: 'window.perplexityAPIResults' });
      console.log('Stored results:', result4);
    } catch(e) {
      console.log('Get results error:', e.message);
    }
  }, 3000);
}

main();