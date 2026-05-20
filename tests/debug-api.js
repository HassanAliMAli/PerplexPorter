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

  const wsUrl = perpTab.webSocketDebuggerUrl;

  // Sync XHR test
  const test = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18&source=default', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(null);
      
      if (xhr.status === 200) {
        var data = JSON.parse(xhr.responseText);
        var entries = data.entries || [];
        
        var allSteps = [];
        for (var e = 0; e < entries.length; e++) {
          var entry = entries[e];
          if (!entry.text) continue;
          
          var steps;
          try {
            steps = typeof entry.text === 'string' ? JSON.parse(entry.text) : entry.text;
          } catch(err) { continue; }
          
          if (!Array.isArray(steps)) {
            // Not array, might be object
            allSteps.push({ entry: e, type: 'object', keys: Object.keys(steps || {}) });
            continue;
          }
          
          for (var s = 0; s < steps.length; s++) {
            var step = steps[s];
            allSteps.push({
              entry: e,
              step_idx: s,
              step_type: step.step_type,
              has_content: !!step.content,
              content_keys: step.content ? Object.keys(step.content) : []
            });
          }
        }
        
        return JSON.stringify(allSteps.slice(0, 15), null, 2);
      }
      return 'Error: ' + xhr.status;
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
    console.log('Entry structure:');
    console.log(result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();