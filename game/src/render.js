// render.js — draws the game into the page: the ASCII map, the quest panel,
// the encounter choices, and the title / ending screens. All of it is DOM
// text, so the game stays legible at a glance and in a screenshot.

import { TILES, WIDTH, HEIGHT } from './world.js';
import { questProgressText, deathLine, winLine } from './quest.js';

const TILE_CLASS = {
  [TILES.rock]: 'rock',
  [TILES.floor]: 'floor',
  [TILES.snow]: 'snow',
  [TILES.pine]: 'pine',
  [TILES.chasm]: 'chasm',
  [TILES.water]: 'water',
  [TILES.ice]: 'ice',
  [TILES.ridge]: 'ridge',
  [TILES.fallen]: 'fallen',
  [TILES.collapsed]: 'collapsed',
  [TILES.exitUp]: 'exit',
  [TILES.exitDown]: 'exit',
  [TILES.hut]: 'hut',
  [TILES.shrine]: 'shrine',
  [TILES.brazierUnlit]: 'brazier',
  [TILES.brazierLit]: 'brazier-lit',
};

function bar(current, max, width) {
  const filled = Math.max(0, Math.round((current / max) * width));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function visibilityRadius(state) {
  const region = state.regions[state.regionIndex];
  if (region.dark && !state.player.gear.includes('lantern')) return 5;
  if (region.storm) return 9;
  return 99;
}

function renderMap(state) {
  const region = state.regions[state.regionIndex];
  const player = state.player;
  const radius = visibilityRadius(state);
  const items = new Map(region.items.map((it) => [it.x + ',' + it.y, it]));
  const enemies = new Map(region.enemies.map((e) => [e.x + ',' + e.y, e]));
  let html = '';
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const dist = Math.max(Math.abs(x - player.x), Math.abs(y - player.y));
      if (dist > radius) {
        html += '<span class="hidden"> </span>';
        continue;
      }
      const key = x + ',' + y;
      let ch = region.tiles[y][x];
      let cls = TILE_CLASS[ch] || 'floor';
      if (x === player.x && y === player.y) {
        ch = '@';
        cls = 'player';
      } else if (enemies.has(key)) {
        const e = enemies.get(key);
        ch = e.glyph;
        cls = e.kind === 'beast' ? 'beast' : 'enemy';
      } else if (items.has(key)) {
        const it = items.get(key);
        ch = it.glyph;
        cls = it.kind === 'relic' ? 'relic' : 'item';
      }
      html += '<span class="' + cls + '">' + escapeHtml(ch) + '</span>';
    }
    html += '\n';
  }
  return html;
}

function gearLine(state) {
  const all = ['rope', 'lantern', 'pick', 'crampons', 'cloak'];
  const names = { rope: 'Rope', lantern: 'Lantern', pick: 'Ice Pick', crampons: 'Crampons', cloak: 'Warm Cloak' };
  return all
    .map((g) => (state.player.gear.includes(g) ? '✓ ' + names[g] : '· ' + names[g]))
    .join('   ');
}

function renderPanel(state) {
  const region = state.regions[state.regionIndex];
  const player = state.player;
  const quest = state.quest;
  const lines = [];
  lines.push('<div class="prow"><span class="plabel">SEED</span><span>' + escapeHtml(state.seed) + '</span></div>');
  lines.push(
    '<div class="prow"><span class="plabel">REGION</span><span>' +
      (state.regionIndex + 1) +
      ' / 9 — ' +
      escapeHtml(region.name) +
      (region.changed ? ' <span class="changed-tag">PASS CHANGED</span>' : '') +
      '</span></div>',
  );
  lines.push('<div class="prow"><span class="plabel">QUEST</span><span>' + escapeHtml(quest.title) + '</span></div>');
  lines.push('<div class="prow questline"><span class="plabel">OBJECTIVE</span><span>' + escapeHtml(quest.objective) + '</span></div>');
  lines.push('<div class="prow clueline"><span class="plabel">CLUE</span><span>' + escapeHtml(quest.clue) + '</span></div>');
  lines.push('<div class="prow"><span class="plabel">PROGRESS</span><span>' + escapeHtml(questProgressText(quest)) + '</span></div>');
  lines.push('<div class="prow"><span class="plabel">GEAR</span><span>' + gearLine(state) + '</span></div>');
  lines.push(
    '<div class="prow"><span class="plabel">HEALTH</span><span class="hpbar">' +
      bar(player.hp, player.maxHp, 14) +
      ' ' +
      player.hp +
      '/' +
      player.maxHp +
      '</span></div>',
  );
  lines.push(
    '<div class="prow"><span class="plabel">STAMINA</span><span class="stbar">' +
      bar(player.stamina, player.maxStamina, 14) +
      ' ' +
      player.stamina +
      '/' +
      player.maxStamina +
      '</span></div>',
  );
  lines.push(
    '<div class="prow"><span class="plabel">RATIONS</span><span>' +
      player.rations +
      ' (press E to eat, +6 HP)</span></div>',
  );
  lines.push('<div class="prow"><span class="plabel">TURNS</span><span>' + state.turns + '</span></div>');
  if (state.changed) {
    lines.push(
      '<div class="changed-notice">THE PASS HAS CHANGED — rockfall blocks the old trail, the bridge is down, the storm is in. Find the new way home.</div>',
    );
  }
  const logHtml = state.log
    .slice(-3)
    .map((l) => '<div class="logline">' + escapeHtml(l) + '</div>')
    .join('');
  lines.push('<div class="log">' + logHtml + '</div>');
  return lines.join('');
}

function renderEncounter(state) {
  const box = document.getElementById('encounter');
  const enc = state.encounter;
  if (!enc || state.mode !== 'encounter') {
    box.classList.add('hidden-box');
    box.innerHTML = '';
    return;
  }
  const enemy = enc.enemy;
  const region = state.regions[state.regionIndex];
  const onRidge = region.tiles[state.player.y][state.player.x] === TILES.ridge;
  let html = '<h2>ENCOUNTER — ' + escapeHtml(enemy.name) + ' ' + escapeHtml(enemy.glyph) + '</h2>';
  html +=
    '<p class="enc-stats">' +
    escapeHtml(enemy.name) +
    ': ' +
    enemy.hp +
    '/' +
    enemy.maxHp +
    ' HP, hits for ' +
    enemy.dmg +
    '. ' +
    escapeHtml(enemy.blurb) +
    (onRidge ? ' You stand on a ridge: your strikes hit +2.' : '') +
    '</p>';
  html += '<p class="enc-prompt">It is your move. Choose — the choice changes how this ends:</p>';
  for (const opt of enc.options) {
    const ok = opt.can();
    html +=
      '<div class="enc-opt' +
      (ok ? '' : ' disabled') +
      '" data-choice="' +
      opt.key +
      '"><span class="enc-key">[' +
      opt.key +
      ']</span> <b>' +
      escapeHtml(opt.name) +
      '</b> — ' +
      escapeHtml(ok ? opt.detail : opt.whyNot) +
      '</div>';
  }
  html += '<p class="enc-hint">Press 1, 2 or 3, or click a choice. Esc steps back (the creature keeps its ground).</p>';
  box.innerHTML = html;
  box.classList.remove('hidden-box');
}

function renderEnd(state) {
  const box = document.getElementById('end');
  if (state.mode !== 'dead' && state.mode !== 'won') {
    box.classList.add('hidden-box');
    box.innerHTML = '';
    return;
  }
  const won = state.mode === 'won';
  const title = won ? 'YOU CAME DOWN ALIVE' : 'THE MOUNTAIN KEEPS YOU';
  const line = won ? winLine(state) : deathLine(state);
  const questDone = state.quest.done ? 'Quest settled: ' + state.quest.title : 'Quest unfinished: ' + state.quest.title;
  let html = '<h2>' + title + '</h2>';
  html += '<p class="end-line">' + escapeHtml(line) + '</p>';
  html +=
    '<p class="end-stats">Outcome: ' +
    (won ? 'QUEST COMPLETE — the relic/curse/beast settled and the climber home' : 'RUN ENDED — death on the pass') +
    '<br>Regions reached: ' +
    (state.regionIndex + 1) +
    ' of 9 &nbsp;·&nbsp; Turns: ' +
    state.turns +
    ' &nbsp;·&nbsp; ' +
    escapeHtml(questDone) +
    '<br>Gear carried home: ' +
    escapeHtml(state.player.gear.join(', ') || 'none') +
    '</p>';
  html += '<p class="end-retry">Press R to climb again with a new seed — the mountain is different every time.</p>';
  html += '<p class="credits">Credits: When the Mountain Calls — an original ASCII roguelike written for make.fun. All names, art and code are original; no assets borrowed. Built by Kijang.</p>';
  box.innerHTML = html;
  box.classList.remove('hidden-box');
}

function renderIntro(state) {
  const box = document.getElementById('intro');
  if (!state.showIntro) {
    box.classList.add('hidden-box');
    return;
  }
  box.innerHTML =
    '<h2>WHEN THE MOUNTAIN CALLS</h2>' +
    '<p class="intro-sub">An ASCII roguelike on Kestrel’s Spine — nine regions, one @, one quest.</p>' +
    '<p><b>Quest:</b> ' +
    escapeHtml(state.quest.title) +
    '</p>' +
    '<p>' +
    escapeHtml(state.quest.brief) +
    '</p>' +
    '<p class="intro-clue">' +
    escapeHtml(state.quest.clue) +
    '</p>' +
    '<p class="intro-keys">Move: arrow keys / WASD / HJKL &nbsp;·&nbsp; Bump a creature to face it &nbsp;·&nbsp; E: eat rations &nbsp;·&nbsp; . : wait &nbsp;·&nbsp; Click a tile to step toward it</p>' +
    '<p class="intro-go">Press any key to start the climb.</p>';
  box.classList.remove('hidden-box');
}

export function render(state) {
  document.getElementById('map').innerHTML = renderMap(state);
  document.getElementById('panel').innerHTML = renderPanel(state);
  document.getElementById('seedline').textContent =
    'Seed ' + state.seed + ' · Region ' + (state.regionIndex + 1) + '/9 · ' + state.quest.title;
  renderEncounter(state);
  renderEnd(state);
  renderIntro(state);
}
