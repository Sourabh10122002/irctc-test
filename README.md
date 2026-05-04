# IRCTC Auto Form Filler

A Chrome extension (Manifest V3) that auto-fills the IRCTC train search and booking forms so you can find and book tickets faster.

## Features

- **Station search** — type 3+ characters in From/To fields; the extension queries the IRCTC autocomplete and shows matching stations in the popup.
- **Journey details** — set date, travel class, and quota (General / Tatkal / Premium Tatkal / Ladies / Senior Citizen).
- **Auto-search** — optionally clicks the Search button automatically after filling the form.
- **Auto-book** — optionally clicks "Book Now" for a train matching the name or number you specify.
- **Passenger form filler** — fills name, age, gender, and berth preference for up to N passengers on the `/psgninput` page.
- **Captcha helper** — type the captcha in the popup and the extension fills and optionally submits it.
- **Payment method** — auto-selects BHIM/UPI or Card/Net Banking on the payment page.
- **Debug panel** — lists all inputs on the current page to help diagnose fill issues.

## Installation

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select this folder.
5. The extension icon appears in the toolbar. Pin it for easy access.

## Usage

1. Open [https://www.irctc.co.in/nget/train-search](https://www.irctc.co.in/nget/train-search).
2. Click the extension icon.
3. Fill in **From Station**, **To Station**, **Journey Date** (DD/MM/YYYY), **Class**, and **Quota**.
4. Optionally enter a **Train Name / Number** if you want the extension to click "Book Now" for a specific train.
5. Check **Auto-click Search** and/or **Auto-click Book Now** as needed.
6. Click **Fill & Search** — the extension fills the form and searches.

### Passenger form

Expand the **Passenger Details** section before searching to pre-fill the booking form:

- Enter your **Mobile Number** and add one or more passengers (name, age, gender, berth preference).
- Check **Auto-click Continue** to advance automatically after the passenger form is filled.
- Click **Fill Passenger Form** on the `/psgninput` page.

### Captcha

After clicking Continue, expand the **Captcha** section, type the captcha shown on the IRCTC page, and click **Fill Captcha**. Enable **Auto-click submit** to submit automatically.

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Extension manifest (permissions, content script registration) |
| `popup.html` | Extension popup UI |
| `popup.js` | Popup logic — station autocomplete, storage, messaging |
| `content.js` | Content script injected into IRCTC pages — DOM interaction, form filling |

## Permissions

| Permission | Reason |
|-----------|--------|
| `scripting` | Execute content scripts programmatically |
| `activeTab` | Read and interact with the active IRCTC tab |
| `storage` | Persist form values between sessions |
| `https://www.irctc.co.in/*` | Scoped host access — only runs on IRCTC |

## Notes

- The extension only activates on `https://www.irctc.co.in/nget/*`. No data leaves your browser.
- IRCTC's Angular UI requires simulated native input events; the content script uses `InputEvent` and `KeyboardEvent` dispatch to trigger autocomplete correctly.
- If station suggestions stop appearing, use the **Debug** button to inspect available inputs on the page — IRCTC occasionally changes its DOM structure.
