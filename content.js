function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;

function setAndDispatch(input, value, inputType = 'insertText') {
  nativeSetter.call(input, value);
  input.dispatchEvent(new InputEvent('input', {
    bubbles: true, cancelable: true, inputType,
    data: inputType === 'insertText' ? value : null
  }));
}

async function typeIntoInput(input, text) {
  input.focus();
  input.click();
  await sleep(100);
  setAndDispatch(input, '', 'deleteContentBackward');
  await sleep(80);
  setAndDispatch(input, text, 'insertText');
  input.dispatchEvent(new KeyboardEvent('keyup', { key: text.slice(-1), bubbles: true }));
}

function findAllSuggestions() {
  const selectors = [
    '.ui-autocomplete-panel .ui-autocomplete-list-item',
    '.p-autocomplete-panel .p-autocomplete-item',
    '.ui-autocomplete-items li',
    '.p-autocomplete-items li',
    '[class*="autocomplete-panel"] li',
    '[class*="autocomplete"] li[class*="item"]'
  ];
  for (const sel of selectors) {
    const items = [...document.querySelectorAll(sel)];
    if (items.length) return items;
  }
  return [];
}

function findStationInput(index) {
  const acInputs = document.querySelectorAll('p-autocomplete input');
  if (acInputs[index]) return acInputs[index];
  const placeholders = index === 0
    ? ['From', 'from', 'Origin', 'Source']
    : ['To', 'to', 'Destination'];
  for (const ph of placeholders) {
    const el = document.querySelector(`input[placeholder="${ph}"]`) ||
               document.querySelector(`input[placeholder*="${ph}"]`);
    if (el) return el;
  }
  return null;
}

async function fillStation(index, text) {
  const input = findStationInput(index);
  if (!input) return { ok: false, reason: 'input not found' };

  await typeIntoInput(input, text);
  await sleep(2200);

  const items = findAllSuggestions();
  if (!items.length) return { ok: false, reason: 'no suggestions appeared' };

  // Prefer an exact text match; fallback to first result
  const exact = items.find(i => i.textContent.trim() === text);
  (exact || items[0]).click();
  await sleep(400);
  return { ok: true };
}

// Returns suggestions for the given query without keeping the autocomplete open
async function handleSuggest({ query, index }) {
  const input = findStationInput(index);
  if (!input) return { suggestions: [] };

  await typeIntoInput(input, query);
  await sleep(2000);

  const items = findAllSuggestions();
  const suggestions = items.map(i => i.textContent.trim()).filter(Boolean);

  // Close the dropdown so the IRCTC page isn't left in a dirty state
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
  await sleep(100);

  return { suggestions };
}

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june',
                     'july', 'august', 'september', 'october', 'november', 'december'];

function findOpenDatepicker() {
  const candidates = document.querySelectorAll(
    '.ui-datepicker, .p-datepicker, [class*="datepicker"]'
  );
  for (const dp of candidates) {
    const r = dp.getBoundingClientRect();
    const visible = r.width > 0 && r.height > 0 && getComputedStyle(dp).display !== 'none';
    if (visible) return dp;
  }
  return null;
}

// Opens the PrimeNG Calendar UI, navigates to the target month, clicks the day cell.
// Most reliable method — uses PrimeNG's own click handlers so its model stays in sync.
async function fillDate(dateStr) {
  const [day, month, year] = dateStr.split('/').map(Number);

  const calEl = document.querySelector('p-calendar');
  if (!calEl) return false;
  const calInput = calEl.querySelector('input');
  if (!calInput) return false;

  // Open the datepicker overlay
  calInput.focus();
  calInput.click();
  await sleep(600);

  let dp = findOpenDatepicker();
  if (!dp) {
    // Try clicking again — some PrimeNG versions need a focus-then-click cycle
    calInput.click();
    await sleep(600);
    dp = findOpenDatepicker();
  }
  if (!dp) return false;

  // Navigate to the correct month using prev/next arrows
  for (let attempt = 0; attempt < 36; attempt++) {
    const monthEl = dp.querySelector('.ui-datepicker-month, .p-datepicker-month, [class*="month"]:not([class*="-icon"])');
    const yearEl = dp.querySelector('.ui-datepicker-year, .p-datepicker-year, [class*="year"]:not([class*="-icon"])');
    if (!monthEl || !yearEl) break;

    const currentMonth = MONTH_NAMES.findIndex(m => monthEl.textContent.toLowerCase().includes(m));
    const currentYear = parseInt(yearEl.textContent.match(/\d{4}/)?.[0] || '0', 10);
    if (currentMonth === -1 || !currentYear) break;

    const diff = (year - currentYear) * 12 + (month - 1) - currentMonth;
    if (diff === 0) break;

    const navBtn = diff > 0
      ? dp.querySelector('.ui-datepicker-next, .p-datepicker-next, [class*="next"]')
      : dp.querySelector('.ui-datepicker-prev, .p-datepicker-prev, [class*="prev"]');
    if (!navBtn) break;
    navBtn.click();
    await sleep(180);
  }

  // Click the day cell — skip cells from adjacent months
  const cells = dp.querySelectorAll('td');
  for (const cell of cells) {
    if (cell.className.match(/other-month|p-datepicker-other-month/)) continue;
    const link = cell.querySelector('a, span') || cell;
    if (parseInt(link.textContent.trim(), 10) === day) {
      link.click();
      await sleep(300);
      return true;
    }
  }

  return false;
}

async function selectDropdown(containerOrSelector, labelText) {
  const container = typeof containerOrSelector === 'string'
    ? document.querySelector(containerOrSelector)
    : containerOrSelector;
  if (!container || !labelText) return false;

  const trigger =
    container.querySelector('.ui-dropdown-trigger') ||
    container.querySelector('.p-dropdown-trigger') ||
    container;
  trigger.click();
  await sleep(500);

  const items = document.querySelectorAll(
    '.ui-dropdown-item, .p-dropdown-item, .ui-dropdown-items li, .p-dropdown-items li'
  );
  // Class codes (SL, 3A, 2A, 1A, CC, 2S, 3E) — match the parenthesized form so we don't
  // accidentally match "(2A)" when the user picked "(2S)"
  const isClassCode = /^[1-3][AES]$|^SL$|^CC$|^2S$/i.test(labelText.trim());
  const target = labelText.toLowerCase();

  for (const item of items) {
    const t = item.textContent.trim().toLowerCase();
    const matches = isClassCode
      ? t.includes(`(${target})`)
      : t.includes(target);
    if (matches) {
      item.click();
      await sleep(300);
      return true;
    }
  }
  return false;
}

function debugInputs() {
  return [...document.querySelectorAll('input, p-autocomplete, p-dropdown, p-calendar')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
    .map(el => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      placeholder: el.placeholder || '',
      class: el.className.substring(0, 80),
      value: el.value || ''
    }));
}

// Waits for a selector to appear in the DOM (uses MutationObserver)
function waitForElement(selectors, timeout = 20000) {
  const selectorList = Array.isArray(selectors) ? selectors : [selectors];
  const find = () => {
    for (const sel of selectorList) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  };

  return new Promise((resolve) => {
    const existing = find();
    if (existing) return resolve(existing);

    const observer = new MutationObserver(() => {
      const el = find();
      if (el) {
        observer.disconnect();
        resolve(el);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeout);
  });
}

// Dispatches a click sequence with realistic timing — IRCTC's session validator
// flags microsecond-spaced events as "double click" / bot activity and kicks you
// to /nget/error. Adds ~130ms total delay to mimic a real human click.
async function realClick(el) {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: cx, clientY: cy, button: 0 };

  // Hover
  el.dispatchEvent(new MouseEvent('mouseover', base));
  el.dispatchEvent(new MouseEvent('mousemove', base));
  await sleep(50);

  // Press
  try { el.dispatchEvent(new PointerEvent('pointerdown', { ...base, buttons: 1, pointerType: 'mouse', isPrimary: true })); } catch (_) {}
  el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
  await sleep(80); // human button-hold time

  // Release
  try { el.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerType: 'mouse', isPrimary: true })); } catch (_) {}
  el.dispatchEvent(new MouseEvent('mouseup', base));
  el.dispatchEvent(new MouseEvent('click', base));
}

// After search, finds the train card matching trainName, clicks the matching class tab,
// then clicks the Book Now button within that card.
async function bookTrain(config) {
  if (!config.trainName) return { ok: false, reason: 'no train name given' };

  const resultArea = await waitForElement(
    ['app-train-avl-enq', 'app-train-list', '.train_avl_enq_box', '[class*="train-list"]'],
    25000
  );
  if (!resultArea) return { ok: false, reason: 'train results did not load' };
  await sleep(1500);

  const cards = document.querySelectorAll(
    'app-train-avl-enq, .train_avl_enq_box, .train-list-row, [class*="train-list-row"]'
  );
  if (!cards.length) return { ok: false, reason: 'no train cards on page' };

  const query = config.trainName.toUpperCase();
  let matchedCard = null;
  for (const card of cards) {
    if (card.textContent.toUpperCase().includes(query)) { matchedCard = card; break; }
  }
  if (!matchedCard) return { ok: false, reason: `train "${config.trainName}" not found` };

  matchedCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500);

  // Step 1: click the class box for the selected Journey Class
  // The visible "Refresh" link (.link) inside .pre-avl is what triggers availability fetch
  const classKey = (config.journeyClass || '').toLowerCase();
  if (classKey) {
    const classBoxes = matchedCard.querySelectorAll('div.pre-avl');
    const box = [...classBoxes].find(el =>
      el.textContent.toLowerCase().includes(`(${classKey})`)
    );

    if (box) {
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(400);
      // Focus the box (tabindex=0 makes it focusable), then click the inner "link" if present
      box.focus?.();
      await sleep(60);
      const clickTarget = box.querySelector('.link') || box;
      await realClick(clickTarget);
      // Initial wait — the rest happens via polling below
      await sleep(800);
    } else {
      return { ok: false, reason: `class "${config.journeyClass}" not found in train card` };
    }
  }

  // Step 2: click the date/availability box
  // After class click, IRCTC appends a NEW component (date carousel) with structure:
  //   <td class="link"><div class="pre-avl"><strong>Wed, 29 Apr</strong>
  //     <div class="AVAILABLE">AVAILABLE-0022#</div></div></td>
  // The prev/next arrows are also <td class="link"> but without .pre-avl inside.
  const [dDay, dMonth] = config.date.split('/').map(Number);
  const monthShort = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dMonth - 1];
  const dateRegex = new RegExp(`${dDay}\\s*${monthShort}`, 'i');

  // Poll for the date table — IRCTC fetches availability async after class click,
  // so we wait up to 10 seconds, checking every 400ms
  const findDateCells = (root) =>
    [...root.querySelectorAll('td.link')].filter(td => {
      const preAvl = td.querySelector('div.pre-avl');
      return preAvl && dateRegex.test(td.textContent);
    });

  let dateCells = [];
  const pollStart = Date.now();
  while (Date.now() - pollStart < 10000) {
    dateCells = findDateCells(matchedCard);
    if (!dateCells.length) dateCells = findDateCells(document);
    if (dateCells.length) break;
    await sleep(400);
  }

  if (!dateCells.length) {
    return { ok: false, reason: 'date/availability cell (td.link > .pre-avl) not found after 10s' };
  }

  const dateBox = dateCells[0].querySelector('div.pre-avl');
  dateBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(400);
  dateBox.focus?.();
  await sleep(60);
  await realClick(dateBox);
  // Give IRCTC time to register the selection and update the Book Now button state
  await sleep(2000);

  // Step 3: click Book Now within this card. Re-query each time in case DOM updated.
  let bookBtn = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    bookBtn = [...matchedCard.querySelectorAll('button, a, [class*="btnDefault"]')].find(el => {
      const t = el.textContent.trim().toLowerCase();
      const visible = el.offsetParent !== null;
      return visible && (t === 'book now' || t.includes('book now'));
    });
    if (bookBtn) break;
    await sleep(800);
  }

  if (!bookBtn) return { ok: false, reason: 'Book Now button not found' };

  bookBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(400);
  await realClick(bookBtn);
  return { ok: true };
}

async function fillForm(config) {
  const log = [];

  const from = await fillStation(0, config.from);
  log.push(from.ok ? `From: ${config.from} ✓` : `From: ${from.reason}`);

  const to = await fillStation(1, config.to);
  log.push(to.ok ? `To: ${config.to} ✓` : `To: ${to.reason}`);

  const dateDone = await fillDate(config.date);
  log.push(dateDone ? `Date: ${config.date} ✓` : `Date: not found`);

  const allDropdowns = document.querySelectorAll('p-dropdown');
  let classDone = false;
  if (allDropdowns[0]) classDone = await selectDropdown(allDropdowns[0], config.journeyClass);
  if (!classDone) {
    for (const sel of ['p-dropdown[formcontrolname="journeyClass"]', 'p-dropdown[placeholder="Journey Class"]']) {
      classDone = await selectDropdown(document.querySelector(sel), config.journeyClass);
      if (classDone) break;
    }
  }
  log.push(classDone ? `Class: ${config.journeyClass} ✓` : `Class: not found`);

  let quotaDone = false;
  if (allDropdowns[1]) quotaDone = await selectDropdown(allDropdowns[1], config.quota);
  if (!quotaDone) {
    for (const sel of ['p-dropdown[formcontrolname="quota"]', 'p-dropdown[formcontrolname="journeyQuota"]', 'p-dropdown[placeholder="Quota"]']) {
      quotaDone = await selectDropdown(document.querySelector(sel), config.quota);
      if (quotaDone) break;
    }
  }
  log.push(quotaDone ? `Quota: ${config.quota} ✓` : `Quota: not found`);

  if (config.autoSearch) {
    await sleep(800);
    const searchBtn =
      document.querySelector('button.train_Search') ||
      document.querySelector('button[type="submit"].search_btn') ||
      [...document.querySelectorAll('button[type="submit"]')].find(b =>
        b.textContent.trim().toLowerCase().includes('search')
      );
    if (searchBtn) {
      searchBtn.click();
      const form = searchBtn.closest('form');
      if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      log.push('Search Trains clicked ✓');
    } else {
      log.push('Search button: not found');
    }
  }

  // 7. Auto-book a specific train
  if (config.autoSearch && config.autoBook && config.trainName) {
    const book = await bookTrain(config);
    log.push(book.ok ? `Book Now clicked for "${config.trainName}" ✓` : `Book: ${book.reason}`);
  }

  return log;
}

// ─── Passenger details page (psgninput) ─────────────────────────────────────

// Sets a native <select> value and dispatches change/input events so Angular's
// formControl picks it up
function setNativeSelect(select, value) {
  if (!select || !value) return false;
  const option = [...select.options].find(o =>
    o.value === value || o.value.toLowerCase() === value.toLowerCase()
  );
  if (!option) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(select, option.value);
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

// Selects an option in a PrimeNG dropdown that's part of a passenger row
async function selectPaxDropdown(dropdown, valueOrLabel) {
  if (!dropdown || !valueOrLabel) return false;
  const trigger =
    dropdown.querySelector('.ui-dropdown-trigger') ||
    dropdown.querySelector('.p-dropdown-trigger') ||
    dropdown;
  await realClick(trigger);
  await sleep(450);

  const items = document.querySelectorAll(
    '.ui-dropdown-item, .p-dropdown-item, .ui-dropdown-items li, .p-dropdown-items li'
  );
  const target = [...items].find(item => {
    const t = item.textContent.trim().toLowerCase();
    const v = valueOrLabel.toLowerCase();
    return t === v || t.startsWith(v) || t.includes(v);
  });
  if (target) {
    await realClick(target);
    await sleep(250);
    return true;
  }
  // Close dropdown if no match
  document.body.click();
  return false;
}

// Unified setter: handles native <select> and PrimeNG p-dropdown
async function setPaxDropdown(el, valueCode, labelText) {
  if (!el) return false;
  if (el.tagName === 'SELECT') return setNativeSelect(el, valueCode);
  return await selectPaxDropdown(el, labelText);
}

const GENDER_LABEL = { M: 'male', F: 'female', T: 'trans' };
const BERTH_LABEL = { LB: 'lower', MB: 'middle', UB: 'upper', SL: 'side lower', SU: 'side upper' };

async function fillPassengerForm(paxConfig) {
  const log = [];

  // Find the "+ Add Passenger" link — IRCTC structure: <a tabindex="0"><span class="prenext">+ Add Passenger</span></a>
  // Must exclude "+ Add Infant Without Berth" which has the same prenext class
  const findAddPassengerLink = () => {
    const span = [...document.querySelectorAll('span.prenext')].find(s => {
      const t = s.textContent.trim().toLowerCase();
      return t.includes('add passenger') && !t.includes('infant') && s.offsetParent !== null;
    });
    return span ? (span.closest('a') || span) : null;
  };

  const countRows = () =>
    document.querySelectorAll('input[formcontrolname="passengerName"], input[placeholder*="Name"]').length;

  // Add rows until we have one per configured passenger (max 6 on IRCTC)
  let safety = 8;
  while (countRows() < paxConfig.passengers.length && safety-- > 0) {
    const addBtn = findAddPassengerLink();
    if (!addBtn) {
      log.push(`Add Passenger link not found (have ${countRows()}/${paxConfig.passengers.length} rows)`);
      break;
    }
    const before = countRows();
    addBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(200);
    await realClick(addBtn);

    // Poll for the new row to render (up to 3s)
    const start = Date.now();
    while (countRows() === before && Date.now() - start < 3000) {
      await sleep(150);
    }
    if (countRows() === before) {
      log.push(`Add Passenger click did not add a new row (stuck at ${before})`);
      break;
    }
  }

  // Fill each passenger row in order
  const nameInputs = document.querySelectorAll('input[formcontrolname="passengerName"], input[placeholder*="Name"]');
  const ageInputs = document.querySelectorAll('input[formcontrolname="passengerAge"], input[placeholder*="Age"]');
  const genderDDs = document.querySelectorAll('select[formcontrolname="passengerGender"], p-dropdown[formcontrolname="passengerGender"]');
  const berthDDs = document.querySelectorAll('select[formcontrolname="passengerBerthChoice"], p-dropdown[formcontrolname="passengerBerthChoice"]');

  for (let i = 0; i < paxConfig.passengers.length; i++) {
    const pax = paxConfig.passengers[i];

    if (nameInputs[i]) {
      await typeIntoInput(nameInputs[i], pax.name);
    }
    if (ageInputs[i]) {
      await typeIntoInput(ageInputs[i], String(pax.age));
    }
    if (genderDDs[i]) {
      await setPaxDropdown(genderDDs[i], pax.gender, GENDER_LABEL[pax.gender] || 'male');
    }
    if (pax.berth && berthDDs[i]) {
      await setPaxDropdown(berthDDs[i], pax.berth, BERTH_LABEL[pax.berth] || '');
    }
    log.push(`Passenger ${i + 1}: ${pax.name} (${pax.age}) ✓`);
  }

  // Mobile number
  if (paxConfig.mobile) {
    const mobileInput =
      document.querySelector('input[formcontrolname="mobile"]') ||
      document.querySelector('input[formcontrolname="mobileNumber"]') ||
      [...document.querySelectorAll('input')].find(el => {
        const ph = (el.placeholder || '').toLowerCase();
        return ph.includes('mobile') && el.offsetParent !== null;
      });
    if (mobileInput) {
      await typeIntoInput(mobileInput, paxConfig.mobile);
      log.push(`Mobile: ${paxConfig.mobile} ✓`);
    } else {
      log.push('Mobile: input not found');
    }
  }

  // Auto Upgradation checkbox
  if (paxConfig.autoUpgrade) {
    const upBox = [...document.querySelectorAll('input[type="checkbox"], p-checkbox')].find(el => {
      const lbl = el.closest('label, div, p-checkbox')?.textContent?.toLowerCase() || '';
      return lbl.includes('auto') && lbl.includes('upgrad');
    });
    if (upBox && !upBox.checked) { await realClick(upBox); log.push('Auto Upgradation ✓'); }
  }

  // Confirm berth checkbox
  if (paxConfig.confirmBerth) {
    const cbBox = [...document.querySelectorAll('input[type="checkbox"], p-checkbox')].find(el => {
      const lbl = el.closest('label, div, p-checkbox')?.textContent?.toLowerCase() || '';
      return lbl.includes('confirm') && (lbl.includes('berth') || lbl.includes('allotted'));
    });
    if (cbBox && !cbBox.checked) { await realClick(cbBox); log.push('Confirm berths ✓'); }
  }

  // Travel insurance — IRCTC uses Yes/No radio buttons
  if (paxConfig.travelInsurance) {
    const yesRadio = [...document.querySelectorAll('input[type="radio"], p-radiobutton')].find(el => {
      const lbl = el.closest('label, div, p-radiobutton')?.textContent?.toLowerCase() || '';
      return lbl.trim() === 'yes' && el.offsetParent !== null;
    });
    if (yesRadio) { await realClick(yesRadio); log.push('Travel Insurance: Yes ✓'); }
  }

  // Payment method — IRCTC uses PrimeNG radio buttons inside <tr class="span3 col-xs-12 link">
  // Click the .ui-radiobutton-box inside the row whose label text matches the choice
  if (paxConfig.paymentMethod) {
    await sleep(500);
    const target = paxConfig.paymentMethod.toLowerCase();
    const rows = document.querySelectorAll('tr.link, tr[class*="span3"]');
    const targetRow = [...rows].find(tr => tr.textContent.toLowerCase().includes(target));

    if (targetRow) {
      // Skip if already selected (aria-checked="true" on the box)
      const alreadyOn = targetRow.querySelector('.ui-radiobutton-box.ui-state-active');
      if (alreadyOn) {
        log.push(`Payment: ${paxConfig.paymentMethod} (already selected) ✓`);
      } else {
        const radioBox =
          targetRow.querySelector('.ui-radiobutton-box') ||
          targetRow.querySelector('p-radiobutton') ||
          targetRow.querySelector('label');
        if (radioBox) {
          radioBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
          await sleep(300);
          await realClick(radioBox);
          log.push(`Payment: ${paxConfig.paymentMethod} ✓`);
        } else {
          log.push('Payment: radio element not found in row');
        }
      }
    } else {
      log.push(`Payment: "${paxConfig.paymentMethod}" row not found`);
    }
  }

  // Click Continue — submits the passenger form and moves to payment provider
  if (paxConfig.autoContinue) {
    await sleep(1000);
    const continueBtn = [...document.querySelectorAll('button[type="submit"]')].find(b =>
      b.textContent.trim().toLowerCase() === 'continue' && b.offsetParent !== null
    );
    if (continueBtn) {
      continueBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(400);
      await realClick(continueBtn);
      log.push('Continue clicked ✓');
    } else {
      log.push('Continue button not found');
    }
  }

  return log;
}

// Fills the captcha input and optionally clicks the submit button
async function fillCaptcha({ captcha, autoSubmit }) {
  const log = [];

  const captchaInput =
    document.querySelector('input[formcontrolname="captcha"]') ||
    document.querySelector('input#captcha') ||
    document.querySelector('input[name="captcha"]') ||
    [...document.querySelectorAll('input')].find(el => {
      const ph = (el.placeholder || '').toLowerCase();
      return ph.includes('captcha') && el.offsetParent !== null;
    });

  if (!captchaInput) {
    return ['Captcha input not found on page'];
  }

  await typeIntoInput(captchaInput, captcha);
  log.push(`Captcha filled: ${captcha} ✓`);

  if (autoSubmit) {
    await sleep(500);
    // The submit button on payment-captcha page is usually "Pay" / "Continue" / "Submit"
    const submitBtn = [...document.querySelectorAll('button[type="submit"], button')].find(b => {
      const t = b.textContent.trim().toLowerCase();
      const visible = b.offsetParent !== null;
      return visible && (t === 'pay' || t === 'submit' || t === 'continue' ||
                         t.includes('pay') || t.includes('submit'));
    });
    if (submitBtn) {
      submitBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(300);
      await realClick(submitBtn);
      log.push(`Submit clicked (${submitBtn.textContent.trim()}) ✓`);
    } else {
      log.push('Submit button not found — please click manually');
    }
  }

  return log;
}

if (!window.__irctcListenerRegistered) {
  window.__irctcListenerRegistered = true;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'fill') {
      fillForm(msg.config).then(log => sendResponse({ log }));
      return true;
    }
    if (msg.action === 'fillPassenger') {
      fillPassengerForm(msg.paxConfig).then(log => sendResponse({ log }));
      return true;
    }
    if (msg.action === 'fillCaptcha') {
      fillCaptcha(msg).then(log => sendResponse({ log }));
      return true;
    }
    if (msg.action === 'suggest') {
      handleSuggest(msg).then(result => sendResponse(result));
      return true;
    }
    if (msg.action === 'debug') {
      sendResponse({ inputs: debugInputs() });
      return true;
    }
  });
}
