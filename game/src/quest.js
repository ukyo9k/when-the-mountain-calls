// quest.js — the seed's one quest: recover a relic, break a curse, or drive
// out a beast. Each quest carries its true clue, its objective, and the
// text the panel and the endings show.

import { hashSeed } from './random.js';

export const QUEST_KINDS = ['relic', 'curse', 'beast'];

export const QUESTS = {
  relic: {
    kind: 'relic',
    title: 'Recover the Sunken Bell',
    verb: 'recover a relic',
    clue: 'TRUE CLUE — the bell sleeps where the river bends twice: at the Summit Shrine, past the white gale.',
    brief:
      'A bell forged from a fallen star lies at the Summit Shrine. ' +
      'Climb all nine regions, take it, and bring it home.',
    objective: 'Take the Sunken Bell from the Summit Shrine (region 9), then return to Base Camp.',
    doneText: 'The Sunken Bell is yours. Its note steadies your feet — now get down the mountain.',
  },
  curse: {
    kind: 'curse',
    title: 'Break the Curse of the White Owl',
    verb: 'break a curse',
    clue: 'TRUE CLUE — three cold braziers wait in the dark: the Gallery, the Ice Field, the Summit. Light all three and the owl lets go.',
    brief:
      'A white owl cursed this pass: every climber forgets the way home. ' +
      'Light the three braziers in regions 5, 7 and 9 to break it.',
    objective: 'Light the braziers in regions 5, 7 and 9 (step onto one to light it), then return to Base Camp.',
    doneText: 'The third flame catches. Somewhere above, the white owl folds its wings and lets the pass go.',
  },
  beast: {
    kind: 'beast',
    title: 'Drive Out Gorm the Hollow',
    verb: 'drive out a beast',
    clue: 'TRUE CLUE — Gorm dens at the Summit Shrine and fears the meltwater: drive it into the pools and it will not return.',
    brief:
      'Gorm the Hollow has claimed the Summit Shrine and takes a toll of every climber. ' +
      'Drive it out — by the pick, or by the water.',
    objective: 'Drive Gorm the Hollow from the Summit Shrine (region 9), then return to Base Camp.',
    doneText: 'Gorm is gone from the shrine, driven off the mountain. The pass is yours again — now walk it home.',
  },
};

// One quest per seed, picked by the seed's hash.
export function questForSeed(seedText) {
  const kind = QUEST_KINDS[hashSeed(seedText + '|quest') % QUEST_KINDS.length];
  return { ...QUESTS[kind], progress: 0, needed: kind === 'curse' ? 3 : 1, done: false };
}

// Progress text for the panel, e.g. "Braziers lit 2/3" or "Bell: not yet taken".
export function questProgressText(quest) {
  if (quest.done) return 'DONE — return to Base Camp';
  if (quest.kind === 'curse') return 'Braziers lit ' + quest.progress + '/' + quest.needed;
  if (quest.kind === 'relic') return quest.progress > 0 ? 'Bell taken — return home' : 'Bell not yet taken';
  return quest.progress > 0 ? 'Gorm driven out — return home' : 'Gorm still holds the shrine';
}

// The run's ending line for the death screen, by how far the run got.
export function deathLine(state) {
  const region = state.regions[state.regionIndex];
  const lines = [
    'The mountain keeps you. Your pack is found in the spring, your name carved at Base Camp.',
    'The pass does not forgive a tired step. The mountain keeps you.',
    'Snow covers the trail behind you. The mountain keeps you.',
  ];
  return (
    lines[state.turns % lines.length] +
    ' You fell in region ' +
    (state.regionIndex + 1) +
    ' of 9 — ' +
    region.name +
    ' — on turn ' +
    state.turns +
    '.'
  );
}

export function winLine(state) {
  return (
    'You came down alive. Nine regions, the quest settled, and the mountain behind you. ' +
    'Base Camp lights its fires for ' +
    state.player.name +
    ' — ' +
    state.turns +
    ' turns on the pass.'
  );
}
