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
```
