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

  // Test XHR exactly like content script does
  const testCode = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18&source=default', true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function() {
        console.log('XHR LOADED, status:', xhr.status);
        if (xhr.status === 200) {
          try {
            var data = JSON.parse(xhr.responseText);
            console.log('PARSED OK, entries:', data.entries ? data.entries.length : 0);
            
            // Test entry parsing
            var messages = [];
            var entries = data.entries || [];
            for (var e = 0; e < entries.length; e++) {
              var entry = entries[e];
              if (!entry.text) continue;
              console.log('Entry', e, 'text type:', typeof entry.text);
              
              var steps;
              try {
                steps = typeof entry.text === 'string' ? JSON.parse(entry.text) : entry.text;
                console.log('Entry', e, 'steps parsed, isArray:', Array.isArray(steps));
              } catch(err) {
                console.log('Entry', e, 'parse error:', err.message);
              }
            }
          } catch(e) {
            console.log('PARSE ERROR:', e.message);
          }
        }
      };
      xhr.onerror = function() { console.log('XHR ERROR'); };
      xhr.send(null);
      return 'started';
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: testCode, returnByValue: true });
    console.log('Result:', result.result ? result.result.value : 'none');
    
    // Wait a bit for async
    await new Promise(r => setTimeout(r, 3000));
    
    // Check logs again
    const getLogs = `
      (function() {
        return window.perplexityExportLogs ? window.perplexityExportLogs.slice(-20).join('\\n') : 'no logs stored';
      })()
    `;
    const logsResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: getLogs, returnByValue: true });
    console.log('\\nStored logs:', logsResult.result ? logsResult.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();