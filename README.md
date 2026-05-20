<div align="center">

<img src="icons/perplexporter-logo.png" alt="PerplexPorter Logo" width="128">

# PerplexPorter

**Export your entire Perplexity AI conversation history — no limits, no telemetry, one click.**

[![Chrome Extension](https://img.shields.io/badge/Platform-Chrome%20Extension-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://github.com/HassanAliMAli/PerplexPorter)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-10B981?style=for-the-badge)](https://developer.chrome.com/docs/extensions/mv3/)
[![License: MIT](https://img.shields.io/badge/License-MIT-A78BFA?style=for-the-badge)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Telemetry-Zero-EF4444?style=for-the-badge&logo=shieldsdotio&logoColor=white)](#-privacy--security)

<br/>

*A premium Chrome extension that bypasses Perplexity's ~300 thread API limit, runs fully client-side, and exports every conversation you've ever had — in Markdown or JSON.*

</div>

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| **Unlimited Export** | Bypasses the ~300 thread API ceiling by cross-referencing three separate endpoints plus DOM scraping |
| **Dual Format** | Export to clean **Markdown** (`.md`) or structured **JSON** (`.json`) |
| **Delta Export** | Tracks previously exported threads in a local sandbox — only new conversations are fetched on re-runs |
| **Auto-Scroll** | Built-in page scroller that forces lazy-loaded threads into the DOM before export |
| **Self-Healing UI** | Automatically detects and recovers from stuck export states (tab closed, page navigated, etc.) |
| **Non-Blocking** | Fully asynchronous fetch loop with 100ms throttling — no main-thread freezes |
| **Zero Telemetry** | Your data never leaves your browser. No analytics, no tracking, no external requests beyond Perplexity's own API |
| **Premium UI** | Glassmorphic dark theme with the Outfit typeface, SVG icons, gradient progress bar, and micro-animations |

---

## 🏗️ Architecture

```
PerplexPorter/
├── manifest.json        # Chrome Manifest V3 configuration
├── popup.html           # Extension popup — glassmorphic UI
├── popup.js             # Popup controller — state management, event binding, self-healing
├── content.js           # Scraper engine — API calls, DOM scraping, batch processing
├── background.js        # Service worker — download routing, persistent state cache
├── icons/               # Extension icons (16px, 48px, 128px)
├── tests/               # Developer debugging and API exploration scripts
├── package.json         # Project metadata and dependencies
└── .gitignore
```

### Component Responsibilities

| Component | Role |
|-----------|------|
| **`popup.js`** *(Controller)* | Manages the popup lifecycle, injects the content script on demand, handles UI state transitions, and implements self-healing for interrupted exports |
| **`content.js`** *(Engine)* | Executes inside the Perplexity tab context. Orchestrates a 4-stage discovery pipeline across three API endpoints plus DOM link scraping, then fetches full thread details in batches |
| **`background.js`** *(Service Worker)* | Persists export state across popup open/close cycles and routes download requests through the `chrome.downloads` API to avoid context-loss issues |

### Discovery Pipeline

The scraper uses a **multi-source discovery strategy** to find every thread:

```
Stage 1: POST /rest/thread/list_ask_threads   →  up to 1,000 threads
Stage 2: GET  /rest/thread/list               →  up to 2,000 threads
Stage 3: POST /rest/thread/search             →  fuzzy keyword queries for deep index
Stage 4: DOM  a[href*="/search/"]             →  links already rendered on the page
                    ↓
            Deduplicated slug map
                    ↓
         Delta filter (skip archived)
                    ↓
      GET /rest/thread/{slug} per thread
                    ↓
           Parse entries → messages
                    ↓
         Chunk → Blob → Download
```

---

## 🚀 Getting Started

### Prerequisites

- Chrome, Brave, Edge, Opera, or any Chromium-based browser

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/HassanAliMAli/PerplexPorter.git
   ```
2. **Open Chrome Extensions**
   
   Navigate to `chrome://extensions/`

3. **Enable Developer Mode**
   
   Toggle the switch in the top-right corner

4. **Load the extension**
   
   Click **Load unpacked** and select the cloned `PerplexPorter/` folder

5. **Pin the extension**
   
   Click the puzzle icon in Chrome's toolbar and pin **PerplexPorter**

### Usage

1. Navigate to [perplexity.ai/library](https://www.perplexity.ai/library)
2. *(Optional)* Click **Auto Scroll to Bottom** to lazy-load older threads into the page
3. Select your export format — **Markdown** or **JSON**
4. Click **Export Visible Threads**
5. Your files will download automatically

> **Tip:** On subsequent runs, only new conversations are exported. Previously exported threads are tracked in the extension's local sandbox and automatically skipped.

---

## 📦 Export Schema

### JSON Format

Each exported file contains an array of thread objects:

```json
[
  {
    "title": "How does quantum entanglement work?",
    "slug": "abc123-def456",
    "source": "perplexity",
    "url": "https://www.perplexity.ai/search/abc123-def456",
    "exported_at": "2026-05-20T06:30:00.000Z",
    "chat_messages": [
      {
        "sender": "human",
        "text": "How does quantum entanglement work?",
        "created_at": "2026-05-19T14:22:00.000Z"
      },
      {
        "sender": "assistant",
        "text": "Quantum entanglement is a phenomenon where...",
        "created_at": "2026-05-19T14:22:01.000Z"
      }
    ]
  }
]
```

### Markdown Format

```markdown
# How does quantum entanglement work?

**URL:** https://www.perplexity.ai/search/abc123-def456
**Exported:** 2026-05-20T06:30:00.000Z

## User

How does quantum entanglement work?

## Assistant

Quantum entanglement is a phenomenon where...

---
```

---

## 🔒 Privacy & Security

- **100% Client-Side** — All processing happens inside your browser's extension sandbox
- **Zero External Requests** — No data is sent to any server other than Perplexity's own API (using your existing session cookies)
- **No Telemetry** — No analytics, no tracking pixels, no usage reporting
- **Minimal Permissions** — Only requests `activeTab`, `downloads`, `scripting`, and `storage`
- **No Remote Code** — All JavaScript is bundled locally; no CDN dependencies for logic

---

## 🛠️ Technical Details

| Aspect | Detail |
|--------|--------|
| **Manifest Version** | V3 (latest Chrome standard) |
| **Content Script Injection** | On-demand via `chrome.scripting.executeScript` with `document_idle` fallback |
| **HTTP Strategy** | Async `XMLHttpRequest` with automatic method detection (GET/POST) |
| **Rate Limiting** | 100ms delay between individual thread fetches; 100ms between batches |
| **Batch Size** | 10 threads per batch; 100 threads per download chunk |
| **State Persistence** | `chrome.storage.local` for export history and UI state across popup lifecycles |
| **Self-Healing** | Popup pings the content script on open; resets UI if the script is no longer active |
| **Download Routing** | All downloads go through the background service worker to survive popup close events |

---

## 🤝 Contributing

Contributions are welcome! Please follow these guidelines:

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** with clear messages (`git commit -m "Add amazing feature"`)
4. **Push** to your branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<div align="center">

### 👤 Author

**Hassan Ali M Ali**

[![Website](https://img.shields.io/badge/Website-hassanali.site-10B981?style=flat-square&logo=google-chrome&logoColor=white)](https://hassanali.site)
[![GitHub](https://img.shields.io/badge/GitHub-HassanAliMAli-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/HassanAliMAli)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-hassanalimali-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/hassanalimali)
[![Email](https://img.shields.io/badge/Email-hassanali205031%40gmail.com-EA4335?style=flat-square&logo=gmail&logoColor=white)](mailto:hassanali205031@gmail.com)

---

*If PerplexPorter saved you time, consider giving it a ⭐ on GitHub!*

</div>
