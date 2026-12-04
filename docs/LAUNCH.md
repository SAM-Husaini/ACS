# ACS Surveys 2026: WhatsApp launch runbook (v51 app, v4.0 backend)

Prepared 4 December 2026 for the President's review. Nothing in this pull request sends a message or changes the live site until it is merged and the backend is pasted into Apps Script.

## What changes for a respondent

1. They receive one WhatsApp message from the ACS business number: a greeting by first name, the President's video link and their personal link.
2. The link opens the story for anyone, as now. To answer, they tap "Send my code"; a 6-digit code arrives on WhatsApp at the number we hold for that link (the app shows only its last four digits). They enter it once.
3. They answer. One answer per link. If the link is opened on a second phone, that phone must confirm by a new code, which goes to the same registered number, so only its holder can answer.
4. Answers stay anonymous, as promised: the register holds answers without the link code or phone number.

## What SAM needs to do, in order

| When | Step | Who |
|---|---|---|
| Today | Submit the five templates below in AiSensy, and create an **API campaign** for each once approved. Approval usually takes minutes, up to 24 hours. | SAM |
| Today | Paste each cohort spreadsheet into a sheet named **Import** in the survey Google Sheet (columns: name, phone, group, test). Group is ACS or SG. Add your own number as one row with test = TRUE in each group. | SAM |
| 5 Dec | Send me the YouTube link; I set it as `VIDEO_URL` in the runbook values. Confirm the open and close dates. | SAM |
| 5 Dec | Approve and merge this pull request. GitHub Pages publishes app v51 in about a minute. | SAM |
| 5 Dec, after merge | Paste `backend/Code.gs` into the Apps Script project, Deploy > Manage deployments > edit > **New version** (same URL). Set the script properties below. | SAM, or me with your go-ahead |
| 5 Dec | In the Sheet: menu **ACS Survey > 1. Import roster**. Read the result column. Then **2. Dry run** for each group and read SendLog. | SAM |
| 5 Dec | **3. Send to TEST rows only**: your own phone gets the real invitation and the real OTP. Answer from it. Check the Council dashboard shows "Answered 1". | SAM |
| Launch day | Set `SEND_MODE` to `live`, then **4. Send LIVE**, ACS first, then SG. The menu asks you to type `SEND ACS` or `SEND SG` before it sends. | SAM |
| Day 2 | Run **4. Send LIVE** for SG again: it carries on from where the daily cap stopped it. | SAM |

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
> The survey closes on 20 December. JazakAllah Khair.
> SAM Husaini, President, ACS Gurgaon

Footer: `Reply STOP to stop messages from ACS`. Sample values: Nayyara / https://youtu.be/xxxx / https://sam-husaini.github.io/ACS/?m=ACS-ABCD2345

**2. `acs_survey_invite_community`** (same category note)

> Assalamu Alaikum {{1}},
>
> You have stood with ACS at majalis, at Eid and in the Ramadan drive. Before our Council hands over, we would value your view of what ACS has meant and what would bring you closer. A short message from me: {{2}}
>
> Your personal link works on your phone only, asks once for a code sent on WhatsApp, and takes about five minutes. Your answers stay anonymous: {{3}}
>
> The survey closes on 20 December. JazakAllah Khair.
> SAM Husaini, President, Ahlebait Cultural Society, Gurgaon

Footer: `Reply STOP to stop messages from ACS`.

**3. `acs_survey_code`** (Authentication category). Meta fixes the wording ("{{1}} is your verification code"); add the optional security line and a 10-minute expiry, with a **Copy code** button. In the AiSensy campaign, open "Test Campaign", copy the cURL and compare its button block with `deliverOtp_()` in `backend/Code.gs`; adjust the field names there if AiSensy's sample differs.

**4. `acs_survey_reminder`** (Utility)

> Assalamu Alaikum {{1}}, a gentle reminder: the ACS survey closes soon, and your view matters to the next Council. Your personal link: {{2}}
>
> JazakAllah Khair. ACS Gurgaon

**5. `acs_survey_thanks`** (Utility, no variables) and **`acs_survey_digest`** (to SAM only: "ACS survey today. Members: {{1}}. Community: {{2}}.") are optional; v3.0 already supported them.

## Script properties to set in Apps Script (never in GitHub)

| Property | Value |
|---|---|
| `WA_KEY` | AiSensy API key (Manage > API Key) |
| `WA_INVITE_ACS`, `WA_INVITE_SG` | the two invitation campaign names |
| `WA_OTP` | the authentication campaign name |
| `WA_REMIND`, `WA_THANKS`, `WA_DIGEST`, `DIGEST_TO` | optional, as in v3.0 |
| `VIDEO_URL` | the President's YouTube link |
| `CLOSE_AT` | e.g. `2026-12-20T18:30:00Z` (midnight IST, end of 20 December). Keep equal to `closeAt` in `index.html` |
| `SEND_MODE` | `dry` until launch, then `live` |
| `OTP_MODE` | `aisensy` (leave unset). `test` is for rehearsals without AiSensy |
| `DAILY_CAP` | `240` (default) |
| `APP_URL`, `COUNCIL_KEY` | already set in v3.0 |

## Three things to settle before the live send

**1. Consent for the 459 community contacts.** WhatsApp's Business Messaging Policy requires that people have agreed to hear from a business before it messages them. Members are on a list they joined; the community contacts mostly are not. Unsolicited messages that people block or report lower the number's quality rating, which can stop it scaling. Recommended: post a short note in the community WhatsApp groups a day before ("personal links for the ACS survey will come from our official number, +91 …"), keep the STOP footer, and write "opted out" in the Codes note column for anyone who replies STOP: the backend never messages those rows again.

**2. The daily limit.** A new WhatsApp business portfolio may message 250 unique people in 24 hours; it rises to 2,000 once half the limit is used with good quality over 7 days ([Meta, messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/upcoming-messaging-limits-changes/)). Check your current limit in AiSensy. At 250, send members plus about 190 community contacts on day 1 and the rest on day 2. The backend's daily cap (240) enforces this.

**3. Cost.** Since July 2025 Meta charges per delivered template message; marketing messages cost more than utility and authentication ([Meta, pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)). Expect about 1,000 to 1,200 messages in all (one invitation, one or two codes and up to two reminders per person). Check the INR rate card in AiSensy and top up the wallet; India billing must be in INR by 31 December 2026.

## Data care

Names and phones live only in the Codes sheet. Keep the Sheet shared with the President and Secretary only. After the survey closes and reminders stop, delete the phone column.

## How it was tested (4 December 2026)

- `node --test tests/backend.test.js`: 15 tests on the backend running in an Apps Script stand-in, dummy numbers only. Covers import and phone normalisation, OTP send, cooldown, wrong codes, expiry, per-link and hourly caps, binding moving to a second phone, one answer per link, test-row isolation, close date, dry/test/live gating, the daily cap, failure retry, opt-outs, launch status and that the public summary carries no names or phones.
- `node tests/e2e.js`: Chromium at iPhone size against the same backend, with AiSensy mocked: personal link, OTP (wrong code then right code), the full members' survey, receipt, link refused on a second phone, unverified phone kept out of the questions, launch status on the Council dashboard.
- Not yet tested: the real AiSensy API (needs the key and approved templates), the real Apps Script runtime and a real iPhone. The test-row step on 5 December covers all three.
