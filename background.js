// Relays the toolbar click / keyboard shortcut to every frame of the tab.
// The Jedox report lives in an iframe (/ui/wss/...), so each frame decides for itself.
function toggle(tab) {
  if (tab && tab.id != null) {
    chrome.tabs.sendMessage(tab.id, { type: "jtt-toggle" }).catch(() => {});
  }
}

chrome.action.onClicked.addListener(toggle);

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-select") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  toggle(tab);
});
