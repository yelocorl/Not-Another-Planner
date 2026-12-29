# Not Another Planner (2027)

| Part | Tech |
|---|---|
| Front end | HTML, JavaScript, Tailwind CSS (`public/`, `src/styles.css`) |
| Back end | Node.js + Express (`server.js`, `src/app.js`) |
| Database | PostgreSQL (`src/schema.sql`) |

## Host it (free)
1. **Database:** create a project at https://neon.com and copy its connection string.
2. **Code:** make a GitHub repository and upload everything in this folder.
3. **App:** at https://render.com choose New → Blueprint, pick the repository, and paste the connection string as `DATABASE_URL`.
4. Open the URL Render gives you and create your account.

Tables are created automatically. The free Render service sleeps when idle, so the first visit is slow.
Do not use Render's free Postgres for real data: it expires after 30 days.

## Run on your computer
Needs Node 20.6+ and PostgreSQL (a Neon connection string works too).

    npm install
    npm run build
    cp .env.example .env      # then edit it
    node --env-file=.env server.js

Run `npm run build` again after changing class names or styles.

## Move your old data
In your old HTML file: Settings → Export JSON. In the new app: Settings → Import JSON.

## Not included yet
Password reset, email verification, offline use.
