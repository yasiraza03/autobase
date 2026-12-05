# Autobase

Business software for car and bike spare-parts shops in Pakistan. It covers parts
that fit (Civic, City, CG125 and more), a counter that works offline, stock across
branches, buying, udhaar and reports. Everything runs in **English and Urdu**.

Stack: Next.js 16, React 19, Tailwind CSS 4, Drizzle ORM, and an embedded Postgres
(PGlite) for local work. No Docker, no external database needed.

## Run it locally

```bash
pnpm install
pnpm dev            # runs database migrations, then starts http://localhost:3000
```

Open http://localhost:3000, choose **Set up your shop**, and sign up.

- Data lives in `./.data/pglite`. `pnpm db:reset` wipes it.
- `pnpm db:seed` adds a labelled demo business with sample data.

## Email codes (sign-up and password reset)

After sign-up, Autobase emails a 6-digit code. Forgotten passwords work the same
way. Codes expire after 10 minutes, allow 5 tries, and a new code cancels the old one.

By default nothing is sent: every email appears at
http://localhost:3000/dev/mailbox, so you can test without an email account.

To send real email, copy `.env.example` to `.env.local` and set `MAIL_TRANSPORT=smtp`
with one of the free options described there:

- **Gmail**: turn on 2-Step Verification, create an App password, and use
  `smtp.gmail.com`, port 465. About 500 emails a day.
- **Brevo**: free plan, 300 emails a day. Use `smtp-relay.brevo.com`, port 587.

Restart `pnpm dev` after changing `.env.local`. Never commit `.env.local`.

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
