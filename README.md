# LendLoop

**Borrow what you need. Lend what you don’t.**

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date range, and get notifications and overdue reminders from n8n.

![The public page: available tools hanging on a tool wall](docs/public.png)

Built with Next.js 16 (App Router), Clerk, Convex, n8n and TypeScript.

- [Run it locally](#run-it-locally)
- [Screens](#screens)
- [Try the main flows](#try-the-main-flows)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Access control](#access-control)
- [Security and data minimization](#security-and-data-minimization)
- [Running this in production](#running-this-in-production)

## Run it locally

You need Node 20.9 or later, Docker, and a free [Clerk](https://clerk.com) account. Convex runs on your machine and needs no account.

**1. Install**

```bash
npm install
cp .env.example .env.local
```

**2. Set up Clerk**

1. Create an application with email sign-in. Turn on first names if you want members shown by name.
2. Activate the **Convex** integration in the Clerk dashboard, and copy the Frontend API URL it shows (`https://….clerk.accounts.dev`).
3. Under **Sessions → Customize session token**, add these claims. Without them Convex can't see who to notify, and sign-in stops with an error.

   ```json
   {
     "email": "{{user.primary_email_address}}",
     "email_verified": "{{user.email_verified}}",
     "given_name": "{{user.first_name}}"
   }
   ```

4. Copy the publishable key and secret key into `.env.local`.

**3. Start Convex**

```bash
npx convex dev --once    # choose to run locally without an account
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://YOUR-APP.clerk.accounts.dev
npx convex dev           # leave this running
```

The first command stops with a message about the missing variable. That is expected, and the second command sets it.

**4. Start n8n** (in a second terminal)

```bash
./scripts/setup-automation.sh
```

This generates the secrets, starts n8n and the Mailpit test inbox with Docker Compose, installs the credentials and workflows, and gives Convex its side of the secrets. It is safe to run again.

**5. Start the app**

```bash
npx convex run demo:seed   # optional: sample tools and one overdue loan
npm run dev
```

| | |
|---|---|
| App | http://localhost:3000 |
| Email inbox (Mailpit) | http://localhost:8025 |
| n8n | http://localhost:5678 (asks you to create a local owner account on first visit) |

Checks: `npm test`, `npm run typecheck`, `npm run lint`.

<details>
<summary>Using Convex Cloud or n8n Cloud instead</summary>

Convex Cloud can't reach n8n on your laptop, so n8n needs a public URL, for example through a tunnel.

1. Run `N8N_WEBHOOK_URL=https://YOUR-N8N/webhook/lendloop-events ./scripts/setup-automation.sh`.
2. In the workflow **LendLoop: Signed Convex request**, set `convexSiteUrl` to `https://YOUR-DEPLOYMENT.convex.site`. No other node contains a URL.

For n8n Cloud, import the files in `n8n/workflows` by hand, create two **Crypto** credentials and one **SMTP** credential, and select them in the nodes that ask for one.
</details>

## Screens

An available tool hangs on the wall. A tool on loan leaves only its painted outline.

![Browse: solid drawings for available tools, dashed outlines for tools on loan](docs/browse.png)

| Pick dates around days already taken | See each loan's progress and its automated emails |
|---|---|
| ![Request form with a calendar](docs/request.png) | ![An overdue loan with the reminder under its due date](docs/progress.png) |

## Try the main flows

Sign in as two people by using two browsers. In a Clerk development app, any address like `ana+clerk_test@example.com` works with the code `424242`.

1. **Request and approve.** Ana lists a tool, Ben requests it, Ana approves. Each step sends an email to Mailpit and appears on the loan’s progress line, such as “Approval notice sent just now”.
2. **Overdue reminder.** The app refuses past dates, so move an approved loan back and run the workflow without waiting for 09:00 UTC:

   ```bash
   npx convex run demo:makeOverdue '{"toolName":"Circular saw"}'
   docker exec -e N8N_RUNNERS_BROKER_PORT=5690 lendloop-n8n-1 n8n execute --id=lendloopRemind01
   ```

   Run it twice. The second run sends nothing.
3. **Failure.** Run `docker stop lendloop-mailpit-1` and make a request. Start Mailpit again, and the email arrives on a retry. The failed run is listed on the admin page.
4. **Admin.** Sign in once, then run:

   ```bash
   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
   ```

## Environment variables

| Variable | Where it lives | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk, public |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk, secret |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` | Written by `npx convex dev` |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Whose sign-in tokens Convex accepts |
| `N8N_WEBHOOK_URL` | Convex | Where events are sent |
| `N8N_WEBHOOK_SECRET` | Convex, n8n credential | Signs Convex → n8n |
| `CONVEX_AUTOMATION_SECRET` | Convex, n8n credential | Signs n8n → Convex |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts credentials stored by n8n |

The setup script creates the last three in `n8n/.env`, which git ignores. The workflow JSON refers to credentials by name only.

## Architecture

```mermaid
flowchart LR
  Browser -->|sign in| Clerk
  Browser -->|queries and mutations<br/>with Clerk token| Convex
  Convex -->|signed webhook:<br/>event id only| N1[n8n: Request notification]
  N2[n8n: Overdue reminders<br/>daily] -->|signed GET: overdue loans| Convex
  N1 & N2 -->|signed: claim, then result| Convex
  N1 & N2 --> Email
  N1 & N2 -.->|on failure| N3[n8n: Error handler]
  N3 --> Email
  N3 -->|signed: failed run| Convex
```

| Path | Contents |
|---|---|
| `app/`, `components/` | Public page, signed-in views, admin page |
| `convex/tools.ts`, `loans.ts`, `admin.ts`, `users.ts` | App functions, each with its own access check |
| `convex/automationDispatch.ts` | Convex → n8n: signed webhook, retries, sweeper |
| `convex/automation.ts`, `http.ts` | n8n → Convex: signed endpoints, claims, results |
| `n8n/workflows/` | Two main workflows, a shared signed-request helper, an error handler |
| `tests/` | Access rules, loan rules, signatures, idempotency, retries |

### How a notification travels

1. The mutation that changes a loan also writes an `automationEvents` row and schedules its dispatch. All three commit together, so a status change can't lose its notification.
2. Convex posts `{eventId, type, timestamp}` to n8n with an HMAC signature.
3. n8n verifies the signature, answers 202, and **claims** the event from Convex. Only a granted claim returns the recipient and the message details.
4. n8n sends the email and reports `delivered` or `failed`. The loan's progress line updates live.

Reminders work the same way, except that a daily schedule starts them and the event is created by the claim.

### Why nothing is sent twice

- Each event has a unique key: loan and status change, or loan and **day** for reminders. Convex mutations are serializable, so two overlapping runs still create one row.
- A claim is a 10-minute lease held by one n8n execution. Other executions are told `already_handled`. The same execution may ask again, so an HTTP retry is harmless.
- `delivered` is final. Repeating a result changes nothing and still returns 200.

One gap remains: if n8n sends an email and then can't report it, even after retries, the claim expires and the email can go out again. I chose a rare repeat over a reminder that never arrives.

### When something fails

| Failure | What happens |
|---|---|
| n8n is down | Convex retries after 15 s, 1 min, 5 min and 10 min, then marks the event failed |
| Email server is down | n8n tries 3 times and reports the failure. Convex resends request events; the next run picks up reminders |
| n8n crashes mid-run | A Convex cron job finds events with no progress for 15 minutes and resends them |
| Convex is down | n8n tries 3 times, then the run fails |
| Any workflow run fails | The error workflow emails the operator **and** records the run on the admin page |
| One reminder in a batch fails | The others still go out, then the run is marked failed |

## Access control

Every public Convex function calls `requireUser` or `requireAdmin` first, then checks ownership of the specific record. The UI hides what you can't use, but nothing depends on that.

| Action | Signed out | User | Admin |
|---|---|---|---|
| See name and category of available tools | ✓ | ✓ | ✓ |
| Browse full listings, see which dates are taken, request a loan | | ✓ | ✓ |
| Create, edit, delete own listings | | ✓ | ✓ |
| Approve, decline, mark returned | | Own tools | Own tools |
| Cancel a pending request | | Own requests | Own requests |
| Remove any listing, view all loans, set Trusted Lender | | | ✓ |

- **Roles live in Convex** and are read on every call, so a demotion applies at once. No public function can change a role.
- **Admins get only the powers in the brief.** They can remove someone's listing but not edit it or decide on its requests.
- **Ids can't be probed.** Acting on someone else's loan gives the same answer as a loan that doesn't exist.

Loan rules I had to decide: approved dates for a tool can't overlap, an overdue tool counts as out until it is returned, only the lender can mark a return, and a tool with an approved loan can't be deleted by its owner.

## Security and data minimization

**Signatures**

- Each direction has its own HMAC-SHA256 secret, so a leak of one doesn't open the other.
- Convex signs the raw body. n8n signs the timestamp, method, path and body, so a signature can't be reused on another endpoint.
- Both sides reject timestamps more than 5 minutes off and compare signatures in constant time. A replay inside that window does nothing new, because claims and results are idempotent.

**Secrets**

- They exist only in Convex environment variables, n8n's encrypted credentials and the ignored `n8n/.env`.
- The HMAC secrets are not passed to the n8n container as variables, and nodes can't read its environment.

**Data**

- The public query returns a name and category, without even an id.
- The list of taken dates says nothing about who has the tool.
- Neighbors see each other's first name. Only admins see email addresses, because first names can't tell two members apart.
- The webhook and the overdue list carry ids, with no personal data. A successful claim returns the recipient's first name and email, the tool name and the dates. The other party is never included.
- Error reports contain the workflow, node and execution id. Error text is left out because it can quote an address.
- n8n deletes execution data after 72 hours. Emails are plain text, so a listing can't inject HTML.

## Running this in production

**Change first**

- **Hosting:** Convex Cloud, the app on a managed host, and n8n on HTTPS with Postgres. Expose only the webhook path and keep the editor behind SSO or a VPN.
- **Email:** a real provider with SPF, DKIM and DMARC, bounce handling and reminder opt-out.
- **Secrets:** a secret manager, and rotation without downtime by accepting the old and new secret for a short time.
- **Clerk:** a production instance, plus a Clerk webhook so deleting an account also removes the person's data from Convex. Today nothing does that.

**Then**

- **Abuse:** rate limits on listings and requests, and a Content Security Policy.
- **Monitoring:** alerts when failed events or the age of the oldest queued event rise, and an external check that the daily run happened. The error workflow can't report a schedule that never started.
- **Privacy:** turn off saving successful n8n executions, and set a retention period for old loans and events.
- **Audit:** a log of admin actions.
- **Scale:** lists of listings, requests and loans stop at the latest 100, so add paging. One reminder run handles 100 loans and reports a failure if more remain.
- **Delivery pipeline:** CI for tests, types and lint, a staging environment, and workflow changes deployed from this repository.
- **Time zones:** due dates and the 09:00 run use UTC. A real neighborhood should have its own time zone.
- **Contact:** neighbors currently have no way to arrange a handover in the app. I would add messages on a loan before sharing contact details.
