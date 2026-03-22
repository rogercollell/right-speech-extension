const STORAGE_KEY = "dyrnt_postponed";
const ALARM_NAME = "dyrnt_reminder_check";

// Set up reminder alarm on install
chrome.runtime.onInstalled.addListener(() => {
  console.log("[DYRNT] Extension installed. Your wallet thanks you.");

  // Check for postponed items every 6 hours
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 360 });
});

// Also ensure alarm exists on startup
chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 360 });
});

// Handle alarm — notify about items ready to revisit
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  chrome.storage.local.get(STORAGE_KEY, (result) => {
    const postponed = result[STORAGE_KEY] || [];
    const now = new Date();
    const ready = postponed.filter((item) => new Date(item.revisitAfter) <= now);

    if (ready.length > 0) {
      // Use the badge to indicate items are ready
      chrome.action.setBadgeText({ text: String(ready.length) });
      chrome.action.setBadgeBackgroundColor({ color: "#E8C547" });
    }
  });
});

// Handle tab close requests from content script
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.action === "closeTab" && sender.tab?.id) {
    chrome.tabs.remove(sender.tab.id);
  }
});

// Clear badge when popup is opened
chrome.action.onClicked.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
});
