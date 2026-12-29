import { createApp } from './src/app.js';
import { createDb } from './src/db.js';

const { DATABASE_URL, JWT_SECRET, PORT = 3000, NODE_ENV } = process.env;
if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('\x1b[31m✖ Set DATABASE_URL and a JWT_SECRET of 32+ characters (see .env.example).\x1b[0m');
  process.exit(1);
}
const db = await createDb(DATABASE_URL);
createApp({ db, secret: JWT_SECRET, production: NODE_ENV === 'production' })
  .listen(PORT, () => console.log(`\x1b[35m✦ Not Another Planner\x1b[0m → \x1b[36mhttp://localhost:${PORT}\x1b[0m`));
