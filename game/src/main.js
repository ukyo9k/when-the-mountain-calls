// main.js — boots the game, owns the turn loop, and holds the rules that
// tie the modules together: movement, gear gates, quest progress, the
// changed pass, and death.

import { makeRandom } from './random.js';
import { buildWorld, changePass, TILES, GEAR } from './world.js';
import { questForSeed } from './quest.js';
import { encounterOptions, resolveEncounterChoice, enemyTurn } from './encounter.js';
import { render } from './render.js';
import { bindInput } from './input.js';
import { applyShot } from './shots.js';

const DEFAULT_SEED = 'FALCON-97';

function params() {
  return new URLSearchParams(window.location.search);
}

function newGame(seedText) {
  const quest = questForSeed(seedText);
  const regions = buildWorld(seedText, quest);
  const state = {
    seed: seedText,
    quest,
    regions,
    regionIndex: 0,
    player: {
      name: 'the climber',
      x: 2,
      y: regions[0].entry.y,
      hp: 20,
      maxHp: 20,
      stamina: 10,
      maxStamina: 10,
      gear: [],
      rations: 1,
    },
    turns: 0,
    log: [],
    mode: 'play',
    encounter: null,
    changed: false,
    showIntro: true,
    outcome: '',
  };
  state.player.x = 2;
  state.player.y = regions[0].entry.y;
  state.log.push('Quest: ' + quest.title + '.');
  state.log.push('The clue is in the panel. The gear you find opens the way.');

  // --- rules the modules call back into -------------------------------
  state.openEncounter = function (enemy) {
    state.mode = 'encounter';
    state.encounter = { enemy, options: encounterOptions(state, enemy) };
    render(state);
  };

  state.closeEncounter = function () {
    state.mode = 'play';
    state.encounter = null;
    render(state);
  };

  state.finishQuest = function () {
    if (state.changed) return;
    state.changed = true;
    changePass(state.regions, state.seed);
    state.log.push(state.quest.doneText);
    state.log.push('THE PASS HAS CHANGED — the way back is not the way up.');
  };

  state.die = function (cause) {
    state.mode = 'dead';
    state.outcome = cause;
    state.log.push(cause);
    render(state);
  };

  state.win = function () {
    state.mode = 'won';
    state.log.push('You step onto the home trail at Base Camp. It is over.');
    render(state);
  };

  return state;
}

function tileAt(state, x, y) {
  return state.regions[state.regionIndex].tiles[y][x];
}

function enemyAt(state, x, y) {
  return state.regions[state.regionIndex].enemies.find((e) => e.x === x && e.y === y) || null;
}

function itemAt(state, x, y) {
  return state.regions[state.regionIndex].items.find((it) => it.x === x && it.y === y) || null;
}

function canWalk(state, x, y) {
  const region = state.regions[state.regionIndex];
  if (x < 1 || y < 1 || x > region.tiles[0].length - 2 || y > region.tiles.length - 2) return false;
  const ch = region.tiles[y][x];
  if (ch === TILES.rock || ch === TILES.pine || ch === TILES.fallen || ch === TILES.collapsed) return false;
  if (ch === TILES.water) return false;
  if (ch === TILES.chasm) return state.player.gear.includes('rope');
  return true;
}

// What happens when the player steps onto a tile: pickups, braziers,
// exits, the relic, the gale.
function stepEffects(state, rng) {
  const region = state.regions[state.regionIndex];
  const player = state.player;
  const item = itemAt(state, player.x, player.y);
  if (item) {
    if (item.kind === 'gear') {
      player.gear.push(item.gear);
      state.log.push('You find ' + GEAR[item.gear].name + ' — ' + GEAR[item.gear].blurb + '.');
      region.items.splice(region.items.indexOf(item), 1);
    } else if (item.kind === 'ration') {
      player.rations += 1;
      state.log.push('You pocket rations (+1).');
      region.items.splice(region.items.indexOf(item), 1);
    } else if (item.kind === 'relic') {
      state.quest.progress = 1;
      state.quest.done = true;
      state.log.push('You lift the Sunken Bell. It rings once, low, like a held breath let out.');
      region.items.splice(region.items.indexOf(item), 1);
      state.finishQuest();
    }
  }
  const ch = tileAt(state, player.x, player.y);
  if (ch === TILES.brazierUnlit && region.features.brazier) {
    region.tiles[player.y][player.x] = TILES.brazierLit;
    region.features.brazier.lit = true;
    state.quest.progress += 1;
    state.log.push('You light a brazier (' + state.quest.progress + '/3). The flame stands against the dark.');
    if (state.quest.progress >= state.quest.needed) {
      state.quest.done = true;
      state.finishQuest();
    }
  }
  // The White Gale bites the uncloaked, one HP a turn on open ground.
  // (Only the Gale itself bites; the storm elsewhere only cuts sight.)
  if (region.index === 7 && !player.gear.includes('cloak') && ch !== TILES.hut) {
    player.hp -= 1;
    state.log.push('The gale bites through you (-1 HP). A Warm Cloak would stop it.');
  }
  // Sheet ice slides the unshod climber onward.
  if (region.icy && ch === TILES.ice && !player.gear.includes('crampons')) {
    state.log.push('Sheet ice! Without Crampons you slide.');
  }
}

function tryExit(state, x, y) {
  const region = state.regions[state.regionIndex];
  const ch = region.tiles[y][x];
  if (ch === TILES.exitDown && state.regionIndex < 8) {
    state.regionIndex += 1;
    const next = state.regions[state.regionIndex];
    state.player.x = 2;
    state.player.y = next.entry.y;
    state.log.push('You cross into region ' + (state.regionIndex + 1) + ' of 9 — ' + next.name + '.');
    return true;
  }
  if (ch === TILES.exitUp) {
    if (state.regionIndex === 0) {
      if (state.quest.done) {
        state.win();
        return true;
      }
      state.log.push('The home trail. The quest is not settled yet — the mountain still calls.');
      return false;
    }
    state.regionIndex -= 1;
    const prev = state.regions[state.regionIndex];
    state.player.x = prev.tiles[0].length - 3;
    state.player.y = prev.exit.y;
    state.log.push('You turn back into region ' + (state.regionIndex + 1) + ' of 9 — ' + prev.name + '.');
    return true;
  }
  return false;
}

function afterPlayerAct(state, rng) {
  state.turns += 1;
  if (state.mode !== 'play') {
    render(state);
    return;
  }
  if (state.player.stamina < state.player.maxStamina) {
    state.player.stamina = Math.min(state.player.maxStamina, state.player.stamina + 1);
  }
  const lines = enemyTurn(state, rng);
  for (const line of lines) state.log.push(line);
  if (state.player.hp <= 0 && state.mode === 'play') {
    state.die('Your strength gives out on the pass.');
  }
  render(state);
}

function doMove(state, rng, dx, dy) {
  const player = state.player;
  const nx = player.x + dx;
  const ny = player.y + dy;
  const foe = enemyAt(state, nx, ny);
  if (foe) {
    state.openEncounter(foe);
    return;
  }
  const region = state.regions[state.regionIndex];
  if (nx < 0 || ny < 0 || nx > region.tiles[0].length - 1 || ny > region.tiles.length - 1) return;
  if (!canWalk(state, nx, ny)) {
    const ch = region.tiles[ny][nx];
    if (ch === TILES.chasm) state.log.push('A chasm. You need a Rope to cross.');
    else if (ch === TILES.water) state.log.push('Meltwater, black and cold. No crossing here.');
    else state.log.push('Blocked.');
    render(state);
    return;
  }
  player.x = nx;
  player.y = ny;
  // Sheet ice slides the climber one tile further, unless shod.
  if (region.icy && region.tiles[ny][nx] === TILES.ice && !player.gear.includes('crampons')) {
    const sx = nx + dx;
    const sy = ny + dy;
    if (canWalk(state, sx, sy) && !enemyAt(state, sx, sy)) {
      player.x = sx;
      player.y = sy;
    }
  }
  if (tryExit(state, player.x, player.y)) {
    afterPlayerAct(state, rng);
    return;
  }
  stepEffects(state, rng);
  afterPlayerAct(state, rng);
}

function doWait(state, rng) {
  state.player.stamina = Math.min(state.player.maxStamina, state.player.stamina + 2);
  state.log.push('You catch your breath (+2 stamina).');
  afterPlayerAct(state, rng);
}

function doEat(state, rng) {
  const player = state.player;
  if (player.rations <= 0) {
    state.log.push('No rations left.');
    render(state);
    return;
  }
  if (player.hp >= player.maxHp) {
    state.log.push('Already at full health.');
    render(state);
    return;
  }
  player.rations -= 1;
  player.hp = Math.min(player.maxHp, player.hp + 6);
  state.log.push('You eat rations (+6 HP).');
  afterPlayerAct(state, rng);
}

function doInteract(state, rng) {
  const player = state.player;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const foe = enemyAt(state, player.x + dx, player.y + dy);
    if (foe) {
      state.openEncounter(foe);
      return;
    }
  }
  state.log.push('Nothing to face here. Move into a creature to challenge it.');
  render(state);
}

function doChoice(state, rng, key) {
  if (state.mode !== 'encounter' || !state.encounter) return;
  const enemy = state.encounter.enemy;
  const option = state.encounter.options.find((o) => o.key === key);
  if (!option || !option.can()) {
    state.log.push('That choice is not open to you right now.');
    render(state);
    return;
  }
  const lines = resolveEncounterChoice(state, enemy, key, rng);
  for (const line of lines) state.log.push(line);
  const beastGone =
    state.quest.kind === 'beast' &&
    !state.regions[8].enemies.some((e) => e.kind === 'beast');
  if (beastGone && !state.quest.done) {
    state.quest.progress = 1;
    state.quest.done = true;
    state.log.push('Gorm the Hollow is driven from the Summit Shrine.');
    state.finishQuest();
  }
  state.mode = 'play';
  state.encounter = null;
  if (state.player.hp <= 0) {
    state.die('The ' + enemy.name + ' takes you on the pass.');
    return;
  }
  afterPlayerAct(state, rng);
}

function boot() {
  const query = params();
  const seedText = query.get('seed') || DEFAULT_SEED;
  const rng = makeRandom(seedText + '|play');
  const state = newGame(seedText);
  const shot = query.get('shot');
  if (shot) applyShot(state, shot, rng);

  const game = {
    keyIntent(kind, data) {
      if (state.showIntro) {
        if (kind === 'restart') return;
        state.showIntro = false;
        render(state);
        if (kind === 'any') return;
      }
      if (state.mode === 'dead' || state.mode === 'won') {
        if (kind === 'restart') {
          window.location.href =
            window.location.pathname + '?seed=FALCON-' + Math.floor(Math.random() * 900 + 100);
        }
        return;
      }
      if (state.mode === 'encounter') {
        if (kind === 'choice') doChoice(state, rng, data);
        else if (kind === 'escape') state.closeEncounter();
        return;
      }
      if (kind === 'move') doMove(state, rng, data[0], data[1]);
      else if (kind === 'wait') doWait(state, rng);
      else if (kind === 'eat') doEat(state, rng);
      else if (kind === 'interact') doInteract(state, rng);
      else if (kind === 'restart') {
        window.location.href =
          window.location.pathname + '?seed=FALCON-' + Math.floor(Math.random() * 900 + 100);
      }
    },
    clickTile(x, y) {
      if (state.mode !== 'play' || state.showIntro) return;
      const foe = enemyAt(state, x, y);
      if (foe && Math.abs(foe.x - state.player.x) + Math.abs(foe.y - state.player.y) === 1) {
        state.openEncounter(foe);
        return;
      }
      const dx = Math.sign(x - state.player.x);
      const dy = Math.sign(y - state.player.y);
      if (dx !== 0 || dy !== 0) doMove(state, rng, dx, dy);
    },
    clickChoice(key) {
      if (state.mode === 'encounter') doChoice(state, rng, key);
    },
  };

  bindInput(game);
  render(state);
  // A handle for testing and screenshots: the game's own state, read-only
  // from outside. Nothing here plays the game for the player.
  window.__mtc = {
    get state() {
      return state;
    },
    get ready() {
      return true;
    },
  };
}

boot();
