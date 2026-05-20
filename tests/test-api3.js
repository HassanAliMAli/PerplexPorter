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

  // First, check if user is logged in by checking localStorage
  const checkLogin = `
    (function() {
      const token = localStorage.getItem('pplx_auth_token') || localStorage.getItem('token') || sessionStorage.getItem('auth');
      const hasToken = !!token;
      return JSON.stringify({ loggedIn: hasToken, tokenExists: hasToken });
    })()
  `;

  try {
    const loginResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: checkLogin, returnByValue: true });
    console.log('Login check:', loginResult.result ? loginResult.result.value : 'no result');
  } catch(e) {
    console.log('Login check error:', e.message);
  }

  // Now try the API - but use a callback to capture results
  const apiTest = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({limit: 2, offset: 0, ascending: false}));
      return 'Status: ' + xhr.status + ', Response: ' + xhr.responseText.slice(0, 300);
    })()
  `;

  try {
    const xhrResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: apiTest, returnByValue: true });
    console.log('\nXHR Result (offset 0):');
    console.log(xhrResult.result ? xhrResult.result.value : 'no result');
  } catch(e) {
    console.log('XHR error:', e.message);
  }

  // Try offset 300
  const apiTest300 = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({limit: 2, offset: 300, ascending: false}));
      return 'Status: ' + xhr.status + ', Response: ' + xhr.responseText.slice(0, 300);
    })()
  `;

  try {
    const xhrResult300 = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: apiTest300, returnByValue: true });
    console.log('\nXHR Result (offset 300):');
    console.log(xhrResult300.result ? xhrResult300.result.value : 'no result');
  } catch(e) {
    console.log('XHR 300 error:', e.message);
  }
}

main();