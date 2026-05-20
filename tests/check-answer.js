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

  // Check first_answer field length
  const test = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({limit: 3, offset: 0, ascending: false}));
      
      var data = JSON.parse(xhr.responseText);
      var results = [];
      
      for (var i = 0; i < data.length; i++) {
        var t = data[i];
        var firstAns = t.first_answer || '';
        var answerPreview = t.answer_preview || '';
        
        results.push({
          title: t.title,
          query_str: t.query_str,
          first_answer_length: firstAns.length,
          answer_preview_length: answerPreview.length,
          first_answer_preview: firstAns.slice(0, 200),
          answer_preview: answerPreview.slice(0, 200)
        });
      }
      
      return JSON.stringify(results, null, 2);
    })()
  `;

  try {
    const result = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: test, returnByValue: true });
    console.log('First answer check:');
    console.log(result.result ? result.result.value : 'none');
  } catch(e) {
    console.log('Error:', e.message);
  }
}

main();