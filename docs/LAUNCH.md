# ACS Surveys 2026: WhatsApp launch runbook (v51 app, v4.0 backend)

Prepared 4 December 2026 for the President's review. Nothing in this pull request sends a message or changes the live site until it is merged and the backend is pasted into Apps Script.

## What changes for a respondent

1. They receive one WhatsApp message from the ACS business number: a greeting by first name, the President's video link and their personal link.
2. The link opens the story for anyone, as now. To answer, they tap "Send my code"; a 6-digit code arrives on WhatsApp at the number we hold for that link (the app shows only its last four digits). They enter it once.
3. They answer. One answer per link. If the link is opened on a second phone, that phone must confirm by a new code, which goes to the same registered number, so only its holder can answer.
4. Answers stay anonymous, as promised: the register holds answers without the link code or phone number.

## Timetable: five days, findings at the General Body Meeting on Sunday 13 December

| When (IST) | Step | Who |
|---|---|---|
| Fri 4 Dec | Submit the templates below in AiSensy; create an **API campaign** for each once approved (minutes, up to 24 hours). Check your messaging limit in AiSensy (250, 2,000 or more a day). | SAM |
| Fri 4 Dec | Paste both cohort spreadsheets into a sheet named **Import** in the survey Google Sheet (name, phone, group, test). Group is ACS or SG. Add your own number once in each group with test = TRUE. | SAM |
| Sat 5 Dec | Send me the YouTube link. Approve and merge this pull request (GitHub Pages publishes app v51 in about a minute). | SAM |
| Sat 5 Dec | Paste `backend/Code.gs` into Apps Script, Deploy > Manage deployments > edit > **New version** (same URL). Set the script properties below. | SAM, or me with your go-ahead |
| Sat 5 Dec | Post the opt-in note in the community groups (see Consent). Menu **ACS Survey > 1. Import roster**; read the result column. **2. Dry run** for each group; read SendLog. **3. Send to TEST rows only**: answer from your own phone; check the Council dashboard shows "Answered 1". Then **Install daily reminders and digest**. | SAM |
| Sun 6 Dec, 10:00 | Set `SEND_MODE` to `live`. **4. Send LIVE**: ACS (type `SEND ACS`), then SG (type `SEND SG`). | SAM |
| Mon 7 Dec, 10:30 | **4. Send LIVE** for SG again: it carries on where the daily cap stopped it. Repeat on Tuesday if the limit is 250. | SAM |
| Daily 10:00 | Reminders run on their own: the first two calendar days after a person's invitation, a last call on Thursday. They share the daily cap with invitations, so nobody is pushed over the WhatsApp limit; anyone not reached today is reached tomorrow. | automatic |
| Thu 10 Dec, midnight | Survey closes, in the app and on the server. | automatic |
| Fri 11 to Sat 12 Dec | Council dashboard: export the report and CSV; build the findings for the meeting. | SAM and me |
| Sun 13 Dec | Findings presented at the General Body Meeting. | SAM |

At a 250-a-day limit, 506 invitations take three days (Sunday to Tuesday) and reminders queue behind them, so community contacts invited on Tuesday get two days, not four. If AiSensy shows 2,000 or more, set `DAILY_CAP` to 1900 and everyone goes on Sunday.

**Deploy order matters: app first, then backend.** The new app works with the old backend. The old app with the new backend would leave answers stuck as "not received yet".

Test answers made from rows marked test = TRUE are stored with a "TEST" prefix and never counted. Delete them from the registers before launch only on the President's instruction, as before.

## The five AiSensy templates (drafts for the President's approval)

Variables in AiSensy are numbered as below; the backend fills them in this order. Meta does not allow a variable at the very start or end of a body, which these drafts respect.

**1. `acs_survey_invite_members`** (submit as Utility; Meta may reclassify it as Marketing, which is fine)

> Assalamu Alaikum {{1}},
>
> Our Council's three-year term is ending, and before we hand over I would like to hear from you. Please first watch my short message: {{2}}
>
> Then answer the ACS Members survey on your personal link. It works on your phone only, asks once for a code sent on WhatsApp, and takes about seven minutes: {{3}}
>
> The survey closes on Thursday 10 December, and the findings go to the General Body Meeting on 13 December. JazakAllah Khair.
> SAM Husaini, President, ACS Gurgaon

Footer: `Reply STOP to stop messages from ACS`. Sample values: Nayyara / https://youtu.be/xxxx / https://sam-husaini.github.io/ACS/?m=ACS-ABCD2345

**2. `acs_survey_invite_community`** (same category note)

> Assalamu Alaikum {{1}},
>
> You have stood with ACS at majalis, at Eid and in the Ramadan drive. Before our Council hands over, we would value your view of what ACS has meant and what would bring you closer. A short message from me: {{2}}
>
> Your personal link works on your phone only, asks once for a code sent on WhatsApp, and takes about five minutes. Your answers stay anonymous: {{3}}
>
> The survey closes on Thursday 10 December. JazakAllah Khair.
> SAM Husaini, President, Ahlebait Cultural Society, Gurgaon

Footer: `Reply STOP to stop messages from ACS`.

**3. `acs_survey_code`** (Authentication category). Meta fixes the wording ("{{1}} is your verification code"); add the optional security line and a 10-minute expiry, with a **Copy code** button. In the AiSensy campaign, open "Test Campaign", copy the cURL and compare its button block with `deliverOtp_()` in `backend/Code.gs`; adjust the field names there if AiSensy's sample differs.

**4. `acs_survey_reminder`** (Utility)

> Assalamu Alaikum {{1}}, a gentle reminder: the ACS survey closes soon, and your view matters to the next Council. Your personal link: {{2}}
>
> JazakAllah Khair. ACS Gurgaon

**5. `acs_survey_thanks`** (Utility, no variables) and **`acs_survey_digest`** (to SAM only: "ACS survey today. Members: {{1}}. Community: {{2}}.") are optional; v3.0 already supported them. At a 250-a-day limit, leave `WA_THANKS` unset: every thank-you uses up a message that a reminder needs.

## Script properties to set in Apps Script (never in GitHub)

| Property | Value |
|---|---|
| `WA_KEY` | AiSensy API key (Manage > API Key) |
| `WA_INVITE_ACS`, `WA_INVITE_SG` | the two invitation campaign names |
| `WA_OTP` | the authentication campaign name |
| `WA_REMIND`, `WA_THANKS`, `WA_DIGEST`, `DIGEST_TO` | optional, as in v3.0 |
| `VIDEO_URL` | the President's YouTube link |
| `CLOSE_AT` | `2026-12-10T18:30:00Z` (midnight IST, end of Thursday 10 December). Keep equal to `closeAt` in `index.html` |
| `SEND_MODE` | `dry` until launch, then `live` |
| `OTP_MODE` | `aisensy` (leave unset). `test` is for rehearsals without AiSensy |
| `DAILY_CAP` | people messaged per rolling 24 hours, invitations and reminders together: `240` (default) at the 250 limit, `1900` at 2,000 |
| `REMIND_AFTER_DAYS` | `2` (default) |
| `APP_URL`, `COUNCIL_KEY` | already set in v3.0 |

## Three things to settle before the live send

**1. Consent for the 459 community contacts.** WhatsApp's Business Messaging Policy requires that people have agreed to hear from a business before it messages them. Members are on a list they joined; most community contacts are not. Messages that people block or report lower the number's quality rating, which stops its limit from rising. The plan:

- **Saturday 5 December:** post a note from the President in the community WhatsApp groups, with a tap-to-message link to the ACS business number. Anyone who taps and sends has opted in clearly, and their message opens a 24-hour window with the number.
  > Assalamu Alaikum. On Sunday each of you will get a personal link to the ACS survey from our official WhatsApp number, +91 ________. Please save it. To receive yours, tap here and press send: https://wa.me/91XXXXXXXXXX?text=Yes%2C%20please%20send%20my%20ACS%20survey%20link . JazakAllah Khair. SAM Husaini, President
- **Sunday:** members, and community contacts who opted in.
- **Monday:** the rest of the community list, unless the President decides on opt-ins only. They have had notice, the message carries the President's name, and every message has a STOP footer.
- Anyone who replies STOP: write "opted out" in their Codes note. The backend never messages them again, reminders included.

Sending only to those who opt in is the fully compliant route and costs responses; notice with an opt-out is the practical route and carries a small risk of blocks. It is the President's call.

**2. The daily limit.** A new WhatsApp business portfolio may message 250 unique people in 24 hours; it rises to 2,000 once half the limit is used with good quality over 7 days ([Meta, messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/upcoming-messaging-limits-changes/)). Check your current limit in AiSensy. The backend's daily cap (240 by default) counts invitations and reminders together and holds the line; see the timetable for what it means at 250.

**3. Cost.** Since July 2025 Meta charges per delivered template message; marketing messages cost more than utility and authentication ([Meta, pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)). Expect about 1,000 to 1,200 messages in all (one invitation, one or two codes and up to two reminders per person). Check the INR rate card in AiSensy and top up the wallet; India billing must be in INR by 31 December 2026.

## Data care

Names and phones live only in the Codes sheet. Keep the Sheet shared with the President and Secretary only. After the survey closes and reminders stop, delete the phone column.

## How it was tested (4 December 2026)

- `node --test tests/backend.test.js`: 16 tests on the backend running in an Apps Script stand-in, dummy numbers only. Covers import and phone normalisation, OTP send, cooldown, wrong codes, expiry, per-link and hourly caps, binding moving to a second phone, one answer per link, test-row isolation, close date, dry/test/live gating, the daily cap, failure retry, opt-outs, the five-day reminder schedule sharing the daily cap, launch status and that the public summary carries no names or phones.
- `node tests/e2e.js`: Chromium at iPhone size against the same backend, with AiSensy mocked: personal link, OTP (wrong code then right code), the full members' survey, receipt, link refused on a second phone, unverified phone kept out of the questions, launch status on the Council dashboard.
- Not yet tested: the real AiSensy API (needs the key and approved templates), the real Apps Script runtime and a real iPhone. The test-row step on 5 December covers all three.
