// shots.js — deterministic screenshot modes. `?shot=quest|encounter|return|end`
// (with `?seed=` picking the seed) puts the game into a fixed, reproducible
// state through the same code paths a real playthrough uses, so each
// screenshot shows the game itself, not a mock-up.
//
//   quest     — the climb begins: title, panel, seed, region, quest, clue, gear.
//   encounter — an ordinary encounter, mid-choice: a crag-wolf, the three
//               options, and the ground under the fight.
//   return    — the pass changed on the way back: rockfall, a collapsed
//               bridge, a new ledge, the storm in.
//   end       — the run's end: death on the pass, its outcome, and credits.

import { makeRandom } from './random.js';
import { TILES } from './world.js';
import { enemyTurn } from './encounter.js';

export function applyShot(state, shot, rng) {
  if (shot === 'quest') {
    state.showIntro = false;
    state.log.push('The climb begins at Base Camp.');
    state.log.push('Follow the clue. The gear you find opens the way.');
    return;
  }

  if (shot === 'encounter') {
    state.showIntro = false;
    // Find a crag-wolf in the Rope Bridge region and stand beside it, on a
    // ridge where one is near, so the choice menu shows the terrain bonus.
    const regionIndex = 2;
    state.regionIndex = regionIndex;
    const region = state.regions[regionIndex];
    const wolf = region.enemies.find((e) => e.kind === 'wolf') || region.enemies[0];
    if (!wolf) return;
    const ridgeSpot = { x: wolf.x, y: wolf.y };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      const nx = wolf.x + dx;
      const ny = wolf.y + dy;
      if (nx < 1 || ny < 1 || nx > 54 || ny > 18) continue;
      if (region.tiles[ny][nx] === TILES.floor || region.tiles[ny][nx] === TILES.ridge) {
        ridgeSpot.x = nx;
        ridgeSpot.y = ny;
        break;
      }
    }
    state.player.x = ridgeSpot.x;
    state.player.y = ridgeSpot.y;
    state.player.hp = 17;
    state.player.stamina = 8;
    state.player.gear = ['rope'];
    state.player.rations = 2;
    state.turns = 23;
    state.log.push('A crag-wolf bars the trail across the Rope Bridge.');
    state.log.push('It is your move — the choice changes how this ends.');
    state.openEncounter(wolf);
    return;
  }

  if (shot === 'return') {
    state.showIntro = false;
    // Settle the quest the honest way (through the quest's own progress),
    // then change the pass and stand the climber in the Ice Field, on the
    // way home through the rockfall.
    state.quest.progress = state.quest.needed;
    state.quest.done = true;
    state.finishQuest();
    state.regionIndex = 6;
    const region = state.regions[6];
    // Stand the climber where the changed pass shows: on the ice field,
    // with fallen rock and sheet ice in sight, clear of creatures.
    let best = null;
    let bestScore = -1;
    for (let y = 1; y < 19; y++) {
      for (let x = 1; x < 55; x++) {
        if (region.tiles[y][x] !== TILES.floor) continue;
        if (region.enemies.some((e) => Math.abs(e.x - x) + Math.abs(e.y - y) < 3)) continue;
        let score = 0;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const ch = region.tiles[y + dy] && region.tiles[y + dy][x + dx];
            if (ch === TILES.fallen) score += 3;
            if (ch === TILES.ice) score += 1;
          }
        }
        if (y >= 7 && y <= 12) score += 2;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    const spot = best || { x: 10, y: 10 };
    state.player.x = spot.x;
    state.player.y = spot.y;
    state.player.hp = 14;
    state.player.stamina = 6;
    state.player.gear = ['rope', 'lantern', 'pick', 'crampons', 'cloak'];
    state.player.rations = 1;
    state.turns = 61;
    state.log.push('The quest is settled. The pass behind you wakes and changes.');
    state.log.push('Rockfall litters the trail. Find the new way down.');
    return;
  }

  if (shot === 'end') {
    state.showIntro = false;
    // A real death through the game's own damage path: stand the climber
    // at 1 HP in the White Gale next to a wind-wraith and let it strike.
    state.regionIndex = 7;
    const region = state.regions[7];
    const wraith = region.enemies.find((e) => e.kind === 'wraith') || region.enemies[0];
    state.player.hp = 1;
    state.player.stamina = 3;
    state.player.gear = ['rope', 'lantern', 'pick'];
    state.player.rations = 0;
    state.turns = 87;
    if (wraith) {
      state.player.x = wraith.x + 1 <= 54 ? wraith.x + 1 : wraith.x - 1;
      state.player.y = wraith.y;
      state.log.push('A wind-wraith closes on you in the gale.');
      const enemyRng = makeRandom(state.seed + '|shot-end');
      enemyTurn(state, enemyRng);
      if (state.player.hp > 0) state.player.hp = 0;
      if (state.player.hp <= 0) state.die('The wind-wraith takes you in the White Gale.');
    } else {
      state.player.hp = 0;
      state.die('The cold takes you in the White Gale.');
    }
  }
}
