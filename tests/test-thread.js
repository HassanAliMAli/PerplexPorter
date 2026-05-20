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

  // First, get a thread slug from the list
  const getSlug = `
    (function() {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/rest/thread/list_ask_threads?version=2.18&source=default', false);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({limit: 1, offset: 0, ascending: false}));
      var data = JSON.parse(xhr.responseText);
      return data[0] ? data[0].slug || data[0].uuid : 'none';
    })()
  `;

  const slugResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: getSlug, returnByValue: true });
  const slug = slugResult.result ? slugResult.result.value : '';
  console.log('Got slug:', slug);

  if (slug && slug !== 'none') {
    // Now try to fetch that thread
    const getThread = `
      (function() {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/rest/thread/${slug}?version=2.18&source=default&limit=50&offset=0&from_first=true', false);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send();
        return 'Status: ' + xhr.status + ', Response: ' + xhr.responseText.slice(0, 500);
      })()
    `;

    const threadResult = await cdpSend(wsUrl, 'Runtime.evaluate', { expression: getThread, returnByValue: true });
    console.log('Thread response:');
    console.log(threadResult.result ? threadResult.result.value : 'none');
  }
}

main();