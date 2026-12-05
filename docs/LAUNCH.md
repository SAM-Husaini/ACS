# ACS Surveys 2026: WhatsApp launch runbook (v51 app, v4.1 backend)

Prepared 4 December 2026 for the President's review. Nothing in this pull request sends a message or changes the live site until it is merged and the backend is pasted into Apps Script.

## What changes for a respondent

1. They receive one WhatsApp message from the President's office WhatsApp: a greeting by first name, the President's video link and their personal link.
2. The link opens the story for anyone, as now. To answer, they tap "Send my code"; a 6-digit code arrives on WhatsApp at the number we hold for that link (the app shows only its last four digits). They enter it once.
3. They answer. One answer per link. If the link is opened on a second phone, that phone must confirm by a new code, which goes to the same registered number, so only its holder can answer.
4. Answers stay anonymous, as promised: the register holds answers without the link code or phone number.

## Timetable: six days, findings at the General Body Meeting on Sunday 13 December

| When (IST) | Step | Who |
|---|---|---|
| Fri 4 Dec | Templates submitted (see below). Start the AiSensy Pro trial or Basic plan (API campaigns are not on the free plan) and top up the wallet. Then create an **API campaign** for each approved template. | SAM |
| Sat 5 Dec | Roster received and checked (see **Roster** below). Paste the prepared Import sheet into a sheet named **Import** in the survey Google Sheet, cell A1. | SAM |
| Sat 5 Dec | Send me the YouTube link. Approve and merge this pull request (GitHub Pages publishes app v51 in about a minute). | SAM |
| Sat 5 Dec | Paste `backend/Code.gs` into Apps Script, Deploy > Manage deployments > edit > **New version** (same URL). Set the script properties below. | SAM, or me with your go-ahead |
| Sat 5 Dec | Post the opt-in note in the community groups (see Consent). Menu **ACS Survey > 0. Start fresh** (archives the unsent November links), then **1. Import roster**: expect added 507, rejected 0, one shared phone (the President's test row). **2. Dry run** for each group; read SendLog. **3. Send to TEST rows only**: answer from your own phone; check the Council dashboard shows "Answered 1". Then **Install daily reminders and digest**. | SAM |
| Sun 6 Dec, before 10:00 | Members' video template approved: create API campaign `acs_invite_acs_v` on it, set `WA_INVITE_ACS` to `acs_invite_acs_v`, **3. Send to TEST rows only** for ACS and check it on the President's phone. Clear the test pings from the **Events** sheet (rows 2 onwards; they come from the President's test opens and would show in the funnel). Check **Status**: ACS 44, SG 461, nothing sent. | me, with the President's go-ahead |
| Sun 6 Dec, 10:00 | Set `SEND_MODE` to `live`. **4. Send LIVE**: ACS (type `SEND ACS`), then SG, answering **No** (everyone not yet invited; the President decided on 5 December that all 461 go on Sunday). A run stops itself at five minutes, so the SG send needs about two runs: when the result says "left for later", run **4** again with the same answers. Nobody is sent twice. | me, with the President's go-ahead |
| Daily 10:00 | Reminders run on their own (once **Install daily reminders and digest** has been run): the first two calendar days after a person's invitation, a last call on Friday. If a day's reminders do not fit in one five-minute run, the rest go a minute later by themselves. They share the daily cap with invitations, so nobody is pushed over the WhatsApp limit; anyone not reached today is reached tomorrow. | automatic |
| Fri 11 Dec, midnight | Survey closes, in the app and on the server. | automatic |
| Sat 12 Dec | Council dashboard: export the report and CSV; build the findings for the meeting. | SAM and me |
| Sun 13 Dec | Findings presented at the General Body Meeting. | SAM |

The sending number's limit is 2,000 a day, so set `DAILY_CAP` to `1900`: every invitation can go on Sunday and reminders never queue. At 240 (the default, for a 250 limit) 506 invitations would take three days.

## Roster (received 5 December)

The President's master list, cleaned on 5 December: 44 ACS members and 461 Shia Group contacts who are not ACS members. Checked here: every number is a valid Indian mobile, no number appears twice within a cohort, and no number is in both. 505 people in all.

The prepared Import sheet (confidential; kept in the project's files, never in this repository) has the columns name, phone, group, test, result, greeting. **greeting** is the roster's Greeting name and is what each message opens with ("Assalamu Alaikum Aasima Zainab,"); 87 contacts with no usable name get "Brother / Sister". The President is counted as a member: his member row is a normal row and gets the live invitation like everyone else. Two extra test rows on his phone (one per version) carry the test send before any broadcast. Answers given through a test link are stored apart and not counted, so his counted answer goes through the live invitation.

Rules the backend now enforces, so each person receives each message once:
- One invitation per phone across both groups. A phone already invited, or met earlier in the same run, is skipped and marked "not sent: phone already invited". Running a send again sends nothing new.
- One reminder per phone per day.
- **0. Start fresh** renames the November Codes sheet (links never sent) to an archive, so the six people removed from the members' list on 5 December are not invited. It refuses once any real invitation has gone out.
- Two different people with the same name in one paste both get links (this was a bug: the second was dropped, which would have left 45 community contacts without a link).

A run of the real roster through the backend's offline test harness gave: import added 506 (rejected 0); dry run 44 members and 461 community, plus the two test rows; 505 real invitations to 505 different phones; a second run sent nothing.

**Deploy order matters: app first, then backend.** The new app works with the old backend. The old app with the new backend would leave answers stuck as "not received yet".

Test answers made from rows marked test = TRUE are stored with a "TEST" prefix and never counted. Delete them from the registers before launch only on the President's instruction, as before.

## The AiSensy templates (submitted 4 December 2026)

Sent from the President's office WhatsApp, the verified number of the AiSensy project "Profecta IMS LLP" (messaging limit 2,000 a day, quality High). Each message opens by naming the President, so a recipient knows why it comes from that number. Variables are filled by the backend in the order shown; Meta does not allow a variable at the very start or end of a body.

| Template | Category | Status (4 Dec, evening) | Script property for its API campaign |
|---|---|---|---|
| `acs_survey_invite_community` | Marketing | Approved | `WA_INVITE_SG` |
| `acs_survey_members_invite` | Marketing | Approved 4 Dec (resubmitted without the code sentence, President's decision); API campaign `acs_invite_acs` live | `WA_INVITE_ACS` |
| `acs_survey_code` | Authentication | Approved | `WA_OTP` |
| `acs_survey_reminder` | Marketing | Approved | `WA_REMIND` |
| `acs_survey_digest` | Marketing (Meta recategorised it from Utility) | Approved 4 Dec; API campaign `acs_digest` live | `WA_DIGEST` (to the President only) |

Footer on the invitations and reminder: `ACS Gurgaon. Reply STOP to opt out`.

**`acs_survey_members_invite`** ({{1}} first name, {{2}} video link, {{3}} personal link). An earlier version, which also said the link "works on your phone only, asks once for a code sent here on WhatsApp", was rejected three times by Meta as "incorrect category".

> Assalamu Alaikum {{1}},
>
> This is SAM Husaini, President of the Ahlebait Cultural Society (ACS), Gurgaon, writing from my office WhatsApp.
>
> Our Council's three-year term is ending, and before we hand over I would like to hear from you. Please first watch my short message: {{2}}
>
> Then answer the ACS Members survey on your personal link. It takes about seven minutes: {{3}}
>
> The survey closes on Friday 11 December, and the findings go to the General Body Meeting on 13 December. JazakAllah Khair.

**`acs_survey_invite_community`** (same variables; approved)

> Assalamu Alaikum {{1}},
>
> This is SAM Husaini, President of the Ahlebait Cultural Society (ACS), Gurgaon, writing from my office WhatsApp.
>
> You have stood with ACS at majalis, at Eid and in the Ramadan drive. Before our Council hands over, we would value your view of what ACS has meant and what would bring you closer. A short message from me: {{2}}
>
> Your personal link works on your phone only, asks once for a code sent here on WhatsApp, and takes about five minutes. Your answers stay anonymous: {{3}}
>
> The survey closes on Friday 11 December. JazakAllah Khair.

**`acs_survey_code`** (Authentication; approved). Meta's fixed wording, "{{1}} is your verification code. For your security, do not share this code.", expiry 10 minutes, **Copy code** button. In the AiSensy API campaign, open "Test Campaign", copy the cURL and compare its button block with `deliverOtp_()` in `backend/Code.gs`; adjust the field names there if AiSensy's sample differs.

**`acs_survey_reminder`** ({{1}} first name, {{2}} personal link; approved)

> Assalamu Alaikum {{1}}, a gentle reminder from SAM Husaini, President of ACS Gurgaon: the survey closes on Friday 11 December, and your view matters to the next Council. Your personal link: {{2}}
>
> JazakAllah Khair.

**`acs_survey_digest`** (to the President only; approved): "ACS survey update. Members: {{1}}. Community: {{2}}. Full view on the Council dashboard." The backend fills each as "12 of 47 (+3 today)".

**`acs_survey_thanks`** (Utility, submitted 5 December at the President's request; {{1}} greeting name). Sent once, automatically, when a counted answer arrives and sending is live; never to test rows.

> Assalamu Alaikum {{1}}, JazakAllah Khair for completing the ACS survey. Your answers have reached us and remain anonymous. The findings will be shared at the General Body Meeting on Sunday 13 December.

### Video versions (President's decision, 4 December): video plays inside the message

Each invitation carries the President's video as a **video header** (MP4, H.264 with AAC audio, under 16 MB), so there is one link only, the personal survey link. To submit when the file arrives: in AiSensy create two **Marketing** templates with header type **Video**, upload the MP4 as the sample, and use the bodies below; samples Nayyara and an ACS or SG link. Host the same MP4 at `media/` in this repository, so GitHub Pages serves it at `https://sam-husaini.github.io/ACS/media/<file>.mp4`, and put that URL in the script property `INVITE_MEDIA_URL`. When `INVITE_MEDIA_URL` is set the backend sends {{1}} first name and {{2}} personal link, and `VIDEO_URL` is not needed. Create API campaigns `acs_invite_acs_v` and `acs_invite_sg_v` and point `WA_INVITE_ACS` and `WA_INVITE_SG` at them. Until both are approved, keep `INVITE_MEDIA_URL` unset and the approved text versions go out.

**`acs_survey_members_video`**

> Assalamu Alaikum {{1}},
>
> This is SAM Husaini, President of the Ahlebait Cultural Society (ACS), Gurgaon, writing from my office WhatsApp.
>
> Our Council's three-year term is ending, and before we hand over I would like to hear from you. Please first watch my short message above.
>
> Then answer the ACS Members survey on your personal link. It takes about seven minutes: {{2}}
>
> The survey closes on Friday 11 December, and the findings go to the General Body Meeting on 13 December. JazakAllah Khair.

**`acs_survey_community_video`**

> Assalamu Alaikum {{1}},
>
> This is SAM Husaini, President of the Ahlebait Cultural Society (ACS), Gurgaon, writing from my office WhatsApp.
>
> You have stood with ACS at majalis, at Eid and in the Ramadan drive. Before our Council hands over, we would value your view of what ACS has meant and what would bring you closer. Please watch my short message above.
>
> Your personal link works on your phone only, asks once for a code sent here on WhatsApp, and takes about five minutes. Your answers stay anonymous: {{2}}
>
> The survey closes on Friday 11 December. JazakAllah Khair.

Footer on both: `ACS Gurgaon. Reply STOP to opt out`.

## Script properties to set in Apps Script (never in GitHub)

| Property | Value |
|---|---|
| `WA_KEY` | AiSensy API key (Manage > API Key) |
| `WA_INVITE_SG` | `acs_invite_sg_v` (video template, live) |
| `WA_INVITE_ACS` | `acs_invite_acs_v`, created on whichever members' video template Meta approves first. Not the text campaign `acs_invite_acs`: the President ruled out the link-only version on 5 December |
| `WA_OTP` | `acs_otp` (created 4 Dec, live; request format checked against `deliverOtp_()`) |
| `WA_REMIND` | `acs_remind` (created 4 Dec, live) |
| `WA_DIGEST`, `DIGEST_TO` | `acs_digest` (live); your own number in `DIGEST_TO` |
| `WA_THANKS` | `acs_thanks` (create once `acs_survey_thanks` is approved) |
| `VIDEO_URL` | the President's YouTube link (text invitations only) |
| `INVITE_MEDIA_URL` | `https://sam-husaini.github.io/ACS/media/acs-president-message.mp4` (set 5 Dec; both invitations carry the video) |
| `CLOSE_AT` | `2026-12-11T18:30:00Z` (midnight IST, end of Friday 11 December). Keep equal to `closeAt` in `index.html` |
| `SEND_MODE` | `dry` until launch, then `live` |
| `OTP_MODE` | `aisensy` (leave unset). `test` is for rehearsals without AiSensy |
| `DAILY_CAP` | people messaged per rolling 24 hours, invitations and reminders together: `240` (default) at the 250 limit, `1900` at 2,000 |
| `REMIND_AFTER_DAYS` | `2` (default) |
| `OTP_HOURLY_CAP` | `600` (the v4.1 default). Codes sent per clock hour across everyone; 150 was too low for 505 invitations landing at 10:00 |
| `APP_URL`, `COUNCIL_KEY` | already set in v3.0 |

## Three things to settle before the live send

**1. Consent for the 459 community contacts.** WhatsApp's Business Messaging Policy requires that people have agreed to hear from a business before it messages them. Members are on a list they joined; most community contacts are not. Messages that people block or report lower the number's quality rating, which stops its limit from rising. The plan:

- **Saturday 5 December:** post a note from the President in the community WhatsApp groups, with a tap-to-message link to the ACS business number. Anyone who taps and sends has opted in clearly, and their message opens a 24-hour window with the number.
  > Assalamu Alaikum. On Sunday each of you will get a personal link to the ACS survey from my office WhatsApp number, +91 _____ _____. Please save it. To receive yours, tap here and press send: https://wa.me/91XXXXXXXXXX?text=Yes%2C%20please%20send%20my%20ACS%20survey%20link . JazakAllah Khair. SAM Husaini, President
- **Sunday (decided by the President on 5 December):** members and all 461 community contacts. They have had notice, the message carries the President's name, and every message has a STOP footer. There is no Monday wave.
- Anyone who replies STOP: write "opted out" in their Codes note. The backend never messages them again, reminders included.

Sending only to those who opt in is the fully compliant route and costs responses; notice with an opt-out is the practical route and carries a small risk of blocks. It is the President's call.

**2. The daily limit.** A new WhatsApp business portfolio may message 250 unique people in 24 hours; it rises to 2,000 once half the limit is used with good quality over 7 days ([Meta, messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/upcoming-messaging-limits-changes/)). The President's office number already has the 2,000 limit. The backend's daily cap counts invitations and reminders together and holds the line; set it to 1900.

**3. Cost.** Since July 2025 Meta charges per delivered template message; marketing messages cost more than utility and authentication ([Meta, pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)). Invitations and reminders are Marketing (about ₹1.09 each in AiSensy's rate card on 4 December); codes are Authentication (about ₹0.145). At most about 1,500 marketing and 600 code messages, so budget about ₹2,000 including GST. India billing must be in INR by 31 December 2026.

## Data care

Names and phones live only in the Codes sheet. Keep the Sheet shared with the President and Secretary only. After the survey closes and reminders stop, delete the phone column.

## How it was tested (4 December 2026)

- `node --test tests/backend.test.js`: 22 tests on the backend running in an Apps Script stand-in, dummy numbers only. Covers import and phone normalisation, OTP send, cooldown, wrong codes, expiry, per-link and hourly caps, binding moving to a second phone, one answer per link, test-row isolation, close date, dry/test/live gating, the daily cap, failure retry, opt-outs, one message per phone, same-name imports, archiving the old links, the Sunday opted-in send, the thank-you message, the five-day reminder schedule sharing the daily cap, launch status and that the public summary carries no names or phones.
- `node tests/e2e.js`: Chromium at iPhone size against the same backend, with AiSensy mocked: personal link, OTP (wrong code then right code), the full members' survey, receipt, link refused on a second phone, unverified phone kept out of the questions, launch status on the Council dashboard.
- Not yet tested: the real AiSensy API (needs the key and approved templates), the real Apps Script runtime and a real iPhone. The test-row step on 5 December covers all three.
