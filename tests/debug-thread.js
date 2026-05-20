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

  // Simulate what the content script does
  const test = `
    (function() {
      var results = {};
      
      // Test XHR to thread API from page context
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/rest/thread/a5eba92f-7fb1-4414-81f7-f32fb3cfe0a7?version=2.18', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send();
        
        if (xhr.status === 200) {
          var data = JSON.parse(xhr.responseText);
          var entries = data.entries || [];
          
          var messages = [];
          for (var e = 0; e < entries.length; e++) {
            var entry = entries[e];
            if (!entry.text) continue;
            
            var steps;
            try {
              steps = typeof entry.text === 'string' ? JSON.parse(entry.text) : entry.text;
            } catch(err) { continue; }
            
            if (!Array.isArray(steps)) continue;
            
            for (var s = 0; s < steps.length; s++) {
              var step = steps[s];
              if (step.step_type === 'INITIAL_QUERY' && step.content && step.content.query) {
                messages.push({ sender: 'human', text: step.content.query });
              }
              else if (step.step_type === 'LLM_RESPONSE' && step.content && step.content.response) {
                messages.push({ sender: 'assistant', text: step.content.response.slice(0, 100) });
              }
            }
          }
          
          results.thread_status = 'OK';
          results.entries_count = entries.length;
          results.messages_count = messages.length;
          results.messages = messages.slice(0, 3);
        } else {
          results.thread_status = 'HTTP ' + xhr.status;
        }
      } catch(e) {
        results.thread_error = e.message;
      }
      
      return JSON.stringify(results);
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
    console.log('Thread API test:');
    console.log(result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();