'use strict';
/*
 * Blocky Rush — a tiny voxel sandbox.
 * The whole island lives in one flat Uint8Array and is rendered as a single
 * merged BufferGeometry (only exposed faces), rebuilt whenever a block
 * changes. First-person controls with AABB-vs-voxel collision.
 */

// ---------------------------------------------------------------- blocks ---

var AIR = 0;
var GRASS = 1;
var DIRT = 2;
var STONE = 3;
var WOOD = 4;
var LEAVES = 5;

var HOTBAR = [
  { type: GRASS, name: 'Grass' },
  { type: DIRT, name: 'Dirt' },
  { type: STONE, name: 'Stone' },
  { type: WOOD, name: 'Wood' },
  { type: LEAVES, name: 'Leaves' }
];

// Base colours per block type; grass and wood get a different top/bottom.
var BLOCK_COLORS = {};
BLOCK_COLORS[GRASS] = { top: 0x5fae43, side: 0x7d9b47, bottom: 0x8a5f3c };
BLOCK_COLORS[DIRT] = { top: 0x8a5f3c, side: 0x8a5f3c, bottom: 0x8a5f3c };
BLOCK_COLORS[STONE] = { top: 0x8d8d93, side: 0x8d8d93, bottom: 0x8d8d93 };
BLOCK_COLORS[WOOD] = { top: 0x9a7d4f, side: 0x6e5233, bottom: 0x9a7d4f };
BLOCK_COLORS[LEAVES] = { top: 0x3f7d33, side: 0x3f7d33, bottom: 0x356b2b };

// Cube faces: normal direction, the 4 corners of the face, and a flat shade
// so the sides read as 3D without textures. Corner order matters (winding).
var FACES = [
  { dir: [-1, 0, 0], shade: 0.78, corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]] },
  { dir: [1, 0, 0], shade: 0.78, corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]] },
  { dir: [0, -1, 0], shade: 0.55, corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { dir: [0, 0, -1], shade: 0.88, corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, 0, 1], shade: 0.88, corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] }
];

// ----------------------------------------------------------------- world ---

var SX = 32; // island width  (x)
var SY = 24; // world height  (y)
var SZ = 32; // island depth  (z)

var world = new Uint8Array(SX * SY * SZ);

function blockIndex(x, y, z) { return (y * SZ + z) * SX + x; }

function inBounds(x, y, z) {
  return x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
}

function getBlock(x, y, z) {
  return inBounds(x, y, z) ? world[blockIndex(x, y, z)] : AIR;
}

function setBlock(x, y, z, type) {
  if (inBounds(x, y, z)) world[blockIndex(x, y, z)] = type;
}

// Small seeded RNG so "New island" worlds are reproducible per seed.
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terrainHeight(x, z) {
  var dx = x - (SX - 1) / 2;
  var dz = z - (SZ - 1) / 2;
  var dist = Math.sqrt(dx * dx + dz * dz) / (SX / 2);
  var h = 6
    + Math.sin(x * 0.35) * 1.3
    + Math.cos(z * 0.32) * 1.3
    + Math.sin((x + z) * 0.16) * 1.1;
  var fall = Math.max(0, dist - 0.62);
  h -= fall * fall * 26; // island edges slope away into the sky
  return Math.max(1, Math.min(SY - 5, Math.floor(h)));
}

function topSolidY(x, z) {
  for (var y = SY - 1; y >= 0; y--) {
    if (getBlock(x, y, z) !== AIR) return y;
  }
  return 0;
}

function generateWorld(seed) {
  var rand = mulberry32(seed);
  world = new Uint8Array(SX * SY * SZ);
  var x, y, z, i;

  // Terrain: grass on top, two dirt under it, stone below that.
  for (x = 0; x < SX; x++) {
    for (z = 0; z < SZ; z++) {
      var h = terrainHeight(x, z);
      for (y = 0; y <= h; y++) {
        var t = STONE;
        if (y === h) t = GRASS;
        else if (y >= h - 2) t = DIRT;
        setBlock(x, y, z, t);
      }
    }
  }

  // A few stone boulders sitting on the surface.
  for (i = 0; i < 7; i++) {
    var bx = 3 + Math.floor(rand() * (SX - 6));
    var bz = 3 + Math.floor(rand() * (SZ - 6));
    var by = topSolidY(bx, bz) + 1;
    setBlock(bx, by, bz, STONE);
    if (rand() < 0.4) setBlock(bx, by + 1, bz, STONE);
  }

  // Blocky trees: wood trunk, leaves canopy.
  var treeSpots = [];
  var trees = 0;
  var guard = 0;
  while (trees < 7 && guard++ < 80) {
    var tx = 3 + Math.floor(rand() * (SX - 6));
    var tz = 3 + Math.floor(rand() * (SZ - 6));
    var cdx = tx - SX / 2, cdz = tz - SZ / 2;
    if (cdx * cdx + cdz * cdz < 9) continue; // keep the spawn clearing open
    var tooClose = false;
    for (i = 0; i < treeSpots.length; i++) {
      var sx = treeSpots[i][0] - tx, sz = treeSpots[i][1] - tz;
      if (sx * sx + sz * sz < 10) { tooClose = true; break; }
    }
    if (tooClose) continue;
    treeSpots.push([tx, tz]);
    trees++;

    var ground = topSolidY(tx, tz);
    var trunkH = 3 + Math.floor(rand() * 2);
    var top = ground + trunkH;
    var lx, lz, ly;
    // Two 3x3 canopy layers with the corners randomly nibbled away.
    for (ly = top - 1; ly <= top; ly++) {
      for (lx = tx - 1; lx <= tx + 1; lx++) {
        for (lz = tz - 1; lz <= tz + 1; lz++) {
          var corner = Math.abs(lx - tx) === 1 && Math.abs(lz - tz) === 1;
          if (corner && rand() < 0.5) continue;
          if (getBlock(lx, ly, lz) === AIR) setBlock(lx, ly, lz, LEAVES);
        }
      }
    }
    // Plus-shaped cap.
    setBlock(tx, top + 1, tz, LEAVES);
    setBlock(tx + 1, top + 1, tz, LEAVES);
    setBlock(tx - 1, top + 1, tz, LEAVES);
    setBlock(tx, top + 1, tz + 1, LEAVES);
    setBlock(tx, top + 1, tz - 1, LEAVES);
    // Trunk last so it overwrites the canopy centre.
    for (y = ground + 1; y <= top; y++) setBlock(tx, y, tz, WOOD);
  }
}

// -------------------------------------------------------------- rendering ---

var container = document.getElementById('scene');
var scene = new THREE.Scene();
var SKY = new THREE.Color(0x87ceeb);
scene.background = SKY;
scene.fog = new THREE.Fog(0x87ceeb, 42, 115);

var camera = new THREE.PerspectiveCamera(75, 1, 0.1, 300);
camera.rotation.order = 'YXZ';

var renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

var hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a5a, 1.05);
scene.add(hemi);
var sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(30, 55, 20);
scene.add(sun);

var worldMesh = new THREE.Mesh(
  new THREE.BufferGeometry(),
  new THREE.MeshLambertMaterial({ vertexColors: true })
);
scene.add(worldMesh);

// Wireframe box that outlines the block you are aiming at.
var highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x1c1c1c })
);
highlight.visible = false;
scene.add(highlight);

// Drifting blocky clouds, purely decorative.
var clouds = new THREE.Group();
(function makeClouds() {
  var mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  var rand = mulberry32(20240270);
  for (var i = 0; i < 10; i++) {
    var w = 3 + rand() * 5;
    var d = 2 + rand() * 3;
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), mat);
    m.position.set(rand() * 44 - 6, 20 + rand() * 4, rand() * 44 - 6);
    clouds.add(m);
  }
})();
scene.add(clouds);

function blockShade(x, y, z) {
  // Deterministic per-block brightness wobble so flat colours feel textured.
  var n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return 0.93 + (n - Math.floor(n)) * 0.07;
}

function buildWorldGeometry() {
  var positions = [];
  var normals = [];
  var colors = [];
  var indices = [];
  var color = new THREE.Color();
  var x, y, z, f, c;

  for (y = 0; y < SY; y++) {
    for (z = 0; z < SZ; z++) {
      for (x = 0; x < SX; x++) {
        var type = getBlock(x, y, z);
        if (type === AIR) continue;
        var def = BLOCK_COLORS[type];
        var wobble = blockShade(x, y, z);
        for (f = 0; f < FACES.length; f++) {
          var face = FACES[f];
          var nx = x + face.dir[0];
          var ny = y + face.dir[1];
          var nz = z + face.dir[2];
          if (getBlock(nx, ny, nz) !== AIR) continue; // hidden face, skip it
          var hex = face.dir[1] === 1 ? def.top : (face.dir[1] === -1 ? def.bottom : def.side);
          color.setHex(hex).multiplyScalar(face.shade * wobble);
          var ndx = positions.length / 3;
          for (c = 0; c < face.corners.length; c++) {
            var corner = face.corners[c];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.dir[0], face.dir[1], face.dir[2]);
            colors.push(color.r, color.g, color.b);
          }
          indices.push(ndx, ndx + 1, ndx + 2, ndx + 2, ndx + 1, ndx + 3);
        }
      }
    }
  }

  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

var blockCountEl = document.getElementById('blockCount');

function countBlocks() {
  var n = 0;
  for (var i = 0; i < world.length; i++) if (world[i] !== AIR) n++;
  return n;
}

function rebuildWorld() {
  var old = worldMesh.geometry;
  worldMesh.geometry = buildWorldGeometry();
  old.dispose();
  blockCountEl.textContent = String(countBlocks());
}

// ---------------------------------------------------------------- player ---

var HALF = 0.3;      // player half width
var HEIGHT = 1.8;    // player height
var EYE = 1.62;      // eye height above the feet
var SPEED = 5.6;     // walk speed, blocks per second
var GRAVITY = 26;
var JUMP = 8.8;
var REACH = 6;

var player = {
  pos: new THREE.Vector3(SX / 2 + 0.5, 12, SZ / 2 + 0.5), // feet position
  vel: new THREE.Vector3(),
  onGround: false
};
var spawnPoint = player.pos.clone();

var yaw = Math.PI * 0.25;
var pitch = -0.15;
var locked = false;
var started = false;
var keys = {};

function respawn() {
  var sx = Math.floor(SX / 2);
  var sz = Math.floor(SZ / 2);
  spawnPoint.set(sx + 0.5, topSolidY(sx, sz) + 1, sz + 0.5);
  player.pos.copy(spawnPoint);
  player.vel.set(0, 0, 0);
}

function playerOverlapsCell(cx, cy, cz) {
  return cx + 1 > player.pos.x - HALF && cx < player.pos.x + HALF &&
         cy + 1 > player.pos.y && cy < player.pos.y + HEIGHT &&
         cz + 1 > player.pos.z - HALF && cz < player.pos.z + HALF;
}

function moveAxis(axis, delta) {
  if (delta === 0) return;
  var EPS = 0.001;
  player.pos[axis] += delta;

  var minX = player.pos.x - HALF, maxX = player.pos.x + HALF;
  var minY = player.pos.y, maxY = player.pos.y + HEIGHT;
  var minZ = player.pos.z - HALF, maxZ = player.pos.z + HALF;

  var x0 = Math.floor(minX), x1 = Math.floor(maxX);
  var y0 = Math.floor(minY), y1 = Math.floor(maxY);
  var z0 = Math.floor(minZ), z1 = Math.floor(maxZ);
  var bx, by, bz;

  for (bx = x0; bx <= x1; bx++) {
    for (by = y0; by <= y1; by++) {
      for (bz = z0; bz <= z1; bz++) {
        if (getBlock(bx, by, bz) === AIR) continue;
        if (bx + 1 <= minX || bx >= maxX || by + 1 <= minY || by >= maxY || bz + 1 <= minZ || bz >= maxZ) continue;
        // Overlapping a solid block: push back out along the moved axis.
        if (axis === 'x') {
          player.pos.x = delta > 0 ? bx - HALF - EPS : bx + 1 + HALF + EPS;
        } else if (axis === 'z') {
          player.pos.z = delta > 0 ? bz - HALF - EPS : bz + 1 + HALF + EPS;
        } else {
          if (delta > 0) {
            player.pos.y = by - HEIGHT - EPS;
          } else {
            player.pos.y = by + 1;
            player.onGround = true;
          }
          player.vel.y = 0;
        }
        return; // one correction per axis per step is enough at our speeds
      }
    }
  }
}

function stepPhysics(dt) {
  // Wish direction from the keys, rotated by the view yaw.
  var forward = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  var strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  var sin = Math.sin(yaw), cos = Math.cos(yaw);
  var wx = (-sin * forward + cos * strafe);
  var wz = (-cos * forward - sin * strafe);
  var len = Math.sqrt(wx * wx + wz * wz);
  if (len > 0) { wx /= len; wz /= len; }
  player.vel.x = wx * SPEED;
  player.vel.z = wz * SPEED;

  if (keys.Space && player.onGround) {
    player.vel.y = JUMP;
    player.onGround = false;
  }
  player.vel.y -= GRAVITY * dt;
  if (player.vel.y < -28) player.vel.y = -28;

  player.onGround = false;
  moveAxis('x', player.vel.x * dt);
  moveAxis('z', player.vel.z * dt);
  moveAxis('y', player.vel.y * dt);

  if (player.pos.y < -12) respawn(); // fell off the island
}

// --------------------------------------------------------------- raycast ---

// Amanatides & Woo voxel traversal: step cell by cell along the ray and
// return the first solid block plus the face that was entered.
function raycastVoxel(origin, dir, maxDist) {
  var x = Math.floor(origin.x);
  var y = Math.floor(origin.y);
  var z = Math.floor(origin.z);
  var stepX = dir.x > 0 ? 1 : -1;
  var stepY = dir.y > 0 ? 1 : -1;
  var stepZ = dir.z > 0 ? 1 : -1;
  var tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
  var tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
  var tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;
  var tMaxX = dir.x > 0 ? (x + 1 - origin.x) * tDeltaX : (dir.x < 0 ? (origin.x - x) * tDeltaX : Infinity);
  var tMaxY = dir.y > 0 ? (y + 1 - origin.y) * tDeltaY : (dir.y < 0 ? (origin.y - y) * tDeltaY : Infinity);
  var tMaxZ = dir.z > 0 ? (z + 1 - origin.z) * tDeltaZ : (dir.z < 0 ? (origin.z - z) * tDeltaZ : Infinity);
  var nx = 0, ny = 0, nz = 0, t = 0;

  for (var i = 0; i < 256; i++) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; t = tMaxX; tMaxX += tDeltaX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY; t = tMaxY; tMaxY += tDeltaY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
    if (t > maxDist) return null;
    if (getBlock(x, y, z) !== AIR) {
      return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz };
    }
  }
  return null;
}

var aimDir = new THREE.Vector3();
var aimOrigin = new THREE.Vector3();

function currentTarget() {
  aimOrigin.copy(player.pos);
  aimOrigin.y += EYE;
  camera.getWorldDirection(aimDir);
  return raycastVoxel(aimOrigin, aimDir, REACH);
}

// ----------------------------------------------------------------- input ---

var overlay = document.getElementById('overlay');
var overlayTitle = document.getElementById('overlayTitle');
var playBtn = document.getElementById('playBtn');
var crosshair = document.getElementById('crosshair');
var canvas = renderer.domElement;

function requestLock() {
  var p = canvas.requestPointerLock();
  if (p && p.catch) p.catch(function () { /* browser cooldown, user can click again */ });
}

playBtn.addEventListener('click', requestLock);
overlay.addEventListener('click', function (e) {
  if (e.target !== playBtn) requestLock();
});

document.addEventListener('pointerlockchange', function () {
  locked = document.pointerLockElement === canvas;
  if (locked) started = true;
  overlay.classList.toggle('hidden', locked);
  crosshair.classList.toggle('hidden', !locked);
  if (!locked && started) {
    overlayTitle.textContent = 'PAUSED';
    playBtn.textContent = 'Click to continue';
  }
  keys = {};
});

document.addEventListener('mousemove', function (e) {
  if (!locked) return;
  yaw -= e.movementX * 0.0024;
  pitch -= e.movementY * 0.0024;
  var limit = Math.PI / 2 - 0.01;
  if (pitch > limit) pitch = limit;
  if (pitch < -limit) pitch = -limit;
});

document.addEventListener('keydown', function (e) {
  if (e.code === 'Space') e.preventDefault();
  keys[e.code] = true;
  if (e.code.indexOf('Digit') === 0) {
    var n = parseInt(e.code.slice(5), 10);
    if (n >= 1 && n <= HOTBAR.length) selectSlot(n - 1);
  }
});

document.addEventListener('keyup', function (e) {
  keys[e.code] = false;
});

canvas.addEventListener('mousedown', function (e) {
  if (!locked) return;
  var hit = currentTarget();
  if (!hit) return;
  if (e.button === 0) {
    setBlock(hit.x, hit.y, hit.z, AIR);
    rebuildWorld();
  } else if (e.button === 2) {
    var px = hit.x + hit.nx;
    var py = hit.y + hit.ny;
    var pz = hit.z + hit.nz;
    if (getBlock(px, py, pz) === AIR && !playerOverlapsCell(px, py, pz)) {
      setBlock(px, py, pz, HOTBAR[selected].type);
      rebuildWorld();
    }
  }
});

canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

document.addEventListener('wheel', function (e) {
  if (!locked) return;
  var next = selected + (e.deltaY > 0 ? 1 : -1);
  selectSlot((next + HOTBAR.length) % HOTBAR.length);
}, { passive: true });

// ---------------------------------------------------------------- hotbar ---

var selected = 0;
var slotEls = document.querySelectorAll('.slot');
var blockNameEl = document.getElementById('blockName');

function selectSlot(i) {
  selected = i;
  for (var s = 0; s < slotEls.length; s++) {
    slotEls[s].classList.toggle('selected', s === i);
  }
  blockNameEl.textContent = HOTBAR[i].name;
}

for (var si = 0; si < slotEls.length; si++) {
  (function (i) {
    slotEls[i].addEventListener('click', function () { selectSlot(i); });
  })(si);
}

document.getElementById('resetBtn').addEventListener('click', function () {
  generateWorld((Math.random() * 1e9) | 0);
  rebuildWorld();
  respawn();
});

// ------------------------------------------------------------------- loop ---

function resize() {
  var w = container.clientWidth || 1;
  var h = container.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

generateWorld(20261127);
rebuildWorld();
respawn();
selectSlot(0);
resize();

var clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  var dt = Math.min(clock.getDelta(), 0.05);
  var elapsed = clock.elapsedTime;

  // Clouds drift and wrap around the island.
  for (var i = 0; i < clouds.children.length; i++) {
    var cloud = clouds.children[i];
    cloud.position.x += dt * 0.45;
    if (cloud.position.x > 42) cloud.position.x = -8;
  }

  if (locked) {
    // Sub-step the physics so fast falls cannot tunnel through blocks.
    var steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    var sdt = dt / steps;
    for (var s = 0; s < steps; s++) stepPhysics(sdt);

    camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
    camera.rotation.set(pitch, yaw, 0);

    var hit = currentTarget();
    if (hit) {
      highlight.visible = true;
      highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      highlight.visible = false;
    }
  } else {
    // Slow scenic orbit behind the menu overlay.
    highlight.visible = false;
    var r = 24;
    camera.position.set(
      SX / 2 + Math.sin(elapsed * 0.08) * r,
      16,
      SZ / 2 + Math.cos(elapsed * 0.08) * r
    );
    camera.lookAt(SX / 2, 5, SZ / 2);
  }

  renderer.render(scene, camera);
}
animate();
