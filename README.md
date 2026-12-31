<div align="center">

# MindNook

A journaling web app that analyses each entry, compares it with the writer's own history, and offers a reflective AI companion with user-controlled privacy settings.

[Live demo](https://mindnook-hcj.vercel.app/) · [Screenshots](#screenshots) · [Source](https://github.com/yamini-nlp/MindNook-HCJ) · [Architecture](#architecture) · [Evaluation](#evaluation) · [Limitations](#limitations)

![JavaScript](https://img.shields.io/badge/frontend-HTML%20%2F%20JavaScript-informational?style=flat-square)
![Backend](https://img.shields.io/badge/backend-Supabase%20Edge%20Functions-informational?style=flat-square)
![Model](https://img.shields.io/badge/model-gpt--oss--120b%20via%20Groq-informational?style=flat-square)
![Tests](https://img.shields.io/badge/tests-100%20passing%2C%2031%20Dec%202026-success?style=flat-square)
![License](https://img.shields.io/badge/license-CC%20BY%204.0-lightgrey?style=flat-square)

</div>

---

<a id="screenshots"></a>

## 📸 Screenshots

All screenshots use made-up entries.

| Journal | Sentiment analysis |
|---|---|
| ![Journal editor with a sample entry](docs/screenshots/journal.png) | ![Mood result and tone breakdown for an entry](docs/screenshots/sentiment.png) |
| Writing an entry | Mood, word counts and a generated story |

| Insights | Nook AI |
|---|---|
| ![Mood timeline and growth metrics](docs/screenshots/insights.png) | ![Chat with the reflective companion](docs/screenshots/nook-ai.png) |
| Mood and writing trends | A reflective chat about recent entries |

| Vocabulary analysis | Privacy Center |
|---|---|
| ![Grammar and word-choice suggestions](docs/screenshots/vocabulary.png) | ![Consent switches and data controls](docs/screenshots/privacy.png) |
| Writing suggestions | Consent settings |

## 🌱 Motivation

A journal usually stores text and returns nothing. MindNook explores what a writing tool can reasonably say back: how an entry compares with the writer's usual mood, how that mood is moving, and when a companion should only listen rather than check in. The last question is treated as a decision with two kinds of error, an unneeded check-in and a missed one, whose relative cost the writer can set.

The design follows a five-layer framework described in a preprint by the author:

> Gabu Sai Yamini Devi. *A System-Level Framework for Sentiment-Aware Reflective Writing Systems: Modeling Temporal Emotional Patterns with Interpretability and Ethical Safety.* TechRxiv preprint, February 2026. [DOI](https://doi.org/10.36227/techrxiv.177274130.07417144/v1) · [PDF](sentiment_aware_framework.pdf)

This is a personal research prototype. It is not a clinical or diagnostic tool.

## ✨ Features

**Writing and reflection** (for the person journaling)
- A rich-text journal editor (Quill), with history, search, editing and deletion.
- Per-entry mood, word statistics and lexical diversity, plus a short story generated from the entry.
- A vocabulary page with grammar, word-choice and expression suggestions.
- Dashboard and Insights pages with mood and writing trends over time.

**Nook AI** (for talking entries over)
- A chat companion that can draw on recent entries, including date-based questions such as "last week".
- Expandable explanations of why a response style was chosen, with a way to disagree.

**Personalisation** (for deciding how the app behaves)
- Journaling goals, with inferred goals confirmed by the user before use.
- A check-in sensitivity setting, adjusted within fixed bounds by the user's feedback.
- Feature switches and optional email reminders with one-click unsubscribe.

**Safety and privacy** (for people writing about private things)
- Phrase-based risk screening in the browser and on the server, backed by a model classifier.
- Five separate consent settings for sentiment, writing purpose, trends, goals and history access.
- Data export (PDF or JSON), data deletion and account deletion.

<a id="architecture"></a>

## 🏛️ Architecture

The frontend is static HTML, CSS and JavaScript with no framework or bundler. Server logic runs in Supabase Edge Functions (Deno), and data is stored in Supabase PostgreSQL.

```mermaid
flowchart TD
    U[Journal entry] --> L[Browser: phrase screen and local analysis]
    U --> A[analyze-journal]
    A --> G[Groq API]
    A -->|model results| L
    L --> DB[(PostgreSQL with RLS)]
    DB --> P[pragmatic-analysis]
    P --> G
    P --> DB
    C[Nook AI chat] --> A
    A --> M[Moderation of the chat reply]
    M --> C
```

If entry analysis fails, the entry is still analysed locally and saved.

### The five layers

| Layer | Question it answers | Where it is computed |
|---|---|---|
| 1. Sentiment | What is the tone, on a 0–100 scale? | Model, with a local fallback |
| 2. Pragmatics | Is this a statement, question, expression or request for help? | Local rules, then model enrichment |
| 3. Temporal trend | Is mood stable, improving, declining, cyclical or stabilising? | Least-squares slopes in the browser |
| 4. Goal alignment | How does the entry relate to the user's goals? | Local scoring, then model enrichment |
| 5. Response choice | Affirm, encourage, reflect, support or intervene? | Utility scoring, in the browser and again on the server |

Layer 5 uses a threshold τ = C_fp / (C_fp + C_fn), where C_fp is the cost of an unneeded check-in and C_fn the cost of a missed one.

| Setting in the app | C_fp | C_fn | τ |
|---|---|---|---|
| Rarely | 0.60 | 0.40 | 0.60 |
| Sometimes (default) | 0.40 | 0.60 | 0.40 |
| Often | 0.25 | 0.75 | 0.25 |

## 🔧 Engineering notes

- **Personal baseline.** An entry's score is compared with the writer's own past mean and spread, not only a fixed cutoff.
- **Guards on intervention.** "Intervene" is downgraded when there are fewer than three earlier entries or the entry is not negative. A further guard looks for exaggerated phrasing.
- **Reply moderation.** Chat replies are checked by a second model call. An unsafe reply is regenerated once; if it still fails, or the check is unavailable, a fixed reply is shown.
- **One phrase list.** The server's risk phrases are the source; the build step generates the browser copy, and tests check the two agree.
- **Feedback adjustment.** After at least 10 feedback events, weights move in small bounded steps based on the last 20. This is a heuristic, not model training.
- **Access control.** Row-Level Security is enabled on the application's tables, functions check the user session or a secret or signed token, and model and data endpoints are rate-limited.
- **Model settings.** `openai/gpt-oss-120b` on Groq by default (`GROQ_MODEL` overrides it). Temperature is 0 for safety checks, 0.2–0.3 for analysis and 0.7 for generated prose.

<a id="evaluation"></a>

## 🧪 Evaluation

**What was measured:** software behaviour only. On 31 December 2026, with Vitest 5.1.2 on Node 22.24.0, all 100 tests in 15 files passed.

| Group | Files | Tests |
|---|---|---|
| Unit | 11 | 62 |
| Edge functions | 3 | 31 |
| Integration | 1 | 7 |

The tests use mocks and fixtures in place of a live database and model. They do not measure how accurate the model or the lexicons are.

**What was not measured:** sentiment accuracy, risk-detection precision or recall, latency, and effect on users. The preprint reports qualitative observations from limited pilot testing with an early prototype, and states that the framework has not had full empirical validation. The app's model has changed since the preprint was written (from Llama 3.3 70B to gpt-oss-120b in December 2026).

## 🧰 Tech stack

| Area | Used |
|---|---|
| Frontend | HTML, CSS, JavaScript, Quill 2, Chart.js 4, jsPDF |
| Backend | Supabase Edge Functions (Deno, TypeScript) |
| Data and sign-in | Supabase PostgreSQL and Auth (email or Google) |
| Model inference | Groq API |
| Email | Resend (optional reminders) |
| Testing | Vitest |

## 🗂️ Project structure

```text
MindNook-HCJ/
├── Frontend/
│   ├── *.html              # one file per page
│   ├── pages/              # page scripts
│   ├── *.js, *.css         # shared analysis, safety and UI modules
│   ├── tests/              # unit, edge and integration tests
│   └── vercel.json         # security headers
├── supabase/
│   ├── functions/          # 10 edge functions and shared code
│   ├── migrations/         # 27 SQL migrations
│   └── cron_send_reminders.sql
├── sentiment_aware_framework.pdf
└── LICENSE
```

## 🚀 Getting started

**Prerequisites:** a Supabase project, a Groq API key and Node.js. Running the tests needs Node 22.12 or later in the 22 line, 24, or 26 and above. Python 3 is used below only as a local file server.

```bash
git clone https://github.com/yamini-nlp/MindNook-HCJ.git
cd MindNook-HCJ

npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
npx supabase secrets set GROQ_API_KEY=YOUR_GROQ_KEY ALLOWED_ORIGINS=http://localhost:5500
npx supabase functions deploy
```

```bash
cd Frontend
SUPABASE_URL=YOUR_PROJECT_URL SUPABASE_ANON_KEY=YOUR_ANON_KEY npm run build
python3 -m http.server 5500
```

Open `http://localhost:5500`. Sign-in redirect URLs, and Google sign-in if wanted, are configured in the Supabase dashboard.

```bash
cd Frontend
npm install
npm test
```

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Frontend build | Written to `env.js` |
| `GROQ_API_KEY` | Function secret | Required for model calls |
| `ALLOWED_ORIGINS` | Function secret | Comma-separated origins allowed to call the functions |
| `GROQ_MODEL` | Function secret | Optional model override |
| `APP_URL` | Function secret | Base URL used in emails |
| `RESEND_API_KEY`, `REMINDER_FROM` | Function secret | Email reminders |
| `CRON_SECRET`, `UNSUBSCRIBE_SECRET` | Function secret | Protect the reminder job and unsubscribe links |

For reminders, also edit the placeholders in `supabase/cron_send_reminders.sql` and run it once in your project.

## 🔌 API overview

All functions are under `/functions/v1/`.

| Function | Purpose | Access |
|---|---|---|
| `analyze-journal` | Entry analysis, chat, story, writing help, insights (selected by `mode`) | User session |
| `pragmatic-analysis` | Layer 2 and 4 enrichment, goal confirmation | User session |
| `preference-learning` | Adjusts weights from feedback | User session |
| `user-history` | Returns the user's entries | User session |
| `privacy-export`, `privacy-delete`, `delete-account` | Data rights | User session; deletion needs a typed phrase |
| `research-metrics` | Feedback-based statistics (no page calls it at present) | User session |
| `send-reminders` | Scheduled email | Cron secret |
| `unsubscribe` | Turns reminders off | Signed token |

<a id="limitations"></a>

## ⚠️ Limitations

- **No accuracy evaluation.** Model outputs, lexicons and thresholds have not been validated against labelled data.
- **Risk detection can miss or over-flag.** Neither the phrase lists nor the model classifier is a substitute for a person or a crisis service.
- **Entries leave the device.** Text is stored in Supabase and sent to Groq for processing. It is not end-to-end encrypted.
- **Moderation covers chat replies only.** Generated stories, writing suggestions and insights are not passed through it.
- **Long entries are cut for analysis.** Entry analysis reads the first 2,000 characters and enrichment the first 1,000.
- **Mostly English.** The local word lists are written for English.
- **Lexical diversity depends on length.** The type-token ratio tends to fall as entries get longer.
- **Some tests attempt a network call.** A few edge-function tests try to reach the Groq API instead of a mock, though they pass without a connection.
- **Accessibility is partial** and has not been audited.

---

<div align="center">
 
Built by [Yamini G](https://github.com/yamini-nlp)
 
</div>
