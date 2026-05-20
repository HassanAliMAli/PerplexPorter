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
 * Perplexity Conversation Exporter - Popup Controller
 * Manages UI interactions, extension states, and messages between the popup and content script.
 */

class ExporterPopup {
  constructor() {
    this.dom = {
      exportBtn: document.getElementById('exportBtn'),
      scrollBtn: document.getElementById('scrollBtn'),
      resetBtn: document.getElementById('resetBtn'),
      formatSelect: document.getElementById('formatSelect'),
      prefixInput: document.getElementById('prefixInput'),
      progressSection: document.getElementById('progressSection'),
      progressFill: document.getElementById('progressFill'),
      progressTitle: document.getElementById('progressTitle'),
      progressPercent: document.getElementById('progressPercent'),
      progressStats: document.getElementById('progressStats'),
      errorAlert: document.getElementById('errorAlert'),
      successAlert: document.getElementById('successAlert'),
      historyCard: document.getElementById('historyCard'),
      totalCount: document.getElementById('totalCount'),
      statusDot: document.getElementById('statusDot'),
      badgeText: document.getElementById('badgeText')
    };

    this.isScrolling = false;
    this.init();
  }

  async init() {
    this.bindEvents();
    await this.loadStats();
    await this.restoreState();
  }

  bindEvents() {
    this.dom.scrollBtn.addEventListener('click', () => this.handleScrollToggle());
    this.dom.exportBtn.addEventListener('click', () => this.handleExportStart());
    this.dom.resetBtn.addEventListener('click', () => this.handleReset());

    // Listen for progress updates from background/content scripts
    chrome.runtime.onMessage.addListener((msg) => {
      console.log('[Popup] Received runtime message:', msg.type, msg);
      this.handleMessage(msg);
    });
  }

  /**
   * Loads historical export count from Chrome local storage
   */
  async loadStats() {
    try {
      const result = await chrome.storage.local.get('exportedSlugs');
      if (result.exportedSlugs && result.exportedSlugs.length > 0) {
        this.dom.historyCard.style.display = 'block';
        this.dom.totalCount.textContent = result.exportedSlugs.length;
      } else {
        this.dom.historyCard.style.display = 'none';
      }
    } catch (err) {
      console.error('[Popup] Failed to load statistics:', err);
    }
  }

  /**
   * Restores current export progress state on popup re-open
   */
  async restoreState() {
    try {
      const result = await chrome.storage.local.get('exportState');
      if (result.exportState) {
        const state = result.exportState;
        console.log('[Popup] Restoring exporter state:', state);

        if (state.status) {
          this.dom.progressTitle.textContent = state.status;
        }
        if (state.percent !== undefined) {
          this.dom.progressFill.style.width = `${state.percent}%`;
          this.dom.progressPercent.textContent = `${state.percent}%`;
        }
        if (state.saved || state.failed) {
          this.dom.progressStats.textContent = `${state.saved || 0} saved, ${state.failed || 0} failed`;
        }
        
        if (state.done) {
          this.dom.progressFill.style.width = '100%';
          this.dom.progressPercent.textContent = '100%';
          this.dom.exportBtn.querySelector('span').textContent = 'Done!';
          this.dom.successAlert.style.display = 'block';
          this.dom.successAlert.textContent = `${state.saved} threads exported successfully. Check downloads.`;
          this.updateBadge('Complete', 'idle');
        } else if (state.error) {
          this.dom.errorAlert.style.display = 'block';
          this.dom.errorAlert.textContent = state.error;
          this.dom.exportBtn.disabled = false;
          this.dom.exportBtn.querySelector('span').textContent = 'Export Visible Threads';
          this.updateBadge('Error', 'idle');
        } else if (state.status && !state.done && !state.error) {
          // Verify if content script is active in the current tab to auto-heal stuck states
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          let isStillRunning = false;
          
          if (tab && tab.url.includes('perplexity.ai')) {
            try {
              const pingResponse = await chrome.tabs.sendMessage(tab.id, { action: 'ping' });
              if (pingResponse && pingResponse.pong && pingResponse.isExporting) {
                isStillRunning = true;
              }
            } catch (e) {
              console.warn('[Popup] Content script is not responding to active export ping.');
            }
          }
          
          if (!isStillRunning) {
            console.log('[Popup] Stuck or interrupted export detected. Self-healing state...');
            await this.selfHealExportState();
            return;
          }

          this.dom.progressSection.style.display = 'block';
          this.dom.exportBtn.disabled = true;
          this.dom.scrollBtn.disabled = true;
          this.dom.exportBtn.querySelector('span').textContent = 'Exporting...';
          this.updateBadge('Exporting', 'active');
        }
      }
    } catch (err) {
      console.error('[Popup] Failed to restore state:', err);
    }
  }

  /**
   * Cleans up stuck export UI state without clearing the user's archives
   */
  async selfHealExportState() {
    this.dom.progressSection.style.display = 'none';
    this.dom.progressFill.style.width = '0%';
    this.dom.progressPercent.textContent = '0%';
    this.dom.progressTitle.textContent = 'Ready';
    this.dom.errorAlert.style.display = 'none';
    this.dom.successAlert.style.display = 'none';
    this.dom.exportBtn.disabled = false;
    this.dom.scrollBtn.disabled = false;
    this.dom.exportBtn.querySelector('span').textContent = 'Export Visible Threads';
    this.resetScrollButtonState();

    try {
      await chrome.storage.local.set({ 
        exportState: { status: 'Ready', done: false, error: null }
      });
      this.updateBadge('Ready', 'idle');
    } catch (err) {
      console.error('[Popup] Failed to self-heal export state:', err);
    }
  }

  /**
   * Ping/Inject check helper for the content script
   */
  async ensureContentScriptLoaded(tabId) {
    try {
      await chrome.tabs.sendMessage(tabId, { action: 'ping' });
      return true;
    } catch (e) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ['content.js']
        });
        // Give script 500ms to register listeners
        await new Promise(resolve => setTimeout(resolve, 500));
        await chrome.tabs.sendMessage(tabId, { action: 'ping' });
        return true;
      } catch (err) {
        console.error('[Popup] Failed content script injection:', err);
        return false;
      }
    }
  }

  /**
   * Controls page auto scrolling
   */
  async handleScrollToggle() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url.includes('perplexity.ai')) {
      this.showError('Navigate to perplexity.ai library first');
      return;
    }

    if (this.isScrolling) {
      // Stop scrolling
      this.isScrolling = false;
      this.dom.scrollBtn.className = 'btn btn-secondary';
      this.dom.scrollBtn.querySelector('span').textContent = 'Auto Scroll to Bottom';
      this.updateBadge('Ready', 'idle');
      
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'stopScroll' });
      } catch (e) {
        console.warn('[Popup] Send stopScroll message failed:', e);
      }
    } else {
      // Start scrolling
      this.isScrolling = true;
      this.dom.scrollBtn.className = 'btn btn-stop';
      this.dom.scrollBtn.querySelector('span').textContent = 'Stop Scrolling';
      this.dom.progressTitle.textContent = 'Auto Scroll started...';
      this.dom.progressSection.style.display = 'block';
      this.updateBadge('Scrolling', 'active');

      const isLoaded = await this.ensureContentScriptLoaded(tab.id);
      if (!isLoaded) {
        this.showError('Unable to inject content script. Refresh the tab and retry.');
        this.resetScrollButtonState();
        return;
      }

      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'startScroll' });
      } catch (e) {
        console.error('[Popup] Send startScroll message failed:', e);
        this.showError('Failed to trigger scroll script.');
        this.resetScrollButtonState();
      }
    }
  }

  resetScrollButtonState() {
    this.isScrolling = false;
    this.dom.scrollBtn.className = 'btn btn-secondary';
    this.dom.scrollBtn.querySelector('span').textContent = 'Auto Scroll to Bottom';
    this.updateBadge('Ready', 'idle');
  }

  /**
   * Starts conversation exporting flow
   */
  async handleExportStart() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url.includes('perplexity.ai')) {
      this.showError('Navigate to perplexity.ai library first');
      return;
    }

    const exportFormat = this.dom.formatSelect.value;
    const filenamePrefix = this.dom.prefixInput.value.trim();

    // Reset background caches first
    try {
      await chrome.runtime.sendMessage({ type: 'resetState' });
    } catch (e) {
      console.warn('[Popup] State reset warning:', e);
    }

    // Set UI export state
    this.dom.exportBtn.disabled = true;
    this.dom.scrollBtn.disabled = true;
    this.dom.exportBtn.querySelector('span').textContent = 'Exporting...';
    this.dom.progressSection.style.display = 'block';
    this.dom.progressTitle.textContent = 'Initializing scraper...';
    this.dom.progressPercent.textContent = '0%';
    this.dom.progressFill.style.width = '0%';
    this.dom.errorAlert.style.display = 'none';
    this.dom.successAlert.style.display = 'none';
    this.updateBadge('Exporting', 'active');

    const isLoaded = await this.ensureContentScriptLoaded(tab.id);
    if (!isLoaded) {
      this.showError('Unable to inject content script. Refresh the tab and retry.');
      this.resetExportButtonState();
      return;
    }

    // Trigger scraping run
    chrome.tabs.sendMessage(tab.id, { 
      action: 'startExport', 
      format: exportFormat, 
      prefix: filenamePrefix 
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('[Popup] Export message failure:', chrome.runtime.lastError.message);
        this.showError(`Connection lost: ${chrome.runtime.lastError.message}`);
        this.resetExportButtonState();
      } else {
        this.dom.progressTitle.textContent = 'Scraping thread list...';
      }
    });
  }

  resetExportButtonState() {
    this.dom.exportBtn.disabled = false;
    this.dom.scrollBtn.disabled = false;
    this.dom.exportBtn.querySelector('span').textContent = 'Export Visible Threads';
    this.updateBadge('Ready', 'idle');
  }

  /**
   * Resets Chrome local storage sandbox states completely
   */
  async handleReset() {
    this.dom.progressSection.style.display = 'none';
    this.dom.progressFill.style.width = '0%';
    this.dom.progressPercent.textContent = '0%';
    this.dom.progressTitle.textContent = 'Ready';
    this.dom.errorAlert.style.display = 'none';
    this.dom.successAlert.style.display = 'none';
    this.dom.exportBtn.disabled = false;
    this.dom.exportBtn.querySelector('span').textContent = 'Export Visible Threads';
    this.resetScrollButtonState();

    try {
      await chrome.storage.local.set({ 
        exportState: { status: 'Ready' },
        exportedSlugs: []
      });
      await this.loadStats();
      this.dom.successAlert.style.display = 'block';
      this.dom.successAlert.textContent = 'Sandbox cleared successfully.';
    } catch (err) {
      console.error('[Popup] Storage clear failure:', err);
      this.showError('Failed to reset extension sandbox.');
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url.includes('perplexity.ai')) {
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'stopScroll' });
      } catch (e) {
        // Content script might not be injected, ignore
      }
    }
  }

  /**
   * Receives real-time state updates from content/background tasks
   */
  handleMessage(msg) {
    switch (msg.type) {
      case 'status':
        this.dom.progressTitle.textContent = msg.message || 'Processing...';
        if (msg.percent !== undefined) {
          this.dom.progressFill.style.width = `${msg.percent}%`;
          this.dom.progressPercent.textContent = `${msg.percent}%`;
        }
        break;
        
      case 'scroll-progress':
        this.dom.progressTitle.textContent = `Found ${msg.count} threads`;
        this.dom.progressFill.style.width = '5%';
        this.dom.progressPercent.textContent = '5%';
        this.dom.progressStats.textContent = `${msg.count} threads loaded`;
        break;
        
      case 'fetch-progress': {
        const pct = Math.round((msg.done / msg.total) * 80) + 10;
        this.dom.progressFill.style.width = `${pct}%`;
        this.dom.progressPercent.textContent = `${pct}%`;
        this.dom.progressTitle.textContent = `Fetching: ${msg.done}/${msg.total}`;
        this.dom.progressStats.textContent = `${msg.saved} saved, ${msg.failed} failed`;
        break;
      }
      
      case 'done': {
        this.dom.progressFill.style.width = '100%';
        this.dom.progressPercent.textContent = '100%';
        this.dom.progressTitle.textContent = 'Complete!';
        this.dom.exportBtn.disabled = false;
        this.dom.scrollBtn.disabled = false;
        this.dom.exportBtn.querySelector('span').textContent = 'Export Visible Threads';
        
        this.dom.successAlert.style.display = 'block';
        const totalMsg = msg.totalExported ? ` (${msg.totalExported} total in archive)` : '';
        this.dom.successAlert.textContent = `${msg.saved} threads exported successfully${totalMsg}. Check downloads.`;
        
        this.loadStats(); // Reload statistics card
        this.updateBadge('Complete', 'idle');
        break;
      }
      
      case 'error':
        this.showError(msg.message);
        this.resetExportButtonState();
        break;
    }
  }

  showError(message) {
    this.dom.errorAlert.style.display = 'block';
    this.dom.errorAlert.textContent = message;
    this.dom.successAlert.style.display = 'none';
  }

  updateBadge(text, dotStyle) {
    this.dom.badgeText.textContent = text;
    this.dom.statusDot.className = 'status-dot';
    
    if (dotStyle === 'active') {
      this.dom.statusDot.classList.add('active');
    } else if (dotStyle === 'idle') {
      this.dom.statusDot.classList.add('idle');
    }
  }
}

// Instantiate popup handler on DOM load
document.addEventListener('DOMContentLoaded', () => {
  new ExporterPopup();
});
