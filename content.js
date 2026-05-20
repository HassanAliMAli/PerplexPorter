/**
 *  ======================================================
 *  |  _    _                                            |
 *  | | |  | |                                           |
 *  | | |__| | __ _ ___ ___  __ _ _ __                   |
 *  | |  __  |/ _` / __/ __|/ _` | '_ \                  |
 *  | | |  | | (_| \__ \__ \ (_| | | | |                 |
 *  | |_|  |_|\__,_|___/___/\__,_|_| |_|                 |
 *  |                                                    |
 *  |              Hassan Ali M Ali                      |
 *  |        https://github.com/HassanAliMAli            |
 *  ======================================================
 *
 * Perplexity Conversation Exporter - Content Script Scraper Engine
 * Injected directly into the perplexity.ai DOM to scrap threads and interact with internal APIs.
 */

class PerplexityExporter {
  constructor() {
    this.isAutoScrolling = false;
    this.scrollInterval = null;
    this.exportedSlugs = [];
    this.isExporting = false;
    this.exportPrefix = '';

    this.init();
  }

  init() {
    console.log('[Perplexity Exporter] Content script initialized');

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      console.log('[Perplexity Exporter] Message received:', msg.action);
      
      switch (msg.action) {
        case 'ping':
          sendResponse({ pong: true, isExporting: this.isExporting });
          return true;

        case 'startScroll':
          this.isAutoScrolling = true;
          this.startAutoScroll();
          sendResponse({ started: true });
          return true;

        case 'stopScroll':
          this.isAutoScrolling = false;
          this.stopAutoScroll();
          sendResponse({ stopped: true });
          return true;

        case 'startExport':
          if (this.isExporting) {
            console.log('[Perplexity Exporter] Already exporting, ignoring request');
            sendResponse({ alreadyExporting: true });
            return true;
          }
          this.isExporting = true;
          this.exportPrefix = msg.prefix || '';
          
          this.runExport(msg.format || 'markdown')
            .then(() => {
              this.isExporting = false;
              console.log('[Perplexity Exporter] Export completed successfully');
            })
            .catch(err => {
              this.isExporting = false;
              console.error('[Perplexity Exporter] Export failed:', err);
              this.updatePopup(`Error: ${err.message || 'Export failed'}`, 0);
              chrome.runtime.sendMessage({ type: 'error', message: err.message || 'Export failed' });
            });

          sendResponse({ started: true });
          return true;
      }
      return false;
    });
  }

  /**
   * Universal fetch wrapper using standard asynchronous XMLHttpRequest
   * @param {string} url - API Endpoint URL
   * @param {object} [data] - JSON Payload (sends POST request if provided)
   * @param {string} [method] - Request Method (defaults to POST if data is provided, otherwise GET)
   * @returns {Promise<any>}
   */
  xhrFetch(url, data, method) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const finalMethod = method || (data ? 'POST' : 'GET');
      
      // Inject source=default if this is a thread endpoint to comply with routing rules
      let finalUrl = url;
      if (finalMethod === 'GET' && url.indexOf('/rest/thread/') !== -1) {
        finalUrl = url.indexOf('source=') === -1 
          ? url + (url.indexOf('?') === -1 ? '?' : '&') + 'source=default' 
          : url;
      }
      
      xhr.open(finalMethod, finalUrl, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch (e) {
            resolve(xhr.responseText);
          }
        } else {
          reject(new Error(`HTTP ${xhr.status}: ${xhr.responseText}`));
        }
      };
      
      xhr.onerror = () => reject(new Error('Network connectivity error'));
      
      if (finalMethod === 'POST') {
        xhr.send(JSON.stringify(data || {}));
      } else {
        xhr.send(null);
      }
    });
  }

  /**
   * Loads previously exported slugs history from local sandbox
   */
  async loadExportedSlugs() {
    return new Promise(resolve => {
      chrome.storage.local.get('exportedSlugs', result => {
        this.exportedSlugs = result.exportedSlugs || [];
        console.log('[Perplexity Exporter] Loaded archives:', this.exportedSlugs.length);
        resolve();
      });
    });
  }

  /**
   * Appends newly exported slugs and commits to local sandbox storage
   * @param {string[]} slugs 
   */
  saveExportedSlugs(slugs) {
    const freshSlugs = slugs.filter(s => !this.exportedSlugs.includes(s));
    this.exportedSlugs = this.exportedSlugs.concat(freshSlugs);
    chrome.storage.local.set({ exportedSlugs: this.exportedSlugs });
    console.log('[Perplexity Exporter] Saved state updates. Newly added:', freshSlugs.length, 'Total:', this.exportedSlugs.length);
  }

  /**
   * Dispatches updates to popup UI element state trackers
   * @param {string} message - Progress message to show
   * @param {number} percent - Completion percentage (0 - 100)
   */
  updatePopup(message, percent) {
    chrome.runtime.sendMessage({ 
      type: 'status', 
      message, 
      percent 
    }).catch(() => {});
  }

  /**
   * Triggers scroll automation loops down the Library page
   */
  startAutoScroll() {
    console.log('[Perplexity Exporter] Scroll loop started');
    this.stopAutoScroll(); // Clear any existing scroll intervals

    this.scrollInterval = setInterval(() => {
      if (!this.isAutoScrolling) return;
      
      window.scrollTo(0, document.body.scrollHeight);
      
      // Auto-scroll any hidden scrollable container divs
      const scrollableDivs = document.querySelectorAll('[class*="overflow"], main, [role="main"], div[class*="scroll"]');
      scrollableDivs.forEach(container => {
        try {
          container.scrollTop = container.scrollHeight;
        } catch (e) {
          // Ignore container errors
        }
      });
      
      const linkElements = document.querySelectorAll('a[href*="/search/"]');
      this.updatePopup(`Loaded ${linkElements.length} threads. Scrolling...`, 0);
    }, 800);
  }

  stopAutoScroll() {
    if (this.scrollInterval) {
      clearInterval(this.scrollInterval);
      this.scrollInterval = null;
      console.log('[Perplexity Exporter] Scroll loop stopped');
    }
  }

  /**
   * Core orchestrator of the scraper loop
   * @param {string} exportFormat - 'markdown' | 'json'
   */
  async runExport(exportFormat = 'markdown') {
    console.log('[Perplexity Exporter] Export routine invoked');
    this.updatePopup('Loading archives...', 2);
    
    await this.loadExportedSlugs();
    this.updatePopup('Fetching thread references...', 5);

    try {
      // Navigate to /library if user is on home page
      if (!window.location.pathname.includes('/library')) {
        this.updatePopup('Navigating to Library page...', 0);
        window.location.href = 'https://www.perplexity.ai/library';
        await new Promise(resolve => setTimeout(resolve, 3000));
      }

      const slugTitleMap = {};
      const listApiThreads = [];

      // API Endpoint 1: List Ask Threads endpoint (handles up to 1000 items)
      try {
        let offset = 0;
        const maxOffset = 1000;
        
        while (offset < maxOffset) {
          this.updatePopup(`Polling list_ask_threads (offset ${offset})...`, 3);
          const response = await this.xhrFetch('/rest/thread/list_ask_threads?version=2.18&source=default', { 
            limit: 100, 
            offset, 
            ascending: false, 
            search_term: '', 
            exclude_asi: false 
          });
          
          const items = Array.isArray(response) ? response : (response.data || response.threads || []);
          if (!items || items.length === 0) break;
          
          items.forEach(thread => {
            const slug = thread.slug || thread.uuid || thread.url_slug || thread.id;
            if (slug) {
              slugTitleMap[slug] = thread.title || thread.query || thread.name || slug;
              listApiThreads.push(thread);
            }
          });

          if (items.length < 10) break;
          offset += 100;
        }
        console.log('[Perplexity Exporter] API 1 Discovery Total:', Object.keys(slugTitleMap).length);
      } catch (err) {
        console.warn('[Perplexity Exporter] API 1 Polling failure:', err.message);
      }

      // API Endpoint 2: Primary Thread List endpoint (handles up to 2000 items)
      try {
        let offset = 0;
        while (offset < 2000) {
          this.updatePopup(`Polling list (offset ${offset})...`, 4);
          const response = await this.xhrFetch(
            `/rest/thread/list?version=2.18&source=default&limit=100&offset=${offset}&ascending=false`,
            null,
            'GET'
          );
          
          const items = Array.isArray(response) ? response : (response.data || response.threads || []);
          if (!items || items.length === 0) break;
          
          items.forEach(thread => {
            const slug = thread.slug || thread.url_slug || thread.id;
            if (slug && !slugTitleMap[slug]) {
              slugTitleMap[slug] = thread.title || thread.name || thread.query || slug;
            }
          });

          if (items.length < 100) break;
          offset += 100;
        }
        console.log('[Perplexity Exporter] API 2 Discovery Total:', Object.keys(slugTitleMap).length);
      } catch (err) {
        console.warn('[Perplexity Exporter] API 2 Polling failure:', err.message);
      }

      // API Endpoint 3: Core Search API querying (performs fuzzy queries to discover deeper index)
      if (Object.keys(slugTitleMap).length < 500) {
        try {
          const queries = ['', 'a', 'e', 'i', 'o', 'the', 'what', 'how', 'why', 'when'];
          for (const query of queries) {
            let offset = 0;
            while (offset < 500) {
              const response = await this.xhrFetch('/rest/thread/search?version=2.18', { 
                query, 
                limit: 50, 
                offset 
              });
              
              const items = Array.isArray(response) ? response : (response.data || response.results || response.threads || []);
              if (!items || items.length === 0) break;
              
              items.forEach(thread => {
                const slug = thread.slug || thread.url_slug || thread.id || thread.thread_slug;
                if (slug && !slugTitleMap[slug]) {
                  slugTitleMap[slug] = thread.title || thread.name || thread.query || thread.text || slug;
                }
              });

              if (items.length < 50) break;
              offset += 50;
            }
          }
          console.log('[Perplexity Exporter] API 3 Discovery Total:', Object.keys(slugTitleMap).length);
        } catch (err) {
          console.warn('[Perplexity Exporter] Search Endpoint Polling failure:', err.message);
        }
      }

      // DOM Scrape Discovery: Collect links already rendered in the DOM
      const domLinks = document.querySelectorAll('a[href*="/search/"]');
      domLinks.forEach(link => {
        const href = link.getAttribute('href');
        if (href) {
          const slug = href.replace('/search/', '');
          if (slug && !slugTitleMap[slug]) {
            slugTitleMap[slug] = link.textContent.trim().slice(0, 200) || slug;
          }
        }
      });
      
      const allFoundSlugs = Object.keys(slugTitleMap);
      console.log('[Perplexity Exporter] Consolidated Discovery Total:', allFoundSlugs.length);

      // Filter out previously exported slugs for delta-export
      const newSlugs = allFoundSlugs.filter(slug => !this.exportedSlugs.includes(slug));
      const skippedCount = allFoundSlugs.length - newSlugs.length;

      this.updatePopup(`Checking archives (${skippedCount} skipped)...`, 8);
      chrome.runtime.sendMessage({ type: 'scroll-progress', count: newSlugs.length });
      
      this.updatePopup(`Discovered ${newSlugs.length} new threads (${skippedCount} archived)`, 10);

      if (newSlugs.length === 0) {
        chrome.runtime.sendMessage({ 
          type: 'error', 
          message: 'No new conversations found. All threads are already archived, or scroll more to lazy-load older entries.' 
        });
        return;
      }

      // Step 3: Fetch detailed thread contents
      this.updatePopup('Fetching thread details...', 15);
      
      const exportedThreads = [];
      let saved = 0;
      let failed = 0;
      const batchSize = 10;

      for (let i = 0; i < newSlugs.length; i += batchSize) {
        const batch = newSlugs.slice(i, i + batchSize);
        const percentComplete = Math.round(15 + (i / newSlugs.length) * 60);
        this.updatePopup(`Fetching details: ${Math.min(i + batchSize, newSlugs.length)}/${newSlugs.length}...`, percentComplete);

        const batchResults = [];
        for (const slug of batch) {
          try {
            const detailedData = await this.xhrFetch(`/rest/thread/${slug}?version=2.18`, null, 'GET');
            batchResults.push({ slug, data: detailedData });
          } catch (err) {
            console.error(`[Perplexity Exporter] Fetch failed for thread slug ${slug}:`, err.message);
            batchResults.push(null);
          }
          // Throttle delay to prevent rate limit penalties
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        // Process batch results
        for (const result of batchResults) {
          if (!result || !result.data) {
            failed++;
            continue;
          }

          const { slug, data } = result;
          const entries = data.entries || [];
          const chatMessages = [];

          entries.forEach(entry => {
            if (!entry.text) return;

            let steps;
            try {
              steps = typeof entry.text === 'string' ? JSON.parse(entry.text) : entry.text;
            } catch (err) {
              return;
            }

            if (!Array.isArray(steps)) return;

            steps.forEach(step => {
              // User Query
              if ((step.step_type === 'INITIAL_QUERY' || step.step_type === 'FOLLOWUP_QUERY') && step.content && step.content.query) {
                chatMessages.push({
                  sender: 'human',
                  text: step.content.query,
                  created_at: entry.created_at || ''
                });
              }
              // LLM Responses
              else if (step.step_type === 'FINAL' && step.content && step.content.answer) {
                chatMessages.push({
                  sender: 'assistant',
                  text: step.content.answer,
                  created_at: entry.created_at || ''
                });
              }
              else if (step.step_type === 'LLM_RESPONSE' && step.content && step.content.response) {
                chatMessages.push({
                  sender: 'assistant',
                  text: step.content.response,
                  created_at: entry.created_at || ''
                });
              }
            });
          });

          // Metadata fallback if parsing steps failed or returned empty conversation
          const metadata = listApiThreads.find(t => (t.slug || t.uuid) === slug);
          if (chatMessages.length === 0 && metadata) {
            if (metadata.query_str) {
              chatMessages.push({ 
                sender: 'human', 
                text: metadata.query_str, 
                created_at: metadata.last_query_datetime || '' 
              });
            }
            if (metadata.first_answer) {
              let answerText = metadata.first_answer;
              if (typeof answerText === 'string' && answerText.startsWith('{')) {
                try {
                  answerText = JSON.parse(answerText).answer || answerText;
                } catch (e) {
                  // Parsing failed, use raw string
                }
              }
              if (typeof answerText === 'string') {
                chatMessages.push({ 
                  sender: 'assistant', 
                  text: answerText, 
                  created_at: metadata.last_query_datetime || '' 
                });
              }
            }
          }

          if (chatMessages.length === 0) {
            failed++;
            continue;
          }

          const title = data.title || (metadata && (metadata.title || metadata.query_str)) || slugTitleMap[slug] || slug;
          
          exportedThreads.push({
            title,
            slug,
            source: 'perplexity',
            url: `https://www.perplexity.ai/search/${slug}`,
            exported_at: new Date().toISOString(),
            chat_messages: chatMessages
          });
          saved++;
        }

        // Delay between batch iterations
        if (i + batchSize < newSlugs.length) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      this.updatePopup(`Processed ${saved} threads successfully...`, 75);
      chrome.runtime.sendMessage({
        type: 'fetch-progress',
        done: saved,
        total: newSlugs.length,
        saved,
        failed
      });

      // Step 4: Formulate downloads
      this.updatePopup(`Writing ${exportedThreads.length} files to disk...`, 80);
      
      const chunkSize = 100;
      const exportId = Date.now();

      for (let c = 0; c < exportedThreads.length; c += chunkSize) {
        const chunk = exportedThreads.slice(c, c + chunkSize);
        const chunkNum = Math.floor(c / chunkSize) + 1;
        const totalChunks = Math.ceil(exportedThreads.length / chunkSize);
        
        let filename;
        let blob;
        let fileContent;

        if (exportFormat === 'markdown') {
          fileContent = '';
          chunk.forEach(thread => {
            fileContent += `# ${thread.title}\n\n`;
            fileContent += `**URL:** ${thread.url}\n`;
            fileContent += `**Exported:** ${thread.exported_at}\n\n`;
            
            const messages = thread.chat_messages || [];
            messages.forEach(msg => {
              const speakerHeader = msg.sender === 'human' ? '## User' : '## Assistant';
              fileContent += `${speakerHeader}\n\n${msg.text}\n\n`;
            });
            fileContent += '---\n\n';
          });

          filename = totalChunks === 1
            ? `perplexity-threads-${exportId}.md`
            : `perplexity-threads-${exportId}-${chunkNum}-of-${totalChunks}.md`;
          blob = new Blob([fileContent], { type: 'text/markdown' });
        } else {
          filename = totalChunks === 1
            ? `perplexity-threads-${exportId}.json`
            : `perplexity-threads-${exportId}-${chunkNum}-of-${totalChunks}.json`;
          blob = new Blob([JSON.stringify(chunk, null, 2)], { type: 'application/json' });
        }

        const blobUrl = URL.createObjectURL(blob);
        const finalFilename = this.exportPrefix ? `${this.exportPrefix}${filename}` : filename;

        chrome.runtime.sendMessage({
          type: 'download',
          url: blobUrl,
          filename: finalFilename
        });

        const savePercent = 80 + Math.round((c + chunkSize) / exportedThreads.length * 15);
        this.updatePopup(`Saving chunk ${chunkNum}/${totalChunks}...`, savePercent);
        
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Add newly exported threads to the persistent sandbox history
      const newlyExportedSlugs = exportedThreads.map(thread => thread.slug);
      this.saveExportedSlugs(newlyExportedSlugs);

      chrome.runtime.sendMessage({ 
        type: 'done', 
        saved, 
        failed, 
        totalExported: this.exportedSlugs.length 
      });

    } catch (err) {
      console.error('[Perplexity Exporter] Unhandled runExport failure:', err);
      chrome.runtime.sendMessage({ type: 'error', message: err.message || 'Export routine crashed' });
    }
  }
}

// Instantiate exporter engine
new PerplexityExporter();