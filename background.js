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
 * Perplexity Conversation Exporter - Background Service Worker
 * Handles persistent download routing and state caching across popup lifecycles.
 */

class BackgroundExporter {
  constructor() {
    this.backgroundState = {
      lastDownload: '',
      lastDownloadTime: 0
    };

    this.exportState = {
      status: '',
      percent: 0,
      saved: 0,
      failed: 0,
      total: 0,
      done: false,
      error: null,
      lastUpdate: 0
    };

    this.init();
  }

  init() {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      console.log('[Background] Message received:', msg.type);

      switch (msg.type) {
        case 'status':
          this.handleStatusUpdate(msg);
          break;
        case 'scroll-progress':
          this.handleScrollProgress(msg);
          break;
        case 'fetch-progress':
          this.handleFetchProgress(msg);
          break;
        case 'done':
          this.handleDone(msg);
          break;
        case 'error':
          this.handleError(msg);
          break;
        case 'getState':
          this.handleGetState(sendResponse);
          return true; // Keep channel open for async response
        case 'resetState':
          this.handleResetState(sendResponse);
          return true; // Keep channel open for async response
        case 'download':
          this.handleDownload(msg);
          break;
        default:
          console.warn('[Background] Unknown message type:', msg.type);
      }
      return false;
    });
  }

  /**
   * Caches exportState in local chrome storage
   */
  async saveState() {
    this.exportState.lastUpdate = Date.now();
    try {
      await chrome.storage.local.set({ exportState: this.exportState });
    } catch (err) {
      console.error('[Background] Failed to save state:', err);
    }
  }

  handleStatusUpdate(msg) {
    this.exportState.status = msg.message || '';
    this.exportState.percent = msg.percent || 0;
    this.saveState();
  }

  handleScrollProgress(msg) {
    this.exportState.status = `Found ${msg.count} threads`;
    this.exportState.total = msg.count;
    this.saveState();
  }

  handleFetchProgress(msg) {
    this.exportState.status = `Fetching: ${msg.done}/${msg.total}`;
    this.exportState.percent = Math.round((msg.done / msg.total) * 80) + 10;
    this.exportState.saved = msg.saved;
    this.exportState.failed = msg.failed;
    this.saveState();
  }

  handleDone(msg) {
    this.exportState.status = 'Complete!';
    this.exportState.percent = 100;
    this.exportState.saved = msg.saved;
    this.exportState.done = true;
    this.saveState();
  }

  handleError(msg) {
    this.exportState.status = `Error: ${msg.message}`;
    this.exportState.error = msg.message;
    this.saveState();
  }

  handleGetState(sendResponse) {
    sendResponse({ state: this.exportState });
  }

  async handleResetState(sendResponse) {
    this.exportState = {
      status: '',
      percent: 0,
      saved: 0,
      failed: 0,
      total: 0,
      done: false,
      error: null,
      lastUpdate: 0
    };
    await this.saveState();
    sendResponse({ success: true });
  }

  handleDownload(msg) {
    const now = Date.now();
    
    // Prevent double download requests within 2 seconds
    if (this.backgroundState.lastDownload === msg.filename && (now - this.backgroundState.lastDownloadTime) < 2000) {
      console.log('[Background] Skipped duplicate download request:', msg.filename);
      return;
    }
    
    this.backgroundState.lastDownload = msg.filename;
    this.backgroundState.lastDownloadTime = now;

    const downloadOptions = {
      url: msg.url,
      filename: msg.filename,
      saveAs: !!msg.saveAs
    };

    chrome.downloads.download(downloadOptions, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error('[Background] Download failed:', chrome.runtime.lastError.message);
      } else {
        console.log('[Background] Download started with ID:', downloadId, 'filename:', msg.filename);
      }
    });
  }
}

// Instantiate background worker logic
new BackgroundExporter();
