# Markaz Donation Register: launch guide

The register is at `markaz/`; the Council page is `markaz/council.html`. Merging publishes the pages, and they say "opens soon" until `endpoint` is filled in `markaz/config.js`. Nothing is recorded before that. It is separate from the ACS Surveys: its own Google Sheet, its own script, no shared data.

## 1. Before the link goes out

| Needed | Why |
|---|---|
| Before any money is collected: a refund policy approved by the General Body | The page makes only a broad promise, and says the exact policy will go to the General Body first |
| The WhatsApp number of the Secretary of ACS | The page and receipt name the office, not the person. Put the number in `help.phone` in `markaz/config.js` and in `SECRETARY_PHONE` below |
| The Chartered Accountant's answers on 80G and on foreign passport or OCI donors (FCRA) | The page promises neither |
| An aalim's reading of the Khums wording, and of "sincere niyyat, not a nazr, an ahd or an oath" | The page makes religious statements |
| A lawyer's reading of the two declarations on the check page and in the receipt, of what we say we do with people's details, and of the call before a withdrawal | The wording is a draft. The law expects withdrawing consent to be as easy as giving it, so the call may slow a withdrawal but must not refuse it. The main duties of the data protection law (DPDP Act) begin on 13 May 2027, while the register is still in use |
| An architect's view of the rooms against ₹5 crore | The Markaz page shows 16 rooms, as ideas. Parking and a play area need open land or a basement, so ask about both |
| The Secretary's consent to show the office's number | It will be public |
| A Google Workspace account for the script | A free Gmail account sends about 100 emails a day, a Workspace account about 1,500. Every pledge uses two |

## What a person does

1. Hears the story, about 80 seconds, or skips it.
2. Makes **Primary Pledge**, "How much money can I contribute?", **Secondary Pledge**, "How much contribution can I bring in?", or both. The Primary Pledge is their own money; the Secondary Pledge is money others may give because they ask. Each asks how much, by when and how sure.
3. Gives a few details, ticks two boxes (true details and lawful money; use of their details) and types one code.

Every answer is needed. A person may leave out one of the two pledges, but whatever they pledge must be complete.

## Changing or withdrawing a pledge

1. The person opens **My pledge** on the phone they used and taps "Ask to change it" or "Ask to withdraw". A change needs a new code. From another phone, the same mobile number and a code start a change; a withdrawal goes through the Secretary.
2. Nothing changes yet. The earlier pledge stands, and stays in the public total.
3. The request appears first on the Council page, under Calls, To confirm. The President or the Secretary calls the person, then taps "Make the change" or "Keep the old one"; "Withdraw it" or "They will stay". One more tap records what the person said. A request cannot be settled without it; "Would rather not say" is one of the answers.
4. The person is told by email. The pledge keeps its number and its payments. The decision, the reason, the date and who made it are under Calls, Settled, and in the Log sheet. If a request waits more than three days, both office holders get an email each morning until it is settled.

Nobody pays anything. The kind of money is Hadiya unless they change it on the check page.

## 2. Set up the backend (about 20 minutes)

1. Create a new Google Sheet, "ACS Markaz Register", in the account that will send the emails. **Share it with nobody but the President and the Secretary.** It holds names and mobile numbers.
2. Extensions > Apps Script. Paste `backend/Markaz.gs` over what is there. Save.
3. Set the time zone to Kolkata in Project settings.
4. Run `setup` once and allow the permissions. It makes the sheets, the hourly job and two keys.
5. Deploy > New deployment > Web app. Execute as: me. Access: anyone. Copy the address ending in `/exec`.
6. Put that address in `endpoint` in `markaz/config.js`, by pull request.

Script properties (Project settings > Script properties):

| Property | Value |
|---|---|
| `MODE` | `test` at first, `live` at launch, `closed` to pause |
| `PRESIDENT_KEY`, `SECRETARY_KEY` | Made by `setup`. One each, never shared: names, contact details and buttons. The register records whose key settled each request |
| `PRESIDENT_EMAIL`, `SECRETARY_EMAIL` | Where the morning reminder goes when a request has waited more than three days. It carries pledge numbers, no names |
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

1. With `MODE` at `test`, make a pledge on your own phone. With `PHONE_OTP` at `whatsapp`, try one Indian and one overseas number, and the email fallback. Check the code, the receipt, the request to change and the request to withdraw.
2. Open the Council page with each key.
3. Set `MODE` to `live`. Test rows stay in the Sheet, marked, and are never counted.
4. Send the link to yourself on WhatsApp first, and check that the picture and the title "ACS Gurgaon Markaz" appear. WhatsApp remembers what it first sees.
5. On the Council page, under People, Links, make one link for each group **before sharing anything**. Until the first link is made, anyone can open the register. After that, it opens only from a link that is on.
6. Copy each link into its own group. A link can still be forwarded: WhatsApp gives no way to stop that. If one travels too far, switch it off and make another. Those who have pledged keep their page.

## 4. Every week

- **Calls, To confirm**: call each person who asks to change or withdraw, and each large or doubtful pledge, then settle it.
- **People, Links and Groups**: see where pledges come from, and switch off any link that has travelled too far.
- **Payments sheet**: the Treasurer gives the Secretary the list of receipts, and the Secretary types them. The Sheet also holds mobile numbers and emails, which the page says only the President and the Secretary can see, so do not share it with anyone else. One row for each payment received: `date`, `pledgeId` (such as M0012), `amount`, `from` (empty for Primary Pledge, the person's own money; `others` for Secondary Pledge, money they brought in), `note`.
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
