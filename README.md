# Not Another Planner (2027)

| Part | Tech |
|---|---|
| Front end | HTML, JavaScript, Tailwind CSS (`public/`, `src/styles.css`) |
| Back end | Node.js + Express (`server.js`, `src/app.js`) |
| Database | PostgreSQL (`src/schema.sql`) |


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
