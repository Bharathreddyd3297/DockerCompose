// ============================================================
//  GiggleCalc - Backend tier (API)
//  - Does the math
//  - Picks a sarcastic comment
//  - Saves everything in PostgreSQL
// ============================================================
const express = require('express');
const os = require('os');
const { Pool } = require('pg');

const PORT = process.env.PORT || 5000;
const HOSTNAME = os.hostname(); // container ID - handy for showing scaling

// Connection details come from environment variables set in docker-compose.yml.
// Note DB_HOST is "database" = the SERVICE NAME in compose (Docker DNS resolves it).
const pool = new Pool({
  host: process.env.DB_HOST || 'database',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || 'calcuser',
  password: process.env.DB_PASSWORD || 'changeme',
  database: process.env.DB_NAME || 'calcdb',
});

const app = express();
app.use(express.json());

// ---------- The "personality" ----------
const RANDOM_QUIPS = [
  "Done. I didn't even need my fingers. 🖐️",
  "Math: still undefeated. 💪",
  "My CPU is sweating, but here you go. 😅",
  "I'd show my working, but it's classified. 🕵️",
  "Calculated with 100% organic electrons. 🌱",
  "That one tickled my transistors. 🤭",
  "Even my container is impressed. 📦✨",
  "Delivered fresh from a Docker container near you. 🐳",
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function quipFor(a, op, b, result) {
  if (result === null) return "Divide by zero? Nice try. I'm not breaking the universe today. 🚫♾️";
  if (result === 42) return "The answer to life, the universe and everything. You're welcome. 🌌";
  if (op === '+' && a === 1 && b === 1) return "You needed a computer for that? Seriously? 🙄";
  if (op === '+' && a === 2 && b === 2) return "It's 4. Not 5. Sorry, Orwell. 📚";
  if (result === 0) return "Zero. Like my motivation on a Monday morning. 😴";
  if (result < 0) return "Negative?! Cheer up, buddy. Things will add up. 🌧️➡️🌈";
  if (Math.abs(result) >= 1e6) return "Whoa! That's bigger than my salary. 🤑";
  if (!Number.isInteger(result)) return "Decimals... the glitter of mathematics. Gets everywhere. ✨";
  return pick(RANDOM_QUIPS);
}

function compute(a, op, b) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? null : a / b;
    case '%': return b === 0 ? null : a % b;
    case '^': return Math.pow(a, b);
    default: throw new Error(`Unknown operator "${op}"`);
  }
}

// ---------- Routes ----------

// Health check - used by docker compose (healthcheck) and load balancers
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', servedBy: HOSTNAME });
  } catch (err) {
    res.status(503).json({ status: 'degraded', db: err.message, servedBy: HOSTNAME });
  }
});

app.post('/api/calculate', async (req, res) => {
  const a = Number(req.body.a);
  const b = Number(req.body.b);
  const { op } = req.body;

  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return res.status(400).json({ error: "Those aren't numbers. I'm a calculator, not a poet. 📝" });
  }

  let result;
  try {
    result = compute(a, op, b);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (result !== null && !Number.isFinite(result)) result = null; // overflow guard

  const quip = quipFor(a, op, b, result);

  try {
    await pool.query(
      'INSERT INTO calculations (a, op, b, result, quip, served_by) VALUES ($1,$2,$3,$4,$5,$6)',
      [a, op, b, result, quip, HOSTNAME]
    );
  } catch (err) {
    console.error('Could not save to DB:', err.message);
  }

  res.json({ a, op, b, result, quip, servedBy: HOSTNAME });
});

app.get('/api/history', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT a, op, b, result, quip, served_by AS "servedBy", created_at AS "createdAt" FROM calculations ORDER BY id DESC LIMIT 10'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/history', async (_req, res) => {
  try {
    await pool.query('TRUNCATE calculations');
    res.json({ message: 'History wiped. I have no memory of this place. 🧙' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`GiggleCalc API listening on port ${PORT} (container ${HOSTNAME})`);
});

// Shut down cleanly when "docker compose stop/down" sends SIGTERM
process.on('SIGTERM', async () => {
  console.log('SIGTERM received - closing DB pool');
  await pool.end();
  process.exit(0);
});
