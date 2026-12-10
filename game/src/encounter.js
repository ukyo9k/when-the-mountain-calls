// encounter.js — what happens when the adventurer meets a creature.
// Bumping into a creature never auto-attacks: it opens a choice. Each
// choice is a real tactical decision with its own odds and costs, and the
// ground under the fight matters — a ridge gives the strike +2, and a
// shove into meltwater or a chasm ends the fight at once.

import { TILES } from './world.js';

// The three choices an ordinary encounter offers. `odds` is shown to the
// player; `apply` resolves the choice against the live game state.
export function encounterOptions(state, enemy) {
  const player = state.player;
  const region = state.regions[state.regionIndex];
  const onRidge = region.tiles[player.y][player.x] === TILES.ridge;
  const strikeBonus = (player.gear.includes('pick') ? 2 : 0) + (onRidge ? 2 : 0);
  const strikeMin = 2 + strikeBonus;
  const strikeMax = 4 + strikeBonus;
  const step = stepFrom(state, enemy);
  const shoveX = enemy.x + step.dx;
  const shoveY = enemy.y + step.dy;
  const shoveTile =
    shoveX >= 1 && shoveY >= 1 && shoveX <= region.tiles[0].length - 2 && shoveY <= region.tiles.length - 2
      ? region.tiles[shoveY][shoveX]
      : null;
  const shoveHazard =
    shoveTile === TILES.water ? 'meltwater pool' : shoveTile === TILES.chasm ? 'chasm' : null;
  const hazard = hazardBeside(state, enemy);
  return [
    {
      key: '1',
      name: 'Strike',
      detail:
        'Hit for ' + strikeMin + '-' + strikeMax + ' damage' +
        (onRidge ? ' (high ground +2)' : '') +
        (player.gear.includes('pick') ? ' (Ice Pick +2)' : '') +
        '. ' + enemy.name + ' has ' + enemy.hp + ' HP and will hit back for ' + enemy.dmg + ' if it lives.',
      can: () => true,
      whyNot: '',
    },
    {
      key: '2',
      name: 'Shove',
      detail:
        'Costs 2 stamina. Push it one step away from you; it is staggered and skips its next turn.' +
        (shoveHazard
          ? ' A ' + shoveHazard + ' lies in the shove line — shove it in and the fight ends now.'
          : hazard
            ? ' A ' + hazard.name + ' is beside it, but not in the shove line — circle to the far side first.'
            : ' No hazard beside it.'),
      can: () => player.stamina >= 2,
      whyNot: 'Needs 2 stamina (you have ' + player.stamina + ').',
    },
    {
      key: '3',
      name: 'Feint',
      detail:
        'Costs 1 stamina. Slip past it to the far side — 70% to pass untouched, 30% it lands a free hit for ' + enemy.dmg + '.',
      can: () => player.stamina >= 1,
      whyNot: 'Needs 1 stamina (you have ' + player.stamina + ').',
    },
  ];
}

// A hazard tile (meltwater or chasm) directly beside the enemy, if any.
function hazardBeside(state, enemy) {
  const region = state.regions[state.regionIndex];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = enemy.x + dx;
    const ny = enemy.y + dy;
    if (nx < 1 || ny < 1 || nx > region.tiles[0].length - 2 || ny > region.tiles.length - 2) continue;
    const ch = region.tiles[ny][nx];
    if (ch === TILES.water) return { x: nx, y: ny, name: 'meltwater pool' };
    if (ch === TILES.chasm) return { x: nx, y: ny, name: 'chasm' };
  }
  return null;
}

// The direction from the player to the enemy, as a unit step.
function stepFrom(state, enemy) {
  return {
    dx: Math.sign(enemy.x - state.player.x),
    dy: Math.sign(enemy.y - state.player.y),
  };
}

// Resolve one choice. Returns a list of log lines. Mutates state.
export function resolveEncounterChoice(state, enemy, choiceKey, rng) {
  const region = state.regions[state.regionIndex];
  const player = state.player;
  const log = [];
  if (choiceKey === '1') {
    const onRidge = region.tiles[player.y][player.x] === TILES.ridge;
    const bonus = (player.gear.includes('pick') ? 2 : 0) + (onRidge ? 2 : 0);
    const dmg = 2 + Math.floor(rng.next() * 3) + bonus;
    enemy.hp -= dmg;
    log.push('You strike the ' + enemy.name + ' for ' + dmg + '.');
    if (enemy.hp <= 0) {
      log.push('The ' + enemy.name + ' falls.');
      removeEnemy(region, enemy);
    } else {
      player.hp -= enemy.dmg;
      log.push('It hits back for ' + enemy.dmg + '.');
      // It has spent its attack; the enemy turn will not hit twice.
      enemy.acted = true;
    }
  } else if (choiceKey === '2') {
    player.stamina -= 2;
    const step = stepFrom(state, enemy);
    const nx = enemy.x + step.dx;
    const ny = enemy.y + step.dy;
    const hazard = hazardBeside(state, enemy);
    if (hazard && hazard.x === nx && hazard.y === ny) {
      log.push('You shove the ' + enemy.name + ' into the ' + hazard.name + '. It does not come back.');
      removeEnemy(region, enemy);
      if (enemy.kind === 'beast') questBeastDriven(state);
    } else if (canStand(state, nx, ny)) {
      enemy.x = nx;
      enemy.y = ny;
      enemy.staggered = true;
      log.push('You shove the ' + enemy.name + ' back. It staggers and loses its footing.');
    } else {
      enemy.hp -= 2;
      enemy.staggered = true;
      log.push('No room to shove — you slam the ' + enemy.name + ' against the rock for 2.');
      if (enemy.hp <= 0) {
        log.push('The ' + enemy.name + ' falls.');
        removeEnemy(region, enemy);
      }
    }
  } else if (choiceKey === '3') {
    player.stamina -= 1;
    const step = stepFrom(state, enemy);
    const beyondX = enemy.x + step.dx;
    const beyondY = enemy.y + step.dy;
    if (rng.next() < 0.7 && canStand(state, beyondX, beyondY)) {
      player.x = beyondX;
      player.y = beyondY;
      log.push('Feint! You slip past the ' + enemy.name + ' untouched.');
    } else {
      player.hp -= enemy.dmg;
      log.push('The feint fails — the ' + enemy.name + ' catches you for ' + enemy.dmg + '.');
      enemy.acted = true;
    }
  }
  return log;
}

function questBeastDriven(state) {
  if (state.quest.kind === 'beast' && !state.quest.done) {
    state.quest.progress = 1;
    state.quest.done = true;
  }
}

function removeEnemy(region, enemy) {
  const i = region.enemies.indexOf(enemy);
  if (i !== -1) region.enemies.splice(i, 1);
}

// Can a creature stand on this tile? (Chasm counts only with a Rope, and
// nothing stands in meltwater.)
function canStand(state, x, y) {
  const region = state.regions[state.regionIndex];
  if (x < 1 || y < 1 || x > region.tiles[0].length - 2 || y > region.tiles.length - 2) return false;
  const ch = region.tiles[y][x];
  if (ch === TILES.rock || ch === TILES.pine || ch === TILES.fallen || ch === TILES.collapsed) return false;
  if (ch === TILES.water) return false;
  if (ch === TILES.chasm) return state.player.gear.includes('rope');
  if (region.enemies.some((e) => e.x === x && e.y === y)) return false;
  if (state.player.x === x && state.player.y === y) return false;
  return true;
}

// Enemy turn: each creature takes its turn after the player's. Returns log lines.
export function enemyTurn(state, rng) {
  const region = state.regions[state.regionIndex];
  const player = state.player;
  const log = [];
  for (const enemy of region.enemies.slice()) {
    if (enemy.acted) {
      enemy.acted = false;
      continue;
    }
    if (enemy.staggered) {
      enemy.staggered = false;
      log.push('The ' + enemy.name + ' shakes off its stagger.');
      continue;
    }
    const dist = Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y);
    if (dist === 1) {
      player.hp -= enemy.dmg;
      if (enemy.kind === 'wraith') {
        player.stamina = Math.max(0, player.stamina - 2);
        log.push('The wind-wraith strikes for ' + enemy.dmg + ' and drains 2 stamina.');
      } else {
        log.push('The ' + enemy.name + ' hits you for ' + enemy.dmg + '.');
      }
      continue;
    }
    if (dist > 7) continue;
    const steps = enemy.kind === 'bat' ? randomStep(rng) : chaseStep(state, enemy, rng);
    for (let s = 0; s < Math.min(enemy.speed, steps.length); s++) {
      const [dx, dy] = steps[s];
      const nx = enemy.x + dx;
      const ny = enemy.y + dy;
      if (canStand(state, nx, ny)) {
        enemy.x = nx;
        enemy.y = ny;
      }
    }
  }
  return log;
}

function randomStep(rng) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  return [dirs[Math.floor(rng.next() * dirs.length)]];
}

function chaseStep(state, enemy, rng) {
  const player = state.player;
  const dx = Math.sign(player.x - enemy.x);
  const dy = Math.sign(player.y - enemy.y);
  const options = [];
  if (dx !== 0) options.push([dx, 0]);
  if (dy !== 0) options.push([0, dy]);
  // Prefer the axis with the bigger gap, with a little seeded wobble.
  options.sort((a, b) => {
    const da = a[0] !== 0 ? Math.abs(player.x - enemy.x) : Math.abs(player.y - enemy.y);
    const db = b[0] !== 0 ? Math.abs(player.x - enemy.x) : Math.abs(player.y - enemy.y);
    return db - da + (rng.next() - 0.5) * 0.5;
  });
  return options;
}
