# Q-Study Agent Portal: Implementation Status

Source: Q-Study demo meeting, 25 Nov 2026.
Last checked: 25 Nov 2026.

**How this was checked:** by reading the code. The frontend builds and the backend files pass a syntax check. The app was **not** run or clicked through, so "Built" means the code is there, not that it has been tested.

**Priority from Vijay:** finish the agent portal first. The student service module is also needed by **December 2026** (January sales depend on it).

---

## Testing

27 Nov 2026: 24 browser tests (Playwright, Chrome) of the features built on 25 to 27 Nov passed on a separate test database (`agent_portal_e2e`), with a fake mail server. Lines below that say "not yet tested" are covered by this run, except for: a real email inbox, scanning a QR code with a real phone, and a deployed server. Older flows (agent approval, contracts, visa stages, invoices, payoffs) were **not** tested end to end.

## Implemented

- [x] **Agent invite link and QR code**: single-use, personal to each agent, auto-assigns the Account Manager
- [x] **Agent online registration**: details, documents, bank details, declaration
- [x] **Agent review and approval**
- [x] **Agent contract**: issue and upload the signed copy
- [x] **Agent e-certificate**
- [x] **University visibility per agent**: all Malaysian universities or a chosen list (Super Admin or Head of Admission)

## Partly implemented

| Item | What exists | What is missing |
|---|---|---|
| Student service | First version of the module (not yet tested in the running app) | Testing, Nixon's team's feedback, room tracking if wanted |
| WhatsApp | Agents and staff can message a student; chat links between agents and QStudy | Testing |
| Email | Invites, password reset, notifications, editable templates, staff emails to students | Company inbox; automatic reminders |
| Reporting | Dashboard charts, per-agent report page, Reports page with CSV export | Matching the reports Q-Study uses in Meritto |
| Direct students | Staff add by hand, or students register through a staff link (not yet tested in the running app) | Event registration |

## To implement

### 1. Security fixes (do first)
- [x] Remove the test logins and passwords shown on the login page (code changed, not yet deployed)
- [ ] Change those passwords on every real server (they were shown on the login page and are still in git history)
- [x] Generate QR codes inside the app, so invite links are no longer sent to `api.qrserver.com` (code changed, not yet deployed)
- [ ] Scan a new invite QR code with a phone to confirm it opens the registration page

### 2. Student service (due December 2026)
First version built 26 Nov 2026 (Student Service page for the team, super admin and agents):

- [x] Student arrival tracking (uses arrival details from the visa pipeline)
- [x] Airport pickup: driver, phone, status
- [x] Accommodation: who wants it, place, address, move-in date, status (no room or capacity tracking)
- [x] Transport arrangements: date, from, to, status
- [x] **Student Service** staff role, limited to student service, news, notifications and settings
- [ ] Test in the running app: create a Student Service account on the Team page, then request and arrange a service
- [ ] Confirm the fields and statuses with Nixon's team

### 3. Sales staff and students
- [x] Login for every sales staff member (existing staff roles on the Team page)
- Not doing: permanent QR code/link per staff member for **agents** (decided 26 Nov 2026; agent links stay single-use). Vijay asked for it, so confirm with them.
- [x] Permanent QR code/link per staff member for **direct students** (Students page > My Student Link; built 26 Nov 2026)
- [x] Student self-registration form, auto-assigned to that staff member; no student login, and no application is created until staff review
- [x] Same student link for **activated agents** (My Students page > Invite Student)
- [x] Share buttons (device share menu, WhatsApp, Messages, Email, Telegram, Download QR) on student and agent registration links
- [ ] Test it in the running app: open the link on a phone, register, check the student, documents and notification, then deploy

### 4. Roles, commission and events
- [ ] Split agent commission and staff commission
- [ ] Show commission only to permitted roles (all staff roles see the menu item now)
- [ ] Event manager role
- [ ] Event QR code or registration form that saves students to the database

### 5. Replacing Meritto (Meritto ends around June 2027)
- [x] Reporting, first version: Reports page with totals by staff member, agent, university and visa stage, date range and CSV export (not yet tested on screen)
- [ ] Compare the Reports page with the reports Q-Study uses in Meritto
- [ ] SMS
- [ ] Reminders
- [x] Email templates and sending to a student from the portal, with a record of what was sent (not yet tested with a real email)
- [ ] Receiving: the company inbox inside the portal
- [ ] Company email linked to the portal
- [x] WhatsApp button for staff to message students (student panel and student details page; not yet tested in the running app)

### 6. Other
- [ ] Chatbot with auto-reply (no chatbot found in this project; confirm with Ankush where the existing one is)
- [x] Knowledge Center page with a guide for each role, and video links the Super Admin can add (suggested by Ankush)
- [ ] Record 1 or 2 process videos and add their links on the Knowledge Center page
- [ ] Delete the temporary files committed under `frontend/%TEMP%/`

## Outside the agent portal

- [ ] University event booking with invoices and attendee numbers
- [ ] Website revamp: shorter, translation fixed, staff email login, event registration, possibly the CRM
- [ ] SEO proposal (Ankush says it is already shared)
- [ ] Hosting and domains: go through **Kabir**; Nixon to share the domain list

## Open questions

- What exactly should the event module cover? Vijay will explain later.
- Which server and domain will host the portal?
- What does "finish the agent portal first" include, given the December date for student service?
