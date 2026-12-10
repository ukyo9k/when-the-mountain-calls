// input.js — keyboard and mouse input for the game. One keypress is one
// turn: the player acts, then the creatures act. The game itself owns the
// rules; this file only translates keys and clicks into intents.

const MOVE_KEYS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
  W: [0, -1],
  S: [0, 1],
  A: [-1, 0],
  D: [1, 0],
  k: [0, -1],
  j: [0, 1],
  h: [-1, 0],
  l: [1, 0],
  K: [0, -1],
  J: [0, 1],
  H: [-1, 0],
  L: [1, 0],
};

// Wire up the page's keyboard and mouse. `game` is the object main.js
// returns: { keyIntent(kind, data), clickTile(x, y), clickChoice(key) }.
export function bindInput(game) {
  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) {
      event.preventDefault();
    }
    if (MOVE_KEYS[key]) {
      game.keyIntent('move', MOVE_KEYS[key]);
      return;
    }
    if (key === '.' || key === '5') {
      game.keyIntent('wait');
      return;
    }
    if (key === 'e' || key === 'E') {
      game.keyIntent('eat');
      return;
    }
    if (key === ' ' || key === 'Enter') {
      game.keyIntent('interact');
      return;
    }
    if (key === 'r' || key === 'R') {
      game.keyIntent('restart');
      return;
    }
    if (key === 'Escape') {
      game.keyIntent('escape');
      return;
    }
    if (key === '1' || key === '2' || key === '3') {
      game.keyIntent('choice', key);
      return;
    }
    game.keyIntent('any');
  });

  // Clicking a map tile steps toward it; clicking an adjacent creature
  // opens the encounter; clicking a choice in the encounter box picks it.
  document.getElementById('map').addEventListener('click', (event) => {
    const span = event.target.closest('span');
    if (!span) return;
    const pre = document.getElementById('map');
    const spans = Array.from(pre.querySelectorAll('span'));
    const index = spans.indexOf(span);
    if (index < 0) return;
    const cols = pre.textContent.split('\n')[0].length || 56;
    const x = index % cols;
    const y = Math.floor(index / cols);
    game.clickTile(x, y);
  });

  document.getElementById('encounter').addEventListener('click', (event) => {
    const opt = event.target.closest('[data-choice]');
    if (opt) game.clickChoice(opt.getAttribute('data-choice'));
  });
}
