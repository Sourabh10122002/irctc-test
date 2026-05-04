const STORAGE_KEY = 'irctc_config';

// Holds the full station text selected from suggestions (e.g. "BARBANKI - BBK")
const selected = { from: '', to: '' };

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function injectAndSend(tabId, msg) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(resp);
    });
  });
}

function showLog(lines) {
  const logEl = document.getElementById('log');
  logEl.style.display = 'block';
  logEl.innerHTML = lines.map(l => `<p>${l}</p>`).join('');
}

function escHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Station autocomplete ──────────────────────────────────────────────────────

function setupStationAC(inputId, panelId, index) {
  const input = document.getElementById(inputId);
  const panel = document.getElementById(panelId);
  let timer = null;

  input.addEventListener('input', async () => {
    const q = input.value.trim();
    selected[inputId] = ''; // Clear selection when user types manually

    if (q.length < 3) {
      panel.style.display = 'none';
      return;
    }

    clearTimeout(timer);
    timer = setTimeout(async () => {
      panel.innerHTML = '<div class="suggest-msg">Searching…</div>';
      panel.style.display = 'block';

      const tab = await getActiveTab();
      if (!tab || !tab.url.includes('irctc.co.in')) {
        panel.innerHTML = '<div class="suggest-msg">Open the IRCTC tab first</div>';
        return;
      }

      const resp = await injectAndSend(tab.id, { action: 'suggest', query: q, index });

      if (!resp || !resp.suggestions.length) {
        panel.innerHTML = '<div class="suggest-msg">No results found</div>';
        return;
      }

      panel.innerHTML = resp.suggestions
        .map(s => `<div class="suggest-item">${escHtml(s)}</div>`)
        .join('');

      panel.querySelectorAll('.suggest-item').forEach(item => {
        item.addEventListener('mousedown', e => {
          e.preventDefault();
          input.value = item.textContent;
          selected[inputId] = item.textContent;
          // Mark selected
          panel.querySelectorAll('.suggest-item').forEach(i => i.classList.remove('selected'));
          item.classList.add('selected');
          panel.style.display = 'none';
          saveConfig();
        });
      });
    }, 600);
  });

  input.addEventListener('blur', () => {
    setTimeout(() => { panel.style.display = 'none'; }, 200);
  });

  input.addEventListener('focus', () => {
    if (panel.querySelector('.suggest-item')) panel.style.display = 'block';
  });
}

// ── Config persistence ────────────────────────────────────────────────────────

function getConfig() {
  return {
    from: selected.from || document.getElementById('from').value.trim(),
    to: selected.to || document.getElementById('to').value.trim(),
    date: document.getElementById('date').value.trim(),
    journeyClass: document.getElementById('journeyClass').value,
    quota: document.getElementById('quota').value,
    autoSearch: document.getElementById('autoSearch').checked,
    trainName: document.getElementById('trainName').value.trim(),
    autoBook: document.getElementById('autoBook').checked
  };
}

function saveConfig() {
  chrome.storage.local.set({ [STORAGE_KEY]: getConfig() });
}

chrome.storage.local.get(STORAGE_KEY, ({ irctc_config: c }) => {
  if (!c) return;
  document.getElementById('from').value = c.from || '';
  document.getElementById('to').value = c.to || '';
  document.getElementById('date').value = c.date || '';
  document.getElementById('journeyClass').value = c.journeyClass || 'All Classes';
  document.getElementById('quota').value = c.quota || 'General';
  document.getElementById('autoSearch').checked = c.autoSearch !== false;
  document.getElementById('trainName').value = c.trainName || '';
  document.getElementById('autoBook').checked = c.autoBook === true;
  // Restore selected values so they're used when filling
  selected.from = c.from || '';
  selected.to = c.to || '';
});

// ── Buttons ───────────────────────────────────────────────────────────────────

document.getElementById('fillBtn').addEventListener('click', async () => {
  const config = getConfig();
  if (!config.from || !config.to || !config.date) {
    showLog(['Please fill From, To, and Date.']);
    return;
  }
  saveConfig();

  const tab = await getActiveTab();
  if (!tab.url.includes('irctc.co.in')) {
    showLog(['Open https://www.irctc.co.in/nget/train-search first.']);
    return;
  }

  showLog(['Filling form…']);
  const resp = await injectAndSend(tab.id, { action: 'fill', config });
  showLog(resp?.log || ['Done.']);
});

document.getElementById('debugBtn').addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab.url.includes('irctc.co.in')) {
    showLog(['Open irctc.co.in first.']);
    return;
  }
  const resp = await injectAndSend(tab.id, { action: 'debug' });
  if (!resp) { showLog(['Debug failed.']); return; }
  showLog(resp.inputs.map(i => `[${i.tag}] placeholder="${i.placeholder}" val="${i.value}"`));
});

// ── Passenger management ──────────────────────────────────────────────────────

const PAX_KEY = 'irctc_passengers';
let passengers = [];

function renderPassengers() {
  const container = document.getElementById('passengers');
  container.innerHTML = '';
  passengers.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'pax-row';
    row.innerHTML = `
      <input class="pax-name" type="text" placeholder="Name" value="${escHtml(p.name || '')}" />
      <input class="pax-age" type="number" min="1" max="125" placeholder="Age" value="${p.age || ''}" />
      <select class="pax-gender">
        <option value="M" ${p.gender==='M'?'selected':''}>Male</option>
        <option value="F" ${p.gender==='F'?'selected':''}>Female</option>
        <option value="T" ${p.gender==='T'?'selected':''}>Trans</option>
      </select>
      <select class="pax-berth">
        <option value="">No Pref</option>
        <option value="LB" ${p.berth==='LB'?'selected':''}>Lower</option>
        <option value="MB" ${p.berth==='MB'?'selected':''}>Middle</option>
        <option value="UB" ${p.berth==='UB'?'selected':''}>Upper</option>
        <option value="SL" ${p.berth==='SL'?'selected':''}>Side Lower</option>
        <option value="SU" ${p.berth==='SU'?'selected':''}>Side Upper</option>
      </select>
      <button class="pax-remove" data-idx="${idx}" title="Remove">×</button>
    `;
    container.appendChild(row);
  });

  // Wire change/remove handlers
  container.querySelectorAll('.pax-row').forEach((row, idx) => {
    row.querySelector('.pax-name').addEventListener('input', e => { passengers[idx].name = e.target.value; saveConfig(); });
    row.querySelector('.pax-age').addEventListener('input', e => { passengers[idx].age = e.target.value; saveConfig(); });
    row.querySelector('.pax-gender').addEventListener('change', e => { passengers[idx].gender = e.target.value; saveConfig(); });
    row.querySelector('.pax-berth').addEventListener('change', e => { passengers[idx].berth = e.target.value; saveConfig(); });
    row.querySelector('.pax-remove').addEventListener('click', () => {
      passengers.splice(idx, 1);
      renderPassengers();
      saveConfig();
    });
  });
}

document.getElementById('addPaxBtn').addEventListener('click', () => {
  if (passengers.length >= 6) return;
  passengers.push({ name: '', age: '', gender: 'M', berth: '' });
  renderPassengers();
});

function getPaxConfig() {
  return {
    mobile: document.getElementById('mobile').value.trim(),
    passengers: passengers.filter(p => p.name && p.age),
    autoUpgrade: document.getElementById('autoUpgrade').checked,
    confirmBerth: document.getElementById('confirmBerth').checked,
    travelInsurance: document.getElementById('travelInsurance').checked,
    paymentMethod: document.getElementById('paymentMethod').value,
    autoContinue: document.getElementById('autoContinue').checked
  };
}

// Override saveConfig to also save passenger details
const _origSaveConfig = saveConfig;
saveConfig = function () {
  _origSaveConfig();
  chrome.storage.local.set({ [PAX_KEY]: getPaxConfig() });
};

chrome.storage.local.get(PAX_KEY, ({ irctc_passengers: p }) => {
  if (!p) {
    passengers = [{ name: '', age: '', gender: 'M', berth: '' }];
    renderPassengers();
    return;
  }
  document.getElementById('mobile').value = p.mobile || '';
  passengers = p.passengers && p.passengers.length ? p.passengers : [{ name: '', age: '', gender: 'M', berth: '' }];
  document.getElementById('autoUpgrade').checked = !!p.autoUpgrade;
  document.getElementById('confirmBerth').checked = !!p.confirmBerth;
  document.getElementById('travelInsurance').checked = !!p.travelInsurance;
  document.getElementById('paymentMethod').value = p.paymentMethod || 'BHIM';
  document.getElementById('autoContinue').checked = !!p.autoContinue;
  renderPassengers();
});

// Save mobile/checkboxes/payment method on change
['mobile', 'autoUpgrade', 'confirmBerth', 'travelInsurance', 'paymentMethod', 'autoContinue'].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener('change', saveConfig);
  if (el.tagName === 'INPUT' && el.type === 'text') el.addEventListener('input', saveConfig);
});

document.getElementById('fillCaptchaBtn').addEventListener('click', async () => {
  const captcha = document.getElementById('captchaInput').value.trim();
  if (!captcha) {
    showLog(['Type the captcha first.']);
    return;
  }
  const autoSubmit = document.getElementById('autoSubmitCaptcha').checked;

  const tab = await getActiveTab();
  if (!tab.url.includes('irctc.co.in')) {
    showLog(['Open the IRCTC page first.']);
    return;
  }

  showLog(['Filling captcha…']);
  const resp = await injectAndSend(tab.id, { action: 'fillCaptcha', captcha, autoSubmit });
  showLog(resp?.log || ['Done.']);
  // Clear captcha after use — they're single-use
  document.getElementById('captchaInput').value = '';
});

document.getElementById('fillPaxBtn').addEventListener('click', async () => {
  const paxConfig = getPaxConfig();
  if (!paxConfig.passengers.length) {
    showLog(['Add at least one passenger with name and age.']);
    return;
  }
  saveConfig();

  const tab = await getActiveTab();
  if (!tab.url.includes('irctc.co.in')) {
    showLog(['Open the IRCTC passenger details page first.']);
    return;
  }

  showLog(['Filling passenger form…']);
  const resp = await injectAndSend(tab.id, { action: 'fillPassenger', paxConfig });
  showLog(resp?.log || ['Done.']);
});

// ── Init autocomplete ─────────────────────────────────────────────────────────

setupStationAC('from', 'from-panel', 0);
setupStationAC('to', 'to-panel', 1);
