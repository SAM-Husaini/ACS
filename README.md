# ACS Surveys 2026

The ACS end-of-term survey app (two audiences: ACS Members and the Shia Community of Gurgaon), served by GitHub Pages at https://sam-husaini.github.io/ACS/.

- `index.html` the app (single file).
- `backend/Code.gs` the Google Apps Script backend, bound to the survey Google Sheet. Paste it into Apps Script and deploy a new version; secrets live in Script properties, never here.
- `docs/LAUNCH.md` the WhatsApp launch runbook: AiSensy templates, script properties, consent, sending in waves.
- `tests/` backend tests on an Apps Script stand-in (`node --test tests/backend.test.js`) and a browser run (`node tests/e2e.js`, needs Playwright). Dummy data only.
