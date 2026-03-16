// ============================================================
// CONTENT SCRIPT — Gmail Email Simplifier
// Injects sidebar into Gmail and reads email content
// ============================================================

(function () {
  "use strict";

  // ── State ───────────────────────────────────────────────
  let sidebar = null;
  let toggleBtn = null;
  let isCollapsed = false;
  let lastEmailContent = "";
  let isProcessing = false;
  let currentLanguage = "English";
  let observer = null;
  let keywords = [];
  let isNotificationsOpen = false;

  // ── Initialize ──────────────────────────────────────────
  function init() {
    loadPreferences();
    injectSidebar();
    startEmailObserver();
  }

  // ── Load stored preferences ─────────────────────────────
  function loadPreferences() {
    chrome.storage.local.get(["preferredLanguage", "sidebarCollapsed", "watchedKeywords"], (result) => {
      if (result.preferredLanguage) {
        currentLanguage = result.preferredLanguage;
      }
      if (result.sidebarCollapsed) {
        isCollapsed = result.sidebarCollapsed;
        collapse(false); // Apply collapse state if loaded
      }
      if (result.watchedKeywords) {
        keywords = result.watchedKeywords;
      }
    });
  }

  // ── Inject Sidebar HTML ─────────────────────────────────
  function injectSidebar() {
    if (document.getElementById("gmail-simplifier-sidebar")) return;

    // Create toggle button
    toggleBtn = document.createElement("button");
    toggleBtn.id = "simplifier-toggle-btn";
    toggleBtn.title = "Toggle Email Simplifier";
    toggleBtn.textContent = "✦ AI";
    toggleBtn.addEventListener("click", toggleSidebar);
    document.body.appendChild(toggleBtn);

    // Create sidebar container
    sidebar = document.createElement("div");
    sidebar.id = "gmail-simplifier-sidebar";
    sidebar.innerHTML = buildSidebarHTML();
    document.body.appendChild(sidebar);

    // Push Gmail content to the left
    adjustGmailLayout(true);

    // Wire up events
    bindEvents();

    // If collapsed from storage, apply it
    chrome.storage.local.get(["sidebarCollapsed"], (data) => {
      if (data.sidebarCollapsed) {
        collapse(false);
      }
    });
  }

  // ── Build Sidebar HTML ──────────────────────────────────
  function buildSidebarHTML() {
    return `
      <div id="simplifier-header">
        <div class="simplifier-header-top">
          <div class="simplifier-logo">
            <div class="simplifier-logo-icon">✦</div>
            <div>
              <div class="simplifier-title">Email Simplifier</div>
              <div class="simplifier-subtitle">Powered by Groq AI</div>
            </div>
          </div>
          </div>
          <div class="header-actions">
            <button id="simplifier-notify-toggle-btn" title="Notification Watchlist">🔔</button>
            <button id="simplifier-settings-toggle-btn" title="Settings">⚙️</button>
            <button id="simplifier-collapse-btn" title="Collapse sidebar">‹</button>
          </div>
        </div>

        <div class="language-row">
          <span class="language-label">Language:</span>
          <select id="simplifier-language-select">
            <option value="English">🇬🇧 English</option>
            <option value="Tamil">🇮🇳 Tamil</option>
            <option value="Hindi">🇮🇳 Hindi</option>
            <option value="French">🇫🇷 French</option>
            <option value="Spanish">🇪🇸 Spanish</option>
          </select>
        </div>

        <button id="simplifier-btn">
          <span id="simplifier-btn-icon">✦</span>
          <span id="simplifier-btn-text">Simplify Email</span>
        </button>
      </div>

      <div id="simplifier-content">
        <div id="simplifier-empty">
          <div class="empty-icon">📬</div>
          <div class="empty-title">Open an email to begin</div>
          <div class="empty-desc">Click on any email in Gmail and hit the Simplify button to get an AI-powered summary.</div>
        </div>

        <div id="simplifier-loading">
          <div class="spinner"></div>
          <div class="loading-text">Simplifying<span class="loading-dots"></span></div>
        </div>

        <div id="simplifier-error">
          <div class="error-icon">⚠️</div>
          <div class="error-title">Something went wrong</div>
          <div class="error-message" id="simplifier-error-msg">Unknown error occurred.</div>
        </div>

        <div id="simplifier-result">
          <div class="result-card card-simplified">
            <div class="card-header">
              <span class="card-icon">📝</span>
              <span class="card-title">Simplified</span>
            </div>
            <div class="card-body" id="result-simplified"></div>
          </div>

          <div class="result-card card-actions">
            <div class="card-header">
              <span class="card-icon">✅</span>
              <span class="card-title">Action Points</span>
            </div>
            <ul class="action-list" id="result-actions"></ul>
          </div>

          <div class="result-card card-summary">
            <div class="card-header">
              <span class="card-icon">💡</span>
              <span class="card-title">Key Summary</span>
            </div>
            <ul class="summary-list" id="result-summary"></ul>
          </div>
        </div>

        <!-- Notification Watchlist View -->
        <div id="simplifier-notifications-view" style="display: none;">
          <div class="view-header">
            <span class="view-title">Keyword Watchlist</span>
            <button id="simplifier-close-notify-btn" class="close-btn">&times;</button>
          </div>
          <p class="view-desc">Add keywords to get real-time browser notifications when they appear in your emails.</p>
          
          <div class="keyword-form">
            <input type="text" id="simplifier-keyword-input" placeholder="e.g. Urgent, Meeting...">
            <button id="simplifier-add-keyword-btn">Add</button>
          </div>

          <div id="simplifier-keyword-list" class="keyword-list">
            <!-- Keywords injected here -->
          </div>
        </div>

        <!-- Settings View -->
        <div id="simplifier-settings-view" style="display: none;">
          <div class="view-header">
            <span class="view-title">Settings</span>
            <button id="simplifier-close-settings-btn" class="close-btn">&times;</button>
          </div>
          
          <div class="settings-section">
            <label class="settings-label">Groq API Key</label>
            <p class="settings-desc">Your key is stored locally on this device. <a href="https://console.groq.com/keys" target="_blank" style="color:var(--accent-light)">Get a free key here.</a></p>
            <div class="api-key-input-row">
              <input type="password" id="simplifier-api-key-input" placeholder="gsk_...">
              <button id="simplifier-save-api-key-btn">Save</button>
            </div>
            <div id="api-key-status" class="status-msg"></div>
          </div>
        </div>
      </div>

      <div id="simplifier-footer">
        <div class="footer-text">
          <span>Gmail Simplifier</span>
          <span class="footer-badge">Groq AI</span>
        </div>
      </div>
    `;
  }

  // ── Bind Events ─────────────────────────────────────────
  function bindEvents() {
    // Simplify button
    const btn = document.getElementById("simplifier-btn");
    btn.addEventListener("click", () => {
      const emailContent = extractEmailContent();
      if (!emailContent) {
        showError("No email content found. Please open an email first.");
        return;
      }
      simplifyEmail(emailContent);
    });

    // Collapse button
    const collapseBtn = document.getElementById("simplifier-collapse-btn");
    collapseBtn.addEventListener("click", () => toggleSidebar());

    // Language selector
    const langSelect = document.getElementById("simplifier-language-select");
    langSelect.value = currentLanguage;
    langSelect.addEventListener("change", (e) => {
      currentLanguage = e.target.value;
      chrome.storage.local.set({ preferredLanguage: currentLanguage });
    });

    // Notification toggles
    document.getElementById("simplifier-notify-toggle-btn").addEventListener("click", toggleNotificationsView);
    document.getElementById("simplifier-close-notify-btn").addEventListener("click", toggleNotificationsView);

    // Settings toggles
    document.getElementById("simplifier-settings-toggle-btn").addEventListener("click", toggleSettingsView);
    document.getElementById("simplifier-close-settings-btn").addEventListener("click", toggleSettingsView);

    // Keyword management
    document.getElementById("simplifier-add-keyword-btn").addEventListener("click", addKeyword);
    document.getElementById("simplifier-keyword-input").addEventListener("keypress", (e) => {
      if (e.key === "Enter") addKeyword();
    });

    // API Key management
    document.getElementById("simplifier-save-api-key-btn").addEventListener("click", saveApiKey);
  }

  function toggleSettingsView() {
    isNotificationsOpen = false;
    const settingsView = document.getElementById("simplifier-settings-view");
    const notifyView = document.getElementById("simplifier-notifications-view");
    const resultView = document.getElementById("simplifier-result");
    const emptyView = document.getElementById("simplifier-empty");

    const isOpen = settingsView.style.display === "flex";

    if (!isOpen) {
      settingsView.style.display = "flex";
      notifyView.style.display = "none";
      resultView.style.display = "none";
      emptyView.style.display = "none";
      loadApiKeyIntoInput();
    } else {
      settingsView.style.display = "none";
      restoreMainView();
    }
  }

  function restoreMainView() {
    const resultView = document.getElementById("simplifier-result");
    const emptyView = document.getElementById("simplifier-empty");
    if (document.getElementById("result-simplified").textContent) {
      resultView.style.display = "flex";
    } else {
      emptyView.style.display = "flex";
    }
  }

  function saveApiKey() {
    const key = document.getElementById("simplifier-api-key-input").value.trim();
    const status = document.getElementById("api-key-status");
    
    if (!key.startsWith("gsk_")) {
      status.textContent = "Invalid key format (must start with gsk_)";
      status.style.color = "var(--error)";
      return;
    }

    chrome.storage.local.set({ groqApiKey: key }, () => {
      status.textContent = "Key saved successfully!";
      status.style.color = "var(--success)";
      setTimeout(() => { status.textContent = ""; }, 3000);
    });
  }

  function loadApiKeyIntoInput() {
    chrome.storage.local.get(["groqApiKey"], (res) => {
      if (res.groqApiKey) {
        document.getElementById("simplifier-api-key-input").value = res.groqApiKey;
      }
    });
  }

  function toggleNotificationsView() {
    // Ensure settings is closed
    document.getElementById("simplifier-settings-view").style.display = "none";
    
    isNotificationsOpen = !isNotificationsOpen;
    const notifyView = document.getElementById("simplifier-notifications-view");
    const resultView = document.getElementById("simplifier-result");
    const emptyView = document.getElementById("simplifier-empty");

    if (isNotificationsOpen) {
      notifyView.style.display = "flex";
      resultView.style.display = "none";
      emptyView.style.display = "none";
      renderKeywords();
    } else {
      notifyView.style.display = "none";
      restoreMainView();
    }
  }

  function addKeyword() {
    const input = document.getElementById("simplifier-keyword-input");
    const val = input.value.trim().toLowerCase();
    if (val && !keywords.includes(val)) {
      keywords.push(val);
      chrome.storage.local.set({ watchedKeywords: keywords });
      renderKeywords();
      input.value = "";
    }
  }

  function removeKeyword(keyword) {
    keywords = keywords.filter(k => k !== keyword);
    chrome.storage.local.set({ watchedKeywords: keywords });
    renderKeywords();
  }

  function renderKeywords() {
    const list = document.getElementById("simplifier-keyword-list");
    list.innerHTML = "";
    keywords.forEach(kw => {
      const tag = document.createElement("div");
      tag.className = "keyword-tag";
      tag.innerHTML = `
        <span>${kw}</span>
        <span class="remove-keyword" data-keyword="${kw}">&times;</span>
      `;
      tag.querySelector(".remove-keyword").onclick = () => removeKeyword(kw);
      list.appendChild(tag);
    });
  }

  // ── Read Email Content from Gmail DOM ───────────────────
  function extractEmailContent() {
    // Gmail renders email body in these selectors (order of priority)
    const selectors = [
      ".a3s.aiL",         // Main email body
      ".a3s",             // Alternative
      "[data-message-id] .ii.gt .a3s",
      ".gmail_quote",     // Quoted emails
      ".message-body"
    ];

    let emailText = "";

    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el && el.innerText && el.innerText.trim().length > 10) {
        emailText = el.innerText.trim();
        break;
      }
    }

    // Fallback: try to grab all visible email content
    if (!emailText) {
      const allMsg = document.querySelectorAll(".ii.gt");
      if (allMsg.length > 0) {
        emailText = Array.from(allMsg)
          .map(el => el.innerText.trim())
          .filter(t => t.length > 0)
          .join("\n\n");
      }
    }

    // Limit to 8000 chars to avoid huge API requests
    if (emailText.length > 8000) {
      emailText = emailText.substring(0, 8000) + "\n[Email truncated for length]";
    }

    return emailText;
  }

  // ── Simplify Email ───────────────────────────────────────
  function simplifyEmail(emailContent) {
    if (isProcessing) return;

    // Check if extension context is still valid
    if (!chrome.runtime?.id) {
      showError("Extension was reloaded. Please refresh this Gmail tab (F5) and try again.");
      return;
    }

    isProcessing = true;
    showLoading();

    try {
      chrome.runtime.sendMessage(
        {
          type: "SIMPLIFY_EMAIL",
          emailContent: emailContent,
          language: currentLanguage
        },
        (response) => {
          isProcessing = false;

          if (chrome.runtime.lastError) {
            const msg = chrome.runtime.lastError.message || "";
            if (msg.includes("Extension context invalidated") || msg.includes("context invalidated")) {
              showError("Extension was reloaded. Please refresh this Gmail tab (press F5) and try again.");
            } else {
              showError("Extension error: " + msg);
            }
            return;
          }

          if (!response) {
            showError("No response from background service. Try reloading the extension.");
            return;
          }

          if (response.success) {
            showResult(response.data);
          } else {
            showError(response.error || "Failed to simplify email.");
          }
        }
      );
    } catch (err) {
      isProcessing = false;
      showError("Extension error: " + err.message + ". Try refreshing the page.");
    }
  }

  // ── UI State Helpers ─────────────────────────────────────
  function showLoading() {
    document.getElementById("simplifier-empty").style.display = "none";
    document.getElementById("simplifier-loading").classList.add("active");
    document.getElementById("simplifier-result").classList.remove("visible");
    document.getElementById("simplifier-error").classList.remove("visible");

    const btn = document.getElementById("simplifier-btn");
    btn.disabled = true;
    document.getElementById("simplifier-btn-text").textContent = "Simplifying...";
  }

  function showResult(data) {
    document.getElementById("simplifier-loading").classList.remove("active");
    document.getElementById("simplifier-error").classList.remove("visible");

    // Simplified section
    document.getElementById("result-simplified").textContent = data.simplified || "No simplification available.";

    // Action points
    const actionsList = document.getElementById("result-actions");
    actionsList.innerHTML = "";
    if (data.actionPoints && data.actionPoints.length > 0) {
      data.actionPoints.forEach(action => {
        const li = document.createElement("li");
        li.textContent = action;
        actionsList.appendChild(li);
      });
    } else {
      const li = document.createElement("li");
      li.textContent = "No specific actions required.";
      actionsList.appendChild(li);
    }

    // Summary bullets
    const summaryList = document.getElementById("result-summary");
    summaryList.innerHTML = "";
    if (data.summary && data.summary.length > 0) {
      data.summary.forEach(point => {
        const li = document.createElement("li");
        const bullet = document.createElement("span");
        bullet.className = "summary-bullet";
        const text = document.createElement("span");
        text.textContent = point;
        li.appendChild(bullet);
        li.appendChild(text);
        summaryList.appendChild(li);
      });
    }

    document.getElementById("simplifier-result").classList.add("visible");

    const btn = document.getElementById("simplifier-btn");
    btn.disabled = false;
    document.getElementById("simplifier-btn-text").textContent = "Simplify Again";
  }

  function showError(message) {
    document.getElementById("simplifier-loading").classList.remove("active");
    document.getElementById("simplifier-result").classList.remove("visible");
    document.getElementById("simplifier-error").classList.add("visible");
    document.getElementById("simplifier-error-msg").textContent = message;

    const btn = document.getElementById("simplifier-btn");
    btn.disabled = false;
    document.getElementById("simplifier-btn-text").textContent = "Retry";
  }

  // ── Sidebar Collapse/Expand ──────────────────────────────
  function toggleSidebar() {
    if (isCollapsed) {
      expand();
    } else {
      collapse();
    }
  }

  function collapse(save = true) {
    isCollapsed = true;
    sidebar.classList.add("collapsed");
    const colBtn = document.getElementById("simplifier-collapse-btn");
    if (colBtn) colBtn.textContent = "›";
    adjustGmailLayout(false);
    if (save) chrome.storage.local.set({ sidebarCollapsed: true });
  }

  function expand() {
    isCollapsed = false;
    sidebar.classList.remove("collapsed");
    const colBtn = document.getElementById("simplifier-collapse-btn");
    if (colBtn) colBtn.textContent = "‹";
    adjustGmailLayout(true);
    chrome.storage.local.set({ sidebarCollapsed: false });
  }

  // ── Adjust Gmail Layout ──────────────────────────────────
  function adjustGmailLayout(sidebarOpen) {
    const sidebarW = sidebarOpen ? "360px" : "44px";
    // Push the main Gmail content area to avoid overlap
    const mainContent = document.querySelector(".nH.bkL") || document.querySelector(".nH") || document.body;
    if (mainContent && mainContent !== document.body) {
      mainContent.style.marginRight = sidebarW;
      mainContent.style.transition = "margin-right 0.35s cubic-bezier(0.4, 0, 0.2, 1)";
    }
  }

  // ── Watch for email changes ──────────────────────────────
  function startEmailObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver(debounce(() => {
      const emailContent = extractEmailContent();
      if (emailContent && emailContent !== lastEmailContent && emailContent.length > 30) {
        lastEmailContent = emailContent;
        // Auto-simplify when a new email is opened
        if (!isCollapsed) {
          simplifyEmail(emailContent);
        }

        // Keyword check for notifications
        checkKeywords(emailContent);
      }
    }, 1200));

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: false,
      attributes: false
    });
  }

  function checkKeywords(text) {
    if (!keywords || keywords.length === 0) return;
    
    const lowerText = text.toLowerCase();
    const matches = keywords.filter(kw => lowerText.includes(kw));
    
    if (matches.length > 0) {
      chrome.runtime.sendMessage({
        type: "NOTIFY_MATCH",
        keywords: matches,
        snippet: text.substring(0, 100) + "..."
      });
    }
  }

  // ── Debounce Utility ─────────────────────────────────────
  function debounce(fn, delay) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  // ── Start ────────────────────────────────────────────────
  // Wait for Gmail to fully load before injecting
  if (document.readyState === "complete") {
    init();
  } else {
    window.addEventListener("load", init);
  }
})();
