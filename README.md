# Soul Love & Earth — CRM

Phase 1 of the SLE CRM (see `SLE_CRM_Development_Plan.pdf`).

| Milestone | Module | Status |
|---|---|---|
| 1 | Database design & architecture | ✅ Schema for **all five** Phase 1 modules |
| 2 | Customer Master | ✅ Built |
| 3 | Enquiry Management | ✅ Built |
| 4 | Requirement Sheet | ✅ Built |
| 5 | Quotation Engine | ✅ Built |
| 6 | Order Management | ✅ Built |
| 7 | Payment Tracking | ✅ Built |
| 8 | Testing & deployment | — |

## What works today

**Customer Master**
- Unique customer IDs (`SLE-C-00001`, …) allocated inside a transaction, so concurrent saves never collide.
- Name, phone, email, business details (business name, GSTIN, address), category, enquiry source, notes.
- First-enquiry date and last-interaction date are maintained automatically.
- Search across name, business, email, customer ID, city and phone, plus filters for category and source.
- Duplicate detection on phone number. Matching uses the last 10 digits, so `+91 98765 43210`, `098765 43210` and `9876543210` are treated as the same number. Staff can override it with "Create anyway".
- Unified profile showing enquiries, the full interaction timeline (calls, WhatsApp, email, meetings, notes, plus automatic system events) and their orders with what is still owed.
- WhatsApp/email opt-in is captured now, so Phase 2 campaigns can respect consent from day one.

**Enquiry Management**
- **Add lead** (Enquiries → Add lead) opens with "New customer" selected and captures every customer detail together with the enquiry.
- **Import from Excel** (Enquiries → Import from Excel) accepts .xlsx, .xls or CSV files of up to 5,000 rows.
  - Columns are matched by their headings (e.g. "Mobile No.", "Lead Source", "Sales Person", "Enquiry Date") and can be adjusted before anything is saved.
  - Excel dates and typed Indian dates (dd/mm/yyyy) are understood. Statuses like "won" or "not interested", and sources like "IG" or "fb ads", are mapped to CRM values.
  - Unmatched columns are kept in the enquiry details.
  - Existing customers are matched by phone or email. Re-uploading the same sheet skips rows already imported.
  - A downloadable report lists every row's result, and each import can be **undone**.
- Manual enquiry creation with source, date/time, product of interest and category. You can pick an existing customer (type-ahead search) or create a new customer in the same form.
- Assignment to a team member, priority (Low/Medium/High/Urgent), next follow-up date.
- Pipeline stages: New Enquiry → Contacted → Requirement Received → Quotation Pending → Quotation Sent → Negotiation → Converted / Lost. Moving an enquiry to Lost requires a reason.
- **Pipeline board** with drag and drop (each card also has a stage dropdown for keyboard and touch use).
- Every stage change and reassignment is recorded in the stage history and the customer's timeline.
- Enquiry list with quick views: My open, Follow-ups due today, Overdue, Unassigned. Also filters for stage, assignee, priority and source.

**Requirement Sheet** (Requirements, or "Add requirement sheet" on an enquiry)
- Products with category, quantity and specifications. Names can be picked from the product catalogue (category filled in automatically) or typed freely.
- Customisation, delivery location (pre-filled from the customer's address), expected delivery date, budget and remarks.
- Photos and documents (JPG/PNG/WebP/HEIC, PDF, Word, Excel, CSV). Phone photos are shrunk in the browser before upload. Files are stored privately and only signed-in staff can open them.
- Linked to the customer and, optionally, an enquiry. Saving a sheet for an enquiry at New or Contacted moves it to Requirement Received automatically.
- Shown on the enquiry and on the customer profile; searchable by sheet ID, customer, enquiry or product.

**Quotation Engine** (Quotations; "Create quotation" on a requirement sheet or enquiry)
- Starts from a requirement sheet: its products are copied in, priced from the **product catalogue** (Products) where linked.
- Per line: description, quantity, unit price, discount (₹ or %), GST %. Shipping is added at the end. Totals, GST by rate and the grand total update as you type and are recalculated on the server in whole paise.
- **Approval**: every quotation made by Sales must be approved by Management/Admin before it can be sent ("Send for approval" → "Approve" or "Request changes" with a note). Editing an approved quotation withdraws the approval. Management/Admin quotes can be sent directly.
- **Statuses**: Draft, Pending approval, Sent, Viewed, Accepted, Rejected, Revised.
  - "Mark as sent" creates a private customer link (`/q/…`) with WhatsApp and email share buttons.
  - The first time the customer opens the link it is marked **Viewed**. Staff and WhatsApp/Facebook link previews don't count.
- **PDF** download and preview with letterhead, GSTIN, CGST + SGST or IGST (decided by the company state in settings vs the customer's state), amount in words, terms and bank details.
- **Revise** copies a sent quotation into a new draft version (`QTN-00001-R2`). The old version stays current until the revision is sent, then becomes Revised, and its link points the customer to the new one.
- The enquiry moves itself along: drafting → Quotation Pending, sending → Quotation Sent, customer accepts → Negotiation.
- **Two currencies: INR and AED.**
  - INR quotations use Indian GST (CGST + SGST or IGST) and the India letterhead.
  - AED quotations use **UAE VAT** (5% standard, 0% for zero-rated supplies such as exports), show the **TRN**, give the amount in words in Dirhams and Fils, and use the separate UAE letterhead, bank details and terms.
  - Customers in the UAE default to AED. Switching currency re-prices catalogue items: products can carry an optional AED price.
- Company details for India and the UAE, default terms, validity period and bank details are under **Company & quotations** (Admin/Management).

**Orders & Payments** (Orders, Payments; "Create order" on an accepted quotation)
- An accepted quotation becomes an order (`ORD-00001`) with one click. Items, prices, tax, shipping and the currency (INR or AED) are copied from the quotation, which is then locked against revision.
- Creating the order moves the enquiry to **Converted**. An advance received at the time can be recorded on the same form.
- **Order status**: Confirmed → In production → Dispatched → Delivered → Completed, plus "Awaiting payment" (a hold) and Cancelled.
  - Dispatch and delivery dates fill in when the order is moved along, and can be edited along with courier, tracking number, delivery address and notes.
  - A delivered order completes itself once it is fully paid, and drops back to Delivered if a payment is later removed or refunded.
  - Cancelling needs a reason (Admin/Management) and can be undone. A cancelled order only accepts refunds.
- **Payments**: advance, part payment, final payment and refund, with method (bank transfer, UPI, cash, card, cheque), date, reference (UTR/UPI/cheque no.) and a note.
  - The order shows order value, received, balance due and a paid bar. Payments that would exceed the balance, or refunds larger than what was received, are refused. The order row is locked while a payment is saved, so two people can't overpay it at once.
  - Paid amount and payment status (Unpaid, Part paid, Paid, Refunded) are recalculated from the payment rows on every change.
- **Lists**: Orders (Open, Payment due, Dispatched, Completed, with the total balance due) and Payments (by month, type and method, with net received). Orders also appear on the customer and enquiry pages.
- Every order event and payment is written to the customer's timeline.

**Automatic lead capture** (Lead capture page, Admin & Management)
- **Facebook & Instagram lead ads** arrive through a signed Meta webhook. A catch-up import pulls leads from the last 1–90 days, for example ones that came in before setup.
- **WhatsApp** (WhatsApp Business app + Cloud API "coexistence"): staff keep using the WhatsApp Business app on their phone. The CRM receives a copy of every message through the same signed Meta webhook.
  - A message from an unknown number creates a customer and a New enquiry. Click-to-WhatsApp ads use the ad headline as the enquiry title.
  - Messages from existing customers, and SLE's replies sent from the app, are logged on the customer's timeline. Messages within 30 minutes are grouped into one entry.
  - A returning customer with no open enquiry and no chat in the last 3 days gets a new enquiry.
  - The number is connected with the **Connect WhatsApp Business app** button (Meta Embedded Signup).
- **SLE's own website** (soullovenearth.in contact form) posts from the visitor's browser to `/api/hooks/contact`. It has no secret; instead it only accepts requests from the origins in `WEBSITE_ORIGINS`, has a honeypot field and minimum fill time, and allows 5 messages per visitor per 10 minutes. It needs a name plus an email or phone.
- **Website / WordPress forms** post to a secret-protected webhook. Common field names are recognised automatically (Contact Form 7, WPForms, Elementor, Zapier); any other answers are kept on the enquiry.
- Each lead is stored before it is processed, so nothing is lost if Meta is briefly unreachable. Failed leads are retried by a daily job or with the Retry button.
- The same lead arriving twice is skipped.
- Customers are matched by phone (last 10 digits) or email. A repeat lead within 14 days is added to that customer's open enquiry instead of opening a new one.
- New enquiries go to `LEAD_ASSIGNEE_EMAIL` if set, otherwise to Enquiries → Unassigned.

**Marketing** (Marketing; Admin, Management and Marketing create campaigns, Sales can work the WhatsApp queue)
- **Campaigns** send a sales invite or an update to a segment: everyone, open leads, customers who ordered, lost leads or contacts with no enquiry, narrowed by lead source, customer type, city and date added. The form shows a live count and a preview, and starts from ready-made invite and update messages. `{{name}}` becomes the person's first name.
- **Email** goes to everyone in the segment with an email address who hasn't unsubscribed, through Resend, in batches of 100. Each email has an unsubscribe link (`/u/<token>`) and the one-click unsubscribe header Gmail and Apple Mail use. "Send me a test" sends a copy to your own login email. If sending stops part-way (time limit, provider error), Resume sends the rest and Retry re-sends failures.
- **WhatsApp** goes only to customers marked "WhatsApp opt-in". Click-to-send: the campaign page lists each person with an **Open WhatsApp** button that opens the chat with their personalised message ready; staff press Send in WhatsApp and the CRM marks them as sent. Skipped people can be put back in the queue.
- **Automatic WhatsApp** (optional): with `WA_PHONE_NUMBER_ID` set and a Meta-approved template name on the campaign, "Send automatically" sends the template to the whole queue through the Cloud API. Templates take one variable, `{{1}}`, the first name. Meta charges per marketing message.
- Every message sent is logged on the customer's timeline, and unsubscribes show under Consent on the customer page.
- Off Vercel without a Resend key, emails are written to `./.outbox` instead of being sent (dry run).

**Dashboard**: open enquiries, new this week, overdue follow-ups, 90-day conversion rate, balance due on orders, my follow-ups due, pipeline by stage, enquiries by source. Accounts sees balance due, this month's receipts and the oldest unpaid orders.

**Access control**: email/password sign-in with role-based permissions.

| Role | Customers | Enquiries | Requirements | Quotations | Orders | Payments | Marketing | Products & settings | Team & access |
|---|---|---|---|---|---|---|---|---|---|
| Admin | edit | edit | edit | edit + approve | edit + cancel | record | create + send | edit | ✅ |
| Management | edit | edit | edit | edit + approve | edit + cancel | record | create + send | edit | — |
| Sales | edit | edit | edit | edit (needs approval to send) | create + update | view | view + WhatsApp queue | view products | — |
| Accounts | view + log interactions | — | — | view | view | record | — | view products | — |
| Marketing | view + log interactions | — | — | — | — | — | create + send | — | — |

Permissions live in [src/lib/permissions.ts](src/lib/permissions.ts) and are enforced on every page and every server action, not just hidden in the UI.

## Running locally

Requires Node 20+.

```bash
npm install
npm run db:dev                          # starts a local Postgres (Prisma dev server) in the background
npx prisma migrate dev                  # creates the tables
npx prisma db seed -- --demo              # admin + demo team + 15 sample customers / 20 enquiries
npm run dev                             # http://localhost:3000
```

`.env` is already set up for the local database. For any other environment, copy `.env.example` and fill it in.

**Sign in:** `admin@sle.local` / `ChangeMe-Admin-2026`. Demo team members `priya@`, `rahul@`, `meera@` and `accounts@sle.local` use `Demo-Password-2026`. All demo data is fictional. Leave out `--demo` to seed only the admin account and sample products.

Other scripts: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:studio` (browse the database).

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string used by the app. On Supabase, use the **transaction pooler** (port 6543). |
| `DIRECT_URL` | Optional. Session or direct connection (Supabase port 5432) used by `prisma migrate deploy`. Falls back to `DATABASE_URL`. |
| `AUTH_SECRET` | Signs session cookies. At least 32 random characters (`openssl rand -base64 32`). |
| `APP_TIMEZONE` | Business timezone used for display and for deciding "today" / "overdue". Default `Asia/Kolkata`. |
| `APP_CURRENCY` | Default `INR`. |
| `LEAD_FORM_SECRET` | Shared secret for the website-form webhook (`/api/hooks/website`). |
| `META_APP_SECRET`, `META_VERIFY_TOKEN` | Verify Meta's webhook (`/api/hooks/meta`). |
| `META_ACCESS_TOKEN`, `META_PAGE_ID` | System-user token and Page ID, used to fetch lead details, connect the Page and run catch-up imports. |
| `META_APP_ID`, `META_WA_CONFIG_ID` | Meta App ID and the Embedded Signup configuration ID; they enable the "Connect WhatsApp" button. |
| `LEAD_ASSIGNEE_EMAIL` | Optional: assign every automatic lead to this user. |
| `CRON_SECRET` | Protects the daily retry job (`vercel.json`). |
| `WEBSITE_ORIGINS` | Optional: comma-separated sites allowed to post to `/api/hooks/contact`. Default `https://soullovenearth.in,https://www.soullovenearth.in`. |
| `RESEND_API_KEY`, `MARKETING_FROM` | Resend API key and the verified sender for marketing emails, e.g. `Soul Love & Earth <hello@updates.soullovenearth.in>`. Without them on Vercel, email campaigns can't be sent. |
| `WA_PHONE_NUMBER_ID` | Optional: the WhatsApp Business number's ID. With it, campaigns that name an approved template can be sent automatically (uses `META_ACCESS_TOKEN`, which then also needs `whatsapp_business_messaging`). |
| `BLOB_READ_WRITE_TOKEN` | Set automatically when a **private** Vercel Blob store is connected to the project; stores requirement photos and files. Without it (local development) files are saved to `./.uploads`. |

## Architecture

- **Next.js 16** (App Router, Cache Components) with React Server Components. Mutations are Server Actions in [src/server/actions/](src/server/actions/) and reads are in [src/server/queries/](src/server/queries/).
- **PostgreSQL + Prisma 7**. The schema is in [prisma/schema.prisma](prisma/schema.prisma) and migrations are in `prisma/migrations/`.
- **Auth**: bcrypt password hashes and a signed, httpOnly JWT session cookie ([src/lib/session.ts](src/lib/session.ts)). [src/proxy.ts](src/proxy.ts) bounces signed-out visitors to the login page. [src/lib/auth.ts](src/lib/auth.ts) re-checks the user against the database on every request, so deactivating someone or changing their role takes effect immediately.
- **Validation**: Zod schemas in [src/lib/validation.ts](src/lib/validation.ts), shared by every form.
- **Dates**: date-only fields (follow-ups, delivery dates) are stored as calendar dates. Timestamps are interpreted in `APP_TIMEZONE` ([src/lib/time.ts](src/lib/time.ts)).

### Data model at a glance

```
User ──< Enquiry (assignedTo)          Customer ──< Interaction (timeline)
Customer ──< Enquiry ──< EnquiryStageChange
Customer ──< RequirementSheet ──< RequirementItem, Attachment
Customer ──< Quotation ──< QuotationItem       (versioned: Quotation.previousVersion)
Quotation ──1 Order ──< OrderItem, Payment     (Order.amountPaid / paymentStatus kept in sync)
Enquiry ──< Order                               (creating an order converts the enquiry)
Product  ── referenced by requirement, quotation and order items
```

Phase 2 hooks already exist in the schema: consent flags, `shopifyCustomerId`, `shopifyProductId` and `shopifyOrderId`.

## Deploying

Any Node host with PostgreSQL works (for example Vercel + Neon/Supabase, Render, or Railway). Steps:

1. Set `DATABASE_URL` and a fresh `AUTH_SECRET`.
2. Run `npm run db:deploy` to apply migrations.
3. Run `npm run db:seed` once. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` first to choose the admin login.
4. Run `npm run build && npm start`.

## Before go-live (not yet done)

- Rate-limit the login form.
- A password-change screen for users (today an admin resets passwords from Team & access).
- Customer categories and lead sources are fixed lists. Confirm them with SLE; they're quick to change in the schema.
