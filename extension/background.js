importScripts('link.js');
chrome.runtime.onInstalled.addListener(() => {
  const contexts = ['page', 'link', 'video', 'audio'];
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'cevirio', title: 'Cevirio ile indir', contexts });
    chrome.contextMenus.create({ id: 'mp4', parentId: 'cevirio', title: 'MP4 (video)', contexts });
    chrome.contextMenus.create({ id: 'mp3', parentId: 'cevirio', title: 'MP3 (ses)', contexts });
  });
});
// Uses the quality last chosen in the panel.
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const s = await chrome.storage.local.get(DEFAULTS), type = info.menuItemId;
  const link = cevirioLink({ url: info.linkUrl || info.pageUrl, type, height: type === 'mp4' ? s.height : '', kbps: type === 'mp3' ? s.kbps : '' });
  chrome.tabs.update(tab.id, { url: link });
});
