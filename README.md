# Autobase

Business software for car and bike spare-parts shops in Pakistan. It covers parts
that fit (Civic, City, CG125 and more), a counter that works offline, stock across
branches, buying, udhaar and reports. Everything runs in **English and Urdu**.

Stack: Next.js 16, React 19, Tailwind CSS 4, Drizzle ORM, and an embedded Postgres
(PGlite) for local work. No Docker, no external database needed.

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # then fill in the email section (see below)
pnpm dev                     # runs database migrations, then starts http://localhost:3000
pnpm mail:test you@example.com
```

Open http://localhost:3000, choose **Set up your shop**, and sign up. Data lives in
`./.data/pglite`; stop the server and delete that folder to start fresh.

## Email (sign-up codes, password resets, invitations)

Autobase sends real emails, so it needs an email account to send from. Two free options,
both explained step by step in `.env.example`:

- **Gmail**: turn on 2-Step Verification, create an App password, and use
  `smtp.gmail.com`, port 465. About 500 emails a day, sent from your Gmail address.
- **Brevo**: free plan, 300 emails a day, sent from any address you verify.
  Use `smtp-relay.brevo.com`, port 587.

When the server starts it prints whether email is set up and whether the SMTP login
works. `pnpm mail:test you@example.com` sends one test email and explains what to fix
if it fails. Without email settings, sign-up shows a clear "email isn't set up" error.

How it works:

- After sign-up, a 6-digit code is emailed. It lasts 10 minutes, allows 5 tries, and
  a new code cancels the old one. Entering it signs the person in.
- Forgot password works the same way, and signs out every other device.
- Team invitations email a link valid for 7 days. **Settings → Team → Resend** sends a
  fresh link if one gets lost.
- Codes are stored only as hashes, and email bodies are never saved.

Never commit `.env.local`.

## Made for shopkeepers

The screens are built for people who don't use business software every day:

- **Home** shows today's sales, who owes you money (with one-tap Call and a WhatsApp
  payment reminder), and what's running low, with big buttons for Sell, Take payment,
  Add expense and Add item.
- On phones, a bottom bar holds Home, Sell, Customers, Items and More.
- **Sell** uses large item cards on phones and a table on computers. The full bill
  amount is filled in automatically. Choose a customer and tap **All on udhaar**
  for credit, or enter the amount they pay now. Cash change uses only the cash
  part of a split payment. Help and language switching stay in the counter header.
- **Speak instead of typing**: the microphone on the question box and in search uses
  the browser's own speech recognition (Urdu or English, following the app language).
  It appears in supported browsers and needs an internet connection. Typing stays
  available, and a failed request keeps the question for retrying.
- **Ask a question** understands everyday Urdu and Roman Urdu: "aaj kitna paisa kamaya?",
  "kon kon udhaar de kar gaya hai?", "Ahmed ka kitna udhaar hai?",
  "konsa saman khatam hone wala hai?". Answers come only from the shop's own records.
- A **Help** button on every screen: WhatsApp and call (set `SUPPORT_WHATSAPP` and
  `SUPPORT_PHONE` in `.env.local`), Ask a question, and short how-to answers.
- Adding an item needs only a name and price; adding a customer only a name.
- **Manage shop** provides create, edit, archive/restore and lifecycle controls for
  shop records, parts, vehicle catalogs, stock, deliveries, payments and staff.
  Click a table row for details. Select several records to view them together,
  download them, edit a field or perform an available batch action. Posted stock
  and account history stays saved; corrections use reversals.

The authenticated REST API uses the same permissions and validation as these
screens. Routes, payloads, workflow actions and batch behavior are documented in
[docs/API.md](docs/API.md).

## Languages

Everyone can switch between English and اردو from the globe menu in every header.
The choice is saved on the device and on the account, so emails arrive in the same
language. Urdu screens are right-to-left. How translation works, and the Urdu word
list, are in [docs/I18N.md](docs/I18N.md).

## Checks

```bash
pnpm typecheck
pnpm lint
pnpm test           # unit + integration tests, including the translation check
pnpm build
pnpm test:e2e       # Chromium, with an isolated temporary sample-shop database
```

The browser checks cover phone navigation and focus, cash and udhaar sales, split
payments, failed saves, voice cleanup, Urdu layout and the desktop counter.
Screenshots and failure traces are written to `test-results/`.
Management checks also cover REST permissions and tenant boundaries, every resource
screen, stock receipt undo, full sale details, four-decimal costs and atomic batch
updates, archive/restore and CSV downloads.
