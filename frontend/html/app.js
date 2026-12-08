// ============================================================
//  GiggleCalc - Frontend logic
//  The browser NEVER talks to the database directly.
//  It calls /api/... on the same origin; Nginx forwards that to the backend.
// ============================================================

const SYMBOL = { '+': '+', '-': '−', '*': '×', '/': '÷', '%': '%', '^': '^' };
const FACES  = ['🤓', '😎', '🤖', '🧐', '😏', '🥸', '🤠'];
const TYPING_QUIPS = [
  "Ooh, a number! Keep going...",
  "I see where this is going. 👀",
  "Take your time. I'm a container, I have all day.",
  "Fancy finger work!",
];

const displayEl = document.getElementById('display');
const exprEl    = document.getElementById('expr');
const bubbleEl  = document.getElementById('bubble');
const faceEl    = document.getElementById('face');
const servedEl  = document.getElementById('served');
const listEl    = document.getElementById('history-list');

let current = '0';      // what's on the screen
let prev = null;        // first operand
let op = null;          // pending operator
let waiting = false;    // true => next digit starts a fresh number
let busy = false;

// ---------- helpers ----------
const fmt = (n) => (n === null || n === undefined) ? '∞?!' : String(Number(Number(n).toPrecision(12)));

function render() {
  displayEl.textContent = current;
  exprEl.innerHTML = (prev !== null && op) ? `${prev} ${SYMBOL[op]}` : '&nbsp;';
  document.querySelectorAll('[data-op]').forEach(b =>
    b.classList.toggle('active', waiting && b.dataset.op === op));
}

function say(text, mood) {
  bubbleEl.textContent = text;
  faceEl.textContent = mood || FACES[Math.floor(Math.random() * FACES.length)];
  faceEl.classList.remove('bounce');
  void faceEl.offsetWidth; // restart animation
  faceEl.classList.add('bounce');
}

function shake() {
  displayEl.classList.remove('shake');
  void displayEl.offsetWidth;
  displayEl.classList.add('shake');
}

// ---------- input handling ----------
function inputDigit(d) {
  if (waiting) { current = d === '.' ? '0.' : d; waiting = false; }
  else if (d === '.' && current.includes('.')) { shake(); return; }
  else if (current === '0' && d !== '.') current = d;
  else if (current.replace(/[-.]/g, '').length >= 12) { say("Whoa, 12 digits is my limit. I'm a calculator, not NASA. 🚀", '😵'); return; }
  else current += d;

  if (Math.random() < 0.08) say(TYPING_QUIPS[Math.floor(Math.random() * TYPING_QUIPS.length)]);
  render();
}

async function setOp(nextOp) {
  if (busy) return;
  if (op && !waiting) await calculate();   // chain: 2 + 3 + ... evaluates the first part
  prev = current;
  op = nextOp;
  waiting = true;
  render();
}

function clearAll() {
  current = '0'; prev = null; op = null; waiting = false;
  say("Fresh start! Like nothing ever happened. 🧽", '😇');
  render();
}

function toggleSign() {
  if (current === '0') return;
  current = current.startsWith('-') ? current.slice(1) : '-' + current;
  render();
}

// ---------- talk to the backend ----------
async function calculate() {
  if (op === null || prev === null || busy) return;
  busy = true;
  const a = parseFloat(prev), b = parseFloat(current);
  exprEl.textContent = `${prev} ${SYMBOL[op]} ${current} =`;
  say('Thinking really hard... 🤔', '🤔');

  try {
    const res = await fetch('/api/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a, op, b }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unknown error');

    current = fmt(data.result);
    if (data.result === null) shake();
    say(data.quip);
    servedEl.textContent = `Served by container: ${data.servedBy}`;
    loadHistory();
  } catch (err) {
    current = 'Error';
    shake();
    say(`My backend isn't answering. Is the container running? 😱 (${err.message})`, '😱');
  } finally {
    prev = null; op = null; waiting = true; busy = false;
    displayEl.textContent = current;
    document.querySelectorAll('[data-op]').forEach(b => b.classList.remove('active'));
  }
}

async function loadHistory() {
  try {
    const res = await fetch('/api/history');
    const rows = await res.json();
    if (!res.ok) throw new Error(rows.error);
    if (!rows.length) {
      listEl.innerHTML = '<li class="empty">Nothing here yet. Go do some math! 🧮</li>';
      return;
    }
    listEl.innerHTML = '';
    rows.forEach(r => {
      const li = document.createElement('li');
      const eqn = document.createElement('div');
      eqn.className = 'eqn';
      eqn.textContent = `${fmt(r.a)} ${SYMBOL[r.op] || r.op} ${fmt(r.b)} = ${fmt(r.result)}`;
      const q = document.createElement('div');
      q.className = 'q';
      q.textContent = r.quip;
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${new Date(r.createdAt).toLocaleTimeString()} · ${r.servedBy}`;
      li.append(eqn, q, meta);
      listEl.appendChild(li);
    });
  } catch (err) {
    listEl.innerHTML = '<li class="empty">Could not reach the database tier. 🔌</li>';
  }
}

async function wipeHistory() {
  const res = await fetch('/api/history', { method: 'DELETE' });
  const data = await res.json();
  say(data.message || data.error, '🧙');
  loadHistory();
}

// ---------- wiring ----------
document.querySelector('.keys').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.digit !== undefined) inputDigit(btn.dataset.digit);
  else if (btn.dataset.op) setOp(btn.dataset.op);
  else if (btn.dataset.action === 'equals') calculate();
  else if (btn.dataset.action === 'clear') clearAll();
  else if (btn.dataset.action === 'sign') toggleSign();
});

document.getElementById('clear-history').addEventListener('click', wipeHistory);

// Keyboard support
document.addEventListener('keydown', (e) => {
  if (/^[0-9.]$/.test(e.key)) inputDigit(e.key);
  else if (['+', '-', '*', '/', '%', '^'].includes(e.key)) setOp(e.key);
  else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); calculate(); }
  else if (e.key === 'Escape' || e.key.toLowerCase() === 'c') clearAll();
  else if (e.key === 'Backspace') {
    if (!waiting) { current = current.length > 1 ? current.slice(0, -1) : '0'; render(); }
  }
});

render();
loadHistory();
