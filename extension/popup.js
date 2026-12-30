(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  document.head.append(el('style', { textContent: PANEL_CSS }));
  const root = document.getElementById('root');
  if (!/^https:/.test(tab?.url || '')) root.append(el('div', { className: 'box', textContent: 'Önce videonun olduğu sayfayı aç.' }));
  else root.append(await buildPanel({ getUrl: () => tab.url, now: null, send: async (l) => { await chrome.tabs.update(tab.id, { url: l }); close(); } }));
})();
