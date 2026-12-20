# Lish Learning Hub

Lish Learning Hub is a React client and Express/PostgreSQL API for course discovery, applications, and role-based course delivery.

## Requirements

- Node.js 20.19+ or 22.12+
- PostgreSQL 13+

## Server setup

1. Create a PostgreSQL database for the application.
2. In `server`, copy `.env.example` to `.env` and set the database connection values.
3. Generate a JWT key with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` and set it as `JWT_SECRET`. Keep `.env` private.
4. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` in `server/.env`. Gmail uses `smtp.gmail.com`, port `587`, and an App Password. Sign-in requires an emailed one-time code, and application confirmation emails also use this SMTP configuration.
   Set `IDENTITY_DOCUMENT_KEY` to a random 32-byte hexadecimal key for private
   certificate documents. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   Keep the key and its backups private: changing or losing it makes existing documents unreadable.
   For course fees, set `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and a publicly reachable HTTPS `MPESA_CALLBACK_URL` ending in `/api/mpesa/callback`. Use `MPESA_ENV=sandbox` with Daraja sandbox credentials; leave it unset for live ones. An admin then turns on **M-Pesa payment** per priced course on the Courses page. Students accepted into such a course see a **Pay with M-Pesa** button after signing in; the course unlocks once Daraja confirms payment. Turning payment on affects new acceptances only, and an email can apply for just one course.
5. Install dependencies and start the API:

   ```sh
   cd server
   npm install
   npm run dev
   ```

   The server creates the required tables and indexes on startup. It listens on port 5001 by default.
6. In a separate terminal, create the first administrator. The password prompt is hidden:

   ```sh
   cd server
   npm run create-admin -- "LMS Administrator" admin@example.com
   ```

There is no public account registration. From the People page, administrators can create departments and assign them to members; courses can be assigned a department on the Courses page. Existing department names are imported on server startup. To add a member, the administrator confirms the account details with a code sent to their own email. The member receives the temporary password by email and must change it after signing in. Temporary passwords sent by email may remain in mailboxes, so use unique passwords and change them promptly. To grant administrator access, create the account first and use the separate authorized promotion process. New student accounts are also created when course applications are accepted.

## Client setup

```sh
cd client
npm install
npm run dev
```

Vite proxies `/api` requests to `http://localhost:5001`. Set `VITE_API_URL` if the API is hosted elsewhere.

## Included workflows

- **Admin:** platform metrics, account creation and role assignment, and recent failed-request logs.
- **Admin:** create, edit, publish, unpublish, and delete public courses; review and update applications.
- **Tutor:** create and maintain course drafts, add course notes/material, and view enrollments. Only administrators can publish to the public catalog.
- **Public:** browse published courses on the Lish Learning Hub homepage and apply with contact and education details; receive an email confirmation.
- **Student:** browse and apply for published courses, open accepted course materials, track completion, and view payment records.
- **Accountant:** review course fee totals and declined attempts, and reconcile payment status and M-Pesa references.

When an administrator enables payment for a course, acceptance creates a fee record and the student can pay by M-Pesa STK push. Confirmed payments unlock the course; accountants can also reconcile records after verifying them. Admins can edit course prices in Courses; changes update pending and failed fees for students awaiting payment, but not paid fees. A price change is blocked while an STK request is awaiting confirmation, and a zero price is blocked while unpaid fees exist.

The admin Payments page and accountant dashboard show expected and paid amounts by course and in total, based on fee records for active, completed and awaiting-payment enrollments. Declined M-Pesa attempts remain visible after a retry; older attempts are only available if their checkout request can still be matched to a payment record. If STK initiation has an uncertain outcome, the accountant must verify the transaction with M-Pesa before reconciling; do not retry an uncertain payment blindly.

An M-Pesa status of 4999 means the request is still processing, not declined. Keep the existing request pending and check its status again; do not send a second prompt until a final result is confirmed. Admin and accountant reports refresh every 15 seconds while open.

The M-Pesa receipt reference is saved from a verified successful callback and appears in the student and finance payment ledgers, including when a status query confirmed success first. Daraja's status query does not supply the receipt; if the callback is missing or has no receipt the ledger shows that it is awaiting the reference. The callback URL must be publicly reachable by M-Pesa; a localhost-only address cannot receive production callbacks. Callback metadata is not independently authenticated by the status query, so staff should verify the actual receipt with M-Pesa when reconciling.
The student's My Learning page refreshes fee records every five seconds. Before sending a prompt, the server verifies that the fee is still the amount the student saw; if it changed, the student must review the refreshed amount. STK payments require a positive whole-shilling fee.

Admins and accountants can mark a fee paid after independently verifying its transaction reference and full amount. This unlocks the course and displays a payment-success message to the student. The **Allow retry** action checks Daraja first and only resets a recorded STK request for confirmed cancellation, timeout, insufficient funds or incorrect PIN. For an exceptional case, **Manual retry after independent review** allows staff to record why they confirmed all attempts are no longer processing and no payment remains received (including a verified reversal, if applicable). This is a human decision, not an automatic M-Pesa verification; an incorrect decision can cause a duplicate charge. The review, reviewer and previous checkout identifiers are retained. A subsequent verified success callback for a reset attempt flags the fee again, but cannot undo a second prompt already sent. Never mark a partial payment as the full fee.

Tutor-created courses appear under **Suggested courses** on the admin Courses page. An admin reviews and approves a suggestion, then separately publishes it to the public catalog. Editing course details, the course timetable or a public syllabus document as a tutor removes the course from the public catalog and requires approval and publication again; existing enrollments are unaffected. Admin-created courses do not require a separate approval. Existing published courses remain published during the migration.

### Instructor course delivery

Tutors can edit their own courses and add ordered learning steps with estimated
study hours. Students mark steps complete and see the sum of the remaining
hours; this is a study-time estimate, not a calendar completion date. Tutors
can also post assignments with a Word/PDF/image document (10 MB maximum),
an MP4/WebM video guide (50 MB maximum), or both. Students submit a document
and optional notes; tutors can see which enrolled students have submitted.
These files are stored in PostgreSQL, so plan database capacity and backups
accordingly.

Tutors can schedule a live class. Enrolled, active students are queued for an
email when the schedule is created. The server retries failed SMTP sends while
the class is still in the future; it cannot guarantee delivery, and students
enrolled later are not automatically notified. Check the emailed and failed
counts in the tutor dashboard and confirm SMTP works before relying on alerts.
Scheduling displays the time and sends invitations; it does not automatically
start the stream.

### Optional Agora cloud recordings

Live streaming requires `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`. Cloud
recording also requires Agora Cloud Recording enabled on that project and the
Agora REST customer ID and secret in `AGORA_REST_CUSTOMER_ID` and
`AGORA_REST_CUSTOMER_SECRET`. Create a dedicated, private Google Cloud Storage
bucket and configure `GCS_RECORDING_BUCKET`, `GCS_RECORDING_ACCESS_KEY` and
`GCS_RECORDING_SECRET_KEY` using GCS interoperability HMAC credentials. Set
`GOOGLE_APPLICATION_CREDENTIALS` to an absolute path to a private service-account
JSON file outside the project. The server identity needs permission to read
bucket metadata, list/delete recording objects and sign URLs; the HMAC identity
needs permission to write recording objects. Never commit these credentials.
If bucket access is denied, check that `GCS_RECORDING_BUCKET` is the name of
an existing bucket and grant its server service account (the `client_email` in
the JSON file) the **Storage Bucket Viewer** role on that bucket. Object access
is also needed for playback and cleanup.

Configure a GCS lifecycle rule to delete objects at age seven days, covering
the `lishrecordings/` prefix, with no extra conditions. Disable object
versioning and soft delete, and do not apply a retention policy or lock.
The server checks these settings before starting a recording. Confirm the
bucket and inherited IAM policies do not grant public access. Object lifecycle
deletion is asynchronous; recordings become inaccessible through the portal
seven days after recording starts, but physical deletion can occur later.
Backups and downloaded copies need separate retention controls.

When the tutor enables automatic recording, the server starts the recorder
before the tutor joins and displays a recording notice to participants. End the class
using **End stream** so the server can finalize it. A browser crash, server
restart, Agora idle timeout, failed upload or stop request can leave a recording
unavailable; automatic recovery of interrupted recordings is not implemented.
Consult server logs if finalization fails. Real recording and email delivery
require working external services, and Agora and GCS may incur charges.

The classroom lists available recordings beneath the video for the tutor and
enrolled students. Tutors choose whether to record before each new class;
sessions that were not recorded cannot be recovered. The live timer is based on the
server start time, and the student count is approximate, based on recent
classroom heartbeats.

The tutor can share their screen or invite an online student to share theirs.
The student must accept and select a screen in the browser; screen audio is not
shared. The tutor's camera is temporarily replaced by their screen and restored
when sharing ends. Sharing requires a compatible browser on HTTPS or localhost.
For Agora to enforce the student publishing permissions in the tokens, request
that Agora enable **authentication for Hosting-in** on the project; without it,
Agora states that subscriber tokens may have publisher privileges. Student
screen-share tokens last up to five minutes, so revocation is not instantaneous.

### Admissions, documents and profiles

- Accepting an application creates a student account, enrollment and a unique
  course registration number. The initial password is the phone number as
  entered on the application; login requires an email code and the student must
  then change the password using another email code. Phone numbers are
  predictable, so applicants should complete this promptly. Existing students
  can apply for another course using their account email; acceptance enrolls
  them without changing their password. Administrators should verify the
  applicant's identity before accepting an application for an existing account.
  Applications matching conflicting, suspended or non-student accounts, or
  existing enrollments, require manual review.
- Course editors can upload Word, PDF, JPEG, PNG and WebP documents (10 MB
  maximum). Syllabus documents are public when the course is published; module,
  material and timetable documents require course access. National IDs and
  passports must **not** be uploaded as course documents.
- Accepted students can consent to uploading identity documents from their
  profile. Only that student and administrators can access them. They are
  encrypted in the database with `IDENTITY_DOCUMENT_KEY`; an administrator
  marks the certificate processed, starting retention for all its documents. Expired documents
  are inaccessible after 14 days and the running server deletes them within a
  minute, or on its next start if it was offline. Database backups, replicas and
  downloaded copies require their own retention controls.
- Every role can update its name and profile picture, and change its password
  after email verification. Authenticated requests and portal page views are
  recorded with the actor's email and available registration numbers; request
  bodies, passwords and OTPs are not included in the audit records.

## API routes

- `POST /api/auth/login`, `POST /api/auth/login/verify-otp`, `GET /api/auth/me`
- `GET /api/public/courses`, `POST /api/public/courses/:courseId/applications`
- `/api/admin/*` — administrator-only metrics, people, roles, courses, applications, and system logs
- `/api/tutor/*` — tutor-only course building and student tracker
- `/api/student/*` — student-only catalog, accepted courses, progress, and payment records
- `/api/accountant/*` — accountant-only payment listing and reconciliation
- `GET /api/health` — database connectivity check

Authentication uses short-lived bearer JWTs, bcrypt password hashes, and a 6-digit email one-time code on sign-in (10-minute expiry, five attempts). Role permissions are checked against the current database account on each authenticated request. Access and error logs are written under `server/logs/`; failed requests are also recorded in PostgreSQL for the admin view.
