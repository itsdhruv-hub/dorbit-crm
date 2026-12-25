const DEFAULT_WEBHOOK =
  'https://dorbit-crm.vercel.app/api/justdial-webhook?token=td-jd-2026-9687567294';

const autoSyncEl = document.getElementById('autoSync');
const webhookUrlEl = document.getElementById('webhookUrl');
const syncBtn = document.getElementById('syncBtn');
const statusEl = document.getElementById('status');

chrome.storage.local.get(
  ['autoSync', 'webhookUrl', 'lastSyncAt', 'lastSyncStats'],
  (data) => {
    autoSyncEl.checked = data.autoSync !== false;
    webhookUrlEl.value = data.webhookUrl || DEFAULT_WEBHOOK;
    if (data.lastSyncStats) {
      const s = data.lastSyncStats;
      statusEl.textContent = `Last auto-sync: ${s.created || 0} new, ${s.updated || 0} updated.`;
    }
  }
);

autoSyncEl.addEventListener('change', () => {
  chrome.storage.local.set({ autoSync: autoSyncEl.checked });
});

webhookUrlEl.addEventListener('change', () => {
  chrome.storage.local.set({ webhookUrl: webhookUrlEl.value.trim() || DEFAULT_WEBHOOK });
});

syncBtn.addEventListener('click', async () => {
  syncBtn.disabled = true;
  statusEl.style.color = '#475569';
  statusEl.textContent = 'Scanning Justdial tab...';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !String(tab.url || '').includes('justdial.com')) {
      statusEl.style.color = '#b91c1c';
      statusEl.textContent = 'Please open your Justdial Enquiries tab first.';
      return;
    }
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'TD_SYNC_NOW' });
    if (res?.ok) {
      statusEl.style.color = '#059669';
      statusEl.textContent = `Synced: ${res.created || 0} new lead(s), ${res.updated || 0} updated.`;
    } else {
      statusEl.style.color = '#b91c1c';
      statusEl.textContent = res?.error || 'Could not find Justdial leads on this tab.';
    }
  } catch (err) {
    statusEl.style.color = '#b91c1c';
    statusEl.textContent = err?.message || 'Reload the Justdial tab and try again.';
  } finally {
    syncBtn.disabled = false;
  }
});
