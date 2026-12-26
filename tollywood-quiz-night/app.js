'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE_POINTS = { easy: 10, medium: 20, hard: 30 };
const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

let decksMeta = [];
let deckCache = {};
let currentDeckMeta = null;
let selectedRounds = new Set();

const game = {
  questions: [], index: 0, teams: [], turn: 0, phase: 'question',
  timerOn: true, timerId: null, deadline: 0, roundScores: {}, history: [],
};

function show(view) {
  for (const v of ['home', 'setup', 'game', 'winner'])
    $('view-' + v).classList.toggle('hidden', v !== view);
  window.scrollTo(0, 0);
}

/* ---------- Home ---------- */
async function loadHome() {
  decksMeta = await (await fetch('data/decks.json')).json();
  const render = (el, group) => {
    el.innerHTML = decksMeta.filter(d => d.group === group).map(d => {
      const diffs = Object.keys(d.difficulty).map(k => DIFF_LABEL[k]).join(' · ');
      return `<button class="deck-card" data-slug="${d.slug}">
        <h3>${esc(d.name)}</h3>
        <p class="tagline">${esc(d.tagline)}</p>
        <div class="meta">
          <span class="chip">${d.count} questions</span>
          <span class="chip plain">${diffs}</span>
          <span class="chip plain">${d.rounds.length} rounds</span>
        </div>
      </button>`;
    }).join('');
  };
  render($('tollywoodGrid'), 'tollywood');
  render($('moreGrid'), 'more');
  document.querySelectorAll('.deck-card').forEach(c =>
    c.addEventListener('click', () => openSetup(c.dataset.slug)));
}

/* ---------- Setup ---------- */
function openSetup(slug) {
  currentDeckMeta = decksMeta.find(d => d.slug === slug);
  $('setupTitle').textContent = currentDeckMeta.name;
  $('setupTag').textContent = currentDeckMeta.tagline;
  selectedRounds = new Set(currentDeckMeta.rounds.map(r => r.key));
  $('roundToggles').innerHTML = currentDeckMeta.rounds.map(r =>
    `<button class="round-toggle on" data-round="${r.key}">${esc(r.name)} · ${r.count}</button>`).join('');
  document.querySelectorAll('.round-toggle').forEach(btn =>
    btn.addEventListener('click', () => {
      const r = btn.dataset.round;
      if (selectedRounds.has(r)) { selectedRounds.delete(r); btn.classList.remove('on'); }
      else { selectedRounds.add(r); btn.classList.add('on'); }
      updateSetupCount();
    }));
  updateSetupCount();
  show('setup');
}

function updateSetupCount() {
  const n = currentDeckMeta.rounds
    .filter(r => selectedRounds.has(r.key))
    .reduce((s, r) => s + r.count, 0);
  $('setupCount').textContent = n ? `${n} questions in this game` : 'Pick at least one round';
  $('startBtn').disabled = n === 0;
}

async function startGame() {
  const slug = currentDeckMeta.slug;
  if (!deckCache[slug])
    deckCache[slug] = await (await fetch(`data/${slug}.json`)).json();
  let qs = deckCache[slug].questions.filter(q => selectedRounds.has(q.round));
  if ($('shuffleToggle').checked) {
    qs = [...qs];
    for (let i = qs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [qs[i], qs[j]] = [qs[j], qs[i]];
    }
  }
  // Jackpots: 10% of the game, never in the first 3 questions.
  const jackpotCount = Math.round(qs.length * 0.10);
  const eligible = qs.map((_, i) => i).filter(i => i >= 3);
  const jackpots = new Set();
  while (jackpots.size < Math.min(jackpotCount, eligible.length))
    jackpots.add(eligible[Math.floor(Math.random() * eligible.length)]);
  game.questions = qs.map((q, i) => ({ ...q, jackpot: jackpots.has(i) }));
  game.index = 0;
  game.turn = 0;
  game.teams = [
    { name: $('team1Name').value.trim() || 'Team 1', score: 0 },
    { name: $('team2Name').value.trim() || 'Team 2', score: 0 },
  ];
  game.timerOn = $('timerToggle').checked;
  game.roundScores = {};
  game.history = [];
  $('deckName').textContent = currentDeckMeta.name;
  show('game');
  renderQuestion();
}

/* ---------- Game ---------- */
function q() { return game.questions[game.index]; }
function points(question) { return BASE_POINTS[question.difficulty] * (question.jackpot ? 2 : 1); }
function roundName(key) {
  const r = currentDeckMeta.rounds.find(r => r.key === key);
  return r ? r.name : key;
}

function snapshot() {
  game.history.push(JSON.stringify({
    index: game.index, turn: game.turn, phase: game.phase,
    scores: game.teams.map(t => t.score),
    roundScores: game.roundScores,
  }));
  if (game.history.length > 60) game.history.shift();
}

function addScore(teamIdx, delta) {
  game.teams[teamIdx].score += delta;
  const round = q().round;
  if (!game.roundScores[round]) game.roundScores[round] = [0, 0];
  game.roundScores[round][teamIdx] += delta;
}

function renderScoreboard() {
  for (const [i, el] of [[0, $('scoreA')], [1, $('scoreB')]]) {
    el.querySelector('.team-name').textContent = game.teams[i].name;
    el.querySelector('.team-points').textContent = game.teams[i].score;
    el.classList.toggle('turn', game.turn === i);
  }
  $('qProgress').textContent = `Question ${game.index + 1} of ${game.questions.length}`;
}

function setActions(buttons) {
  $('actions').innerHTML = buttons.map((b, i) =>
    `<button class="action-btn ${b.cls}" data-action="${i}">${b.label}</button>`).join('');
  $('actions').querySelectorAll('button').forEach(btn =>
    btn.addEventListener('click', () => buttons[+btn.dataset.action].fn()));
}

function renderQuestion() {
  const question = q();
  game.phase = 'question';
  renderScoreboard();
  $('qRound').textContent = roundName(question.round);
  $('qDiff').textContent = `${DIFF_LABEL[question.difficulty]} · ${points(question)} pts`;
  $('qJackpot').classList.toggle('hidden', !question.jackpot);
  $('turnLine').textContent = `${game.teams[game.turn].name}, your question`;
  const img = $('qImage');
  if (question.image) { img.src = question.image; img.classList.remove('hidden'); }
  else img.classList.add('hidden');
  $('qText').textContent = question.question;
  $('peekBox').classList.add('hidden');
  $('answerBox').classList.add('hidden');
  $('stealLine').classList.add('hidden');
  setActions([{ label: 'Reveal answer', cls: 'reveal', fn: reveal }]);
  startTimer();
}

function startTimer() {
  stopTimer();
  const wrap = $('timerWrap');
  if (!game.timerOn) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  game.deadline = Date.now() + 30000;
  const tick = () => {
    const left = Math.max(0, game.deadline - Date.now());
    $('timerText').textContent = Math.ceil(left / 1000);
    const bar = $('timerBar');
    bar.style.width = (left / 300) + '%';
    bar.classList.toggle('low', left <= 10000);
    if (left <= 0) { stopTimer(); onTimeout(); }
  };
  tick();
  game.timerId = setInterval(tick, 200);
}
function stopTimer() { if (game.timerId) clearInterval(game.timerId); game.timerId = null; }

function showAnswer() {
  const question = q();
  $('answerText').textContent = question.answer;
  const src = $('answerSource');
  if (question.source) { src.href = question.source; src.classList.remove('hidden'); }
  else src.classList.add('hidden');
  $('answerBox').classList.remove('hidden');
  $('peekBox').classList.add('hidden');
}

function reveal() {
  if (game.phase === 'question') {
    stopTimer();
    game.phase = 'revealed';
    showAnswer();
    setActions([
      { label: '✓ Correct', cls: 'correct', fn: () => markCorrect() },
      { label: '✗ Wrong', cls: 'wrong', fn: () => markWrong() },
    ]);
  } else if (game.phase === 'steal-blind') {
    game.phase = 'steal-blind-revealed';
    showAnswer();
    stealMarkActions();
  }
}

function markCorrect() {
  snapshot();
  addScore(game.turn, points(q()));
  renderScoreboard();
  nextActions();
}

function markWrong() {
  snapshot();
  addScore(game.turn, -points(q()) / 2);
  renderScoreboard();
  game.phase = 'steal-visible';
  const other = 1 - game.turn;
  $('stealLine').textContent = `Steal chance — did ${game.teams[other].name} have it? (+${points(q()) / 2} pts)`;
  $('stealLine').classList.remove('hidden');
  stealMarkActions();
}

function onTimeout() {
  if (game.phase !== 'question') return;
  snapshot();
  addScore(game.turn, -points(q()) / 2);
  renderScoreboard();
  game.phase = 'steal-blind';
  const other = 1 - game.turn;
  $('stealLine').textContent = `⏰ Time up! ${game.teams[other].name}, steal it for +${points(q()) / 2} pts — answer out loud, then host reveals.`;
  $('stealLine').classList.remove('hidden');
  setActions([{ label: 'Reveal answer', cls: 'reveal', fn: reveal }]);
}

function stealMarkActions() {
  const other = 1 - game.turn;
  setActions([
    { label: `✓ ${game.teams[other].name} had it`, cls: 'correct', fn: () => markSteal(true) },
    { label: '✗ No steal', cls: 'wrong', fn: () => markSteal(false) },
  ]);
}

function markSteal(gotIt) {
  snapshot();
  if (gotIt) addScore(1 - game.turn, points(q()) / 2);
  renderScoreboard();
  $('stealLine').classList.add('hidden');
  nextActions();
}

function nextActions() {
  game.phase = 'done';
  const last = game.index >= game.questions.length - 1;
  setActions([{ label: last ? 'See results 🏆' : 'Next question →', cls: 'next', fn: nextQuestion }]);
}

function nextQuestion() {
  if (game.index >= game.questions.length - 1) return showWinner();
  game.index++;
  game.turn = 1 - game.turn;
  renderQuestion();
}

/* ---------- Tools ---------- */
$('peekBtn').addEventListener('click', () => {
  const box = $('peekBox');
  if (box.classList.contains('hidden')) {
    box.textContent = '👁 ' + q().answer;
    box.classList.remove('hidden');
  } else box.classList.add('hidden');
});
$('switchBtn').addEventListener('click', () => {
  if (game.phase !== 'question') return;
  snapshot();
  game.turn = 1 - game.turn;
  renderScoreboard();
  $('turnLine').textContent = `${game.teams[game.turn].name}, your question`;
});
$('skipBtn').addEventListener('click', () => {
  stopTimer();
  snapshot();
  nextQuestion();
});
$('undoBtn').addEventListener('click', () => {
  const prev = game.history.pop();
  if (!prev) return;
  const s = JSON.parse(prev);
  game.index = s.index; game.turn = s.turn;
  game.teams[0].score = s.scores[0]; game.teams[1].score = s.scores[1];
  game.roundScores = s.roundScores;
  stopTimer();
  renderQuestion();
  // Undo always returns to a fresh question state for that index.
});
$('endBtn').addEventListener('click', () => { stopTimer(); showWinner(); });

document.addEventListener('keydown', e => {
  if ($('view-game').classList.contains('hidden')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'r') { e.preventDefault(); reveal(); }
  else if (k === 'c') {
    if (game.phase === 'revealed') markCorrect();
    else if (game.phase.startsWith('steal') && game.phase !== 'steal-blind') markSteal(true);
  } else if (k === 'w') {
    if (game.phase === 'revealed') markWrong();
    else if (game.phase.startsWith('steal') && game.phase !== 'steal-blind') markSteal(false);
  }
});

/* ---------- Winner ---------- */
function showWinner() {
  stopTimer();
  const [a, b] = game.teams;
  $('winnerTitle').textContent =
    a.score === b.score ? "It's a tie!" : `${a.score > b.score ? a.name : b.name} wins!`;
  $('winnerScore').textContent = `${a.name} ${a.score} — ${b.score} ${b.name}`;
  const rows = currentDeckMeta.rounds
    .filter(r => game.roundScores[r.key])
    .map(r => {
      const [sa, sb] = game.roundScores[r.key];
      return `<tr><td>${esc(r.name)}</td><td class="num">${sa}</td><td class="num">${sb}</td></tr>`;
    }).join('');
  $('roundBreakdown').innerHTML = rows
    ? `<table><tr><th>Round</th><th class="num">${esc(a.name)}</th><th class="num">${esc(b.name)}</th></tr>${rows}</table>`
    : '';
  show('winner');
  if (a.score !== b.score) confetti();
}

function confetti() {
  const canvas = $('confetti');
  const ctx = canvas.getContext('2d');
  canvas.width = innerWidth; canvas.height = innerHeight;
  const colors = ['#f5b921', '#ffd75e', '#2fbf71', '#4da3ff', '#e74c3c', '#f6f1e7'];
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * canvas.width, y: -20 - Math.random() * canvas.height * 0.5,
    w: 6 + Math.random() * 7, h: 8 + Math.random() * 8,
    vy: 2 + Math.random() * 3.5, vx: -1.5 + Math.random() * 3,
    rot: Math.random() * Math.PI, vr: -0.1 + Math.random() * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (now - start < 3500) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  })(start);
}

/* ---------- Nav ---------- */
$('brandBtn').addEventListener('click', () => { stopTimer(); show('home'); });
$('howBtn').addEventListener('click', () => {
  show('home');
  $('how').scrollIntoView({ behavior: 'smooth' });
});
document.querySelectorAll('[data-go="home"]').forEach(b =>
  b.addEventListener('click', () => { stopTimer(); show('home'); }));
$('startBtn').addEventListener('click', startGame);
$('rematchBtn').addEventListener('click', startGame);

loadHome();
