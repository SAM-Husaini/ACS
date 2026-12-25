# ACS Surveys 2026

The ACS end-of-term survey app (two audiences: ACS Members and the Shia Community of Gurgaon), served by GitHub Pages at https://sam-husaini.github.io/ACS/.

- `index.html` the app (single file).
- `backend/Code.gs` the Google Apps Script backend, bound to the survey Google Sheet. Paste it into Apps Script and deploy a new version; secrets live in Script properties, never here.
- `deck.html` the President's findings deck for the General Body Meeting (13 December 2026): 17 slides that redraw themselves from the live Council feed every 90 seconds. Opens with the Council key already held on the device (or asks for it once); `?demo=1` shows invented sample data. Keys: arrows, F full screen, R refresh, S anonymised snapshot, P print or PDF.
- `docs/LAUNCH.md` the WhatsApp launch runbook: AiSensy templates, script properties, consent, sending in waves.
- `tests/` backend tests on an Apps Script stand-in (`node --test tests/backend.test.js`) and a browser run (`node tests/e2e.js`, needs Playwright). Dummy data only.

## Markaz Donation Register

A separate app in `markaz/` where the community writes what it intends to give towards a permanent Markaz. Backend: `backend/Markaz.gs`, with its own Google Sheet. Set-up and running: [docs/MARKAZ-LAUNCH.md](docs/MARKAZ-LAUNCH.md).
