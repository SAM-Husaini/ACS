# Markaz Donation Register: launch guide

The register is at `markaz/`; the Council page is `markaz/council.html`. Merging publishes the pages, and they say "opens soon" until `endpoint` is filled in `markaz/config.js`. Nothing is recorded before that. It is separate from the ACS Surveys: its own Google Sheet, its own script, no shared data.

## 1. Before the link goes out

| Needed | Why |
|---|---|
| Before any money is collected: a refund policy approved by the General Body | The page makes only a broad promise, and says the exact policy will go to the General Body first |
| The WhatsApp number of the Secretary of ACS | The page and receipt name the office, not the person. Put the number in `help.phone` in `markaz/config.js` and in `SECRETARY_PHONE` below |
| The Chartered Accountant's answers on 80G and on foreign passport or OCI donors (FCRA) | The page promises neither |
| An aalim's reading of the Khums wording, and of "sincere niyyat, not a nazr, an ahd or an oath" | The page makes religious statements |
| A lawyer's reading of the two declarations on the check page and in the receipt, and of what we say we do with people's details | The wording is a draft. The main duties of the data protection law (DPDP Act) begin on 13 May 2027, while the register is still in use |
| An architect's view of the rooms against ₹5 crore | The Markaz page shows 14 rooms, as ideas |
| The Secretary's consent to show the office's number | It will be public |
| `markaz/story.mp3` recorded in the approved script | Until it is replaced, the captions and the voice do not match |
| A Google Workspace account for the script | A free Gmail account sends about 100 emails a day, a Workspace account about 1,500. Every pledge uses two |

## What a person does

1. Hears the story, about 90 seconds, or skips it.
2. Makes **Pledge 1**, "How much money can I contribute?", **Pledge 2**, "How much contribution can I bring in?", or both. Each asks how much, by when and how sure.
3. Gives a few details, ticks two boxes (true details and lawful money; use of their details) and types one code.

Nobody pays anything. The kind of money is Hadiya unless they change it on the check page.

## 2. Set up the backend (about 20 minutes)

1. Create a new Google Sheet, "ACS Markaz Register", in the account that will send the emails. **Share it with nobody outside the Governing Council.** It holds names and mobile numbers.
2. Extensions > Apps Script. Paste `backend/Markaz.gs` over what is there. Save.
3. Set the time zone to Kolkata in Project settings.
4. Run `setup` once and allow the permissions. It makes the sheets, the hourly job and two keys.
5. Deploy > New deployment > Web app. Execute as: me. Access: anyone. Copy the address ending in `/exec`.
6. Put that address in `endpoint` in `markaz/config.js`, by pull request.

Script properties (Project settings > Script properties):

| Property | Value |
|---|---|
| `MODE` | `test` at first, `live` at launch, `closed` to pause |
| `OFFICE_KEY` | Made by `setup`. President and Treasurer only: names, contact details and buttons |
| `COUNCIL_KEY` | Made by `setup`. The other Governing Council members: names and amounts, to read only |
| `APP_URL` | The public address of the register |
| `SECRETARY_PHONE` | The Secretary's WhatsApp number, for the receipt. Change it when the Secretary changes |
| `MAIL_RESERVE` | `400` on a Workspace account, leave empty on a free one |
| `CODES_HOUR` | `300`, the most codes in one hour |
| `PHONE_OTP` | Empty: the code goes by email. `whatsapp`: it goes to the mobile on WhatsApp, with email as the fallback |
| `WA_KEY`, `WA_OTP` | The AiSensy API key, and a live API campaign on the approved `acs_survey_code` template. The survey's campaign was stopped on 23 December 2026, so make a new one. The AiSensy plan must be active: it ends on 3 January 2027 unless the cancellation is undone |
| `LARGE_FROM` | `1000000`. A pledge this size joins the public total after a personal call |

Send keys one to one, never in a group. To cancel a key, change its value.

## 3. Test, then open

1. With `MODE` at `test`, make a pledge on your own phone. With `PHONE_OTP` at `whatsapp`, try one Indian and one overseas number, and the email fallback. Check the code, the receipt, the change and the withdrawal.
2. Open the Council page with each key.
3. Set `MODE` to `live`. Test rows stay in the Sheet, marked, and are never counted.
4. Send the link to yourself on WhatsApp first, and check that the picture and the title "ACS Gurgaon Markaz" appear. WhatsApp remembers what it first sees.
5. Share the link. To see which group a pledge came from, add a short word: `.../markaz/?g=academy`, `?g=ladies`, `?g=council`.

## 4. Every week

- **Waiting**: call each large or doubtful pledge, then confirm it.
- **Payments sheet**: one row for each payment received: `date`, `pledgeId` (such as M0012), `amount`, `from` (empty for pledge 1, the person's own money; `others` for pledge 2, money they brought in), `note`.
- **Due**: write to people before their first date.
- Do not sort or delete rows in the Pledges sheet while the register is live. Use the Council page.

## What the public sees, and when

The number of people is live. Amounts move in groups of five changes, so nobody can work out one person's pledge by watching the total. Groups under five are hidden. Names never leave the Council page.

## Data

A request for a code that is not finished is deleted after 14 days. A withdrawn pledge loses its name and contact details after 30 days, unless money was received. Pledges are used only for the Markaz.

## Checks

```
node --test tests/markaz.test.js      # backend rules, on a stand-in for Google
node tests/markaz-e2e.js              # the whole journey in a real browser
```
