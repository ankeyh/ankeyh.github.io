'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE_POINTS = { easy: 10, medium: 20, hard: 30 };
const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const CATEGORIES = {
  tollywood: { name: '🎥 Tollywood', rounds: ['cast', 'unscramble', 'song-dialogue', 'dialogue', 'plot', 'trivia'] },
  gk: { name: '🌍 General Knowledge', rounds: ['maths', 'science', 'science-nature', 'history-geography', 'sports-movies-music', 'india-everyday'] },
  hollywood: { name: '🍿 Hollywood', rounds: ['movies-directors', 'actors-characters', 'quotes-scenes', 'franchises-sequels', 'music-awards-boxoffice'] },
};
const ROUND_NAMES = {
  'cast': 'Cast', 'unscramble': 'Unscramble', 'song-dialogue': 'Song & Dialogue',
  'dialogue': 'Famous Dialogues',
  'plot': 'Plot', 'trivia': 'Trivia', 'maths': 'Maths', 'science': 'Science',
  'science-nature': 'Science & Nature', 'history-geography': 'History & Geography',
  'sports-movies-music': 'Sports, Movies & Music', 'india-everyday': 'India & Everyday World',
  'movies-directors': 'Movies & Directors', 'actors-characters': 'Actors & Characters',
  'quotes-scenes': 'Quotes & Scenes', 'franchises-sequels': 'Franchises & Sequels',
  'music-awards-boxoffice': 'Music, Awards & Box Office',
};

let decksMeta = [];
let pool = null;

const setup = {
  mode: 'custom', preset: null,
  categories: new Set(['tollywood', 'gk', 'hollywood']),
  rounds: new Set(Object.values(CATEGORIES).flatMap(c => c.rounds)),
  difficulties: new Set(['easy', 'medium', 'hard']),
  count: 30, teamCount: 2, timerSec: 30, jackpots: true,
};

const game = {
  questions: [], index: 0, teams: [], turn: 0, phase: 'question',
  timerSec: 30, timerId: null, deadline: 0, roundScores: {}, history: [], label: '',
};

function show(view) {
  for (const v of ['home', 'setup', 'game', 'winner'])
    $('view-' + v).classList.toggle('hidden', v !== view);
  window.scrollTo(0, 0);
}

async function loadPool() {
  if (!pool) pool = await (await fetch('data/pool.json')).json();
  return pool;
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
          <span class="chip plain">${diffs}</span>
          <span class="chip plain">${d.rounds.length} rounds</span>
        </div>
      </button>`;
    }).join('');
  };
  render($('tollywoodGrid'), 'tollywood');
  render($('moreGrid'), 'more');
  document.querySelectorAll('.deck-card').forEach(c =>
    c.addEventListener('click', () => openPreset(c.dataset.slug)));
}

/* ---------- Setup ---------- */
function chipRow(id, options, selected, multi) {
  return `<div class="chip-row" id="${id}">` + options.map(o =>
    `<button class="round-toggle ${selected.has(o.value) ? 'on' : ''}" data-value="${o.value}">${esc(o.label)}</button>`
  ).join('') + '</div>';
}

function bindChips(id, set, multi, onChange) {
  $(id).querySelectorAll('button').forEach(btn =>
    btn.addEventListener('click', () => {
      const v = btn.dataset.value;
      if (multi) {
        if (set.has(v)) set.delete(v); else set.add(v);
        btn.classList.toggle('on', set.has(v));
      } else {
        set.clear(); set.add(v);
        $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
      }
      onChange && onChange();
    }));
}

function teamInputsHTML() {
  return `<div class="team-inputs" id="teamInputs">` +
    Array.from({ length: setup.teamCount }, (_, i) =>
      `<input type="text" id="teamName${i}" value="Team ${i + 1}" maxlength="24" aria-label="Team ${i + 1} name">`
    ).join('') + '</div>';
}

function commonSetupHTML() {
  return `
  <div class="setup-card">
    <p class="setup-group-label">Difficulty</p>
    ${chipRow('diffChips', ['easy', 'medium', 'hard'].map(d => ({ value: d, label: DIFF_LABEL[d] })), setup.difficulties, true)}
    <p class="setup-group-label">Number of questions</p>
    ${chipRow('countChips', [10, 20, 30, 50, 100, 'all'].map(n => ({ value: String(n), label: n === 'all' ? 'All' : String(n) })), new Set([String(setup.count)]), false)}
  </div>
  <div class="setup-card">
    <p class="setup-group-label">Teams</p>
    ${chipRow('teamChips', [2, 3, 4].map(n => ({ value: String(n), label: n + ' teams' })), new Set([String(setup.teamCount)]), false)}
    ${teamInputsHTML()}
  </div>
  <div class="setup-card">
    <p class="setup-group-label">Time per question</p>
    ${chipRow('timerChips', [0, 15, 30, 45, 60].map(n => ({ value: String(n), label: n === 0 ? 'No timer' : n + ' sec' })), new Set([String(setup.timerSec)]), false)}
    <label class="switch-row" style="margin-top:16px"><span>⭐ Jackpots (double points, 1 in 10)</span>
      <input type="checkbox" id="jackpotToggle" ${setup.jackpots ? 'checked' : ''}><span class="switch"></span></label>
  </div>`;
}

function bindCommon() {
  bindChips('diffChips', setup.difficulties, true, updateSetupCount);
  const countSet = new Set([String(setup.count)]);
  bindChips('countChips', countSet, false, () => {
    setup.count = countSet.has('all') ? 'all' : +[...countSet][0];
    updateSetupCount();
  });
  const teamSet = new Set([String(setup.teamCount)]);
  bindChips('teamChips', teamSet, false, () => {
    const names = Array.from({ length: setup.teamCount }, (_, i) => $('teamName' + i)?.value);
    setup.teamCount = +[...teamSet][0];
    $('teamInputs').outerHTML = teamInputsHTML();
    names.forEach((n, i) => { if (n && $('teamName' + i)) $('teamName' + i).value = n; });
  });
  const timerSet = new Set([String(setup.timerSec)]);
  bindChips('timerChips', timerSet, false, () => { setup.timerSec = +[...timerSet][0]; });
  $('jackpotToggle').addEventListener('change', e => { setup.jackpots = e.target.checked; });
}

async function openCustom() {
  setup.mode = 'custom'; setup.preset = null;
  if (setup.count === 'all') setup.count = 30;
  $('setupTitle').textContent = '🎛️ Custom game';
  $('setupTag').textContent = 'Mix categories, rounds and difficulty your way.';
  await loadPool();
  const roundCounts = {};
  for (const q of pool) roundCounts[q.round] = (roundCounts[q.round] || 0) + 1;
  $('setupBody').innerHTML = `
  <div class="setup-card">
    <p class="setup-group-label">Categories</p>
    ${chipRow('catChips', Object.entries(CATEGORIES).map(([k, c]) => ({ value: k, label: c.name })), setup.categories, true)}
    <div id="roundGroups"></div>
  </div>` + commonSetupHTML();
  const renderRounds = () => {
    $('roundGroups').innerHTML = [...setup.categories].map(cat => `
      <p class="setup-group-label">${CATEGORIES[cat].name} rounds</p>
      ${chipRow('rounds-' + cat, CATEGORIES[cat].rounds.map(r => ({ value: r, label: ROUND_NAMES[r] })), setup.rounds, true)}`
    ).join('');
    for (const cat of setup.categories)
      bindChips('rounds-' + cat, setup.rounds, true, updateSetupCount);
  };
  bindChips('catChips', setup.categories, true, () => { renderRounds(); updateSetupCount(); });
  renderRounds();
  bindCommon();
  updateSetupCount();
  show('setup');
}

async function openPreset(slug) {
  setup.mode = 'preset';
  setup.preset = decksMeta.find(d => d.slug === slug);
  setup.count = 'all';
  setup.rounds = new Set(setup.preset.rounds.map(r => r.key));
  setup.difficulties = new Set(Object.keys(setup.preset.difficulty));
  $('setupTitle').textContent = setup.preset.name;
  $('setupTag').textContent = setup.preset.tagline;
  await loadPool();
  $('setupBody').innerHTML = `
  <div class="setup-card">
    <p class="setup-group-label">Rounds</p>
    ${chipRow('presetRounds', setup.preset.rounds.map(r => ({ value: r.key, label: r.name })), setup.rounds, true)}
  </div>` + commonSetupHTML();
  bindChips('presetRounds', setup.rounds, true, updateSetupCount);
  bindCommon();
  updateSetupCount();
  show('setup');
}

function filteredPool() {
  if (!pool) return [];
  return pool.filter(q =>
    (setup.mode === 'preset' ? q.deck === setup.preset.slug : setup.categories.has(q.category)) &&
    setup.rounds.has(q.round) &&
    setup.difficulties.has(q.difficulty));
}

function updateSetupCount() {
  const n = filteredPool().length;
  const play = setup.count === 'all' ? n : Math.min(setup.count, n);
  $('setupCount').textContent = n === 0
    ? 'No questions match — widen your picks'
    : `Playing ${play} questions`;
  $('startBtn').disabled = n === 0;
}

async function startGame() {
  await loadPool();
  let qs = [...filteredPool()];
  for (let i = qs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [qs[i], qs[j]] = [qs[j], qs[i]];
  }
  if (setup.count !== 'all') qs = qs.slice(0, setup.count);
  const jackpotCount = setup.jackpots ? Math.round(qs.length * 0.10) : 0;
  const eligible = qs.map((_, i) => i).filter(i => i >= 3);
  const jackpots = new Set();
  while (jackpots.size < Math.min(jackpotCount, eligible.length))
    jackpots.add(eligible[Math.floor(Math.random() * eligible.length)]);
  game.questions = qs.map((q, i) => ({ ...q, jackpot: jackpots.has(i) }));
  game.index = 0;
  game.turn = 0;
  game.teams = Array.from({ length: setup.teamCount }, (_, i) => ({
    name: ($('teamName' + i)?.value || '').trim() || `Team ${i + 1}`, score: 0,
  }));
  game.timerSec = setup.timerSec;
  game.roundScores = {};
  game.history = [];
  game.label = setup.mode === 'preset' ? setup.preset.name : 'Custom game';
  show('game');
  renderQuestion();
}

/* ---------- Game ---------- */
function q() { return game.questions[game.index]; }
function points(question) { return BASE_POINTS[question.difficulty] * (question.jackpot ? 2 : 1); }

function snapshot() {
  game.history.push(JSON.stringify({
    index: game.index, turn: game.turn,
    scores: game.teams.map(t => t.score),
    roundScores: game.roundScores,
  }));
  if (game.history.length > 80) game.history.shift();
}

function addScore(teamIdx, delta) {
  game.teams[teamIdx].score += delta;
  const round = q().round;
  if (!game.roundScores[round]) game.roundScores[round] = game.teams.map(() => 0);
  game.roundScores[round][teamIdx] += delta;
}

function renderScoreboard() {
  const meta = `<div class="game-meta"><span id="qProgress">Question ${game.index + 1} of ${game.questions.length}</span><span>${esc(game.label)}</span></div>`;
  const cards = game.teams.map((t, i) =>
    `<div class="team-score ${game.turn === i ? 'turn' : ''}" id="score${i}">
       <span class="team-name">${esc(t.name)}</span><span class="team-points">${t.score}</span>
     </div>`);
  $('scoreboard').innerHTML = game.teams.length === 2
    ? cards[0] + meta + cards[1]
    : cards.join('') + meta;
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
  $('qRound').textContent = `${CATEGORIES[question.category].name.replace(/^\S+\s/, '')} · ${ROUND_NAMES[question.round]}`;
  $('qDiff').textContent = `${DIFF_LABEL[question.difficulty]} · ${points(question)} pts`;
  $('qJackpot').classList.toggle('hidden', !question.jackpot);
  $('turnLine').textContent = `${game.teams[game.turn].name}, your question`;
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
  if (!game.timerSec) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  game.deadline = Date.now() + game.timerSec * 1000;
  const tick = () => {
    const left = Math.max(0, game.deadline - Date.now());
    $('timerText').textContent = Math.ceil(left / 1000);
    const bar = $('timerBar');
    bar.style.width = (left / (game.timerSec * 10)) + '%';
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
      { label: '✓ Correct', cls: 'correct', fn: markCorrect },
      { label: '✗ Wrong', cls: 'wrong', fn: markWrong },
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
  stealPrompt();
  stealMarkActions();
}

function onTimeout() {
  if (game.phase !== 'question') return;
  snapshot();
  addScore(game.turn, -points(q()) / 2);
  renderScoreboard();
  game.phase = 'steal-blind';
  const others = game.teams.filter((_, i) => i !== game.turn).map(t => t.name).join(' / ');
  $('stealLine').textContent = `⏰ Time up! ${others} — steal it for +${points(q()) / 2} pts. Answer out loud, then host reveals.`;
  $('stealLine').classList.remove('hidden');
  setActions([{ label: 'Reveal answer', cls: 'reveal', fn: reveal }]);
}

function stealPrompt() {
  const others = game.teams.filter((_, i) => i !== game.turn).map(t => t.name).join(' / ');
  $('stealLine').textContent = game.teams.length === 2
    ? `Steal chance — did ${others} have it? (+${points(q()) / 2} pts)`
    : `Steal chance (+${points(q()) / 2} pts) — who had it?`;
  $('stealLine').classList.remove('hidden');
}

function stealMarkActions() {
  const buttons = game.teams
    .map((t, i) => ({ t, i }))
    .filter(({ i }) => i !== game.turn)
    .map(({ t, i }) => ({
      label: game.teams.length === 2 ? `✓ ${t.name} had it` : `✓ ${t.name}`,
      cls: 'correct', fn: () => markSteal(i),
    }));
  buttons.push({ label: '✗ No steal', cls: 'wrong', fn: () => markSteal(-1) });
  setActions(buttons);
}

function markSteal(teamIdx) {
  snapshot();
  if (teamIdx >= 0) addScore(teamIdx, points(q()) / 2);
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
  game.turn = (game.turn + 1) % game.teams.length;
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
  game.turn = (game.turn + 1) % game.teams.length;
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
  s.scores.forEach((score, i) => { game.teams[i].score = score; });
  game.roundScores = s.roundScores;
  stopTimer();
  renderQuestion();
});
$('endBtn').addEventListener('click', () => { stopTimer(); showWinner(); });

document.addEventListener('keydown', e => {
  if ($('view-game').classList.contains('hidden')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'r') { e.preventDefault(); reveal(); }
  else if (k === 'c') {
    if (game.phase === 'revealed') markCorrect();
    else if (game.phase.startsWith('steal') && game.phase !== 'steal-blind' && game.teams.length === 2)
      markSteal(1 - game.turn);
  } else if (k === 'w') {
    if (game.phase === 'revealed') markWrong();
    else if (game.phase.startsWith('steal') && game.phase !== 'steal-blind') markSteal(-1);
  }
});

/* ---------- Winner ---------- */
function showWinner() {
  stopTimer();
  const best = Math.max(...game.teams.map(t => t.score));
  const winners = game.teams.filter(t => t.score === best);
  $('winnerTitle').textContent = winners.length > 1
    ? `Tie: ${winners.map(t => t.name).join(' & ')}!`
    : `${winners[0].name} wins!`;
  $('winnerScore').textContent = game.teams.map(t => `${t.name} ${t.score}`).join(' · ');
  const rows = Object.keys(game.roundScores).map(round =>
    `<tr><td>${esc(ROUND_NAMES[round] || round)}</td>` +
    game.roundScores[round].map(s => `<td class="num">${s}</td>`).join('') + '</tr>'
  ).join('');
  $('roundBreakdown').innerHTML = rows
    ? `<table><tr><th>Round</th>${game.teams.map(t => `<th class="num">${esc(t.name)}</th>`).join('')}</tr>${rows}</table>`
    : '';
  show('winner');
  if (winners.length === 1) confetti();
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
$('customBtn').addEventListener('click', openCustom);
$('startBtn').addEventListener('click', startGame);
$('rematchBtn').addEventListener('click', startGame);

loadHome();

$('shareBtn').addEventListener('click', async () => {
  const shareData = { title: 'Tollywood Quiz Night', text: 'Party quiz night — Tollywood, GK and Hollywood questions for team battles. Play free:', url: location.href.split('?')[0] };
  if (navigator.share) { try { await navigator.share(shareData); } catch (e) {} }
  else {
    try { await navigator.clipboard.writeText(shareData.text + ' ' + shareData.url); $('shareBtn').textContent = 'Link copied!'; }
    catch (e) { prompt('Copy this link:', shareData.url); }
    setTimeout(() => { $('shareBtn').textContent = 'Share'; }, 2000);
  }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
