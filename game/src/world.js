// world.js — builds the seeded mountain pass: nine connected regions, their
// terrain, gear, creatures and quest features, and the changed pass the
// adventurer finds on the way back down.

import { makeRandom } from './random.js';

export const WIDTH = 56;
export const HEIGHT = 20;

// Tile glyphs. '#' and 'T' block movement; '=' is a chasm (crossable only
// with a Rope, or over a bridge); '~' is meltwater (blocks, and anything
// shoved into it is lost); ':' is sheet ice (slippery without Crampons);
// '*' is fallen rock from the changed pass; 'x' is a collapsed bridge.
export const TILES = {
  rock: '#',
  floor: '.',
  snow: ',',
  pine: 'T',
  chasm: '=',
  water: '~',
  ice: ':',
  ridge: '^',
  fallen: '*',
  collapsed: 'x',
  exitUp: '<',
  exitDown: '>',
  hut: 'H',
  shrine: 'S',
  brazierUnlit: 'u',
  brazierLit: 'U',
};

export const REGION_NAMES = [
  'Base Camp',
  'Pine Hollow',
  'The Rope Bridge',
  'Shrine Steps',
  'The Dark Gallery',
  'The Frozen Cache',
  'The Ice Field',
  'The White Gale',
  'The Summit Shrine',
];

// The gear that gates danger, in the order the pass hands it out.
export const GEAR = {
  rope: { key: 'rope', glyph: 'R', name: 'Rope', blurb: 'cross chasms' },
  lantern: { key: 'lantern', glyph: 'L', name: 'Lantern', blurb: 'see in the dark' },
  pick: { key: 'pick', glyph: 'P', name: 'Ice Pick', blurb: '+2 strike damage' },
  crampons: { key: 'crampons', glyph: 'n', name: 'Crampons', blurb: 'walk sheet ice' },
  cloak: { key: 'cloak', glyph: 'K', name: 'Warm Cloak', blurb: 'stand in the gale' },
};

export const ENEMY_KINDS = {
  wolf: { glyph: 'w', name: 'crag-wolf', hp: 6, dmg: 2, speed: 2, blurb: 'fast, hunts in pairs' },
  mite: { glyph: 'm', name: 'stone-mite', hp: 10, dmg: 1, speed: 1, blurb: 'slow, armoured' },
  bat: { glyph: 'b', name: 'cave-bat', hp: 4, dmg: 1, speed: 2, blurb: 'erratic, hard to pin down' },
  wraith: { glyph: 'W', name: 'wind-wraith', hp: 8, dmg: 3, speed: 1, blurb: 'drains your stamina' },
  beast: { glyph: 'G', name: 'Gorm the Hollow', hp: 14, dmg: 4, speed: 1, blurb: 'the beast of the summit' },
};

function emptyTiles() {
  const tiles = [];
  for (let y = 0; y < HEIGHT; y++) {
    const row = [];
    for (let x = 0; x < WIDTH; x++) {
      row.push(x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1 ? TILES.rock : TILES.floor);
    }
    tiles.push(row);
  }
  return tiles;
}

function inBounds(x, y) {
  return x > 0 && y > 0 && x < WIDTH - 1 && y < HEIGHT - 1;
}

function blockingTile(ch) {
  return ch === TILES.rock || ch === TILES.pine || ch === TILES.fallen || ch === TILES.collapsed;
}

// Breadth-first search over walkable tiles (chasm and water count as
// walkable here only when the caller says so). Returns a Set of "x,y".
function reachable(tiles, sx, sy, canCrossChasm) {
  const seen = new Set([sx + ',' + sy]);
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const key = nx + ',' + ny;
      if (seen.has(key)) continue;
      const ch = tiles[ny][nx];
      if (blockingTile(ch)) continue;
      if (ch === TILES.chasm && !canCrossChasm) continue;
      if (ch === TILES.water) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

// Carve an L-shaped corridor of floor between two points.
function carveCorridor(tiles, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  while (x !== x1) {
    tiles[y][x] = TILES.floor;
    x += x1 > x ? 1 : -1;
  }
  while (y !== y1) {
    tiles[y][x] = TILES.floor;
    y += y1 > y ? 1 : -1;
  }
  tiles[y][x] = TILES.floor;
}

// Pick a random interior floor tile that is not on the given exclusion list.
function freeFloor(rng, tiles, exclude) {
  for (let tries = 0; tries < 400; tries++) {
    const x = rng.int(1, WIDTH - 2);
    const y = rng.int(1, HEIGHT - 2);
    if (tiles[y][x] !== TILES.floor) continue;
    if (exclude.has(x + ',' + y)) continue;
    return { x, y };
  }
  return null;
}

function buildRegion(index, rng, quest) {
  const tiles = emptyTiles();
  const region = {
    index,
    name: REGION_NAMES[index],
    tiles,
    items: [],
    enemies: [],
    features: {},
    dark: index === 4,
    icy: index === 6,
    storm: index === 7,
    changed: false,
    entry: { x: 1, y: Math.floor(HEIGHT / 2) },
    exit: { x: WIDTH - 2, y: Math.floor(HEIGHT / 2) },
    path: new Set(),
    bridgeY: null,
    chasmX: null,
  };

  // Entry and exit stairs sit on the west and east edges.
  region.entry.y = rng.int(4, HEIGHT - 5);
  region.exit.y = rng.int(4, HEIGHT - 5);
  tiles[region.entry.y][1] = TILES.exitUp;
  tiles[region.exit.y][WIDTH - 2] = TILES.exitDown;

  // Scatter terrain. Pines and rocks block; snow and ridges do not.
  const scatter = (glyph, count) => {
    for (let i = 0; i < count; i++) {
      const spot = freeFloor(rng, tiles, new Set());
      if (spot) tiles[spot.y][spot.x] = glyph;
    }
  };
  scatter(TILES.pine, 12 + rng.int(0, 5));
  scatter(TILES.rock, 14 + rng.int(0, 6));
  scatter(TILES.snow, 16);
  scatter(TILES.ridge, 5);

  // Meltwater pools.
  for (let i = 0; i < 2; i++) {
    const spot = freeFloor(rng, tiles, new Set());
    if (!spot) continue;
    tiles[spot.y][spot.x] = TILES.water;
    if (inBounds(spot.x + 1, spot.y) && tiles[spot.y][spot.x + 1] === TILES.floor) {
      tiles[spot.y][spot.x + 1] = TILES.water;
    }
  }

  // Region 3: a chasm band with a single rope bridge across it.
  if (index === 2) {
    const chasmX = 27;
    region.chasmX = chasmX;
    region.bridgeY = rng.int(5, HEIGHT - 6);
    for (let y = 1; y < HEIGHT - 1; y++) {
      tiles[y][chasmX] = TILES.chasm;
      tiles[y][chasmX + 1] = TILES.chasm;
    }
    tiles[region.bridgeY][chasmX] = TILES.floor;
    tiles[region.bridgeY][chasmX + 1] = TILES.floor;
  }

  // Region 7: a sheet-ice field across the middle of the map.
  if (index === 6) {
    for (let y = 7; y <= 12; y++) {
      for (let x = 18; x <= 38; x++) {
        if (tiles[y][x] === TILES.floor) tiles[y][x] = TILES.ice;
      }
    }
  }

  // Guarantee entry can reach exit (crossing the chasm counts once the
  // adventurer carries a Rope; the bridge is floor either way).
  const seen = reachable(tiles, 1, region.entry.y, true);
  if (!seen.has((WIDTH - 2) + ',' + region.exit.y)) {
    carveCorridor(tiles, 1, region.entry.y, WIDTH - 2, region.exit.y);
  }
  // Remember the shortest entry-to-exit route as the region's "path": the
  // pass change may litter rockfall anywhere except on this route, so the
  // way through always stays open.
  region.path = shortestPath(tiles, 1, region.entry.y, WIDTH - 2, region.exit.y);

  // Gear caches, handed out just before the danger that needs them.
  const gearSpots = { 1: 'rope', 3: 'lantern', 2: 'pick', 5: 'crampons', 6: 'cloak' };
  if (gearSpots[index]) {
    const spot = freeFloor(rng, tiles, new Set([region.entry.x + ',' + region.entry.y]));
    if (spot) {
      const gear = GEAR[gearSpots[index]];
      region.items.push({ x: spot.x, y: spot.y, kind: 'gear', gear: gear.key, glyph: gear.glyph, name: gear.name });
    }
  }
  // Rations are scattered through the pass.
  for (let i = 0; i < 2; i++) {
    const spot = freeFloor(rng, tiles, new Set());
    if (spot) region.items.push({ x: spot.x, y: spot.y, kind: 'ration', glyph: 'f', name: 'Rations' });
  }

  // Creatures. Region 9 holds the beast only on the beast quest.
  const spawnTable = [
    [], // 0 Base Camp: quiet
    ['wolf', 'wolf'],
    ['wolf', 'mite'],
    ['mite', 'wolf'],
    ['bat', 'bat', 'mite'],
    ['mite', 'wolf', 'bat'],
    ['wolf', 'wraith'],
    ['wraith', 'wolf', 'wraith'],
    quest.kind === 'beast' ? ['beast'] : ['wraith', 'mite'],
  ];
  const kinds = spawnTable[index] || [];
  let id = 0;
  for (const kind of kinds) {
    const spot = freeFloor(rng, tiles, new Set());
    if (!spot) continue;
    const base = ENEMY_KINDS[kind];
    region.enemies.push({
      id: index + '-' + (id++),
      kind,
      glyph: base.glyph,
      name: base.name,
      x: spot.x,
      y: spot.y,
      hp: base.hp,
      maxHp: base.hp,
      dmg: base.dmg,
      speed: base.speed,
      blurb: base.blurb,
      staggered: false,
    });
  }

  // Quest features.
  if (index === 8) {
    const sx = WIDTH - 6;
    const sy = 3;
    tiles[sy][sx] = TILES.shrine;
    region.features.shrine = { x: sx, y: sy };
    if (quest.kind === 'relic') {
      region.items.push({ x: sx, y: sy + 2, kind: 'relic', glyph: 'O', name: 'the Sunken Bell' });
    }
    if (quest.kind === 'beast') {
      const beast = region.enemies.find((e) => e.kind === 'beast');
      if (beast) {
        beast.x = sx;
        beast.y = sy + 3;
      }
    }
  }
  if (quest.kind === 'curse' && [4, 6, 8].includes(index)) {
    const spot = freeFloor(rng, tiles, new Set());
    if (spot) {
      tiles[spot.y][spot.x] = TILES.brazierUnlit;
      region.features.brazier = { x: spot.x, y: spot.y, lit: false };
    }
  }
  return region;
}

// Breadth-first shortest path from (sx, sy) to (tx, ty) over tiles a
// climber with a Rope can cross. Returns a Set of "x,y" along the route.
function shortestPath(tiles, sx, sy, tx, ty) {
  const parent = new Map();
  const start = sx + ',' + sy;
  parent.set(start, null);
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const key = nx + ',' + ny;
      if (parent.has(key)) continue;
      const ch = tiles[ny][nx];
      if (blockingTile(ch)) continue;
      if (ch === TILES.water) continue;
      parent.set(key, x + ',' + y);
      queue.push([nx, ny]);
    }
  }
  const path = new Set();
  let cur = tx + ',' + ty;
  if (!parent.has(cur)) return path;
  while (cur !== null) {
    path.add(cur);
    cur = parent.get(cur);
  }
  return path;
}

// Build all nine regions from one seed.
export function buildWorld(seedText, quest) {
  const rng = makeRandom(seedText + '|world');
  const regions = [];
  for (let i = 0; i < 9; i++) regions.push(buildRegion(i, rng, quest));
  return regions;
}

// The pass changes behind the adventurer once the quest is settled:
// rockfall litters the trail, the rope bridge collapses and a new ledge is
// cut, the storm comes in, and stirred beasts move into the regions.
export function changePass(regions, seedText) {
  const rng = makeRandom(seedText + '|change');
  for (const region of regions) {
    if (region.changed) continue;
    region.changed = true;
    // Fallen rock on floor that is NOT on the carved path, so the way
    // through always stays open.
    let placed = 0;
    for (let tries = 0; tries < 200 && placed < 8; tries++) {
      const x = rng.int(1, WIDTH - 2);
      const y = rng.int(1, HEIGHT - 2);
      if (region.tiles[y][x] !== TILES.floor) continue;
      if (region.path.has(x + ',' + y)) continue;
      if (region.items.some((it) => it.x === x && it.y === y)) continue;
      region.tiles[y][x] = TILES.fallen;
      placed++;
    }
    // The rope bridge in region 3 collapses; a new ledge is cut three
    // rows away, across open floor on both sides.
    if (region.index === 2 && region.chasmX !== null) {
      const cx = region.chasmX;
      const oldY = region.bridgeY;
      region.tiles[oldY][cx] = TILES.collapsed;
      region.tiles[oldY][cx + 1] = TILES.collapsed;
      let newY = oldY + 3;
      if (newY > HEIGHT - 3) newY = oldY - 3;
      region.tiles[newY][cx] = TILES.floor;
      region.tiles[newY][cx + 1] = TILES.floor;
      // Clear the approach on both sides so the ledge is reachable.
      region.tiles[newY][cx - 1] = TILES.floor;
      region.tiles[newY][cx + 2] = TILES.floor;
      region.bridgeY = newY;
    }
    // The storm reaches every region on the way back.
    region.storm = true;
    // Stirred beasts move in: one fresh crag-wolf per region (not base camp).
    if (region.index > 0) {
      const spot = freeFloor(rng, region.tiles, new Set());
      if (spot) {
        const base = ENEMY_KINDS.wolf;
        region.enemies.push({
          id: region.index + '-stirred',
          kind: 'wolf',
          glyph: base.glyph,
          name: 'stirred ' + base.name,
          x: spot.x,
          y: spot.y,
          hp: base.hp,
          maxHp: base.hp,
          dmg: base.dmg,
          speed: base.speed,
          blurb: base.blurb,
          staggered: false,
        });
      }
    }
  }
}
