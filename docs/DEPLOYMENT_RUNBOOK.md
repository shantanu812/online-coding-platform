# Deployment Runbook: Supabase + Render + Vercel

This runbook walks through deploying the **Online Coding Platform** end-to-end:
1. **Supabase** — Managed PostgreSQL database
2. **Render** — Dockerized FastAPI backend & multi-language judge (`python3`, `g++`, `java`)
3. **Vercel** — Static frontend (`frontend/`) with `/api/v1/*` proxy rewrites

---

## Prerequisites
- A GitHub repository containing the latest `frontend/`, `backend/` (including `backend/Dockerfile` and `backend/.dockerignore`), and root `vercel.json`.
- Accounts on [Supabase](https://supabase.com/), [Render](https://render.com/), and [Vercel](https://vercel.com/).

---

## Step 1: Set Up PostgreSQL on Supabase

1. **Create a New Project**
   - Sign in to Supabase and click **New Project**.
   - Choose your organization, give the project a name (e.g., `online-coding-platform`), set a strong **Database Password** (save it somewhere safe), and select a region close to your users/Render region.
   - Wait 1–2 minutes for the database to provision.

2. **Copy the Session Pooler Connection String**
   - Open your project dashboard and click **Connect** in the top bar (or go to **Project Settings → Database**).
   - Under **Connection string**, select **URI** and switch the mode to **Session pooler** (port `5432`, host like `aws-0-<region>.pooler.supabase.com`).
   > **Why Session Pooler?** Supabase's direct `db.<ref>.supabase.co` host is IPv6-only on free plans, which can fail from IPv4-only container hosts like Render. The Session Pooler supports IPv4 and works cleanly with SQLAlchemy and Alembic.

3. **Format the `DATABASE_URL` for SQLAlchemy**
   - Replace the `postgresql://` prefix with `postgresql+psycopg2://` and append `?sslmode=require`:
     ```text
     postgresql+psycopg2://postgres.<project-ref>:<YOUR_DB_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
     ```
   - **Important:** If your database password contains special characters (`@`, `#`, `%`, `$`, `/`, `:`), URL-encode them first (e.g., `@` → `%40`).

---

## Step 2: Deploy the Backend & Judge on Render

1. **Push Your Code to GitHub**
   - Make sure `backend/Dockerfile`, `backend/.dockerignore`, `backend/`, `frontend/`, and `vercel.json` are committed and pushed to your GitHub repository.

2. **Create a Web Service**
   - In the Render Dashboard, click **New + → Web Service**.
   - Connect your GitHub repository.
   - Configure the service settings:
     - **Name**: `ocp-backend` (or any name you prefer)
     - **Region**: Same region (or nearest) to your Supabase project
     - **Branch**: `main`
     - **Root Directory**: `backend`
     - **Language / Runtime**: `Docker` (Render will automatically use `backend/Dockerfile`)
     - **Instance Type**: `Free` (for testing; note free tier spins down after 15m inactivity) or `Starter`

3. **Configure Environment Variables**
   - Scroll to **Environment Variables** and add every variable required by `backend/app/config/settings.py`:

   | Key | Value |
   | --- | --- |
   | `APP_NAME` | `CodeForge Online Coding Platform` |
   | `APP_VERSION` | `1.0.0` |
   | `APP_DESCRIPTION` | `Online Coding Platform API` |
   | `API_V1_PREFIX` | `/api/v1` |
   | `ENVIRONMENT` | `production` |
   | `DEBUG` | `false` |
   | `SECRET_KEY` | A strong 64-char random hex string (generate locally with `python -c "import secrets; print(secrets.token_hex(32))"`) |
   | `ALGORITHM` | `HS256` |
   | `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` |
   | `DATABASE_URL` | Your `postgresql+psycopg2://...` Session Pooler string from Step 1 |

4. **Set the Health Check Path & Deploy**
   - Under **Advanced → Health Check Path**, set: `/api/v1/health`
   - Click **Create Web Service**.
   - Watch the **Logs** tab:
     1. Docker installs `g++`, `default-jdk-headless`, and Python dependencies from `requirements.txt`.
     2. Container startup runs `alembic upgrade head` against Supabase, creating all tables (`users`, `problems`, `test_cases`, `submissions`, `contests`, etc.).
     3. Uvicorn starts on `$PORT`.

5. **Verify the Backend**
   - Copy your Render service URL (e.g., `https://ocp-backend.onrender.com`).
   - Open `https://ocp-backend.onrender.com/api/v1/health` in your browser. You should see:
     ```json
     {"status":"healthy"}
     ```

---

## Step 3: Deploy the Frontend on Vercel

1. **Point `vercel.json` to Your Render Domain**
   - Open `vercel.json` at the root of your repository and replace `<YOUR_BACKEND_DOMAIN>` with your Render hostname (without `https://`):
     ```json
     {
       "$schema": "https://openapi.vercel.sh/vercel.json",
       "version": 2,
       "outputDirectory": "frontend",
       "rewrites": [
         {
           "source": "/api/v1/:path*",
           "destination": "https://ocp-backend.onrender.com/api/v1/:path*"
         }
       ]
     }
     ```
   - Commit and push this change to GitHub.

2. **Import the Project in Vercel**
   - Sign in to Vercel and click **Add New… → Project**.
   - Import your GitHub repository.
   - Configure the build settings:
     - **Framework Preset**: `Other`
     - **Root Directory**: `./` (leave as repository root so `vercel.json` is used)
     - **Build Command**: *(leave empty / disabled)*
     - **Output Directory**: `frontend` (automatically picked up from `vercel.json`)
     - **Environment Variables**: None needed in Vercel (all API calls go through `/api/v1/*` rewrite).

3. **Deploy**
   - Click **Deploy**.
   - Once complete, open your Vercel URL (e.g., `https://online-coding-platform.vercel.app/`).

---

## Step 4: Post-Deployment Verification & Initial Data

1. **Check Frontend + API Proxy**
   - Visit `https://<your-app>.vercel.app/`.
   - Confirm the top-right status pill turns green and reads **API Online** (this verifies `GET /api/v1/health` succeeded through the Vercel rewrite).

2. **Create Your First User & Admin Account**
   - Register a user through the Vercel UI (`#/register`).
   - To create problems, hidden test cases, and contests, promote that user to admin in **Supabase → SQL Editor**:
     ```sql
     UPDATE users SET is_admin = true WHERE email = 'you@example.com';
     ```
   - Log in via Render's Swagger UI (`https://ocp-backend.onrender.com/docs`) to seed at least one **Problem** and at least one **Hidden Test Case** (`is_hidden: true, is_sample: false`).

3. **Test Multi-Language Judging**
   - Return to your Vercel app, open the problem workspace, and submit solutions in **Python 3**, **C++ (g++)**, and **Java (Main)**.
   - Confirm the verdict transitions from `Pending` / `Judging` to `Accepted` (or `Wrong Answer` / `Compilation Error`).

---

## Troubleshooting

- **Render Free Tier Cold Starts**: On Render's free plan, the backend sleeps after 15 minutes of no traffic. The first request after sleep can take 30–50 seconds to wake up, which may momentarily show `API Offline` in the navbar until the container responds.
- **Database Connection Timeout on Render**: Double-check that you used the **Supabase Session Pooler** host (`*.pooler.supabase.com:5432`) and not the IPv6-only `db.*.supabase.co` host.
- **`No hidden test cases found for this problem.`**: Every problem must have at least one test case with `is_hidden = true` for `JudgeService` to evaluate submissions.
- **502 Bad Gateway on `/api/v1/*` in Vercel**: Verify `vercel.json` has the exact Render domain without a trailing slash or `http://`.
