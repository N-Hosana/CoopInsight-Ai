# CoopInsight AI

A web platform for running cooperatives and supervising them, built for Gasabo
District, Rwanda.

- **Cooperatives** keep their member register, books, activities and documents
  in one place.
- **Members** see their own savings, contributions, loans and dividends, and can
  file requests.
- **Officers** of the Rwanda Cooperative Agency (RCA) supervise every
  cooperative through a **sector → district → RCA** chain. The system tells them
  which cooperatives need attention.

The seven cooperatives in the seed data are real (from the Gasabo RCA register).
Their 18 months of transactions and activities are generated for the demo.

---

## How it fits together

```
React UI  (:5173)  ──►  Node / Express API  (:5000)  ──►  PostgreSQL
                                 │                            ▲
                                 ▼                            │ read-only
                         Python AI service  (:8000)  ─────────┘
```

| Part | Folder | Built with |
|---|---|---|
| Web app | `CoopInsightAI UI/` | React 18, TypeScript, Vite, Tailwind CSS |
| API | `CoopInsightAI Backend/` | Node.js, Express, TypeScript, PostgreSQL (`pg`), pdfkit |
| AI service | `CoopInsightAI AI/` | Python, FastAPI, NumPy, scikit-learn |

- The web app only talks to the API. The API handles login, permissions and
  all saving.
- The AI service only **reads** the database. If it is not running, the rest of
  the app still works and the AI panels show as unavailable.

---

## Running it locally

You need **Node 18+**, **pnpm**, **Python 3.11+** and **PostgreSQL 14+**.

### 1. Database

```bash
createdb coopinsight_ai
```

### 2. API — http://localhost:5000

```bash
cd "CoopInsightAI Backend"
pnpm install
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET
psql -d coopinsight_ai -f src/db/schema.sql
pnpm migrate                # apply later database changes (safe to re-run)
pnpm seed                   # load the demo data — wipes existing data
pnpm dev
```

Run `pnpm migrate` again whenever you pull changes to the database code. It does
not run on start-up.

### 3. AI service — http://localhost:8000

```bash
cd "CoopInsightAI AI"
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt    # Windows
# source .venv/bin/activate && pip install -r requirements-dev.txt  # macOS / Linux
cp .env.example .env        # DATABASE_URL must be the same database as the API
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Then fit the models once against the seeded data:

```bash
curl -X POST http://localhost:8000/retrain -H "Content-Type: application/json" -d "{}"
```

### 4. Web app — http://localhost:5173

```bash
cd "CoopInsightAI UI"
pnpm install
pnpm dev
```

`.env.local` already points the app at `http://localhost:5000/api`.

### Settings

| Variable | Used by | Required | What it is for |
|---|---|---|---|
| `DATABASE_URL` | API, AI | yes | The PostgreSQL database (the same one for both) |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | API | yes | Signing login tokens |
| `AI_SERVICE_URL` | API | no | Where the AI service runs (default `http://localhost:8000`) |
| `CLIENT_URL` | API | no | The web app's address, for CORS and links in documents |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | API | no | Sending login codes by email |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | API | no | Alternative way to email login codes |
| `VITE_API_URL` | Web app | no | The API's address, ending in `/api` |

With no email settings, login codes are printed in the API console.

---

## Signing in

Login takes two steps: password, then a 6-digit code. **Outside production the
code is shown on the login screen**, so you do not need email set up.

| Role | Email | Password |
|---|---|---|
| Member | `member@coopinsight.rw` | `Member@1234` |
| Cooperative manager (TMC) | `manager@coopinsight.rw` | `Manager@1234` |
| Sector officer (Remera) | `remera.officer@coopinsight.rw` | `Officer@1234` |
| District officer (Gasabo) | `district.officer@coopinsight.rw` | `Officer@1234` |
| RCA officer | `gov@coopinsight.rw` | `Gov@1234!` |
| Administrator | `admin@coopinsight.rw` | `Admin@1234` |

The member and the manager both belong to TMC, a cooperative in Remera sector,
so their requests go to the Remera officer first, then the district officer,
then the RCA officer. The other sector officers are `gisozi.officer@`,
`kimihurura.officer@`, `kinyinya.officer@` and `nduba.officer@`, all with
`Officer@1234`.

---

## What each role can do

**Member**
- See their own record: savings, contributions, loans, dividends, attendance.
- Download a personal statement.
- Work out what they would be paid if they left, and ask to leave.
- Report a problem in their cooperative to the officers above it.
- Apply to form a new cooperative.

**Cooperative manager**
- Keep the member register.
- Record income, expenses, contributions and balance sheets.
- Plan activities and take attendance; call general assemblies.
- Upload documents and track the operating permit.
- Apply for outside funding, request RCA services and audits.
- Produce reports and read the AI audit of their cooperative.

**Sector, district and RCA officers**
- Browse the cooperative register for their area.
- Approve, return or reject requests in the chain.
- Run audits, read the AI audit and the district league table, and message the
  cooperatives they cover.

**Administrator / general manager**
- See everything and keep records for any cooperative.
- Manage integrations; open **Security & audit** (login history and the audit
  log).

Permissions are checked by the API, not only by hiding menu items.

---

## Main features

- **Cooperative register.** Every cooperative, filtered by active, not active,
  at risk, applications and dissolved. Each shows its permit, open requests and
  latest audit result.
- **Members and finances.** A member register with a full history per member;
  income and expenses with approval; savings, loans and dividends; budgets. A
  member's contributions and the cooperative's cash book are always kept in
  step.
- **Activities.** Meetings, trainings and events, with attendance, budget
  against actual spending, and calendar (`.ics`) export.
- **Requests to the RCA.** Formation, dissolution, certificate changes and
  members' problem reports all go up the same sector → district → RCA chain.
  They are all on one page, **Services & requests**, and each level approves,
  returns or rejects.
- **Leaving a cooperative.** A member's request to leave is decided by a general
  assembly. The system checks quorum and votes, calculates the payout, and
  issues a certificate of past membership.
- **Operating permits.** A new cooperative gets a one-year temporary permit. A
  maturity check then turns it into a permanent permit, extends it, or revokes
  it.
- **RCA audits.** General and financial audits, either requested up the chain
  or announced by the RCA, plus the routine sector and district visit
  programme.
- **External support.** A list of funders, ranked by how well each fits a
  cooperative, with applications and payments recorded in the books.
- **Reports.** Financial summary, savings, loans, membership, activities,
  compliance, audit, budget against actual, annual, and the requests register.
  They are produced as PDFs for the cooperatives the user is allowed to see.
- **Document checking.** Certificates and reports are recorded with a code.
  Anyone can check a document is genuine at `/verify`, without logging in.
- **Messages and notifications.** Direct messages, announcements to a
  cooperative, and broadcasts to a sector or the district. Each send says how
  many people it actually reached.

The legal rules for assemblies (notice periods, quorum, majorities) are kept in
one file, `CoopInsightAI Backend/src/services/governance.ts`, with each rule
citing its source in RCA guidance and Law No. 057/2024.

---

## The AI service

The AI service uses simple, explainable statistics rather than trained models.
There are only 7 cooperatives and no labelled examples of "a failing
cooperative" to learn from.

| What it does | How |
|---|---|
| Unusual transactions | Compares each amount with typical amounts across the district |
| Forecasts | Projects income, expenses and savings a few months ahead |
| Member engagement | Scores each member on contributions and attendance |
| Peer comparison | Places a cooperative against similar ones, as a percentile |
| District league table | Ranks cooperatives monthly on finances, engagement and activities |
| Functionality check | Spots cooperatives that have gone quiet (no trading, meetings or filings) |

These are combined into the **AI audit**, under **AI insights**. Choose a
cooperative and a month to get a score out of 100. Each finding says which
check produced it and what to do about it. Members see their own progress
instead.

Method details are in [`CoopInsightAI AI/README.md`](CoopInsightAI%20AI/README.md).
Live API docs are at http://localhost:8000/docs.

---

## Known limitations

- **SMS is not sent.** SMS messages are saved as queued, but no SMS provider is
  connected yet.
- **Email after registration is not sent.** The verification link is printed in
  the API console.
- **Few members have logins.** Most members are on the register without an
  account, so in-app messages reach few people.
- **Some sample data remains.** The funder and auditor lists are illustrative.
  The *Agent activity* and *Scheduled reports* tabs of District monitoring show
  fixed sample figures.
- **Documents are checked for presence, not content.** The system checks that a
  file was uploaded, not what it says.
- **Uploads are stored on local disk** (`CoopInsightAI Backend/uploads/`).
- **No connection to RCA systems.** CMIS references are recorded but the app does
  not connect to the RCA's portal.

---

## Testing

A step-by-step manual test guide is in [`docs/TESTING.md`](docs/TESTING.md) (also
as a Word file in `docs/`).

```bash
# AI service unit tests (no database needed)
cd "CoopInsightAI AI"
.venv\Scripts\python.exe -m pytest tests/ -q

# Type checks
cd "CoopInsightAI Backend" && npx tsc --noEmit
cd "CoopInsightAI UI" && npx tsc --noEmit

# End-to-end checks — run with the API up and the demo data loaded
cd "CoopInsightAI Backend"
pnpm verify:exit            # a member leaving, through to the certificate
pnpm verify:audits          # the RCA audit chain
pnpm verify:session         # expired-login handling
pnpm verify:dissolution     # WARNING: dissolves a cooperative; run pnpm seed afterwards
```

---

## Project layout

```
CoopInsight AI/
├── CoopInsightAI Backend/
│   ├── scripts/            End-to-end checks
│   └── src/
│       ├── index.ts        Starts the API
│       ├── db/             schema.sql, migrations (ddl.ts, migrate.ts), seed.ts
│       ├── middleware/     Login checks, file uploads, audit log
│       ├── routes/         API endpoints, one file per area
│       └── services/       Business rules, reports, PDFs, AI audit
├── CoopInsightAI UI/
│   └── src/app/
│       ├── App.tsx         Pages, menu and who can open what
│       ├── pages/          One file per screen
│       ├── components/     Shared pieces
│       └── services/       API client
├── CoopInsightAI AI/
│   ├── app/                FastAPI app; methods in analytics/
│   └── tests/
└── docs/                   Testing guide
```

---

**Author:** N-Hosana. Final Year Project, 2026.
