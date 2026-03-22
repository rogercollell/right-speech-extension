const STORAGE_KEY = "dyrnt_postponed";
const STATS_KEY = "dyrnt_stats";

document.addEventListener("DOMContentLoaded", () => {
  loadStats();
  loadPostponed();

  document.getElementById("clear-all").addEventListener("click", () => {
    chrome.storage.local.set({ [STORAGE_KEY]: [] }, () => {
      loadPostponed();
    });
  });
});

function loadStats() {
  chrome.storage.local.get(STATS_KEY, (result) => {
    const stats = result[STATS_KEY] || {
      shown: 0,
      proceeded: 0,
      postponed: 0,
      closed: 0,
    };
    document.getElementById("stat-shown").textContent = stats.shown;
    document.getElementById("stat-saved").textContent =
      stats.postponed + stats.closed;
    document.getElementById("stat-proceeded").textContent = stats.proceeded;
  });
}

function loadPostponed() {
  chrome.storage.local.get(STORAGE_KEY, (result) => {
    const postponed = result[STORAGE_KEY] || [];
    const list = document.getElementById("postponed-list");
    const countBadge = document.getElementById("postponed-count");
    const clearBtn = document.getElementById("clear-all");

    countBadge.textContent = postponed.length;
    clearBtn.disabled = postponed.length === 0;

    if (postponed.length === 0) {
      list.innerHTML =
        '<p class="empty-state">No postponed items yet. Keep it up!</p>';
      return;
    }

    const now = new Date();
    list.innerHTML = postponed
      .slice()
      .reverse()
      .map((item, reversedIndex) => {
        const index = postponed.length - 1 - reversedIndex;
        const savedDate = new Date(item.date);
        const revisitDate = new Date(item.revisitAfter);
        const isReady = now >= revisitDate;
        const timeAgo = getRelativeTime(savedDate);

        return `
        <div class="postponed-item">
          <div class="postponed-item-info">
            <div class="postponed-item-title" title="${escapeHtml(item.title || item.url)}">${escapeHtml(item.title || "Untitled")}</div>
            <div class="postponed-item-date ${isReady ? "postponed-item-ready" : ""}">
              ${isReady ? "Ready to revisit" : timeAgo}
            </div>
          </div>
          <div class="postponed-item-actions">
            <button class="item-btn visit" data-url="${escapeHtml(item.url)}" title="Open link">Go</button>
            <button class="item-btn remove" data-index="${index}" title="Remove">X</button>
          </div>
        </div>
      `;
      })
      .join("");

    // Bind visit buttons
    list.querySelectorAll(".item-btn.visit").forEach((btn) => {
      btn.addEventListener("click", () => {
        chrome.tabs.create({ url: btn.dataset.url });
      });
    });

    // Bind remove buttons
    list.querySelectorAll(".item-btn.remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.index, 10);
        chrome.storage.local.get(STORAGE_KEY, (result) => {
          const items = result[STORAGE_KEY] || [];
          items.splice(idx, 1);
          chrome.storage.local.set({ [STORAGE_KEY]: items }, () => {
            loadPostponed();
          });
        });
      });
    });
  });
}

function getRelativeTime(date) {
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  return `${diffDays}d ago`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
