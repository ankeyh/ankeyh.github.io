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
  for (const v of ['home', 'setup', 'game', 'winner', 'imposter'])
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
  $('setupTitle').textContent = '🎛️ Custom Trivia';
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
  game.label = setup.mode === 'preset' ? setup.preset.name : 'Custom Trivia';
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

/* ---------- Imposter: Tollywood Edition ---------- */
let impWords = null;
const imp = {
  playerCount: 6, names: [], scores: {}, imposterCount: 1, category: 'mix', hint: true,
  word: '', wordCat: '', imposters: new Set(), seen: 0, used: new Set(), timerId: null,
};

async function openImposter() {
  if (!impWords) impWords = await (await fetch('data/imposter.json')).json();
  show('imposter');
  impSetup();
}

function impSetup() {
  clearInterval(imp.timerId);
  $('impBody').innerHTML = `
  <h1>🕵️ Imposter</h1>
  <p class="setup-tag">Tollywood edition — everyone gets the same secret word, except the imposter. Give one-word clues, find the faker!</p>
  <div class="setup-card">
    <p class="setup-group-label">Players</p>
    ${chipRow('impCountChips', [3,4,5,6,7,8,9,10,12].map(n => ({ value: String(n), label: String(n) })), new Set([String(imp.playerCount)]), false)}
    <div class="team-inputs" id="impNames" style="margin-top:14px"></div>
  </div>
  <div class="setup-card">
    <p class="setup-group-label">Secret word</p>
    ${chipRow('impCatChips', [{value:'movies',label:'🎬 Movies'},{value:'actors',label:'🌟 Actors'},{value:'mix',label:'🎲 Mix'}], new Set([imp.category]), false)}
    <p class="setup-group-label" style="margin-top:16px">Imposters</p>
    ${chipRow('impImpChips', [{value:'1',label:'1 imposter'},{value:'2',label:'2 imposters'}], new Set([String(imp.imposterCount)]), false)}
    <label class="switch-row" style="margin-top:16px"><span>💡 Give imposter a category hint</span>
      <input type="checkbox" id="impHint" ${imp.hint ? 'checked' : ''}><span class="switch"></span></label>
  </div>
  <button class="big-btn" id="impStart">Start round</button>`;
  const renderNames = () => {
    $('impNames').innerHTML = Array.from({ length: imp.playerCount }, (_, i) =>
      `<input type="text" id="impName${i}" value="${esc(imp.names[i] || 'Player ' + (i + 1))}" maxlength="24" aria-label="Player ${i + 1} name">`).join('');
  };
  renderNames();
  const countSet = new Set([String(imp.playerCount)]);
  bindChips('impCountChips', countSet, false, () => {
    imp.names = Array.from({ length: imp.playerCount }, (_, i) => $('impName' + i)?.value);
    imp.playerCount = +[...countSet][0];
    if (imp.imposterCount >= imp.playerCount) imp.imposterCount = 1;
    renderNames();
  });
  const catSet = new Set([imp.category]);
  bindChips('impCatChips', catSet, false, () => { imp.category = [...catSet][0]; });
  const impSet = new Set([String(imp.imposterCount)]);
  bindChips('impImpChips', impSet, false, () => { imp.imposterCount = +[...impSet][0]; });
  $('impHint').addEventListener('change', e => { imp.hint = e.target.checked; });
  $('impStart').addEventListener('click', () => {
    imp.names = Array.from({ length: imp.playerCount }, (_, i) => ($('impName' + i).value.trim() || 'Player ' + (i + 1)));
    impStartRound();
  });
}

function impStartRound() {
  clearInterval(imp.timerId);
  const cats = imp.category === 'mix' ? ['movies', 'actors'] : [imp.category];
  let options = cats.flatMap(c => impWords[c].map(w => ({ w, c }))).filter(o => !imp.used.has(o.w));
  if (!options.length) { imp.used.clear(); options = cats.flatMap(c => impWords[c].map(w => ({ w, c }))); }
  const pick = options[Math.floor(Math.random() * options.length)];
  imp.word = pick.w; imp.wordCat = pick.c; imp.used.add(pick.w);
  imp.imposters = new Set();
  while (imp.imposters.size < Math.min(imp.imposterCount, imp.playerCount - 1))
    imp.imposters.add(Math.floor(Math.random() * imp.playerCount));
  imp.seen = 0;
  impPass();
}

function impPass() {
  const name = imp.names[imp.seen];
  $('impBody').innerHTML = `
  <div class="imp-card">
    <p class="imp-emoji">📱</p>
    <h2>Pass the phone to</h2>
    <p class="imp-name">${esc(name)}</p>
    <p class="setup-tag">Player ${imp.seen + 1} of ${imp.playerCount} — make sure nobody else is looking!</p>
    <button class="big-btn" id="impShow">I'm ${esc(name)} — show my word</button>
  </div>`;
  $('impShow').addEventListener('click', impReveal);
}

function impReveal() {
  const isImp = imp.imposters.has(imp.seen);
  const catLabel = imp.wordCat === 'movies' ? '🎬 Movie' : '🌟 Actor';
  $('impBody').innerHTML = `
  <div class="imp-card">
    ${isImp
      ? `<p class="imp-emoji">🕵️</p><p class="imp-word imp-red">You are the IMPOSTER!</p>
         <p class="setup-tag">${imp.hint ? 'Hint: the secret word is a <strong>' + catLabel + '</strong>. ' : ''}Blend in — listen to the clues and fake yours.</p>`
      : `<p class="setup-tag">Your secret word (${catLabel})</p>
         <p class="imp-word">${esc(imp.word)}</p>
         <p class="setup-tag">Give a one-word clue that proves you know it — without giving it away to the imposter.</p>`}
    <button class="big-btn" id="impHide">${imp.seen + 1 < imp.playerCount ? 'Hide & pass on' : 'Hide — everyone has seen'}</button>
  </div>`;
  $('impHide').addEventListener('click', () => {
    imp.seen++;
    if (imp.seen < imp.playerCount) impPass(); else impDiscuss();
  });
}

function impDiscuss() {
  const starter = imp.names[Math.floor(Math.random() * imp.playerCount)];
  $('impBody').innerHTML = `
  <div class="imp-card">
    <p class="imp-emoji">💬</p>
    <h2>Clue time!</h2>
    <p class="setup-tag"><strong>${esc(starter)}</strong> starts. Go around — each player says <strong>one word</strong> as a clue. Then discuss: whose clue sounds fake?</p>
    <p class="imp-timer" id="impTimer">3:00</p>
    <div class="actions">
      <button class="ghost-btn" id="impTimerBtn">▶ Start 3-min timer</button>
      <button class="big-btn" id="impVoteBtn">🗳️ Vote now</button>
    </div>
  </div>`;
  let left = 180;
  $('impTimerBtn').addEventListener('click', () => {
    clearInterval(imp.timerId);
    imp.timerId = setInterval(() => {
      left--;
      if (left <= 0) { clearInterval(imp.timerId); $('impTimer').textContent = "⏰ Time's up — vote!"; return; }
      $('impTimer').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    }, 1000);
    $('impTimerBtn').textContent = 'Timer running…';
  });
  $('impVoteBtn').addEventListener('click', impVote);
}

function impVote() {
  clearInterval(imp.timerId);
  $('impBody').innerHTML = `
  <div class="imp-card">
    <p class="imp-emoji">🗳️</p>
    <h2>Who is the imposter?</h2>
    <p class="setup-tag">Tap the player the group accuses.</p>
    <div class="imp-vote-grid">
      ${imp.names.map((n, i) => `<button class="round-toggle" data-i="${i}">${esc(n)}</button>`).join('')}
    </div>
    <button class="ghost-btn" id="impSkipVote" style="margin-top:16px">Reveal without voting</button>
  </div>`;
  $('impBody').querySelectorAll('.imp-vote-grid button').forEach(b =>
    b.addEventListener('click', () => impResult(+b.dataset.i)));
  $('impSkipVote').addEventListener('click', () => impResult(-1));
}

function impAward(caught, guessRight) {
  imp.names.forEach((n, i) => {
    if (imp.scores[n] === undefined) imp.scores[n] = 0;
    if (imp.imposters.has(i)) { if (!caught || guessRight) imp.scores[n] += 2; }
    else if (caught && !guessRight) imp.scores[n] += 1;
  });
}

function impResult(accused) {
  const impNames = [...imp.imposters].map(i => imp.names[i]).join(' & ');
  const caught = accused >= 0 && imp.imposters.has(accused);
  if (caught) {
    $('impBody').innerHTML = `
    <div class="imp-card">
      <p class="imp-emoji">🎉</p>
      <h2>Caught! ${esc(imp.names[accused])} was the imposter.</h2>
      <p class="setup-tag">Last chance, imposter — say the secret word out loud. Did they get it?</p>
      <div class="actions">
        <button class="big-btn" id="impGuessYes">✓ Guessed it</button>
        <button class="big-btn" id="impGuessNo">✗ Wrong guess</button>
      </div>
    </div>`;
    $('impGuessYes').addEventListener('click', () => { impAward(true, true); impEnd(true, true, impNames); });
    $('impGuessNo').addEventListener('click', () => { impAward(true, false); impEnd(true, false, impNames); });
  } else {
    impAward(false, false);
    impEnd(false, false, impNames, accused);
  }
}

function impEnd(caught, guessRight, impNames, accused = -1) {
  const headline = caught
    ? (guessRight ? '🕵️ Imposter caught — but guessed the word!' : '🏆 Group wins! Imposter caught.')
    : (accused >= 0 ? `😈 ${esc(imp.names[accused])} was innocent — imposter escapes!` : '🕵️ The imposter was…');
  const board = imp.names.map(n => [n, imp.scores[n] || 0]).sort((a, b) => b[1] - a[1]);
  $('impBody').innerHTML = `
  <div class="imp-card">
    <h2>${headline}</h2>
    <p class="setup-tag">Imposter: <strong>${esc(impNames)}</strong></p>
    <p class="setup-tag">Secret word (${imp.wordCat === 'movies' ? '🎬 Movie' : '🌟 Actor'})</p>
    <p class="imp-word">${esc(imp.word)}</p>
    <div class="imp-scores">
      ${board.map(([n, s]) => `<div class="imp-score-row"><span>${esc(n)}</span><strong>${s}</strong></div>`).join('')}
    </div>
    <div class="actions">
      <button class="big-btn" id="impAgain">▶ Next round</button>
      <button class="ghost-btn" id="impSetupBtn">Change setup</button>
      <button class="ghost-btn" data-go="home">Home</button>
    </div>
  </div>`;
  $('impAgain').addEventListener('click', impStartRound);
  $('impSetupBtn').addEventListener('click', impSetup);
  $('impBody').querySelector('[data-go="home"]').addEventListener('click', () => show('home'));
}

$('imposterBtn').addEventListener('click', openImposter);
