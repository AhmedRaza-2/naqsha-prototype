import {foothills,plantGarden,palmCrown,gateLights} from './landscape.js';
import {mumtyBox,roofRoom} from './roofroom.js';
import * as THREE from 'three';
import { finish, lightweight, daylight } from './surfaces.js';
export { prepareSurfaces } from './surfaces.js';
import { galleryOpening,cutPanels } from './gallery.js';
import { buildCrown } from './architecture.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STYLES, SITE_DEFAULT } from './styles.js';
import { furnish } from './furniture.js';
import { addFurniture, furnitureColliders, setFurnitureLook, restyle, furnitureMaterials } from './furn3d.js';
import { buildDecor, restyleDecor } from './decor.js';
import { LOOKS } from './interior.js';
import { buildFacade, facadeGenes } from './facade.js';
import { loadCar, CARS } from './car3d.js';
import { hasOpenStair, turningStair, stairPlan } from './layout.js';

const H = 10; // wall height (ft)
const EYE = 5.4;
const SLAB = 0.6, STOREY = H + SLAB;                                // thickness of the floor slab, floor-to-floor height

// ---------- procedural textures (drawn once, shared) ----------
const texCache = new Map();
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function makeTex(kind, tint = null) {
  const key = tint ? `${kind}:${tint}` : kind;                    // tint: the base colour, for tiles that follow the style
  if (texCache.has(key)) return texCache.get(key);
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const speckle = (n, a, s = 2, col = '0,0,0') => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${col},${rnd() * a})`; g.fillRect(rnd() * N, rnd() * N, s, s); } };
  const blotch = (n, a, r, col = '0,0,0') => {
    for (let i = 0; i < n; i++) {
      const x = rnd() * N, y = rnd() * N, rr = r * (0.4 + rnd());
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${col},${a * rnd()})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr);
    }
  };
  if (kind === 'wood' || kind === 'wood-dark' || kind === 'slats' || kind === 'oak') {
    const base = kind === 'wood' ? [196, 150, 100] : kind === 'oak' ? [222, 196, 158] : kind === 'slats' ? [150, 100, 64] : [130, 86, 54];
    const n = kind === 'slats' ? 12 : 8, pw = N / n;
    for (let i = 0; i < n; i++) {
      const v = (rnd() - 0.5) * 26;
      g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`;
      g.fillRect(i * pw, 0, pw, N);
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(60,30,10,${rnd() * 0.12})`; g.fillRect(i * pw + rnd() * pw, 0, 1 + rnd() * 2, N); }
      g.fillStyle = kind === 'slats' ? 'rgba(20,10,5,.7)' : 'rgba(0,0,0,.25)'; g.fillRect(i * pw, 0, kind === 'slats' ? 5 : 2, N);
      if (kind !== 'slats') g.fillRect(i * pw, rnd() * N, pw, 2);
    }
  } else if (kind === 'plaster' || kind === 'plaster-fine') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, N, N);
    blotch(kind === 'plaster' ? 30 : 12, 0.018, 70);
    speckle(kind === 'plaster' ? 9000 : 1600, kind==='plaster'?0.06:0.022, 1);
    speckle(1500, 0.08, 1, '255,255,255');
  } else if (kind === 'stone') {                                  // plinth: cut stone blocks
    g.fillStyle = '#8f8a80'; g.fillRect(0, 0, N, N);
    const rows = 4, rh = N / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 80;
      while (x < N) {
        const bw = 90 + rnd() * 90, v = (rnd() - 0.5) * 34;
        g.fillStyle = `rgb(${150 + v},${144 + v},${132 + v})`;
        g.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);
        x += bw;
      }
    }
    speckle(6000, 0.12, 2);
  } else if (kind === 'ledge') {                                  // stacked stone cladding (gutka): thin courses of stones of uneven length
    g.fillStyle = '#6f6a62'; g.fillRect(0, 0, N, N);
    const rows = 20, rh = N / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 60;
      while (x < N) {
        const bw = 40 + rnd() * 110, v = (rnd() - 0.5) * 46, warm = rnd() * 14;
        g.fillStyle = `rgb(${172 + v + warm},${164 + v + warm * 0.5},${150 + v})`;
        g.fillRect(x + 1.5, r * rh + 1.5, bw - 3, rh - 3);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + 1.5, r * rh + 1.5, bw - 3, 2);
        x += bw;
      }
    }
    speckle(7000, 0.1, 2);
  } else if (kind === 'brick') {
    g.fillStyle = '#d9cfc0'; g.fillRect(0, 0, N, N);
    const rows = 16, rh = N / rows;
    for (let r = 0; r < rows; r++) for (let x = (r % 2) * -32; x < N; x += 64) {
      const v = (rnd() - 0.5) * 30;
      g.fillStyle = `rgb(${172 + v},${88 + v * 0.6},${62 + v * 0.4})`; g.fillRect(x + 2, r * rh + 2, 60, rh - 4);
    }
    speckle(4000, 0.12, 2);
  } else if (kind === 'grass') {
    g.fillStyle = '#6f9a4e'; g.fillRect(0, 0, N, N);
    blotch(80, 0.18, 70, '40,70,20'); blotch(50, 0.12, 60, '170,190,90');
    speckle(14000, 0.18, 2, '30,60,15'); speckle(6000, 0.15, 2, '190,210,120');
  } else if (kind === 'asphalt') {
    g.fillStyle = '#4b4d50'; g.fillRect(0, 0, N, N);
    speckle(20000, 0.25, 2); speckle(9000, 0.12, 2, '255,255,255'); blotch(20, 0.12, 80);
  } else if (kind === 'paving') {                                 // driveway and sidewalk tiles
    g.fillStyle = '#b7b1a5'; g.fillRect(0, 0, N, N);
    const s = N / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = (rnd() - 0.5) * 22; g.fillStyle = `rgb(${196 + v},${190 + v},${178 + v})`; g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6); }
    speckle(5000, 0.1, 2);
  } else if (kind === 'concrete') {
    g.fillStyle = '#c9c5bc'; g.fillRect(0, 0, N, N);
    blotch(50, 0.1, 70); speckle(9000, 0.08, 2);
  } else {
    const base = tint || { marble: '#ecE9e2', 'marble-warm': '#e8dcc4', terracotta: '#c9774c', tile: '#cfe0e6', roofTile: '#b0532f' }[kind] || '#ddd';
    g.fillStyle = base; g.fillRect(0, 0, N, N);
    if (kind.startsWith('marble')) { blotch(40, 0.06, 90); for (let i = 0; i < 12; i++) { g.strokeStyle = `rgba(120,110,100,${0.08 + rnd() * 0.1})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(rnd() * N, rnd() * N); for (let k = 0; k < 5; k++) g.lineTo(rnd() * N, rnd() * N); g.stroke(); } }
    speckle(500, 0.05);
    g.strokeStyle = kind === 'terracotta' || kind === 'roofTile' ? 'rgba(90,40,20,.45)' : 'rgba(0,0,0,.18)';
    g.lineWidth = 3;
    const step = kind === 'tile' ? 128 : kind === 'roofTile' ? 64 : 256;
    for (let p = 0; p <= N; p += step) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, N); g.moveTo(0, p); g.lineTo(N, p); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}
function skyTexture() {
  if (texCache.has('sky')) return texCache.get('sky');
  const c = document.createElement('canvas'); c.width = 16; c.height = 512;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#5f97c9'); gr.addColorStop(0.42, '#a9cbe6'); gr.addColorStop(0.5, '#e4ecee'); gr.addColorStop(0.52, '#cfd3c4'); gr.addColorStop(1, '#a9ad98');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('sky', t);
  return t;
}
const envCache = new WeakMap();
function envFor(renderer) {
  if (!envCache.has(renderer)) {
    const pm = new THREE.PMREMGenerator(renderer);
    envCache.set(renderer, pm.fromScene(new RoomEnvironment(), 0.04).texture);
    pm.dispose();
  }
  return envCache.get(renderer);
}

// box UVs in feet, so a texture keeps its real size on a wall of any length (tile = feet per texture repeat)
function feetUV(geo, dx, dy, dz, tile) {
  const uv = geo.attributes.uv;
  const dims = [[dz, dy], [dz, dy], [dx, dz], [dx, dz], [dx, dy], [dx, dy]];   // +x -x +y -y +z -z faces
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
  }
}

export function prepareRenderer(renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

/**
 * The house as a scene: walls, floors, roof, facade details, plot, street and (optionally) furniture.
 * L: ground floor layout; U: first floor of a two-storey house (or null). colors: { wall, trim, interior, accent } overrides.
 */
export function buildScene(renderer, L, styleId, U = null, { colors = {}, furniture = true, context = false, site = {}, look = null } = {}) {
  site = { ...SITE_DEFAULT, ...site };
  if (site.roof === 'auto') site.roof = U ? 'flat' : STYLES[styleId].roofForm || 'flat';
  let lk = LOOKS[look] || null;                                    // the interior look (walls inside, floors, furniture colours); null: the facade style's own
  const st = { ...STYLES[styleId], ...(lk ? { interior: lk.wall, floorLiving: lk.floorLiving, floorBed: lk.floorBed } : {}), ...Object.fromEntries(Object.entries(colors).filter(([, v]) => v)) };
  if (lk && furniture) setFurnitureLook(lk);
  const { w: W, d: D } = L.plot;
  const { B, rule } = L;
  const linked=!!(L.plan?.linked && U?.plan?.linked);
  const suite=roofRoom(U);
  if(suite) site.roof='flat';
  const outdoor=!linked && hasOpenStair(L,U);
  const shafts=linked?(L.open||[]).filter(p=>p.type==='courtyard'):[];
  const atrium=site.extra==='atrium'?galleryOpening(L,U):null;

  const scene = new THREE.Scene();
  scene.background = context === 'front' ? new THREE.Color('#f4f6f7') : daylight() || skyTexture();
  scene.environment = envFor(renderer);
  scene.fog = new THREE.Fog('#dce6ea', 260, 900);

  const hemi = new THREE.HemisphereLight('#dcecff', '#6e6650', 0.78);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', 3.0);
  sun.position.set(W * 0.5 - 70, 95, -85);
  sun.target.position.set(W / 2, 0, D / 2);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  const ext = Math.max(W, D) * 0.75 + 25;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 400 });
  const shadowSize = context ? (renderer.domElement.width <= 900 ? 1024 : 2048) : Math.min(lightweight ? 1024 : 2048, renderer.capabilities.maxTextureSize);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;

  const matCache = new Map();
  const mat = (color, o = {}) => {
    const k = color + JSON.stringify(o);
    if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, envMapIntensity: 0.45, ...o }));
    return matCache.get(k);
  };
  const texMat = (kind, o = {}, tile = 8) => { const m = new THREE.MeshStandardMaterial(finish(kind, () => makeTex(kind), { roughness: 0.9, envMapIntensity: 0.35, ...o })); m.userData.tile = tile; return m; };
  const mExt = texMat('plaster', { color: st.wall, bumpMap: makeTex('plaster'), bumpScale: 0.02, roughness: 0.95 }, 9);
  const mInt = texMat('plaster-fine', { color: st.interior, roughness: 0.92, envMapIntensity: 0.55 }, 9);
  const mDownlight = new THREE.MeshBasicMaterial({ color: '#fff4d6' });
  const mCeil = new THREE.MeshStandardMaterial({ color: '#f6f4ef', roughness: 0.95, emissive: '#f6f4ef', emissiveIntensity: 0.42, envMapIntensity: 0.2 });     // lit from below by the room: a ceiling gets no sky light of its own and looked brown
  const furnitureFloors=[];
  const decorRegs = [];                                            // per storey: what a change of interior look redraws
  const mSkirt = mat('#d4cbc0', { roughness: 0.55 });
  const mTrim = mat(st.trim, { roughness: 0.7 }), mAccent = mat(st.accent, { roughness: 0.75 });
  const mGlass = new THREE.MeshStandardMaterial({ envMap: daylight() || null, color:st.glass, metalness:0.46, roughness:0.085, transparent:true, depthWrite:false, opacity:0.49, envMapIntensity:2.1 });
  const mWindow=mGlass.clone();
  mWindow.roughness=0.12;
  mWindow.userData.landscape=true;

  const mFrame = mat(st.frame, { roughness: 0.45, metalness: 0.3 });
  const mStone = texMat('stone', { roughness: 0.8 }, 4);
  const mLedge = texMat('ledge', { roughness: 0.85, bumpMap: makeTex('ledge'), bumpScale: 0.04 }, 6);
  const mDoor = texMat('oak', { roughness: 0.43, color:'#96613a' }, 3);
  const mSlats = texMat('slats', { roughness: 0.65 }, 3);
  const mGrill = mat('#2a2d30', { roughness: 0.45, metalness: 0.6 });
  const mRoofTile = texMat('roofTile', { roughness: 0.75 }, 3);
  const mConcrete = texMat('concrete', { roughness: 0.95 }, 10);
  const mBrick = texMat('brick', { roughness: 0.9 }, 4);
  const premium=['timber','garden','courtyard'].includes(styleId);
  const champagne=mat('#c79d61',{metalness:0.72,roughness:0.29});
  const stripLight=new THREE.MeshBasicMaterial({color:'#ffda98'});
  // Soft contact shading and warm reflected cove light in storey coordinates.
  // Runs in the wall material pass, with no additional screen render target.
  if(furniture) mInt.onBeforeCompile=shader=>{
    shader.vertexShader='varying float wallHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwallHeight = (modelMatrix * vec4(position,1.0)).y;');
    shader.fragmentShader='varying float wallHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float y=mod(wallHeight+0.01,10.6);
      float foot=exp(-max(0.0,y-0.4)*1.7);
      float cornice=exp(-abs(10.0-y)*2.1);
      diffuseColor.rgb *= 0.94-0.43*foot-0.29*cornice;
      diffuseColor.rgb += vec3(0.32,0.17,0.055)*exp(-abs(9.55-y)*3.1);
    `);
  };
  // A recessed tray with soft indirect light, baked into one shared material.
  const tray=mCeil.clone();
  tray.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 ceilingUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nceilingUV=uv;');
    shader.fragmentShader='varying vec2 ceilingUV;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec2 rim=min(ceilingUV,1.0-ceilingUV);
      float edge=min(rim.x,rim.y);
      float shade=0.55+0.45*smoothstep(0.0,0.08,edge);
      diffuseColor.rgb*=shade;
      totalEmissiveRadiance*=shade;
      totalEmissiveRadiance+=vec3(0.46,0.28,0.12)*exp(-abs(edge-0.115)*29.0);
    `);
  };
  const porcelain=texMat('marble-warm',{roughness:0.35,envMapIntensity:0.8},5);
  porcelain.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 uvTile=vMapUv*vec2(1.25,2.5);
      vec2 gap=abs(fract(uvTile+0.5)-0.5);
      vec2 line=smoothstep(vec2(0.0),max(fwidth(uvTile),vec2(0.004)),gap);
      diffuseColor.rgb*=0.64+0.36*min(line.x,line.y);
    `);
  };
  const mDoorOpen = new Set();
  const world = new THREE.Group(); scene.add(world);
  const roofG = new THREE.Group(); world.add(roofG);
  const colliders = [], upperColliders = [], roofColliders = [];      // roofColliders: the stair-head room and the open roof above the top floor
  const furnReady = [];                                            // furniture models arrive after the walls: the house is usable at once
  const doorList = [], storeyG = [], floorMeshes = [];             // swing doors, the group of each storey, floors (for live colour changes)
  let curColl = colliders;                                         // where wall boxes register their collision (the storey being built)

  const box = (parent, x0, x1, y0, y1, z0, z1, m, collide, cast = true) => {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return null;
    const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    if (m.map) feetUV(geo, x1 - x0, y1 - y0, z1 - z0, m.userData.tile || 8);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    parent.add(mesh);
    if (collide) curColl.push({ x0, x1, z0, z1 });
    return mesh;
  };
  const bx = (parent, cx, cy, cz, w, h, d, m) => box(parent, cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2, cz - d / 2, cz + d / 2, m);

  // ---------- ground, street ----------
  const plane = (x0, x1, z0, z1, y, m, parent = world) => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    if (m.map) { const uv = geo.attributes.uv, t = m.userData.tile || 8; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / t, uv.getY(i) * (z1 - z0) / t); }
    const p = new THREE.Mesh(geo, m);
    p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); p.receiveShadow = true; parent.add(p); return p;
  };
  const mGrass = texMat('grass', { roughness: 1 }, 12), mAsphalt = texMat('asphalt', { roughness: 0.95 }, 14), mPave = texMat('paving', { roughness: 0.9 }, 4);
  plane(-500, 500, 0, 500, -0.06, mGrass);
  plane(-500, 500, -500, -52, -0.06, mGrass);
  plane(-500, 500, -40, -8, -0.03, mAsphalt);
  plane(-500, 500, -8, 0, -0.01, mPave);
  plane(-500, 500, -52, -40, -0.01, mPave);
  for (let x = -260; x < 260; x += 14) plane(x, x + 6, -24.35, -23.65, -0.02, mat('#ece8d2'));

  box(world, -500, 500, -0.05, 0.45, -40, -39.6, mConcrete, false, false);
  plane(0, W, 0, D, 0, mGrass);
  plane(0, W, 0, B.z, 0.01, mPave);

  // open spaces inside the house outline: the car porch beside the drawing room (small plots) and light wells
  const open = L.open || [];
  const porch = open.find((p) => p.type === 'porch');
  const innerPorch = porch && porch.z >= B.z - 0.01 ? porch : null;  // beside the drawing room, under the main roof (small plots)
  for (const p of open) plane(p.x, p.x + p.w, p.z, p.z + p.d, 0.02, p.type === 'porch' ? mPave : mGrass);

  // compound wall with a coping, gate pillars and a sliding metal gate parked beside the gateway
  const mainDoor = L.openings.find((p) => p.main);
  const frontX=mainDoor.o==='h'?mainDoor.at:mainDoor.c;
  const driveLo=porch?Math.max(0.6,porch.x):Math.max(0.6,frontX-4);
  const driveHi=porch?Math.min(W-0.6,porch.x+porch.w):Math.min(W-0.6,frontX+4);
  const walkRight=!!porch && driveHi+4.5<W;
  const walkLeft=!!porch && !walkRight && driveLo>=4.5;
  const gateLo=driveLo-(walkLeft?4:0),gateHi=driveHi+(walkRight?4:0);
  const gateX=walkLeft?gateLo+2:walkRight?gateHi-2:(driveLo+driveHi)/2;
  for(const [a,b] of [[-500,gateLo-0.4],[gateHi+0.4,500]])
    box(world,a,b,-0.05,0.45,-8.4,-8,mConcrete,false,false);
  plane(gateLo,gateHi,-8.4,0,0.015,mPave);
  if(porch){
    plane(driveLo,driveHi,0,porch.z+porch.d,0.032,mPave);
    if(walkLeft||walkRight)plane(gateX-1.5,gateX+1.5,0,B.z,0.034,mStone);
  }
  const cw = 0.5, ch = site.wallH;
  const wallMat = site.wallColor ? texMat('plaster', { color: site.wallColor, roughness: 0.95 }, 9) : mExt;
  const cwall = (x0, x1, z0, z1) => {
    if (site.wall === 'none') return;
    const along = x1 - x0 > z1 - z0;
    if (site.wall === 'bars') {                                     // a low plastered base with iron railings above it
      const base = Math.min(2.2, ch * 0.42);
      box(world, x0, x1, 0, base, z0, z1, wallMat, true);
      box(world, x0 - 0.1, x1 + 0.1, base, base + 0.25, z0 - 0.1, z1 + 0.1, mTrim);
      box(world, x0, x1, ch - 0.15, ch, z0, z1, mGrill, false);
      box(world, x0, x1, base + 0.25, base + 0.4, z0, z1, mGrill, false);
      const len = along ? x1 - x0 : z1 - z0;
      for (let t = 0.3; t < len; t += 0.55) {
        if (along) box(world, x0 + t - 0.04, x0 + t + 0.04, base + 0.25, ch, z0 + 0.1, z1 - 0.1, mGrill, false);
        else box(world, x0 + 0.1, x1 - 0.1, base + 0.25, ch, z0 + t - 0.04, z0 + t + 0.04, mGrill, false);
      }
      return;
    }
    const m = site.wall === 'brick' ? mBrick : wallMat;
    box(world, x0, x1, 0, ch, z0, z1, m, true);
    box(world, x0 - 0.12, x1 + 0.12, ch, ch + 0.3, z0 - 0.12, z1 + 0.12, mTrim);
    if (site.wall !== 'brick') box(world, x0 - 0.04, x1 + 0.04, 0, 1, z0 - 0.04, z1 + 0.04, mStone, false);
  };
  cwall(0, gateLo, -cw / 2, cw / 2);
  cwall(gateHi, W, -cw / 2, cw / 2);
  // the boundary walls on the sides and at the back are always built; where the house itself stands on the boundary (no open space asked for there) its wall is the boundary
  const hugL = B.x < 0.5, hugR = B.x + B.w > W - 0.5, hugB = B.z + B.d > D - 0.5;
  const sideWall = (x0, x1, hug) => { if (hug) { cwall(x0, x1, 0, B.z); cwall(x0, x1, B.z + B.d, D); } else cwall(x0, x1, 0, D); };
  if (hugB) { cwall(0, B.x, D - cw / 2, D + cw / 2); cwall(B.x + B.w, W, D - cw / 2, D + cw / 2); } else cwall(0, W, D - cw / 2, D + cw / 2);
  sideWall(-cw / 2, cw / 2, hugL);
  sideWall(W - cw / 2, W + cw / 2, hugR);
  let pillarGlow=null;
  if(!context && site.wall!=='none'){
    const xs=[gateLo-0.4,gateHi+0.4],height=Math.max(6,ch+1.5);
    pillarGlow=gateLights(world,xs,height);
    for(const x of xs){
      const y=height*0.57;
      box(world,x-0.21,x+0.21,y-0.45,y+0.45,-0.93,-0.75,mFrame,false);
      box(world,x-0.16,x+0.16,y-0.38,y+0.38,-0.96,-0.93,mDownlight,false);
    }
  }
  if (site.wall !== 'none') [gateLo - 0.4, gateHi + 0.4].forEach((x) => { box(world, x - 0.7, x + 0.7, 0, Math.max(6, ch + 1.5), -0.75, 0.75, mStone, true); box(world, x - 0.85, x + 0.85, Math.max(6, ch + 1.5), Math.max(6, ch + 1.5) + 0.4, -0.9, 0.9, mTrim); });
  if (site.wall !== 'none') {                                       // the gate: a sliding leaf parked beside the gateway, or two swing leaves; it opens and closes like the doors
    const gw = driveHi - driveLo, gh = Math.max(5.3, ch + 0.8);
    const leaf = (parent, g0, g1, z0, z1) => {
      box(parent, g0, g1, 0.2, 0.45, z0, z1, mGrill); box(parent, g0, g1, gh - 0.3, gh, z0, z1, mGrill);
      const finish = site.gateFinish === 'auto' ? st.gateFinish : site.gateFinish;
      if (finish === 'timber') {
        for (let y = 0.45; y < gh - 0.32; y += 0.48)
          box(parent, g0, g1, y, Math.min(gh - 0.3, y + 0.41), z0, z1, mSlats);
        for (const x of [g0, (g0 + g1) / 2, g1])
          box(parent, x - 0.07, x + 0.07, 0.2, gh, z0 - 0.02, z1 + 0.02, mGrill);
        return;
      }
      if (finish === 'bronze') {
        const bronze = mat('#a17948', { metalness: 0.58, roughness: 0.38 });
        for (let y = 0.5; y < gh - 0.3; y += 0.45)
          box(parent, g0, g1, y, y + 0.13, z0 - 0.035, z0 + 0.055, bronze);
      } else if (finish === 'iron') {
        box(parent, g0, g1, 0.2, gh * 0.38, z0, z1, mFrame);
        for (const y of [gh * 0.38, gh - 1.1, gh - 0.8])
          box(parent, g0, g1, y, y + 0.09, z0 - 0.04, z1, mGrill);
      }
      for (let x = g0 + 0.25; x < g1; x += 0.45) box(parent, x - 0.04, x + 0.04, 0.2, gh, z0 + 0.03, z1 - 0.03, mGrill, false);
    };
    const gateDoor = (d) => {
      Object.assign(d, { t: 0, target: 0, upper: false, dy: 0, name: 'Main gate', gate: true, main: false, z: 0.4 });
      d.col.door = d; d.col.k = 'door';
      (d.kind === 'swing' ? d.mesh : d.slide).traverse((q) => { q.userData.door = d; });
      colliders.push(d.col); doorList.push(d);
    };
    if(walkLeft || walkRight){
      const x=walkRight?driveHi:driveLo;
      box(world,x-0.12,x+0.12,0,gh+0.1,-0.26,0.26,mFrame,true);
      const slide=new THREE.Group();world.add(slide);
      leaf(slide,gateX-1.7,gateX+1.7,-0.15,0.04);
      box(slide,gateX+1.27,gateX+1.34,2.1,3.6,-0.3,-0.14,champagne,false);
      gateDoor({kind:'slide',slide,axis:'x',travel:walkRight?-3.85:3.85,open:1,x:gateX,
        col:{x0:gateX-1.75,x1:gateX+1.75,z0:-0.22,z1:0.12}});
      doorList.at(-1).name='Pedestrian gate';
    }
    if (site.gate === 'swing') {                                    // two leaves hinged on the pillars, swinging in towards the house
      [[driveLo, 1, -Math.PI / 2], [driveHi, -1, Math.PI / 2]].forEach(([hx, dir, open], i) => {
        const pivot = new THREE.Group(); pivot.position.set(hx, 0, 0.4); world.add(pivot);
        const mesh = new THREE.Group(); pivot.add(mesh);
        const x0 = dir > 0 ? 0.05 : -gw / 2 + 0.1, x1 = dir > 0 ? gw / 2 - 0.1 : -0.05;
        leaf(mesh, x0, x1, -0.08, 0.08);
        pivot.rotation.y = 0;                                         // shut until the visitor opens it
        gateDoor({ kind: 'swing', pivot, open, mesh, x: hx + dir * gw / 4, col: { x0: Math.min(hx, hx + dir * (gw / 2 - 0.1)), x1: Math.max(hx, hx + dir * (gw / 2 - 0.1)), z0: 0.1, z1: 0.7 } });
      });
    } else {
      const right = driveHi + gw <= W - 0.4, g0 = right ? driveHi + 0.3 : driveLo - gw - 0.3;
      const slide = new THREE.Group(); world.add(slide);
      leaf(slide, driveLo, driveHi, 0.35, 0.5);                       // drawn across the gateway; slid aside when open
      const travel = g0 - driveLo;
      slide.position.x = 0;                                         // shut until the visitor opens it
      gateDoor({ kind: 'slide', slide, axis: 'x', travel, open: 1, x: (driveLo+driveHi)/2, col: { x0: driveLo, x1: driveHi, z0: 0.1, z1: 0.75 } });
    }
  }

  /** A window as it is built: the facade's window choice (tall, wide) changes its size. */
  const adjWin = (p) => {
    if (p.kind !== 'window' || p.bath || site.windows === 'standard') return p;
    const room = p.span ? p.span[1] - p.span[0] : p.w + 2;
    if (site.windows === 'tall') return { ...p, sill: 0.7, top: 7.8, w: Math.min(p.w, Math.max(2.5, room - 1)) };
    if (site.windows === 'wide') return { ...p, w: Math.min(p.w * 1.4, Math.max(p.w, room - 1.2)), sill: 3.4, top: 6.7 };
    return p;
  };
  // ---------- walls, floors, furniture: one storey (dy = height of its floor) ----------
  function buildStorey(L, dy, upper) {
    const { B } = L;
    const open = L.open || [];
    const walls = new THREE.Group(); walls.position.y = dy; world.add(walls); storeyG.push(walls);
    curColl = upper ? upperColliders : colliders;
    const OPS = L.openings.map(op=>{
      if(!op.openSpan)return adjWin(op);
      const [a,b]=op.openSpan;
      return {...op,at:(a+b)/2,w:b-a};
    });
    const plinthH = site.cladding === 'stone' ? 3.8 : 1.4;
    const hl = new Map(), vl = new Map();
    const addEdge = (map, c, a, b) => {
      const k = Math.round(c * 100);
      if (!map.has(k)) map.set(k, { c, iv: [] });
      map.get(k).iv.push([a, b]);
    };
    for (const r of L.rooms) {
      if(outdoor && r.type==='stairs') continue;
      if(!(linked && !upper && r.type==='stairs')) addEdge(hl, r.z, r.x, r.x + r.w);
      addEdge(hl, r.z + r.d, r.x, r.x + r.w);
      if(!(linked && r.type==='stairs'))
        addEdge(vl, r.x, r.z, r.z + r.d);
      addEdge(vl, r.x + r.w, r.z, r.z + r.d);
    }
    const merge = (iv) => {
      iv.sort((a, b) => a[0] - b[0]);
      const out = [];
      for (const [a, b] of iv) {
        if (out.length && a <= out[out.length - 1][1] + 0.01) out[out.length - 1][1] = Math.max(out[out.length - 1][1], b);
        else out.push([a, b]);
      }
      return out;
    };
    const eq = (a, b) => Math.abs(a - b) < 0.02;

    // stretches of a wall line that face an open space are outside walls too (inDir = which side is indoors)
    const openSpans = (o, c) => open.flatMap((p) => {
      if (o === 'h') return eq(c, p.z + p.d) ? [{ a: p.x, b: p.x + p.w, inDir: 1 }] : eq(c, p.z) ? [{ a: p.x, b: p.x + p.w, inDir: -1 }] : [];
      return eq(c, p.x + p.w) ? [{ a: p.z, b: p.z + p.d, inDir: 1 }] : eq(c, p.x) ? [{ a: p.z, b: p.z + p.d, inDir: -1 }] : [];
    });

    const addLine = (o, line) => {
      const c = line.c;
      let bOuter = false, bDir = 1;
      if (o === 'h') { if (eq(c, B.z)) { bOuter = true; bDir = 1; } else if (eq(c, B.z + B.d)) { bOuter = true; bDir = -1; } }
      else { if (eq(c, B.x)) { bOuter = true; bDir = 1; } else if (eq(c, B.x + B.w)) { bOuter = true; bDir = -1; } }
      const spans = openSpans(o, c);
      for (const [a0, b0] of merge(line.iv)) {
        // split at the edges of open spaces so each run is either an outside wall or an inside one
        const cuts = [a0, ...spans.flatMap((s) => [s.a, s.b]).filter((v) => v > a0 + 0.01 && v < b0 - 0.01), b0].sort((x, y) => x - y);
        for (let i = 0; i < cuts.length - 1; i++) {
          const a = cuts[i], b = cuts[i + 1];
          if (b - a < 0.01) continue;
          const sp = spans.find((s) => (a + b) / 2 > s.a && (a + b) / 2 < s.b);
          wallRun(o, c, a, b, bOuter || !!sp, bOuter ? bDir : sp ? sp.inDir : 1, a === a0, b === b0);
        }
      }
    };

    const wallRun = (o, c, a, b, outer, inDir, capA, capB) => {
      const t = outer ? 0.75 : 0.4;
      const outFace = c - inDir * t / 2;                         // the outside face of an outer wall
      const frontWall = o === 'h' && eq(c, B.z) && !upper;
      const outerMat = frontWall && site.cladding === 'brick' ? mBrick : frontWall && site.cladding === 'slats' ? mSlats : mExt;
      const piece = (s0, s1, y0, y1, collide) => {
        if (s1 - s0 < 0.01) return;
        if(furniture && y1>y0) for(const room of L.rooms) {
          const wet=room.type.endsWith('bath');
          if(!wet && room.type!=='kitchen') continue;
          const horiz=o==='h',start=horiz?room.z:room.x,end=start+(horiz?room.d:room.w);
          if(!eq(c,start)&&!eq(c,end)) continue;
          const l=horiz?room.x:room.z;
          const left=Math.max(s0,l+0.18),right=Math.min(s1,l+(horiz?room.w:room.d)-0.18);
          const low=Math.max(y0,wet?0.42:3),high=Math.min(y1,wet?9.85:4.82);
          if(right-left<0.02 || high<=low) continue;
          const face=c+(eq(c,start)?1:-1)*(outer?0.44:0.23);
          if(horiz) box(walls,left,right,low,high,face-0.012,face+0.012,porcelain,false,false);
          else box(walls,face-0.012,face+0.012,low,high,left,right,porcelain,false,false);
        }
        if (o === 'h') {
          box(walls, s0, s1, y0, y1, c - t / 2, c + t / 2, outer ? outerMat : mInt, collide);
          if (outer) box(walls, s0, s1, y0, y1, inDir > 0 ? c + t / 2 : c - t / 2 - 0.04, inDir > 0 ? c + t / 2 + 0.04 : c - t / 2, mInt, false, false);
          if (outer && !upper && y0 === 0) box(walls, s0, s1, 0, Math.min(plinthH, y1), inDir > 0 ? outFace - 0.07 : outFace, inDir > 0 ? outFace : outFace + 0.07, mStone, false, false);
          if (y0 === 0 && y1 > 3) for (const sd of outer ? [inDir] : [-1, 1]) { const f = c + sd * t / 2 + (outer ? sd * 0.04 : 0); box(walls, s0, s1, 0, 0.42, sd > 0 ? f : f - 0.05, sd > 0 ? f + 0.05 : f, mSkirt, false, false); }       // skirting board
        } else {
          box(walls, c - t / 2, c + t / 2, y0, y1, s0, s1, outer ? mExt : mInt, collide);
          if (outer) box(walls, inDir > 0 ? c + t / 2 : c - t / 2 - 0.04, inDir > 0 ? c + t / 2 + 0.04 : c - t / 2, y0, y1, s0, s1, mInt, false, false);
          if (outer && !upper && y0 === 0) box(walls, inDir > 0 ? outFace - 0.07 : outFace, inDir > 0 ? outFace : outFace + 0.07, 0, Math.min(plinthH, y1), s0, s1, mStone, false, false);
          if (y0 === 0 && y1 > 3) for (const sd of outer ? [inDir] : [-1, 1]) { const f = c + sd * t / 2 + (outer ? sd * 0.04 : 0); box(walls, sd > 0 ? f : f - 0.05, sd > 0 ? f + 0.05 : f, 0, 0.42, s0, s1, mSkirt, false, false); }
        }
      };
      const ops = OPS.filter((p) => p.o === o && eq(p.c, c) && p.at - p.w / 2 >= a - 0.02 && p.at + p.w / 2 <= b + 0.02).sort((p, q) => p.at - q.at);
      let cur = a;
      // an open kitchen: where the kitchen shares a wall with the TV lounge or dining room (and the wall has no door or window), the wall stops at counter height with a stone top
      const LOW = 3.0, lowSpans = [];
      if (site.openKitchen && !outer && !upper) {
        const ext = (r) => (o === 'h' ? [r.x, r.x + r.w] : [r.z, r.z + r.d]);
        const edge = (r, far) => (o === 'h' ? (far ? r.z + r.d : r.z) : (far ? r.x + r.w : r.x));
        for (const k of L.rooms.filter((r) => r.type === 'kitchen' && !r.parent)) for (const m of L.rooms.filter((r) => (r.type === 'lounge' || r.type === 'dining') && !r.parent)) {
          if (!((eq(edge(k, 0), c) && eq(edge(m, 1), c)) || (eq(edge(k, 1), c) && eq(edge(m, 0), c)))) continue;
          const s0 = Math.max(ext(k)[0], ext(m)[0], a), s1 = Math.min(ext(k)[1], ext(m)[1], b);
          if (s1 - s0 > 1.5 && !ops.some((p) => p.kind !== 'door' && p.at - p.w / 2 < s1 + 0.1 && p.at + p.w / 2 > s0 - 0.1)) lowSpans.push([s0, s1]);
        }
      }
      const counter = (x0, x1) => (o === 'h' ? box(walls, x0, x1, LOW, LOW + 0.2, c - 0.3, c + 0.3, mStone, false) : box(walls, c - 0.3, c + 0.3, LOW, LOW + 0.2, x0, x1, mStone, false));
      const solid = (s0, s1) => {
        const A = s0 === a && capA ? s0 - t / 2 : s0, Z = s1 === b && capB ? s1 + t / 2 : s1;
        let at = A;
        for (const [l0, l1] of lowSpans.filter(([l0, l1]) => l1 > A && l0 < Z).sort((x, y) => x[0] - y[0])) {
          const x0 = Math.max(l0, at), x1 = Math.min(l1, Z);
          piece(at, x0, 0, H, true); piece(x0, x1, 0, LOW, true); counter(x0, x1); at = x1;
        }
        piece(at, Z, 0, H, true);
      };
      for (const p of ops) {
        const o0 = p.at - p.w / 2, o1 = p.at + p.w / 2;
        solid(cur, o0);
        if (p.join) { cur = o1; continue; }                          // the two parts of an L-shaped room: no wall between them at all
        if (p.kind === 'door' && lowSpans.some(([l0, l1]) => p.at > l0 && p.at < l1)) { piece(o0, o1, p.top, H, false); cur = o1; continue; }     // the kitchen's door becomes a plain opening beside the counter
        if (p.sill > 0) piece(o0, o1, 0, p.sill, true);
        piece(o0, o1, p.top, H, false);
        decorate(o, c, p, outer, inDir, t);
        cur = o1;
      }
      solid(cur, b);
    };

    // which side of a wall a room lies on (+1: the larger coordinate)
    const sideOf = (id, o, c) => {
      const r = L.rooms.find((q) => q.id === id);
      if (!r) return 1;
      return o === 'h' ? (r.z + r.d / 2 > c ? 1 : -1) : (r.x + r.w / 2 > c ? 1 : -1);
    };
    function decorate(o, c, p, outer, inDir, t) {
      const o0 = p.at - p.w / 2, o1 = p.at + p.w / 2, fw = 0.2;
      const along = (s0, s1, y0, y1, th, m, off = 0) => (o === 'h'
        ? box(walls, s0, s1, y0, y1, c + off - th, c + off + th, m, false) : box(walls, c + off - th, c + off + th, y0, y1, s0, s1, m, false));
      const outSide = -inDir;                                    // direction of the outside, for outer walls
      if (p.kind === 'window') {
        along(o0, o1, p.sill, p.top, 0.04, mWindow);
        along(o0 - fw, o1 + fw, p.top - 0.03, p.top + fw, 0.22, mFrame);       // frame pieces reach 0.03 ft into the opening: flush with the wall's reveal they flickered against it
        along(o0 - fw, o0 + 0.03, p.sill, p.top, 0.22, mFrame);
        along(o1 - 0.03, o1 + fw, p.sill, p.top, 0.22, mFrame);
        along((o0 + o1) / 2 - 0.06, (o0 + o1) / 2 + 0.06, p.sill, p.top, 0.12, mFrame);
        if (outer) {
          const out = outSide * (t / 2 + 0.25);
          along(o0 - 0.45, o1 + 0.45, p.sill - 0.25, p.sill, 0.28, st.family === 'modern' ? mFrame : mTrim, out * 0.6);        // sill
          along(o0 - 0.7, o1 + 0.7, p.top + 0.35, p.top + 0.62, 0.85, st.family === 'spanish' ? mRoofTile : mTrim, outSide * (t / 2 + 0.85));   // chajja (sunshade)
          if (st.family === 'classic') {                               // moulded surround
            along(o0 - 0.55, o0 - 0.2, p.sill, p.top + 0.35, 0.12, mTrim, outSide * (t / 2 + 0.06));
            along(o1 + 0.2, o1 + 0.55, p.sill, p.top + 0.35, 0.12, mTrim, outSide * (t / 2 + 0.06));
          }
          if (o === 'h' && outSide < 0 && !p.bath) {
            if (premium) {
              const face=-(t/2+0.34);
              const classic=styleId==='garden';
              for(const x of [o0-0.65,o1+0.65]) {
                along(x-0.18,x+0.18,p.sill-0.3,p.top+0.35,0.19,classic?mTrim:mFrame,face);
                along(x-0.035,x+0.035,p.sill,p.top,0.04,champagne,face-0.2);
                if(classic) for(const h of [p.sill-0.32,p.top+0.12])
                  along(x-0.29,x+0.29,h,h+0.22,0.3,mTrim,face);
              }
              along(o0-0.58,o1+0.58,p.top+0.27,p.top+0.34,0.055,stripLight,-1.7);
              if(upper && !classic) {
                along(o0-0.8,o1+0.8,0.1,0.44,0.85,mFrame,-1.16);
                along(o0-0.72,o1+0.72,0.44,3.1,0.04,mGlass,-1.9);
                along(o0-0.75,o1+0.75,3.1,3.19,0.075,mFrame,-1.9);
              }
            }
            const screen = site.screen === 'auto' ? st.screen : site.screen;
            const z = -(t / 2 + 0.42);
            const base = p.sill, top = p.top;
            const bars = (width, spacing, depth, y, material) => {
              const n = Math.max(2, Math.round(width / spacing));
              for (let i = 0; i <= n; i++) {
                const x = o0 + width * i / n;
                along(x - 0.045, x + 0.045, base, y, depth, material, z);
              }
            };
            if (screen === 'rail') {
              const y = Math.min(top, base + 1.9);
              bars(p.w, 0.42, 0.05, y, mFrame);
              for (const h of [base, y - 0.32, y]) along(o0 - 0.12, o1 + 0.12, h, h + 0.09, 0.1, mFrame, z);
              for (const x of [o0, o1]) along(x - 0.05, x + 0.05, y, y + 0.09, 0.25, mFrame, z / 2);
            } else if (screen === 'fins') {
              bars(p.w * 0.42, 0.38, 0.39, top, mAccent);
            } else if (screen === 'lattice') {
              bars(p.w, 0.55, 0.06, top, mAccent);
              const n = Math.max(2, Math.round((top - base) / 0.55));
              for (let i = 0; i <= n; i++) {
                const y = base + i * (top - base) / n;
                along(o0 - 0.08, o1 + 0.08, y - 0.04, y + 0.04, 0.075, mAccent, z);
              }
            }
          }
          if (site.shutters && !p.bath) for (const sd of [-1, 1]) {                                         // wooden louvred shutters either side
            const a0 = sd < 0 ? o0 - 0.62 : o1 + 0.06, a1 = sd < 0 ? o0 - 0.06 : o1 + 0.62;
            along(a0, a1, p.sill, p.top, 0.05, mAccent, outSide * (t / 2 + 0.07));
            for (let y = p.sill + 0.25; y < p.top - 0.1; y += 0.3) along(a0 + 0.05, a1 - 0.05, y, y + 0.05, 0.08, mTrim, outSide * (t / 2 + 0.13));
          }
          if (!upper && !p.bath) for (let s = o0 + 0.35; s < o1 - 0.1; s += 0.5) along(s - 0.03, s + 0.03, p.sill, p.top, 0.03, mGrill, outSide * (t / 2 + 0.12));   // security grill
          if (!upper && !p.bath) along(o0, o1, p.sill + (p.top - p.sill) / 2 - 0.03, p.sill + (p.top - p.sill) / 2 + 0.03, 0.03, mGrill, outSide * (t / 2 + 0.12));
        }
      } else if (p.kind === 'door' && p.terrace && !(p.landing && p.room==='stairs')) {
        // a sliding glass door onto the terrace: a fixed pane and a pane that slides over it
        along(o0 - fw, o1 + fw, p.top - 0.03, p.top + fw, 0.3, mFrame);
        along(o0 - fw, o0 + 0.03, 0, p.top, 0.3, mFrame); along(o1 - 0.03, o1 + fw, 0, p.top, 0.3, mFrame);
        along(o0, o1, 0, 0.12, 0.3, mFrame);
        const half = (p.w - 0.1) / 2, slide = new THREE.Group();
        const pane = (grp, a0, a1) => { const frame = o === 'h' ? [a1 - a0, p.top - 0.25, 0.08] : [0.08, p.top - 0.25, a1 - a0]; const g = new THREE.Mesh(new THREE.BoxGeometry(...frame), mGlass); g.position.set(o === 'h' ? (a0 + a1) / 2 : 0, (p.top - 0.25) / 2 + 0.12, o === 'h' ? 0 : (a0 + a1) / 2); grp.add(g);
          const bar = (lo2, hi2, y0, y1) => { const q = o === 'h' ? new THREE.Mesh(new THREE.BoxGeometry(hi2 - lo2, y1 - y0, 0.14), mFrame) : new THREE.Mesh(new THREE.BoxGeometry(0.14, y1 - y0, hi2 - lo2), mFrame); q.position.set(o === 'h' ? (lo2 + hi2) / 2 : 0, (y0 + y1) / 2, o === 'h' ? 0 : (lo2 + hi2) / 2); grp.add(q); };
          bar(a0, a1, 0.1, 0.25); bar(a0, a1, p.top - 0.2, p.top); bar(a0, a0 + 0.12, 0.1, p.top); bar(a1 - 0.12, a1, 0.1, p.top); };
        const fixed = new THREE.Group(); walls.add(fixed);
        if (o === 'h') { fixed.position.set(0, 0, c - 0.1); slide.position.set(0, 0, c + 0.1); } else { fixed.position.set(c - 0.1, 0, 0); slide.position.set(c + 0.1, 0, 0); }
        pane(fixed, o0, o0 + half + 0.05); pane(slide, o0 + half - 0.05, o1);
        walls.add(slide);
        const col = o === 'h' ? { x0: o0, x1: o1, z0: c - 0.25, z1: c + 0.25 } : { x0: c - 0.25, x1: c + 0.25, z0: o0, z1: o1 };
        const door = { kind: 'slide', slide, axis: o === 'h' ? 'x' : 'z', travel: -(half - 0.1), t: 0, target: 0, open: 1, upper, dy, name: 'Terrace door', terraceDoor: true, x: o === 'h' ? p.at : c, z: o === 'h' ? c : p.at, main: false, col: { ...col, door: null, k: 'door' } };
        door.col.door = door;
        slide.userData.door = door; slide.traverse((q) => { q.userData.door = door; });
        slide.position[door.axis] = 0;
        doorList.push(door);
        curColl.push(door.col);
      } else if(p.kind==='door' && p.pocket && o==='v'){
        // Two half-width leaves run into the adjacent wall on either side.
        along(o0-fw,o1+fw,p.top-0.03,p.top+fw,0.3,mFrame);
        const slide=new THREE.Group();
        slide.position.set(c,0,p.at);
        walls.add(slide);
        for(const sign of [-1,1]){
          const panel=new THREE.Mesh(new THREE.BoxGeometry(0.12,p.top-0.08,p.w/2-0.02),mDoor);
          panel.position.set(0,p.top/2,sign*p.w/4);
          const pull=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.64,0.055),champagne);
          pull.position.z=-sign*(p.w/4-0.14);
          panel.add(pull);
          slide.add(panel);
        }
        const col={x0:c-0.2,x1:c+0.2,z0:o0,z1:o1,k:'door'};
        const door={kind:'slide',pocket:true,slide,travel:p.w/2,t:0,target:0,open:1,upper,dy,name:p.room,x:c,z:p.at,col};
        col.door=door;
        slide.traverse(q=>{q.userData.door=door;});
        doorList.push(door);
        curColl.push(col);
      } else if (p.kind === 'door') {
        along(o0 - fw, o1 + fw, p.top - 0.03, p.top + fw, 0.3, mFrame);
        along(o0 - fw, o0 + 0.03, 0, p.top, 0.3, mFrame);
        along(o1 - 0.03, o1 + fw, 0, p.top, 0.3, mFrame);
        // the leaf: hinged at the doorway, it swings into the room it belongs to (click it, or press F, to open and close)
        const into = outer ? inDir : sideOf(p.room, o, c);
        const leafLen = p.w - 0.1, th = 0.15, hgt = p.top - 0.08;
        const m = p.main ? (st.family === 'modern' ? mSlats : mDoor) : p.room?.startsWith('bath') ? mat('#e9e6df', { roughness: 0.5 }) : mDoor;
        const pivot = new THREE.Group();
        if (o === 'h') pivot.position.set(o0 + 0.04, 0.04, c); else pivot.position.set(c, 0.04, o0 + 0.04);
        const leafMesh = new THREE.Mesh(o === 'h' ? new THREE.BoxGeometry(leafLen, hgt, th) : new THREE.BoxGeometry(th, hgt, leafLen), m);
        if (o === 'h') leafMesh.position.set(leafLen / 2, hgt / 2, 0); else leafMesh.position.set(0, hgt / 2, leafLen / 2);
        leafMesh.castShadow = leafMesh.receiveShadow = true;
        const knob = (side) => {
          const hardware = mat('#b39667', { metalness: 0.8, roughness: 0.26 });
          const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,p.main ? 2.65 : 0.42,10),hardware);
          const offset = leafLen / 2 - 0.29, depth = side * (th / 2 + 0.13);
          handle.position.set(o === 'h' ? offset : depth, (p.main ? 3.5 : 3.1) - hgt/2, o === 'h' ? depth : offset);
          if (!p.main) handle.rotation[o === 'h' ? 'z' : 'x'] = Math.PI/2;
          leafMesh.add(handle);
          for (const dy of p.main ? [-1.14,1.14] : [0]) {
            const pin = new THREE.Mesh(new THREE.BoxGeometry(o === 'h' ? 0.09 : 0.17,0.09,o === 'h' ? 0.17 : 0.09),hardware);
            pin.position.copy(handle.position);
            pin.position.y += dy;
            pin.position[o === 'h' ? 'z' : 'x'] -= side * 0.07;
            leafMesh.add(pin);
          }
        };
        knob(1); knob(-1);
        if(premium && !p.room?.startsWith('bath')) {
          // Inlaid metal detailing follows the moving leaf.
          const classic=styleId==='garden';
          const bars=classic?[[0,-1.28,leafLen-0.68,0.045],[0,1.98,leafLen-0.68,0.045],
            [0,0.35,0.04,3.26]]:[[0,0,leafLen-0.1,0.036],[0,0.18,leafLen-0.1,0.036]];
          if(classic) {
            bars[2][0]=(leafLen-0.68)/2;
            bars.push([-bars[2][0],0.35,0.04,3.26]);
          }
          for(const [s,y,w,h] of bars) {
            const thick=th+0.012;
            const inlay=new THREE.Mesh(new THREE.BoxGeometry(o==='h'?w:thick,h,o==='h'?thick:w),champagne);
            inlay.position.set(o==='h'?s:0,y,o==='h'?0:s);
            leafMesh.add(inlay);
          }
        }
        pivot.add(leafMesh);
        walls.add(pivot);
        const open = o === 'h' ? (into > 0 ? -Math.PI / 2 : Math.PI / 2) : (into > 0 ? Math.PI / 2 : -Math.PI / 2);
        const col = o === 'h' ? { x0: o0, x1: o1, z0: c - 0.2, z1: c + 0.2 } : { x0: c - 0.2, x1: c + 0.2, z0: o0, z1: o1 };
        const door = { kind: 'swing', pivot, open, t: 0, target: 0, upper, dy, mesh: leafMesh, name: p.room, x: o === 'h' ? p.at : c, z: o === 'h' ? c : p.at, main: !!p.main, col: { ...col, door: null, k: 'door' } };
        door.col.door = door;
        pivot.rotation.y = 0;                                          // every door starts shut
        leafMesh.userData.door = door;
        doorList.push(door);
        curColl.push(door.col);
        if (outer) along(o0 - 0.8, o1 + 0.8, p.top + 0.45, p.top + 0.72, 0.9, st.family === 'spanish' ? mRoofTile : mTrim, outSide * (t / 2 + 0.9));
        if (p.main) {                                             // lights beside the entrance
          const lm = mat('#fff3d0', { emissive: '#ffd890', emissiveIntensity: 1.2 });
          along(o0 - 0.75, o0 - 0.45, 6.2, 6.8, 0.12, lm, outSide * (t / 2 + 0.12));
          along(o1 + 0.45, o1 + 0.75, 6.2, 6.8, 0.12, lm, outSide * (t / 2 + 0.12));
        }
      }
    }

    for (const l of hl.values()) addLine('h', l);
    for (const l of vl.values()) addLine('v', l);

    // Slim oak headwalls follow the actual bed, clear of doors and windows.
    if(furniture) for(const f of L.furniture||[]) {
      if(!/^bed(King|Queen|Single)$/.test(f.k)) continue;
      const r=L.rooms.find(q=>q.id===f.room);
      if(!r || r.type!=='bed') continue;
      const h=!!f.fz, dir=h?f.fz:f.fx, mid=h?f.x:f.z;
      const wall=h?r.z+(dir<0?r.d:0):r.x+(dir<0?r.w:0);
      const gap=((h?f.z:f.x)-wall)*dir-f.d/2;
      if(gap<0.18 || gap>0.65) continue;
      const half=f.w/2+0.32;
      if(OPS.some(p=>p.o===(h?'h':'v') && eq(p.c,wall) && Math.abs(mid-p.at)<half+p.w/2+0.25)) continue;
      const panel=(l,u,y,top,depth,mat)=>{
        const a=wall+dir*0.18,b=wall+dir*depth;
        if(h) box(walls,l,u,y,top,Math.min(a,b),Math.max(a,b),mat,false);
        else box(walls,Math.min(a,b),Math.max(a,b),y,top,l,u,mat,false);
      };
      panel(mid-half,mid+half,0.35,8.55,0.4,mDoor);
      for(const side of [-1,1]) {
        const x=mid+side*(half-0.19);
        panel(x-0.03,x+0.03,0.4,8.55,0.425,champagne);
      }
      panel(mid-half,mid+half,8.55,8.61,0.43,stripLight);
    }
    // ---------- floors ----------
    const floorMat = (kind) => texMat(kind, { roughness: kind.startsWith('marble') ? 0.2 : kind === 'tile' ? 0.3 : 0.5, envMapIntensity: kind.startsWith('marble') ? 1.1 : 0.55 }, kind === 'tile' ? 2.5 : 4);
    const fm = {};
    const floorKind = (r) => (r.type.endsWith('bath') || r.type === 'kitchen' ? 'tile' : r.type === 'bed' ? (site.floorBed || st.floorBed) : (site.floorLiving || st.floorLiving));
    const order = [...L.rooms.filter((r) => !r.parent), ...L.rooms.filter((r) => r.parent)];
    order.forEach((r) => {
      if (upper && r.type === 'stairs') return;                    // the stairwell: open down to the stairs below
      const k = floorKind(r);
      for(const panel of cutPanels(r,[upper && atrium?.upper===r.id && atrium])) {
      const fl = plane(panel.x, panel.x + panel.w, panel.z, panel.z + panel.d, r.parent ? 0.05 : 0.03, fm[k] ||= floorMat(k), walls);
      // Bake short-range contact shade into a small, room-local UV set.
      // No additional lights, shadow passes or per-frame updates.
      if(furniture && r.type!=='stairs') {
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=128;
        const ctx=canvas.getContext('2d');
        const windows=OPS.filter(p=>p.kind==='window' && p.room===r.id);
        ctx.fillStyle=windows.length?'#cacaca':'#eee'; ctx.fillRect(0,0,128,128);
        ctx.scale(128/panel.w,128/panel.d);
        ctx.translate(panel.w/2,panel.d/2);
        ctx.scale(1,-1);
        ctx.translate(-panel.x-panel.w/2,-panel.z-panel.d/2);
        // Window reveals receive more ambient sky light than deep corners.
        for(const win of windows) {
          const x=win.o==='h'?win.at:win.c, z=win.o==='h'?win.c:win.at;
          const sky=ctx.createRadialGradient(x,z,0,x,z,win.w+4);
          sky.addColorStop(0,'white');
          sky.addColorStop(0.38,'rgba(255,255,255,.85)');
          sky.addColorStop(1,'rgba(255,255,255,0)');
          ctx.fillStyle=sky; ctx.fillRect(panel.x,panel.z,panel.w,panel.d);
        }
        ctx.shadowColor='rgba(0,0,0,0.55)';
        ctx.shadowBlur=8;
        ctx.strokeStyle='#777';
        ctx.lineWidth=0.42;
        ctx.strokeRect(r.x,r.z,r.w,r.d);
        ctx.fillStyle='rgba(0,0,0,0.45)';
        for(const f of L.furniture||[]) {
          if(f.room!==r.id || f.y>0.3 || f.soft || f.deco || r.id===L.play || r.id===L.gallery?.upper) continue;
          const w=f.fx?f.d:f.w,d=f.fx?f.w:f.d;
          ctx.fillRect(f.x-w*0.45,f.z-d*0.45,w*0.9,d*0.9);
        }
        const uv=fl.geometry.attributes.position;
        const uv1=new THREE.BufferAttribute(new Float32Array(uv.count*2),2);
        for(let i=0;i<uv.count;i++) uv1.setXY(i,0.5+uv.getX(i)/panel.w,0.5+uv.getY(i)/panel.d);
        fl.geometry.setAttribute('uv1',uv1);
        fl.material=fl.material.clone();
        fl.material.aoMap=new THREE.CanvasTexture(canvas);
        fl.material.aoMap.flipY=false;
        fl.material.aoMap.channel=1;
        fl.material.aoMapIntensity=0.87;
      }
      if (!r.type.endsWith('bath') && r.type !== 'kitchen') { fl.userData.floorFor = r.type === 'bed' ? 'bed' : 'living'; floorMeshes.push({ mesh: fl, w: panel.w, d: panel.d }); }
      }
    });
    // a ceiling under every slab (the roof's underside), so rooms look finished from inside
    for (const r of L.rooms) if (!r.parent || r.separate) {
      if((outdoor || linked) && r.type==='stairs') continue;
      const cut=!upper && atrium?.lower===r.id;
      const recessed=furniture && !cut && ['lounge','drawing','dining','bed'].includes(r.type) && Math.min(r.w,r.d)>8;
      for(const p of cutPanels(r,[cut && atrium])) {
        plane(p.x,p.x+p.w,p.z,p.z+p.d,H-0.02,recessed?tray:mCeil,walls).rotation.x=Math.PI/2;
      }
      if(cut) continue;
      // Downward-facing recessed perimeter. Invisible from above in a cutaway.
      if (recessed) {
        const strip = (a,b,c,d,y,m) => {
          plane(r.x+a,r.x+b,r.z+c,r.z+d,H-y,m,walls).rotation.x=Math.PI/2;
        };
        for (const [t,gap,y,m] of [[0.45,0.85,0.19,mCeil],[1.3,0.055,0.18,stripLight]]) {
          for (const z of [t,r.d-t-gap]) strip(t,r.w-t,z,z+gap,y,m);
          for (const x of [t,r.w-t-gap]) strip(x,x+gap,t+gap,r.d-t-gap,y,m);
        }
      }
      if (r.type !== 'stairs' && r.w > 5 && r.d > 5) {                           // recessed downlights: one in a small room, two in a long one
        const spots = r.type==='kitchen'?[[0.26,0.25],[0.74,0.25],[0.26,0.75],[0.74,0.75]]:r.w>=9 && r.d>=9 ? [[0.23,0.22],[0.77,0.22],[0.23,0.78],[0.77,0.78]] : r.w > 15 || r.d > 15 ? (r.w >= r.d ? [[0.3, 0.5], [0.7, 0.5]] : [[0.5, 0.3], [0.5, 0.7]]) : [[0.5, 0.5]];
        for (const [fx, fz] of spots) { const dl = new THREE.Mesh(new THREE.CircleGeometry(0.23, 16), mDownlight); dl.rotation.x = Math.PI / 2; dl.position.set(r.x + r.w * fx, H - 0.21, r.z + r.d * fz); walls.add(dl); }
      } }

    // Attached bathrooms already share the bedroom slab.
    if(furniture) for(const r of L.rooms.filter(r=>r.type.endsWith('bath') && (r.parent || r.w<=5 || r.d<=5))) {
      // Compact attached baths use a wall shower and flush drain, leaving
      // the shared standing area open instead of adding a glass cubicle.
      const fixtures=L.furniture.filter(f=>f.room===r.id);
      const basin=fixtures.find(f=>f.k==='basin');
      if(r.type==='bath' && basin && !fixtures.some(f=>f.k==='shower') &&
         r.w>=3.5 && r.d>=4 && !fixtures.some(f=>f.k==='bathtub')){
        const x=r.x+(basin.x>r.x+r.w/2?0.95:r.w-0.95),z=r.z+r.d-0.37;
        box(walls,x-0.035,x+0.035,3.25,7.25,z-0.09,z,champagne,false);
        box(walls,x-0.035,x+0.035,7.19,7.26,z-1,z,champagne,false);
        box(walls,x-0.38,x+0.38,7.12,7.19,z-1.38,z-0.62,mFrame,false);
        box(walls,x-0.25,x+0.25,3.23,3.37,z-0.16,z,champagne,false);
        box(walls,x-0.2,x+0.2,0.065,0.08,z-0.68,z-0.28,mFrame,false);
      }
      for(const frac of [0.3,0.7]){
        const dl=new THREE.Mesh(new THREE.CircleGeometry(0.21,12),mDownlight);
        dl.rotation.x=Math.PI/2;
        dl.position.set(r.x+r.w/2,H-0.25,r.z+r.d*frac);
        walls.add(dl);
      }
    }
    let pieces = L.furniture || furnish(L);
    if(furniture) for(const f of pieces) {
      if(f.k!=='kupper' && f.k!=='hood')continue;
      const {x,z,fx,fz,w,d,y}=f;
      const run=(offset,depth,lo,hi,m)=>{
        const cx=x+fx*offset,cz=z+fz*offset;
        const dx=(fx?depth:w)/2,dz=(fz?depth:w)/2;
        box(walls,cx-dx,cx+dx,lo,hi,cz-dz,cz+dz,m,false);
      };
      run(-d/2+0.05,0.08,3,y,mat(0xd5c8b5));
      if(f.k==='kupper')run(d/2-0.13,0.09,y-0.045,y,stripLight);
    }
    if(atrium) {
      const {x,z,w,d}=atrium;
      pieces=pieces.filter(i=>upper?i.room!==atrium.upper || i===atrium.seat:i.room!==atrium.lower || !['fan','pendant'].includes(i.k));
      if(upper) {
        curColl.push({x0:x-0.08,x1:x+w+0.08,z0:z-0.08,z1:z+d+0.08,k:'gallery'});
        for(const [lo,hi,m] of [[0,0.18,mFrame],[0.18,3.4,mGlass],[3.4,3.54,champagne]]) {
          for(const a of [x,x+w]) box(walls,a-0.06,a+0.06,lo,hi,z,z+d,m,false);
          for(const b of [z,z+d]) box(walls,x,x+w,lo,hi,b-0.06,b+0.06,m,false);
        }
        if(furniture) for(let i=0;i<3;i++) {
          const ring=new THREE.Mesh(new THREE.TorusGeometry(Math.min(w,d)*(0.22+i*0.055),0.055,8,48),stripLight);
          ring.rotation.x=Math.PI/2+0.13*i;
          ring.position.set(x+w/2,1+i*1.55,z+d/2);
          walls.add(ring);
          box(walls,x+w/2-0.015,x+w/2+0.015,ring.position.y,H,z+d/2+ring.geometry.parameters.radius-0.015,z+d/2+ring.geometry.parameters.radius+0.015,champagne,false);
        }
      }
    }
    if(furniture && upper && site.extra==='play') {
      const lounge=L.rooms.find(r=>r.type==='lounge' && !r.att);
      if(lounge && Math.min(lounge.w,lounge.d)>=9) {
        pieces=pieces.filter(i=>i.room!==lounge.id || i.k==='fan');
        const x=lounge.x+lounge.w/2,z=lounge.z+lounge.d/2;
        const rug=new THREE.Mesh(new THREE.CylinderGeometry(2.4,2.4,0.08,40),mat('#d7ae79'));
        rug.position.set(x,0.086,z); walls.add(rug);
        for(let i=0;i<8;i++) {
          const a=x+Math.cos(i*2.4)*1.25,b=z+Math.sin(i*2.4)*1.25;
          box(walls,a-0.22,a+0.22,0.13,0.58,b-0.22,b+0.22,mat(['#467f78','#d67547','#e9bb48','#7792b6'][i%4]),false);
        }
      }
    }
    curColl.push(...furnitureColliders(pieces));
    if (furniture) {
      const furn = new THREE.Group(); walls.add(furn); furnitureFloors.push(furn);
      const reg = { rugs: [], art: [] };
      const dec = buildDecor(L, pieces, lk || LOOKS.modern, styleId);
      furn.add(dec.group); reg.art = dec.reg.art; decorRegs.push(reg);
      furnReady.push(addFurniture(furn, [...pieces, ...dec.items], reg));
    }
    return pieces;
  }
  const piecesG = buildStorey(L, 0, false);
  const piecesU = U ? buildStorey(U, STOREY, true) : [];
  curColl = colliders;
  const midG = new THREE.Group(); world.add(midG);                    // the floor slab between the storeys
  const stairsG = new THREE.Group(); world.add(stairsG);              // the flight and its handrail
  const stairsRoom = L.rooms.find((r) => r.type === 'stairs');
  const upStairs = U && U.rooms.find((r) => r.type === 'stairs');

  // ---------- the stair-head room (mumty): at least 10 x 14 ft, over the stairs and grown towards the middle of the roof ----------
  const mum = site.roof==='hip' || (outdoor && !U?.plan.unit) ? null : mumtyBox(U ? upStairs : stairsRoom, U ? U.B : B);
  // The return flight occupies the unused half of the long stair bay.
  const roofHole=linked && mum ? {x:upStairs.x,z:upStairs.z+(L.plan.sepStairs?3.4:3.2),w:3.5,d:11.4}:upStairs;
  if(linked && mum)mum.sr=roofHole;

  // ---------- roof ----------
  // slab over a storey (with a stairwell hole when the storey above reaches it), a parapet round it, a cornice, a water tank
  const ov = 0.45;
  const pm = premium ? mExt : st.family === 'spanish' ? mExt : st.family === 'modern' ? mTrim : mExt;
  // cover: rooms of the storey above; the parapet runs only where the roof edge is open (the terrace), not under its walls
  const hipRoof = (parent, bx0, bx1, bz0, bz1, y, rise) => {         // a four-sided roof, the ridge along the longer side
    const w = bx1 - bx0, dd = bz1 - bz0, along = w >= dd, inset = Math.min(w, dd) / 2 - 0.01, xc = (bx0 + bx1) / 2, zc = (bz0 + bz1) / 2;
    const A = [bx0, y, bz0], Bv = [bx1, y, bz0], C = [bx1, y, bz1], Dv = [bx0, y, bz1];
    const r1 = along ? [bx0 + inset, y + rise, zc] : [xc, y + rise, bz0 + inset], r2 = along ? [bx1 - inset, y + rise, zc] : [xc, y + rise, bz1 - inset];
    const faces = along ? [[A, Bv, r2, r1], [C, Dv, r1, r2], [Dv, A, r1], [Bv, C, r2]] : [[Dv, A, r1, r2], [Bv, C, r2, r1], [A, Bv, r1], [C, Dv, r2]];
    const pos = [], uvs = [];
    const vert = (v) => { pos.push(...v); uvs.push((v[0] + v[2]) / 5, v[1] / 3); };
    for (const f of faces) {
      if (f.length === 4) { for (const k of [0, 1, 2, 0, 2, 3]) vert(f[k]); } else for (const v of f) vert(v);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: makeTex('roofTile', st.tile || null), roughness: 0.8, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    box(parent, bx0 - 0.1, bx1 + 0.1, y - 0.1, y + 0.1, bz0 - 0.1, bz1 + 0.1, mTrim, false);          // the eave board
  };
  const roofOf = (B, y, parent, ph, hole, top, cover = null) => {   // y: top of the walls
    const x0 = B.x - ov, x1 = B.x + B.w + ov, z0 = B.z - ov, z1 = B.z + B.d + ov, pt = 0.6, m = mConcrete;
    const near = (a, b) => Math.abs(a - b) < 0.06;
    const freeSpans = (o, c, lo, hi) => {                         // parts of an edge with no room of the storey above on it
      if (!cover) return [[lo, hi]];
      const cuts = cover.filter((r) => (o === 'h' ? r.z - 0.06 <= c && r.z + r.d + 0.06 >= c : r.x - 0.06 <= c && r.x + r.w + 0.06 >= c))   // any room of the floor above that touches or crosses this edge line
        .map((r) => (o === 'h' ? [r.x, r.x + r.w] : [r.z, r.z + r.d])).sort((a, b) => a[0] - b[0]);
      const out = []; let cur = lo;
      for (const [a, b] of cuts) { if (a > cur + 0.3) out.push([cur, a]); cur = Math.max(cur, b); }
      if (hi > cur + 0.3) out.push([cur, hi]);
      return out.map(([a, b]) => [near(a, lo + ov) || a <= lo + ov + 0.01 ? lo : a, near(b, hi - ov) || b >= hi - ov - 0.01 ? hi : b]);
    };
    for(const p of cutPanels({x:x0,z:z0,w:x1-x0,d:z1-z0},[hole,!top && atrium,...shafts])) {
      box(parent,p.x,p.x+p.w,y,y+SLAB,p.z,p.z+p.d,m);
    }
    box(parent, x0 - 0.15, x1 + 0.15, y - 0.05, y + SLAB + 0.05, z0 - 0.15, z0, mTrim);     // slab edge band (front)
    if (top && site.roof === 'hip') {                                                            // a sloped tiled roof over the walls, with eaves, instead of the parapet
      hipRoof(parent, B.x - 1.6, B.x + B.w + 1.6, B.z - 1.6, B.z + B.d + 1.6, y + SLAB, Math.min(B.w, B.d) * 0.27 + 1.2);
      return;
    }
    const capM = st.family === 'spanish' ? mRoofTile : mTrim;                                       // coping on the parapet
    const y0 = y + SLAB, y1 = y + SLAB + ph, c1 = y1 + 0.22;
    for (const [a, b] of freeSpans('h', B.z, x0, x1)) {
      if(!top && styleId==='timber') {
        box(parent,a,b,y0,y0+0.4,z0,z0+pt,mTrim,false);
        box(parent,a,b,y0+0.4,y1,z0+0.23,z0+0.31,mGlass,false);
        for(let x=a;x<b;x+=4) box(parent,x,x+0.09,y0,y1,z0+0.1,z0+0.36,mFrame,false);
        box(parent,a,b,y0-0.12,y0-0.05,z0-0.2,z0-0.15,stripLight,false);
      } else box(parent, a, b, y0, y1, z0, z0 + pt, pm, top); box(parent, a - 0.1, b + 0.1, y1, c1, z0 - 0.1, z0 + pt + 0.1, capM); }
    for (const [a, b] of freeSpans('h', B.z + B.d, x0, x1)) { box(parent, a, b, y0, y1, z1 - pt, z1, pm, top); box(parent, a - 0.1, b + 0.1, y1, c1, z1 - pt - 0.1, z1 + 0.1, capM); }
    for (const [a, b] of freeSpans('v', B.x, z0, z1)) { box(parent, x0, x0 + pt, y0, y1, a, b, pm, top); box(parent, x0 - 0.1, x0 + pt + 0.1, y1, c1, a, b, capM); }
    for (const [a, b] of freeSpans('v', B.x + B.w, z0, z1)) { box(parent, x1 - pt, x1, y0, y1, a, b, pm, top); box(parent, x1 - pt - 0.1, x1 + 0.1, y1, c1, a, b, capM); }
    if (st.family === 'spanish') for (const [a, b] of freeSpans('h', B.z, x0, x1)) {                          // a sloping tiled hood along the open part of the front, under the parapet
      const tilt = new THREE.Mesh(new THREE.BoxGeometry(b - a + 0.6, 0.25, 2.2), mRoofTile);
      tilt.position.set((a + b) / 2, y + SLAB + ph * 0.45, z0 - 0.7); tilt.rotation.x = -0.45; tilt.castShadow = true; parent.add(tilt);
    }
    if (st.family === 'classic') {
      const kz0 = B.z - 1, kz1 = B.z + B.d + 1, kx0 = B.x - 1, kx1 = B.x + B.w + 1, ky0 = y + SLAB + ph, ky1 = y + 0.4 + ph + SLAB, kt = 1.6;     // a cornice ring round the parapet, not a plate over the whole roof (it hung 3 ft above the floor upstairs)
      if (top) {
        box(parent, kx0, kx1, ky0, ky1, kz0, kz0 + kt, mTrim); box(parent, kx0, kx1, ky0, ky1, kz1 - kt, kz1, mTrim);
        box(parent, kx0, kx0 + kt, ky0, ky1, kz0 + kt, kz1 - kt, mTrim); box(parent, kx1 - kt, kx1, ky0, ky1, kz0 + kt, kz1 - kt, mTrim);
      }
      const c0 = 0.9, ct = 0.6, cx0 = B.x - c0, cx1 = B.x + B.w + c0, cz0 = B.z - c0, cz1 = B.z + B.d + c0;
      box(parent, cx0, cx1, y - 0.7, y, cz0, cz0 + ct, mTrim); box(parent, cx0, cx1, y - 0.7, y, cz1 - ct, cz1, mTrim);
      box(parent, cx0, cx0 + ct, y - 0.7, y, cz0, cz1, mTrim); box(parent, cx1 - ct, cx1, y - 0.7, y, cz0, cz1, mTrim);
    }
    if (top) {
      if (!mum) {                                                   // no stair-head room: the tank stands on the roof itself
        box(parent, B.x + B.w - 5, B.x + B.w - 2, y + SLAB, y + SLAB + 2.8, B.z + B.d - 4, B.z + B.d - 1.5, mat('#2f3f4a', { roughness: 0.5 }));
        box(parent, B.x + B.w - 5.3, B.x + B.w - 1.7, y + SLAB + 2.8, y + SLAB + 3.0, B.z + B.d - 4.3, B.z + B.d - 1.2, mat('#3b4d59'));
      }
      for (let i = 0; i < 2; i++) {                                 // AC units along the back parapet, clear of the stair-head room
        const ax0 = B.x + 2 + i * 3.5, ax1 = ax0 + 2.6, az0 = B.z + B.d - 2.6, az1 = B.z + B.d - 1.4;
        if (mum && ax1 > mum.x0 - 0.8 && ax0 < mum.x1 + 0.8 && az1 > mum.z0 - 0.8 && az0 < mum.z1 + 0.8) continue;
        box(parent, ax0, ax1, y + SLAB, y + SLAB + 1.9, az0, az1, mat('#d9dcdc', { roughness: 0.5, metalness: 0.2 }), true);
      }
    }
  };
  curColl = roofColliders;
  if (!U) { roofOf(B, H, roofG, 2.6, null, true); curColl = colliders; }
  else {
    curColl = colliders;
    roofOf(B, H, midG, 3, stairsRoom, false, U.rooms.filter((r) => !r.parent || r.separate));
    if (U.B.z < B.z - 0.5) {                                          // a first floor that stands over the car porch too: its floor slab reaches forward over the porch
      const sx0 = Math.min(U.B.x, B.x), sx1 = Math.max(U.B.x + U.B.w, B.x + B.w);
      box(midG, sx0, sx1, H, H + SLAB, U.B.z, B.z + 0.2, mConcrete, false);
      box(midG, sx0 - 0.15, sx1 + 0.15, H - 0.3, H + SLAB + 0.05, U.B.z - 0.15, U.B.z + 0.05, mTrim, false);
    }
    curColl = roofColliders;
    const roofBox=outdoor && !U.plan.unit ? {...U.B,z:upStairs.z+upStairs.d,d:U.B.z+U.B.d-upStairs.z-upStairs.d} : U.B;
    roofOf(roofBox, STOREY + H, roofG, 2.6, mum ? roofHole : null, true);      // the stairs go on up through the roof slab
    curColl = colliders;
    // a guard wall round the terrace edge keeps walkers on the slab
    upperColliders.push({ x0: B.x - 2, x1: B.x - 0.4, z0: B.z - 2, z1: B.z + B.d + 2 }, { x0: B.x + B.w + 0.4, x1: B.x + B.w + 2, z0: B.z - 2, z1: B.z + B.d + 2 },
      { x0: B.x - 2, x1: B.x + B.w + 2, z0: B.z - 2, z1: B.z - 0.4 }, { x0: B.x - 2, x1: B.x + B.w + 2, z0: B.z + B.d + 0.4, z1: B.z + B.d + 2 });
    // a handrail round the terrace edge keeps walkers on the slab
  }

  // ---------- the stairs ----------
  // A straight flight along the stairs room's longer side. It starts beside the ground-floor door and ends beside the
  // first-floor door (a flat landing the width of each door, or none when the door is in the end wall), so a visitor
  // walking in at one door steps out of the other at exactly the floor's height.
  let stairs = null;
  if (U && stairsRoom && upStairs) {
    const sr = stairsRoom, alongX = sr.w > sr.d, len = alongX ? sr.w : sr.d, wid = alongX ? sr.d : sr.w, lo = alongX ? sr.x : sr.z;
    const doorOf = (lay, rm) => lay.openings.find((o) => o.kind === 'door' && (o.room === rm.id || o.to === rm.id));
    const spanOf = (d) => {
      if (!d) return null;
      const longWall = alongX ? d.o === 'h' : d.o === 'v';
      if (longWall) return [Math.max(0, d.at - d.w / 2 - lo), Math.min(len, d.at + d.w / 2 - lo)];
      return Math.abs(d.c - lo) < 0.3 ? [0, 0] : [len, len];
    };
    const gd = doorOf(L, sr), ud = doorOf(U, upStairs);
    const gS = spanOf(gd) || [0, 0], uS = spanOf(ud) || [len, len];
    // a turning stair (two flights side by side, a landing at the far end: 9 steps of 7 in with 9 in treads in each) when the room is 6.5 ft wide or more
    // and 12.5 ft long or more, and both doors are at the same end
    const doorMid = (d, sp) => (d ? (sp[0] + sp[1]) / 2 : null), gm = doorMid(gd, gS), um = doorMid(ud, uS);
    // Three transverse treads, a square landing, then one run along the boundary.
    // Use the same local coordinates for the mesh and walking surface.
    const cornerFlight=()=>{
      const dir=L.plan.sepStairs?1:-1;
      const start=dir>0?sr.z:sr.z+len;
      const z=u=>start+dir*u;
      const timber=texMat('oak',{roughness:0.38},3);
      const steel=mat('#292927',{metalness:0.62,roughness:0.3});
      const block=(a,b,c,d,y,h,m)=>box(stairsG,sr.x+a,sr.x+b,y,y+h,Math.min(z(c),z(d)),Math.max(z(c),z(d)),m,false);
      const rise=STOREY/18, tr=(len-6.6)/14;
      const step=(a,b,c,d,y)=>{
        block(a,b,c,d,y-0.16,0.16,timber);
        block(a+0.09,b-0.09,c+0.09,d-0.09,y-0.24,0.08,steel);
      };
      const entryTread=3.5/3;
      for(let i=0;i<3;i++) step(i*entryTread,(i+1)*entryTread,0,3.4,(i+1)*rise);
      step(3.5,wid,0,3.4,4*rise);
      for(let i=0;i<14;i++) {
        const u=3.4+i*tr;
        step(3.5,wid,u,u+tr,(5+i)*rise);
        block(3.52,3.61,u,u+0.08,(5+i)*rise,3,steel);
      }
      step(0,wid,len-3.2,len,STOREY);
      // A bench under the high end faces the porch. The left half stays walkable.
      const cushion=mat('#688679',{roughness:0.93});
      block(3.75,5.55,10.2,14.6,0.08,1.04,timber);
      block(3.68,5.6,10.16,14.64,1.12,0.37,cushion);
      block(5.35,5.65,10.16,14.64,1.48,1.32,cushion);
      block(0.38,3.42,9.9,15.2,0.055,0.025,mat('#ba956d'));
      const rail=(x0,u0,y0,x1,u1,y1)=>{
        const a=new THREE.Vector3(sr.x+x0,y0,z(u0)),b=new THREE.Vector3(sr.x+x1,y1,z(u1));
        const v=b.clone().sub(a);
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(v.length(),0.11,0.11),steel);
        mesh.position.lerpVectors(a,b,0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),v.normalize());
        stairsG.add(mesh);
      };
      for(const h of [1,2,3]){
        rail(3.56,3.4,5*rise+h,3.56,len-3.2,STOREY+h);
        rail(0,3.38,rise+h,3.56,3.38,4*rise+h);
        rail(0,len-3.2,STOREY+h,3.56,len-3.2,STOREY+h);
      }
      for(const x of [0.1,1.75,3.5]){
        block(x,x+0.07,3.33,3.4,rise*(1+x/entryTread),3,steel);
        block(x,x+0.07,len-3.28,len-3.2,STOREY,3,steel);
      }
      const barrier=(x0,x1,a,b)=>({x0:sr.x+x0,x1:sr.x+x1,z0:Math.min(z(a),z(b)),z1:Math.max(z(a),z(b)),k:'rail'});
      colliders.push(barrier(3.44,7,3.4,len),barrier(0,3.52,3.32,3.48));
      upperColliders.push(barrier(3.38,3.61,3.4,len-3.2),barrier(0,3.5,0,3.4));
      const roofUp=!!mum;
      const n=16,run=len-6.6,going=run/n;
      if(roofUp){
        for(let i=0;i<n;i++){
          const u=len-3.2-i*going,y=STOREY*(1+(i+1)/n);
          step(0.05,3.43,u-going,u,y);
          for(const x of [0.12,3.3])block(x,x+0.065,u-going,u-going+0.08,y-0.1,3.15,steel);
        }
        for(const x of [0.15,3.33])for(const h of [1,2,3])
          rail(x,len-3.2,STOREY+h,x,3.4,2*STOREY+h);
        // The roof slab supplies the upper landing. Guard the other three edges.
        for(const x of [-0.1,3.6]){
          roofColliders.push(barrier(x-0.06,x+0.06,3.4,len-3.2));
          for(const h of [1,2,3])rail(x,3.4,2*STOREY+h,x,len-3.2,2*STOREY+h);
          for(let i=0;i<=4;i++){
            const u=3.4+run*i/4;
            block(x-0.04,x+0.04,u,u+0.08,2*STOREY,3,steel);
          }
        }
        roofColliders.push(barrier(0,3.6,len-3.2,len-3.08));
        for(const h of [1,2,3])rail(-0.1,len-3.2,2*STOREY+h,3.6,len-3.2,2*STOREY+h);
      }else upperColliders.push(barrier(0,3.5,3.4,len-3.2));
      const sideEnd=dir>0?len:len-3.2;
      upperColliders.push(barrier(0,0.12,0,sideEnd));
      for(const h of [1,2,3])rail(0.08,0,STOREY+h,0.08,sideEnd,STOREY+h);
      for(let u=0;u<sideEnd;u+=3)block(0.04,0.12,u,u+0.08,STOREY,3,steel);
      const hxz=(x,p)=>{
        const u=(p-start)*dir;
        if(u<3.4)return Math.max(1,Math.min(4,1+Math.floor((x-sr.x)/entryTread)))*rise;
        if(x<sr.x+3.5 && u<len-3.2)return 0;
        return u>=len-3.2?STOREY:Math.min(18,5+Math.floor((u-3.4)/tr))*rise;
      };
      const hz=(x,p,ref)=>{
        const u=(p-start)*dir;
        if(roofUp && ref>1.5*STOREY && (u<=3.4 || u>=len-3.2 || x>sr.x+3.5))return 2*STOREY;
        if(x<sr.x+3.5 && u>=3.4){
          if(ref<STOREY/2)return 0;
          if(roofUp && u<len-3.2)return STOREY*(1+Math.min(n,Math.ceil((len-3.2-u)/going))/n);
        }
        return hxz(x,p);
      };
      const outside=d=>d.o==='h'?{x:d.at,z:d.c+(d.c>sr.z+len/2?1.8:-1.8)}:{x:d.c-1.8,z:d.at};
      return {room:sr,alongX:false,lo,len,wid,dir,n:18,hxz,hz,roofUp,entry:[outside(gd),outside(ud)]};
    };
    const turned = (() => {
      if(linked && gd && ud && wid===7 && len===18) return cornerFlight();
      if (!turningStair(sr) || gm == null || um == null || (gm < len / 2) !== (um < len / 2)) return null;
      const dir = gm < len / 2 ? 1 : -1, { u0, wf, ld, run } = stairPlan(sr);
      const n = Math.max(9, Math.min(11, Math.round(run / 0.8))), tr = run / n, half = STOREY / 2, stepH = half / n;     // nine steps of 7 in risers in each flight at the least, treads of 8 to 10 in
      const mStep = st.floorLiving.startsWith('marble') ? texMat(st.floorLiving, { roughness: 0.35 }, 4) : mTrim;
      const lowX = alongX ? sr.x : sr.z, lowAcross = alongX ? sr.z : sr.x;
      const bx = (ua, ub, va, vb, y0, y1, m, solid = false) => {            // a box from u (along, from the doors' end) and v (across, from the low side) ranges
        const a = dir > 0 ? [ua, ub] : [len - ub, len - ua];
        if (alongX) box(stairsG, sr.x + a[0], sr.x + a[1], y0, y1, sr.z + va, sr.z + vb, m, false);
        else box(stairsG, sr.x + va, sr.x + vb, y0, y1, sr.z + a[0], sr.z + a[1], m, false);
        return a;
      };
      const steel=mat('#292b2b',{roughness:0.34,metalness:0.57});
      const tread=texMat('oak',{color:'#c69364',roughness:0.38},3);
      for (let i = 0; i < n; i++) {
        for(const [a,v,y] of [[u0+i*tr,0,(i+1)*stepH],[len-ld-(i+1)*tr,wid-wf,half+(i+1)*stepH]]) {
            bx(a-0.03,a+tr+0.03,v+0.03,v+wf-0.03,y-0.14,y,tread);
            bx(a,a+tr,v+0.1,v+wf-0.1,y-0.21,y-0.14,steel);
          }
      }
      bx(len - ld, len, 0.05, wid - 0.05, half - 0.5, half, mStep);                                         // the half landing
      bx(0, u0, 0.05, wid - 0.05, STOREY - 0.5, STOREY, mStep);                                              // the floor at the doors' end, over the foot of the stair
      const wl = dir>0 ? [u0,len-ld] : [ld,len-u0];
      const dv = alongX ? { x0: sr.x + wl[0], x1: sr.x + wl[1], z0: sr.z + wf, z1: sr.z + wid - wf } : { x0: sr.x + wf, x1: sr.x + wid - wf, z0: sr.z + wl[0], z1: sr.z + wl[1] };
      colliders.push({ ...dv, k: 'rail' }); upperColliders.push({ ...dv, k: 'rail' });
      // a handrail along each flight's outer wall
      const rail = (v, y0, y1, uA, uB) => {
        const A = alongX ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(0, 0, 0), at = (u, y) => { const o = dir > 0 ? u : len - u; return alongX ? new THREE.Vector3(sr.x + o, y, sr.z + v) : new THREE.Vector3(sr.x + v, y, sr.z + o); };
        void A;
        const p0 = at(uA, y0 + 3), p1 = at(uB, y1 + 3), vec = p1.clone().sub(p0);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(vec.length(), 0.14, 0.14), mFrame);
        bar.position.copy(p0.clone().add(p1).multiplyScalar(0.5)); bar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), vec.clone().normalize()); bar.castShadow = true; stairsG.add(bar);
        const toWall = v < wid / 2 ? -1 : 1, nb = Math.max(2, Math.round(vec.length() / 2.6));         // brackets that hold the rail to the wall
        for (let k = 0; k < nb; k++) {
          const q = p0.clone().lerp(p1, (k + 0.5) / nb), br = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.09 : 0.26, 0.11, alongX ? 0.26 : 0.09), mFrame);
          br.position.set(q.x + (alongX ? 0 : toWall * 0.13), q.y - 0.05, q.z + (alongX ? toWall * 0.13 : 0)); stairsG.add(br);
        }
      };
      // a smooth underside for a flight that is entered from below (the flights above the first floor): a plastered slope instead of the zig-zag of the steps
      const mSoffit = mInt.clone(); mSoffit.color = mInt.color; mSoffit.emissive = mInt.color; mSoffit.emissiveIntensity = 0.45;     // lit from within: an underside gets no light, and a black one looks like a slab of wood
      const soffit = (uA, uB, yA, yB, va, vb) => {
        const at2 = (u, y, v) => { const o = dir > 0 ? u : len - u; return alongX ? new THREE.Vector3(sr.x + o, y, sr.z + v) : new THREE.Vector3(sr.x + v, y, sr.z + o); };
        const T = 0.45, a = at2(uA, yA, 0), b = at2(uB, yB, 0), ex = b.clone().sub(a), L0 = ex.length();
        ex.normalize();
        let ez = alongX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3().crossVectors(ez, ex).normalize();
        if (ey.y < 0) { ez = ez.negate(); ey = ey.negate(); }
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(L0 + 0.1, T, vb - va), mSoffit);
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez));
        const mid = at2((uA + uB) / 2, (yA + yB) / 2, (va + vb) / 2);
        mesh.position.copy(mid.add(new THREE.Vector3(0, -T * 0.55, 0))); mesh.castShadow = true; mesh.receiveShadow = true; stairsG.add(mesh);
      };
      // Thin posts follow each flight independently, leaving the centre open.
      const centreGuard=base=>{
        for(const side of [0,1]){
          const v=side?wid-wf+0.045:wf-0.045;
          for(let i=0;i<n;i++){
            const a=u0+i*tr,y=base+(side?2*n-i:i+1)*stepH;
            bx(a,a+0.065,v-0.035,v+0.035,y-0.12,y+3,steel);
          }
          const point=(u,y)=>{
            const p=dir>0?u:len-u;
            return new THREE.Vector3(sr.x+(alongX?p:v),y,sr.z+(alongX?v:p));
          };
          const start=point(u0,base+(side?STOREY:stepH)+3);
          const end=point(len-ld,base+half+(side?0:stepH)+3);
          const delta=end.clone().sub(start);
          const bar=new THREE.Mesh(new THREE.BoxGeometry(delta.length(),0.14,0.15),tread);
          bar.position.lerpVectors(start,end,0.5);
          bar.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());
          stairsG.add(bar);
        }
      };
      if(!outdoor) centreGuard(0);
      if(furniture){
        // Low bench under the high return, clear of the first tread.
        const a=u0+0.15,b=a+1.6;
        bx(a,b,wid-wf+0.12,wid-0.1,0.08,1.16,tread);
        bx(a,b,wid-wf+0.1,wid-0.08,1.16,1.52,mat(0xbba88e));
        const [p,q]=dir>0?[a,b]:[len-b,len-a];
        colliders.push({k:'bench',...(alongX?
          {x0:sr.x+p,x1:sr.x+q,z0:sr.z+wid-wf,z1:sr.z+wid}:
          {x0:sr.x+wid-wf,x1:sr.x+wid,z0:sr.z+p,z1:sr.z+q})});
      }
      if(outdoor) {
        // Two open flights. Keep the terrace side clear across the top landing.
        const beam=(a,b,w,m)=>{
          const p=new THREE.Vector3(...a), q=new THREE.Vector3(...b), delta=q.clone().sub(p);
          const mesh=new THREE.Mesh(new THREE.BoxGeometry(delta.length(),w,w),m);
          mesh.position.lerpVectors(p,q,0.5);
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());
          mesh.castShadow=mesh.receiveShadow=true;
          stairsG.add(mesh);
        };
        const point=(v,y,u)=>[sr.x+v,y,sr.z+u];
        function guard(v,h0,h1,a,b) {
          for(const h of [0.65,1.3,1.95,2.6,3.1])
            beam(point(v,h0+h,a),point(v,h1+h,b),h===3.1?0.14:0.045,h===3.1?tread:steel);
          for(let i=0;i<=3;i++){
            const u=a+(b-a)*i/3,y=h0+(h1-h0)*i/3;
            beam(point(v,y-0.28,u),point(v,y+3.1,u),0.09,steel);
          }
        }
        for(const [v,h0,h1] of [[0,0,half],[wid-wf,STOREY,half]]) {
          for(const side of [v+(v===0 && sr.x>0?0.32:0.11),v+wf-0.11]){
            beam(point(side,h0-0.06,u0),point(side,h1-0.06,len-ld),0.23,steel);
            guard(side,h0,h1,u0,len-ld);
          }
        }
        for(const v of [0.1,wid-0.1]) {
          guard(v,half,half,len-ld,len);
          const col={x0:sr.x+v-0.08,x1:sr.x+v+0.08,z0:sr.z+u0,z1:sr.z+len,k:'rail'};
          colliders.push(col); upperColliders.push(col);
        }
        const left=ud.c>sr.x+wid/2 ? 0.1 : wid-0.1;
        guard(left,STOREY,STOREY,0,len);
        guard(wid-left,STOREY,STOREY,u0,len);
        upperColliders.push({x0:sr.x+left-0.08,x1:sr.x+left+0.08,z0:sr.z,z1:sr.z+u0,k:'rail'});
        upperColliders.push({x0:sr.x,x1:sr.x+wid,z0:sr.z-0.12,z1:sr.z+0.05,k:'rail'});
        for(const h of [0.65,1.3,1.95,2.6,3.1])
          beam(point(0,STOREY+h,0),point(wid,STOREY+h,0),h===3.1?0.14:0.05,h===3.1?tread:steel);
        for(const v of [0.1,wid/2,wid-0.1]) beam(point(v,STOREY,0),point(v,STOREY+3.1,0),0.1,steel);
        for(const v of [0.12,wid-0.12]) beam(point(v,0,len-ld),point(v,half,len-ld),0.18,steel);
      } else {
        if(!alongX && gd?.o==='v' && gd.openSpan){
          const [start,end]=dir>0?[u0,len]:[0,len-u0];
          colliders.push({x0:gd.c-0.07,x1:gd.c+0.07,z0:sr.z+start,z1:sr.z+end,k:'rail'});
          const low=gd.c<sr.x+wid/2, v=low?0.28:wid-0.28;
          for(let i=0;i<n;i++){
            const u=u0+(i+0.5)*tr,y=low?(i+1)*stepH:STOREY-i*stepH;
            bx(u-0.032,u+0.032,v-0.032,v+0.032,y-0.1,y+2.95,steel);
          }
        }
        rail(0.28, 0, half, u0, len - ld); rail(wid - 0.28, STOREY, half, u0, len - ld);
      }
      // the way on up to the roof: the same two flights again, one storey higher. The first floor's door at the foot of the stair meets the
      // roof flight's first step, and the flight down starts on the other lane, so the way up and the way down are never the same place.
      const roofUp = !!mum;
      if (roofUp) {
        const Y = STOREY, th = stepH + 0.1;                            // each tread runs down to the one below: closed steps, nothing to see through
        for (let i = 0; i < n; i++) {
          bx(u0 + i * tr, u0 + (i + 1) * tr, 0.05, wf, Y + (i + 1) * stepH - th, Y + (i + 1) * stepH, mStep);
          bx(len - ld - (i + 1) * tr, len - ld - i * tr, wid - wf, wid - 0.05, Y + half + (i + 1) * stepH - th, Y + half + (i + 1) * stepH, mStep);
        }
        bx(len - ld, len, 0.05, wid - 0.05, Y + half - 0.5, Y + half, mStep);
        bx(0, u0, 0.05, wid - 0.05, 2 * STOREY - 0.5, 2 * STOREY, mStep);                                  // the floor of the stair-head room
        centreGuard(STOREY);
        rail(0.28, Y, Y + half, u0, len - ld); rail(wid - 0.28, 2 * STOREY, Y + half, u0, len - ld);
        soffit(u0, len - ld, Y - 0.05, Y + half - 0.05, 0.05, wf);                                          // the way up
        soffit(len - ld, u0, Y + half - 0.05, 2 * STOREY - 0.05, wid - wf, wid - 0.05);                      // and the way back over it
      }
      const pushU = (d) => {                                          // a spot just beyond a door, in the room on its other side
        if (!d) return { x: sr.x + sr.w / 2, z: sr.z + sr.d / 2 };
        const away = d.o === 'h' ? (sr.z + sr.d / 2 > d.c ? -1 : 1) : (sr.x + sr.w / 2 > d.c ? -1 : 1);
        return d.o === 'h' ? { x: d.at, z: d.c + away * 2.4 } : { x: d.c + away * 2.4, z: d.at };
      };
      void lowX; void lowAcross;
      const hxz = (x, z, floor) => {
        const a = alongX ? x - sr.x : z - sr.z, v = alongX ? z - sr.z : x - sr.x, u = dir > 0 ? a : len - a;
        if (u < u0) return floor * STOREY;
        if (u >= len - ld) return half;
        if (v <= wid / 2) return (Math.min(n - 1, Math.floor((u - u0) / tr)) + 1) * stepH;
        return half + (Math.min(n - 1, Math.floor((len - ld - u) / tr)) + 1) * stepH;
      };
      const hz = (x, z, ref) => {                                     // the walking surface under (x, z) nearest the height the visitor is at
        const a = alongX ? x - sr.x : z - sr.z, v = alongX ? z - sr.z : x - sr.x, u = dir > 0 ? a : len - a;
        const ks = roofUp ? [0, 1] : [0];
        const c = u < u0 ? (roofUp ? [0, STOREY, 2 * STOREY] : [0, STOREY])
          : u >= len - ld ? ks.map((k) => k * STOREY + half)
          : v <= wid / 2 ? ks.map((k) => k * STOREY + (Math.min(n - 1, Math.floor((u - u0) / tr)) + 1) * stepH)
          : ks.map((k) => k * STOREY + half + (Math.min(n - 1, Math.floor((len - ld - u) / tr)) + 1) * stepH);
        return c.reduce((b2, h2) => (Math.abs(h2 - ref) < Math.abs(b2 - ref) ? h2 : b2));
      };
      return { room: sr, alongX, lo, len, wid, dir, s0: u0, s1: len - ld, n: 2 * n, turn: true, wf, ld, u0, h: () => 0, hxz, hz, roofUp, entry: [pushU(gd), pushU(ud)] };
    })();
    if (turned) stairs = turned;
    else {
    const A = { dir: 1, s0: gS[1], s1: uS[0] }, Bk = { dir: -1, s0: len - gS[0], s1: len - uS[1] };
    let pick = A.s1 - A.s0 >= Bk.s1 - Bk.s0 ? A : Bk;
    let { dir, s0, s1 } = pick;
    s0 = Math.max(0, Math.min(s0, len - 3.5)); s1 = Math.max(s0 + 3.5, Math.min(s1, len));
    if (len < 4) { s0 = 0; s1 = len; }
    const n = 16, tr = (s1 - s0) / n;
    const hOf = (u) => {                                          // height of the walking surface at u (feet from the room's low end)
      const uu = dir > 0 ? u : len - u;
      if (uu <= s0) return 0;
      if (uu >= s1) return STOREY;
      return (Math.min(n - 1, Math.floor((uu - s0) / tr)) + 1) / n * STOREY;
    };
    const mStep = st.floorLiving.startsWith('marble') ? texMat(st.floorLiving, { roughness: 0.35 }, 4) : mTrim;
    const span = (u0, u1) => (dir > 0 ? [u0, u1] : [len - u1, len - u0]);
    const put = (u0, u1, y0, y1, m) => {
      const [a0, a1] = span(u0, u1);
      if (alongX) box(stairsG, sr.x + a0, sr.x + a1, y0, y1, sr.z + 0.05, sr.z + sr.d - 0.05, m, false);
      else box(stairsG, sr.x + 0.05, sr.x + sr.w - 0.05, y0, y1, sr.z + a0, sr.z + a1, m, false);
    };
    for (let i = 0; i < n; i++) put(s0 + i * tr, s0 + (i + 1) * tr, 0, ((i + 1) / n) * STOREY, mStep);
    if (s1 < len - 0.05) put(s1, len, STOREY - 0.5, STOREY, mStep);                    // the landing at the head of the flight
    // a handrail on the side wall, rising with the steps (balusters under it)
    const off = 0.28, fixed = alongX ? sr.z + off : sr.x + off, rise = STOREY, run = s1 - s0;
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
    const at = (u, y) => { const [a0] = span(u, u); return alongX ? new THREE.Vector3(sr.x + a0, y, fixed) : new THREE.Vector3(fixed, y, sr.z + a0); };
    p0.copy(at(s0, 3.0)); p1.copy(at(s1, rise + 3.0));
    const vec = p1.clone().sub(p0), blen = vec.length();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(blen, 0.14, 0.14), mFrame);
    bar.position.copy(p0.clone().add(p1).multiplyScalar(0.5));
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), vec.clone().normalize());
    bar.castShadow = true; stairsG.add(bar);
    for (let i = 0; i < n; i += 2) {
      const u = s0 + (i + 0.5) * tr, top = ((i + 1) / n) * STOREY, ph = 3.0 + (u - s0) / run * rise;
      const q = at(u, (top + ph) / 2);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.07, ph - top, 0.07), mFrame); bal.position.copy(q); stairsG.add(bal);
    }
    const push = (lay, rm, d) => {                                // a spot just beyond a door, in the room on its other side
      if (!d) return { x: sr.x + sr.w / 2, z: sr.z + sr.d / 2 };
      const away = d.o === 'h' ? (sr.z + sr.d / 2 > d.c ? -1 : 1) : (sr.x + sr.w / 2 > d.c ? -1 : 1);
      return d.o === 'h' ? { x: d.at, z: d.c + away * 2.4 } : { x: d.c + away * 2.4, z: d.at };
    };
    stairs = { room: sr, alongX, lo, len, wid, dir, s0, s1, n, h: hOf, entry: [push(L, sr, gd), push(U, upStairs, ud)] };
    }
  }

  // ---------- the way up to the roof ----------
  // A turning stair carries on with a second pair of flights (built with it). A straight stair turns back over itself: the way up is the
  // far half of the width and the way down is the near half, split by a wall, so the two are never the same place.
  if (U && stairs && upStairs && site.roof !== 'hip' && !linked && !stairs.turn) {
    const sr = upStairs, { alongX, len, dir, s0, s1, wid } = stairs, yR = STOREY + H + SLAB, rise = yR - STOREY, n2 = 16, tr = (s1 - s0) / n2;
    const mStep = st.floorLiving.startsWith('marble') ? texMat(st.floorLiving, { roughness: 0.35 }, 4) : mTrim;
    const span = (u0, u1) => (dir > 0 ? [u0, u1] : [len - u1, len - u0]);
    const lift = 0.55, v0 = wid / 2 + 0.2, v1 = wid - 0.05;          // the turn: the first step of the roof flight sits one rise above the landing
    const put = (a0, a1, va, vb, y0, y1, m) => {
      if (alongX) box(stairsG, sr.x + a0, sr.x + a1, y0, y1, sr.z + va, sr.z + vb, m, false);
      else box(stairsG, sr.x + va, sr.x + vb, y0, y1, sr.z + a0, sr.z + a1, m, false);
    };
    for (let i = 0; i < n2; i++) {                                  // the roof flight runs back over the first, from the landing end to the far end
      const [a0, a1] = span(s1 - (i + 1) * tr, s1 - i * tr), top = STOREY + lift + ((i + 1) / n2) * (rise - lift);
      put(a0, a1, v0, v1, top - ((rise - lift) / n2 + 0.1), top, mStep);                                   // closed steps
    }
    const [d0, d1] = span(s0, s1);
    put(d0, d1, wid / 2 - 0.15, wid / 2 + 0.15, 0, 2 * STOREY, mTrim);                                      // the spine wall between the two flights, in the trim colour so it reads as part of the stair
    const dv = alongX ? { x0: sr.x + d0, x1: sr.x + d1, z0: sr.z + wid / 2 - 0.15, z1: sr.z + wid / 2 + 0.15 } : { x0: sr.x + wid / 2 - 0.15, x1: sr.x + wid / 2 + 0.15, z0: sr.z + d0, z1: sr.z + d1 };
    colliders.push({ ...dv, k: 'rail' }); upperColliders.push({ ...dv, k: 'rail' });
    if (s0 > 0.3) { const [f0, f1] = span(0, s0); put(f0, f1, 0.05, wid - 0.05, 2 * STOREY - 0.5, 2 * STOREY, mStep); }   // the floor of the stair-head room
    const hR = (uu) => STOREY + lift + ((n2 - Math.min(n2 - 1, Math.max(0, Math.floor((uu - s0) / tr)))) / n2) * (rise - lift);
    stairs.roofUp = true;
    stairs.hz = (x, z, ref) => {
      const a = alongX ? x - sr.x : z - sr.z, v = alongX ? z - sr.z : x - sr.x, uu = dir > 0 ? a : len - a, hl = stairs.h(a);
      if (uu > s0 && uu < s1 && v >= wid / 2) return ref >= STOREY - 0.3 ? hR(uu) : hl;
      if (uu <= s0 && s0 > 0.3) return Math.abs(2 * STOREY - ref) < Math.abs(hl - ref) ? 2 * STOREY : hl;
      return hl;
    };
    stairs.roofLane = (x, z) => { const a = alongX ? x - sr.x : z - sr.z, v = alongX ? z - sr.z : x - sr.x, uu = dir > 0 ? a : len - a; return uu > s0 && uu < s1 && v >= wid / 2; };
  }
  // ---------- guards at roof level round the stair opening: the flights are entered from the stair head only, never stepped onto from the side ----------
  if (stairs && stairs.roofUp && mum && !linked) {
    curColl = roofColliders;
    const sr = stairs.room, { alongX, len, wid, dir } = stairs, yR = 2 * STOREY;
    const uv = (ua, ub, va, vb) => { const a = dir > 0 ? [ua, ub] : [len - ub, len - ua]; return alongX ? { x0: sr.x + a[0], x1: sr.x + a[1], z0: sr.z + va, z1: sr.z + vb } : { x0: sr.x + va, x1: sr.x + vb, z0: sr.z + a[0], z1: sr.z + a[1] }; };
    const u0r = stairs.turn ? stairs.u0 : stairs.s0;                 // where the opening starts, counted from the end the stair is entered from
    const blocks = stairs.turn ? [uv(u0r, len, 0, wid / 2 + 0.05), uv(len - stairs.ld, len, 0, wid)] : [uv(stairs.s0, stairs.s1, 0, wid / 2 + 0.2), uv(stairs.s1, len, 0, wid)];
    const edges = [uv(u0r, len, -0.3, 0), uv(u0r, len, wid, wid + 0.3), uv(len, len + 0.3, 0, wid), uv(u0r - 0.3, u0r, 0, wid / 2 + 0.2)];
    for (const r of [...blocks, ...edges]) if (r.x1 - r.x0 > 0.01 && r.z1 - r.z0 > 0.01) roofColliders.push({ ...r, k: 'rail' });
    for (const r of edges) {                                         // a rail with posts along each open edge
      if (r.x1 - r.x0 < 0.01 || r.z1 - r.z0 < 0.01) continue;
      const lx = r.x1 - r.x0, lz = r.z1 - r.z0, along = lx >= lz, v = along ? { x0: r.x0, x1: r.x1, z0: (r.z0 + r.z1) / 2 - 0.06, z1: (r.z0 + r.z1) / 2 + 0.06 } : { x0: (r.x0 + r.x1) / 2 - 0.06, x1: (r.x0 + r.x1) / 2 + 0.06, z0: r.z0, z1: r.z1 };
      box(roofG, v.x0, v.x1, yR + 2.9, yR + 3.05, v.z0, v.z1, mFrame, false); box(roofG, v.x0, v.x1, yR + 1.4, yR + 1.5, v.z0, v.z1, mFrame, false);
      const n = Math.max(2, Math.round((along ? lx : lz) / 2.2));
      for (let i = 0; i <= n; i++) { const f = i / n; if (along) { const x = v.x0 + (lx - 0.1) * f; box(roofG, x, x + 0.1, yR, yR + 3.05, v.z0, v.z1, mFrame, false); } else { const z = v.z0 + (lz - 0.1) * f; box(roofG, v.x0, v.x1, yR, yR + 3.05, z, z + 0.1, mFrame, false); } }
    }
    curColl = colliders;
  }
  if (mum) {                                                        // the stair-head room (mumty): walls with windows, a door onto the roof, a floor, a ceiling, a lamp, and a small water tank on its roof
    curColl = roofColliders;
    const yR = (U ? STOREY : 0) + H + SLAB, t = 0.45, wh = 8, gh = 6.8, gw = 3.2;
    const ix0 = mum.x0, ix1 = mum.x1, iz0 = mum.z0, iz1 = mum.z1, fx = (ix0 + ix1) / 2, fz = (iz0 + iz1) / 2;
    const rcx = mum.rb.x + mum.rb.w / 2, rcz = mum.rb.z + mum.rb.d / 2;
    const doorOnX = linked || Math.abs(rcx - fx) > Math.abs(rcz - fz) + 2;     // the door goes on the long side unless the middle of the roof is clearly further along
    const dSign = doorOnX ? Math.sign(rcx - fx) || 1 : Math.sign(rcz - fz) || 1;
    const x0 = ix0 - t, x1 = ix1 + t, z0 = iz0 - t, z1 = iz1 + t;
    // one wall of the room: ax 'x' runs along x (thick in z), 'z' along z; a0..a1 its length, c0..c1 its thickness; room: +1 when the room is on the larger-coordinate side
    const bxw = (ax, a0, a1, c0, c1, y0, y1, m, collide) => (ax === 'x' ? box(roofG, a0, a1, yR + y0, yR + y1, c0, c1, m, collide) : box(roofG, c0, c1, yR + y0, yR + y1, a0, a1, m, collide));
    const mwall = (ax, a0, a1, c0, c1, room, op) => {
      const skin = (q0, q1, y0, y1) => (room > 0 ? bxw(ax, q0, q1, c1 - 0.04, c1 + 0.015, y0, y1, mInt, false) : bxw(ax, q0, q1, c0 - 0.015, c0 + 0.04, y0, y1, mInt, false));
      const solidPart = (q0, q1, y0, y1, collide) => { if (q1 - q0 < 0.02) return; bxw(ax, q0, q1, c0, c1, y0, y1, mExt, collide); skin(q0, q1, y0, y1); };
      if (!op) { solidPart(a0, a1, 0, wh, true); return; }
      solidPart(a0, op.o0, 0, wh, true); solidPart(op.o1, a1, 0, wh, true);
      if (op.sill > 0) solidPart(op.o0, op.o1, 0, op.sill, true);
      solidPart(op.o0, op.o1, op.top, wh, false);
      if (op.window) {                                               // glass in a slim metal frame
        const cm = (c0 + c1) / 2, y0 = op.sill, y1 = op.top;
        bxw(ax, op.o0, op.o1, cm - 0.03, cm + 0.03, y0, y1, mGlass, false);
        bxw(ax, op.o0 - 0.03, op.o0 + 0.15, cm - 0.22, cm + 0.22, y0 - 0.03, y1 + 0.03, mFrame, false); bxw(ax, op.o1 - 0.15, op.o1 + 0.03, cm - 0.22, cm + 0.22, y0 - 0.03, y1 + 0.03, mFrame, false);
        bxw(ax, op.o0, op.o1, cm - 0.22, cm + 0.22, y1 - 0.15, y1 + 0.03, mFrame, false); bxw(ax, op.o0, op.o1, cm - 0.22, cm + 0.22, y0 - 0.03, y0 + 0.15, mFrame, false);
        bxw(ax, (op.o0 + op.o1) / 2 - 0.06, (op.o0 + op.o1) / 2 + 0.06, cm - 0.12, cm + 0.12, y0, y1, mFrame, false);
        bxw(ax, op.o0 - 0.5, op.o1 + 0.5, room > 0 ? c0 - 0.22 : c1, room > 0 ? c0 : c1 + 0.22, y0 - 0.2, y0, mTrim, false);          // the sill, outside
      }
    };
    const opening = (a0, a1, kind) => {                              // an opening in the middle of a wall's length
      const m = kind==='door' && suite ? suite.openings.find(o=>o.room==='mumty').at : (a0 + a1) / 2;
      if (kind === 'door') return { o0: m - gw / 2, o1: m + gw / 2, sill: 0, top: gh };
      const w = Math.min(3.6, a1 - a0 - 4);
      return w >= 2.4 ? { window: true, o0: m - w / 2, o1: m + w / 2, sill: 3, top: 6.6 } : null;
    };
    // west, east (along z), south, north (along x): the door is in the wall that faces the middle of the roof, windows in the others
    const wants = { w: doorOnX && dSign < 0 ? 'door' : 'window', e: doorOnX && dSign > 0 ? 'door' : 'window', s: !doorOnX && dSign < 0 ? 'door' : 'window', n: !doorOnX && dSign > 0 ? 'door' : 'window' };
    mwall('z', z0, z1, ix0 - t, ix0, 1, opening(z0, z1, wants.w));
    mwall('z', z0, z1, ix1, ix1 + t, -1, opening(z0, z1, wants.e));
    mwall('x', ix0, ix1, iz0 - t, iz0, 1, opening(ix0, ix1, wants.s));
    mwall('x', ix0, ix1, iz1, iz1 + t, -1, opening(ix0, ix1, wants.n));
    // the door: a wooden leaf hinged at one side, shut until the visitor opens it
    {
      const gap=doorOnX?opening(z0,z1,'door'):opening(ix0,ix1,'door');
      const g=[gap.o0,gap.o1];
      const wc = doorOnX ? (dSign > 0 ? ix1 + t / 2 : ix0 - t / 2) : (dSign > 0 ? iz1 + t / 2 : iz0 - t / 2);
      const frame = (a0, a1, y0, y1) => bxw(doorOnX ? 'z' : 'x', a0, a1, wc - 0.3, wc + 0.3, y0, y1, mFrame, false);
      frame(g[0] - 0.2, g[0] + 0.03, 0, gh + 0.2); frame(g[1] - 0.03, g[1] + 0.2, 0, gh + 0.2); frame(g[0] - 0.2, g[1] + 0.2, gh - 0.03, gh + 0.2);
      const dW = gw - 0.1, dH = gh - 0.1, th = 0.15, pivot = new THREE.Group();
      const leaf = new THREE.Mesh(doorOnX ? new THREE.BoxGeometry(th, dH, dW) : new THREE.BoxGeometry(dW, dH, th), mDoor);
      leaf.castShadow = leaf.receiveShadow = true;
      let open, col;
      if (doorOnX) { pivot.position.set(wc, yR + 0.05, g[0] + 0.04); leaf.position.set(0, dH / 2, dW / 2); open = dSign > 0 ? -Math.PI / 2 : Math.PI / 2; col = { x0: wc - 0.25, x1: wc + 0.25, z0: g[0], z1: g[1] }; }
      else { pivot.position.set(g[0] + 0.04, yR + 0.05, wc); leaf.position.set(dW / 2, dH / 2, 0); open = dSign > 0 ? Math.PI / 2 : -Math.PI / 2; col = { x0: g[0], x1: g[1], z0: wc - 0.25, z1: wc + 0.25 }; }
      pivot.add(leaf); roofG.add(pivot);
      const door = { kind: 'swing', pivot, open, t: 0, target: 0, upper: true, roof: true, dy: yR, mesh: leaf, name: 'roof', x: doorOnX ? wc : (g[0] + g[1]) / 2, z: doorOnX ? (g[0] + g[1]) / 2 : wc, main: false, col: { ...col, door: null, k: 'door' } };
      door.col.door = door; leaf.userData.door = door; roofColliders.push(door.col); doorList.push(door);
    }
    if(suite){
      const {x,z,w,d}=suite.room;
      const entrance={o0:x+0.9,o1:x+4.1,sill:0,top:gh};
      mwall('x',x,x+w,z-t,z,1,entrance);
      mwall('x',x,x+w,z+d,z+d+t,-1,null);
      if(suite.bath){
        const a=suite.bath.x,b=z+8;
        mwall('z',z-t,z+d+t,x-t,x,1,{o0:z+2.6,o1:z+5.4,sill:0,top:gh});
        mwall('z',z,b,a-t,a,1,null);
        mwall('x',a-t,x-t,z-t,z,1,null);
        mwall('x',a-t,x-t,b,b+t,-1,null);
        box(roofG,a-t,x-t,yR+wh,yR+wh+0.4,z-t,b+t,mConcrete,false);
        plane(a,x-t,z,b,yR+0.05,mConcrete,roofG);
        const pivot=new THREE.Group();
        pivot.position.set(x-t/2,yR+0.06,z+2.6);
        const leaf=new THREE.Mesh(new THREE.BoxGeometry(0.12,gh-0.08,2.75),mDoor);
        leaf.position.set(0,gh/2,1.38);
        pivot.add(leaf);roofG.add(pivot);
        const col={x0:x-t,x1:x,z0:z+2.6,z1:z+5.4,k:'door'};
        const door={kind:'swing',pivot,open:-Math.PI/2,t:0,target:0,upper:true,roof:true,dy:yR,mesh:leaf,name:'Roof washroom',x:x-t/2,z:z+4,main:false,col};
        col.door=leaf.userData.door=door;
        roofColliders.push(col);doorList.push(door);
      }else mwall('z',z-t,z+d+t,x-t,x,1,null);
      mwall('z',z-t,z+d+t,x+w,x+w+t,-1,opening(z,z+d,'window'));
      box(roofG,x-t,x+w+t,yR+wh,yR+wh+0.4,z-t,z+d+t,mConcrete,false);
      plane(x,x+w,z,z+d,yR+0.04,mDoor,roofG);
      const ceiling=plane(x,x+w,z,z+d,yR+wh-0.04,mCeil,roofG);
      ceiling.rotation.x=Math.PI/2;
      const pivot=new THREE.Group();
      pivot.position.set(entrance.o0,yR+0.06,z-t/2);
      const leaf=new THREE.Mesh(new THREE.BoxGeometry(3.15,gh-0.08,0.12),mDoor);
      leaf.position.set(1.58,gh/2,0);
      pivot.add(leaf);roofG.add(pivot);
      const col={x0:entrance.o0,x1:entrance.o1,z0:z-t,z1:z,k:'door'};
      const door={kind:'swing',pivot,open:-Math.PI/2,t:0,target:0,upper:true,roof:true,dy:yR,mesh:leaf,name:'Roof bedroom',x:x+2.5,z:z-t/2,main:false,col};
      col.door=leaf.userData.door=door;
      roofColliders.push(col);doorList.push(door);
      if(furniture){
        const group=new THREE.Group();
        group.position.y=yR+0.05;roofG.add(group);
        furnReady.push(addFurniture(group,suite.furniture,{rugs:[],art:[]}));
        for(const f of suite.furniture) if(f.k!=='shower') roofColliders.push({x0:f.x-f.w/2,x1:f.x+f.w/2,z0:f.z-f.d/2,z1:f.z+f.d/2,k:'furniture'});
        const lamp=new THREE.PointLight('#ffe7cd',26,18,2);
        lamp.position.set(x+w/2,yR+7,z+d/2);roofG.add(lamp);
      }
    }
    // the floor (round the stair opening), the ceiling and a lamp
    {
      const sr0 = mum.sr, sx0 = Math.max(ix0, sr0.x), sx1 = Math.min(ix1, sr0.x + sr0.w), sz0 = Math.max(iz0, sr0.z), sz1 = Math.min(iz1, sr0.z + sr0.d);
      const strip = (a0, a1, b0, b1) => { if (a1 - a0 > 0.05 && b1 - b0 > 0.05) plane(a0, a1, b0, b1, yR + 0.03, mStone, roofG); };
      strip(ix0, ix1, iz0, sz0); strip(ix0, ix1, sz1, iz1); strip(ix0, sx0, sz0, sz1); strip(sx1, ix1, sz0, sz1);
      const ceil = plane(ix0, ix1, iz0, iz1, yR + wh - 0.03, mat('#f6f4ef', { roughness: 0.95, emissive: '#3b3934' }), roofG); ceil.rotation.x = Math.PI / 2;
      const lamp = new THREE.PointLight('#ffe7c4', 16, 24, 2); lamp.position.set(fx, yR + wh - 1.4, fz); roofG.add(lamp);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), mDownlight); disc.rotation.x = Math.PI / 2; disc.position.set(fx, yR + wh - 0.06, fz); roofG.add(disc);
    }
    const yT = yR + wh + 0.4;
    box(roofG, x0 - 0.3, x1 + 0.3, yR + wh, yT, z0 - 0.3, z1 + 0.3, mConcrete, false);               // the roof slab with its edge
    box(roofG, x0 - 0.35, x1 + 0.35, yT - 0.12, yT, z0 - 0.35, z1 + 0.35, mTrim, false);
    // a small round water tank on a plinth, on the mumty roof, towards the far end from the door
    const tankR = 1.5, tankH = 3.2, tx = doorOnX ? fx - dSign * Math.min(2.5, (ix1 - ix0) / 4) : fx, tz = doorOnX ? fz : fz - dSign * Math.min(2.5, (iz1 - iz0) / 4);
    const finish = site.mumty === 'auto' || !site.mumty ? (st.family === 'modern' ? 'slats' : 'stone') : site.mumty;
    if (finish !== 'plain') {
      const slats = finish === 'slats';
      const band = (cx,cz,r,base,h,m) => {
        for (const sign of [-1,1]) {
          const edge = r*sign;
          box(roofG,cx-r,cx+r,base,base+h,cz+edge-0.07,cz+edge+0.07,m,false);
          box(roofG,cx+edge-0.07,cx+edge+0.07,base,base+h,cz-r,cz+r,m,false);
        }
      };
      if (slats) {
        for(let i=0;i<12;i++) band(tx,tz,1.97,yT+i*0.36,0.25,mSlats);
        for(const sx of [-1,1]) for(const sz of [-1,1]) {
          const a=tx+sx*1.83,b=tz+sz*1.83;
          box(roofG,a-0.08,a+0.08,yT,yT+4.3,b-0.08,b+0.08,mFrame,false);
        }
      } else {
        band(tx,tz,2,yT,3.82,mExt);
        band(tx,tz,2.13,yT+3.82,0.23,mTrim);
        band(tx,tz,2.24,yT+4.05,0.24,mTrim);
      }
      box(roofG,x0-0.47,x1+0.47,yT-0.6,yT-0.19,z0-0.47,z1+0.47,slats?mSlats:mExt,false);
    }
    const mTank = mat('#232a30', { roughness: 0.55 }), mLid = mat('#3a5566', { roughness: 0.45 });
    box(roofG, tx - tankR - 0.3, tx + tankR + 0.3, yT, yT + 0.45, tz - tankR - 0.3, tz + tankR + 0.3, mConcrete, false);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(tankR * 0.92, tankR, tankH, 28), mTank);
    body.position.set(tx, yT + 0.45 + tankH / 2, tz); body.castShadow = body.receiveShadow = true; roofG.add(body);
    for (const k of [0.33, 0.66]) {                                                                // the moulded rings of a plastic tank
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(tankR * (0.93 + 0.07 * k) + 0.05, tankR * (0.93 + 0.07 * k) + 0.05, 0.12, 28), mTank);
      ring.position.set(tx, yT + 0.45 + tankH * k, tz); roofG.add(ring);
    }
    const lid = new THREE.Mesh(new THREE.SphereGeometry(tankR * 0.92, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), mLid);
    lid.scale.y = 0.55; lid.position.set(tx, yT + 0.45 + tankH, tz); lid.castShadow = true; roofG.add(lid);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16), mLid);
    cap.position.set(tx, yT + 0.45 + tankH + 0.5, tz); roofG.add(cap);
    curColl = colliders;
  }

  // ---------- balcony of the first floor (an open space of type balcony in front of the box) ----------
  for (const bl of (U ? (U.open || []).filter((q) => q.type === 'balcony') : [])) {
    const bz0 = bl.z, bz1 = bl.z + bl.d, bx0 = bl.x, bx1 = bl.x + bl.w;
    box(world, bx0, bx1, STOREY - 0.6, STOREY, bz0, bz1 + 0.4, mConcrete);                       // the slab, reaching back into the wall
    box(world, bx0 - 0.1, bx1 + 0.1, STOREY - 0.75, STOREY - 0.55, bz0 - 0.1, bz0 + 0.1, mTrim);
    const rail = (ax0, ax1, az0, az1) => {                                                       // a handrail on slim balusters, solid to the walker
      box(world, ax0, ax1, STOREY + 3.0, STOREY + 3.15, az0, az1, mFrame);
      const lenR = Math.max(ax1 - ax0, az1 - az0), alongR = ax1 - ax0 > az1 - az0;
      for (let t2 = 0.15; t2 < lenR; t2 += 0.5) {
        if (alongR) box(world, ax0 + t2 - 0.03, ax0 + t2 + 0.03, STOREY, STOREY + 3.0, az0, az1, mFrame, false);
        else box(world, ax0, ax1, STOREY, STOREY + 3.0, az0 + t2 - 0.03, az0 + t2 + 0.03, mFrame, false);
      }
      upperColliders.push({ x0: ax0, x1: ax1 || ax0 + 0.15, z0: az0, z1: az1, k: 'rail' });
    };
    rail(bx0, bx1, bz0, bz0 + 0.15); rail(bx0, bx0 + 0.15, bz0, bz1); rail(bx1 - 0.15, bx1, bz0, bz1);
    box(world, bx0, bx1, STOREY, STOREY + 0.03, bz0, bz1, mat('#c9c4b9'), false, false);
  }

  // ---------- porch, portico and carport ----------
  const pd = Math.min(rule.front - 1, 7);
  const doorXc = mainDoor.o === 'h' ? mainDoor.at : mainDoor.c;
  const pilCol = st.pillar === 'column' ? mTrim : st.pillar === 'arch' ? mExt : mTrim;
  const pillar = (px, pz, ph) => {
    if (st.pillar === 'box') box(world, px - 0.35, px + 0.35, 0, ph, pz - 0.35, pz + 0.35, mTrim, true);
    else {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, ph, 24), pilCol);
      cyl.position.set(px, ph / 2, pz); cyl.castShadow = cyl.receiveShadow = true; world.add(cyl);
      colliders.push({ x0: px - 0.5, x1: px + 0.5, z0: pz - 0.5, z1: pz + 0.5, k: 'pillar' });
      box(world, px - 0.75, px + 0.75, ph - 0.4, ph, pz - 0.75, pz + 0.75, st.pillar === 'column' ? mTrim : mAccent);
      box(world, px - 0.75, px + 0.75, 0, 0.5, pz - 0.75, pz + 0.75, st.pillar === 'column' ? mTrim : mAccent);
    }
  };
  const slab = (x0, x1, z0, z1, y) => {                          // a flat roof with a fascia, tiled on the Mediterranean style
    box(world, x0, x1, y, y + 0.5, z0, z1, st.family === 'spanish' ? mRoofTile : mConcrete);
    box(world, x0 - 0.1, x1 + 0.1, y - 0.15, y + 0.65, z0 - 0.1, z0 + 0.15, mTrim);
  };
  const carportAtFront = porch && !innerPorch;
  // the composition of the front (facade.js): a frame round the entrance, a feature wall or floating slabs, in front of the walls of the plan
  if (site.facade === 'auto') {
    const crownBox=outdoor && !U.plan.unit?{...U.B,z:upStairs.z+upStairs.d,d:U.B.z+U.B.d-upStairs.z-upStairs.d}:U?.B||B;
    buildCrown({ box, roofG, world, B: crownBox, y: (U ? STOREY : 0) + H + SLAB, styleId,
      hip: site.roof === 'hip', mTrim, mExt, mBrick, mFrame, mSlats, mAccent, mGlass, mRoofTile });
  }
  const facU = new THREE.Group(); world.add(facU);
  curColl = colliders;
  const fac = outdoor ? {portico:false} : buildFacade({ box, world, upperG: facU, roofG, L, U, B, st, site, H, STOREY, SLAB, mainDoor, porch, carportAtFront, adj: adjWin,
    mats: { mTrim, mAccent, mFrame, mStone: mLedge, mBrick, mSlats, mExt, mConcrete, mat }, gate: site.wall !== 'none' ? { lo: gateLo, hi: gateHi, top: Math.max(6, site.wallH + 1.5) } : null }, U && U.B.z < B.z - 0.5 ? null : facadeGenes(styleId, site.facade, site.facadeSeed));      // a first floor over the porch is the front itself: the plain style front
  if (carportAtFront) {                                          // the car porch has its own roof and slim pillars; the house front stays visible
    const z0 = porch.z, z1 = Math.min(porch.z + porch.d, B.z + 0.4);
    slab(porch.x, porch.x + porch.w, z0, z1, 9.3);
    pillar(porch.x + 0.6, z0 + 0.6, 9.3); pillar(porch.x + porch.w - 0.6, z0 + 0.6, 9.3);
    if (z1 - z0 > 14) { pillar(porch.x + 0.6, (z0 + z1) / 2, 9.3); pillar(porch.x + porch.w - 0.6, (z0 + z1) / 2, 9.3); }
  }
  const doorUnderCarport = carportAtFront && doorXc >= porch.x - 0.5 && doorXc <= porch.x + porch.w + 0.5;
  if (!innerPorch && !doorUnderCarport && fac.portico) {          // a portico over the front door (unless the front's composition covers it)
    const pw = Math.max(7, mainDoor.w + 4.5), pdp = Math.min(Math.max(pd, 3), 5);
    const x0 = Math.max(B.x, doorXc - pw / 2), x1 = Math.min(B.x + B.w, doorXc + pw / 2);
    slab(x0, x1, B.z - pdp, B.z + 0.4, 9.3);
    pillar(x0 + 0.6, B.z - pdp + 0.6, 9.3); pillar(x1 - 0.6, B.z - pdp + 0.6, 9.3);
  }
  if (st.deco === 'wood' && fac.portico) {                       // timber cladding round the entrance
    const dx0 = mainDoor.at - mainDoor.w / 2 - 0.2, dx1 = mainDoor.at + mainDoor.w / 2 + 0.2;
    box(world, dx0 - 1.6, dx0, 0, H, B.z - 0.45, B.z - 0.2, mSlats);
    box(world, dx1, dx1 + 1.6, 0, H, B.z - 0.45, B.z - 0.2, mSlats);
    box(world, dx0, dx1, 7.4, H, B.z - 0.45, B.z - 0.2, mSlats);
  }
  // front elevation details: a belt course between the floors, corner pilasters, planters and lanterns at the door
  {
    const top = outdoor ? H : U ? STOREY + H : H, fz0 = B.z - 0.55, fz1 = B.z - 0.15, bandM = st.family === 'modern' ? mFrame : st.family === 'spanish' ? mAccent : mTrim;
    if (U) {                                                      // a band at the first-floor slab, across the front and round both sides
      box(world, B.x - 0.3, B.x + B.w + 0.3, STOREY - 1.05, STOREY - 0.5, fz0, fz1, bandM, false);
      box(world, B.x - 0.55, B.x - 0.15, STOREY - 1.05, STOREY - 0.5, B.z - 0.55, B.z + B.d + 0.3, bandM, false);
      box(world, B.x + B.w + 0.15, B.x + B.w + 0.55, STOREY - 1.05, STOREY - 0.5, B.z - 0.55, B.z + B.d + 0.3, bandM, false);
    }
    if (st.family === 'classic') {                                    // raised corner blocks (quoins) up the front corners
      for (let y = 0.2; y < top - 1; y += 1.7) for (const sd of [0, 1]) {
        const w = (Math.floor(y / 1.7) % 2 ? 1.1 : 0.8), x0 = sd ? B.x + B.w - w + 0.2 : B.x - 0.2;
        box(world, x0, x0 + w, y, y + 1.5, fz0 - 0.05, fz1, mTrim, false);
      }
    }
    if (st.family === 'spanish') {                                    // a tiled drip course under the roof edge
      box(world, B.x - 0.3, B.x + B.w + 0.3, top - 0.8, top - 0.45, B.z - 0.7, B.z - 0.15, mRoofTile, false);
    }
    const mPot = mat('#9a948a', { roughness: 0.8 });
    for (const sd of [-1, 1]) {                                   // planters either side of the entrance steps, unless the car porch or the house edge is there
      const px = mainDoor.at + sd * 3.6;
      if(outdoor && px>stairsRoom.x-1 && px<stairsRoom.x+stairsRoom.w+1) continue;
      if (px < B.x + 0.8 || px > B.x + B.w - 0.8 || (porch && px > porch.x - 0.8 && px < porch.x + porch.w + 0.8)) continue;
      box(world, px - 0.8, px + 0.8, 0, 1.3, B.z - 1.5, B.z - 0.65, mPot, false);
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.77, 18, 12), mat('#476333', { roughness: 0.95 }));
      lf.position.set(px, 1.9, B.z - 1.08); lf.scale.y = 0.85; lf.castShadow = true; world.add(lf);
    }
    for (const sd of [-1, 1]) {                                   // a wall lantern each side of the door
      const lx = mainDoor.at + sd * (mainDoor.w / 2 + 0.9);
      box(world, lx - 0.18, lx + 0.18, 6.6, 7.4, B.z - 0.5, B.z - 0.2, mFrame, false);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff2c9', emissive: '#ffd98a', emissiveIntensity: 0.9 }));
      glow.position.set(lx, 7.0, B.z - 0.65); world.add(glow);
    }
  }
  // front steps up to the entrance
  box(world, mainDoor.at - 2.4, mainDoor.at + 2.4, 0, 0.35, B.z - 1.6, B.z - 0.35, mStone, false);
  if (innerPorch) pillar(innerPorch.x + innerPorch.w / 2 < doorXc ? innerPorch.x + 0.5 : innerPorch.x + innerPorch.w - 0.5, innerPorch.z + 0.5, 9.3);
  // paved walkway to the door
  plane(mainDoor.at - 2, mainDoor.at + 2, 0, B.z, 0.025, mPave);

  // foliage: smooth lumpy blobs (a sphere pushed in and out by a few waves, normals straight from the centre) instead of faceted ico-spheres
  const leafMats = ['#4d7d36', '#5c8a3e', '#41702f', '#6a9645', '#55853a'].map((c) => mat(c, { roughness: 0.92, envMapIntensity: 0.3 }));
  const bark = mat('#5e4430', { roughness: 1 });
  // One batched layer of individual leaves breaks up the silhouette of each tree.
  const crowns = [];
  const blob = (r, mi, squash = 1) => {
    const g = new THREE.SphereGeometry(r, 18, 12), p = g.attributes.position, n = g.attributes.normal, ph = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
      const k = 1 + 0.14 * Math.sin(x * 4.1 + ph[0]) * Math.cos(z * 3.7 + ph[1]) + 0.1 * Math.sin(y * 5.3 + ph[2] + x * 2);
      p.setXYZ(i, x * r * k, y * r * k * squash, z * r * k);
      n.setXYZ(i, x, y, z);
    }
    const m = new THREE.Mesh(g, leafMats[mi % leafMats.length]);
    crowns.push({ mesh:m, r, squash });
    m.castShadow = true; return m;
  };
  const limb = (x0, y0, z0, x1, y1, z1, r0, r1) => {                // a tapered branch between two points
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 8), bark);
    m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true; world.add(m);
  };
  let treeNo = 0;
  const tree = (x, z, s = 1) => {
    const kind = treeNo++ % 3;                                       // round shade tree, tall narrow ashoka, palm
    if (kind === 1) {
      limb(x, 0, z, x, 4 * s, z, 0.38 * s, 0.2 * s);
      for (let i = 0; i < 5; i++) { const b = blob((1.5 - i * 0.18) * s, i); b.scale.set(1, 1.25, 1); b.position.set(x + (rnd() - 0.5) * 0.4 * s, (4.2 + i * 1.7) * s, z + (rnd() - 0.5) * 0.4 * s); world.add(b); }
    } else if (kind === 2) {
      const lean = (rnd() - 0.5) * 1.6 * s;
      limb(x, 0, z, x + lean * 0.5, 4.5 * s, z, 0.4 * s, 0.28 * s); limb(x + lean * 0.5, 4.5 * s, z, x + lean, 8.6 * s, z, 0.28 * s, 0.2 * s);
      const fronds=palmCrown(lightweight || !!context);
      fronds.position.set(x+lean,8.6*s,z);
      fronds.scale.setScalar(s);
      world.add(fronds);
    } else {
      limb(x, 0, z, x, 5.2 * s, z, 0.4 * s, 0.22 * s);
      limb(x, 4.2 * s, z, x - 1.2 * s, 6.2 * s, z + 0.6 * s, 0.14 * s, 0.08 * s); limb(x, 4.6 * s, z, x + 1.1 * s, 6.5 * s, z - 0.7 * s, 0.14 * s, 0.08 * s);
      for (let i = 0; i < 8; i++) {
        const b = blob((1.3 + rnd() * 1.0) * s, i, 0.8);
        b.position.set(x + (rnd() - 0.5) * 3.4 * s, (6.0 + rnd() * 2.6) * s, z + (rnd() - 0.5) * 3.4 * s); world.add(b);
      }
    }
    colliders.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, k: 'tree' });
  };
  const shrub = (x, z, s = 1) => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const b = blob((0.55 + rnd() * 0.3) * s, Math.floor(rnd() * 5), 0.85); b.position.set((i - 1) * 0.55 * s, 0.55 * s, (rnd() - 0.5) * 0.4 * s); g.add(b); }
    g.position.set(x, 0, z); world.add(g);
  };
  if (context !== 'front') {
    const entryClear=x=>!outdoor || x<stairsRoom.x-3 || x>stairsRoom.x+stairsRoom.w+3;
    for(const x of [1.5,W-1.5]) if(entryClear(x) && !(porch && x>=porch.x-1 && x<=porch.x+porch.w+1)) tree(x,1.8);
    if (rule.rear >= 4) tree(W / 2, D - 1.6, 0.9);
    tree(-6, -3, 1.2); tree(W + 6, -3, 1.2);
    for (let x = 1.2; x < W - 1; x += 2.2) if (entryClear(x) && (x < gateLo - 1.5 || x > gateHi + 1.5) && B.z > 3.5 && !(porch && x > porch.x - 1 && x < porch.x + porch.w + 1)) shrub(x, 1.1, 0.8);
  }
  if (crowns.length) {
    const count = lightweight ? 110 : 260;
    // Folded leaf blades with a central rib. All crowns share one draw call.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([
      0,-1,0, -0.68,-0.15,0, 0,0,0.42, 0.68,-0.15,0, 0,1,-0.2
    ],3));
    geo.setIndex([0,2,1,0,3,2,1,2,4,2,3,4]); geo.computeVertexNormals();
    const leaves = new THREE.InstancedMesh(geo, mat('#ffffff',{roughness:0.77,side:THREE.DoubleSide}), crowns.length*count);
    const leaf = new THREE.Object3D(), dir = new THREE.Vector3(), color = new THREE.Color();
    let index=0;
    world.updateMatrixWorld(true);
    for (const {mesh,r,squash} of crowns) {
      mesh.scale.multiplyScalar(0.79);
      mesh.updateMatrixWorld(true);
      for(let i=0;i<count;i++) {
        dir.setFromSphericalCoords(1,Math.acos(1-2*(i+0.5)/count),i*2.39996);
        leaf.position.copy(dir).multiplyScalar(r*(1.01+0.24*rnd()));
        leaf.position.y *= squash;
        leaf.position.applyMatrix4(mesh.matrixWorld);
        leaf.scale.set(r*0.23,r*0.27,r*0.17);
        leaf.rotation.set(rnd()*3,rnd()*3,rnd()*3);
        leaf.updateMatrix();
        leaves.setMatrixAt(index,leaf.matrix);
        leaves.setColorAt(index++,color.copy(mesh.material.color).multiplyScalar(0.55+0.38*dir.y+0.58*rnd()));
      }
    }
    leaves.receiveShadow = true;
    world.add(leaves);
    if(!context)plantGarden(world,lightweight,crowns,W,gateLo,gateHi);
  }
  // car: parked where it leaves the way from the gate to the front door open. Spots are tried in turn (in the porch
  // away from the door, in the porch's middle, along the front lawn) and a flood fill over the collision boxes checks
  // that a visitor can still walk from the gateway to a step inside the front door
  let carsInfo = { want: 0, inside: 0, outside: 0 };
  // Parking search and async car models are only needed in the interactive house.
  if (!context && site.car !== 'none') {
    // Test the whole route from the pedestrian gate to the outside face of
    // each entry. Closed door leaves are movable, parked cars are not.
    const doorReach=(car)=>{
      const targets=L.openings.filter(o=>o.kind==='door' && !o.to && o.o==='h' &&
        (o.main||o.room==='stairs')).map(o=>({x:o.at,z:Math.max(1.4,o.c-1.4)}));
      const maxZ=Math.max(3,...targets.map(t=>t.z+1));
      const blocks=[car,...colliders.filter(c=>!c.door && c.z0<maxZ+1)];
      const queue=[[Math.round(gateX*2),3]],seen=new Set();
      for(let i=0;i<queue.length && targets.length;i++){
        const [a,b]=queue[i],x=a/2,z=b/2,key=a+(2*W+1)*b;
        if(x<0.75||x>W-0.75||z<1.25||z>maxZ||seen.has(key))continue;
        seen.add(key);
        if(blocks.some(c=>{
          const pad=c.k==='car'?1.3:0.65;
          return x>c.x0-pad && x<c.x1+pad && z>c.z0-pad && z<c.z1+pad;
        }))continue;
        for(let k=targets.length-1;k>=0;k--)if(Math.hypot(x-targets[k].x,z-targets[k].z)<0.8)targets.splice(k,1);
        queue.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);
      }
      return !targets.length;
    };
    const autoCar = !porch || porch.z+porch.d<19 ? 'ferrari' : 'bmw';
    const kind = Object.hasOwn(CARS,site.car) ? site.car : autoCar;
    const hl = CARS[kind].l/2, hw = CARS[kind].w/2;
    const boxOf = ({x,z,along}) => {
      const dx = along ? hw : hl, dz = along ? hl : hw;
      return {x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz};
    };
    const fits=c=>{
      const b={...boxOf(c),k:'car'};
      return b.x0>=driveLo+0.5 && b.x1<=driveHi-0.5 && b.z0>=1 &&
        !colliders.some(o=>o.x0<b.x1+0.35 && o.x1>b.x0-0.35 && o.z0<b.z1+0.3 && o.z1>b.z0-0.3) && doorReach(b);
    };
    const want = Math.max(1, Math.min(8, site.cars || 1));        // cars the visitor asked for; only park in a clear bay or off site
    const asked = site.car==='auto' || (site.carsAsked || 0) >= 1;                      // "Standard" never parks on the street; an explicit number does

    let placed = 0;
    const put = (pick) => {
      const carG = new THREE.Group();
      carG.rotation.y = pick.along ? Math.PI : -Math.PI / 2;       // along: nose toward the house, back toward the gate; else along the lawn
      carG.position.set(pick.x, 0, pick.z);
      world.add(carG);
      colliders.push({ ...boxOf(pick), k: 'car' });
      furnReady.push(loadCar(kind, site.carColor).then((m) => { if (m) carG.add(m); }));
      placed++;
    };
    if(porch && site.parking!=='outside'){
      const back=porch.z+porch.d;
      const z=hl+(site.gate==='swing'?(driveHi-driveLo)/2+0.5:1.1);
      // Leave a crosswalk behind the vehicle when the door faces its bay.
      const clear=1;
      if(z+hl+clear<=back){
        const xs=[];
        for(let x=driveLo+hw+0.55;x<=driveHi-hw-0.49;x+=0.25)xs.push(x);
        xs.sort((a,b)=>Math.abs(b-frontX)-Math.abs(a-frontX));
        for(const x of xs){
          if(placed>=want)break;
          const pick={x,z,along:true};
          if(fits(pick))put(pick);
        }
      }
    }
    const inside = placed;
    if (asked && site.parking!=='inside') {                                                    // no room left in the plot: the rest park on the street outside the gate, either side of it
      const spots = [];
      for (let k = 0; k < 8; k++) spots.push({ x: gateHi + hl + 2 + k * (2*hl+1), z: -12, along: false }, { x: gateLo - hl - 2 - k * (2*hl+1), z: -12, along: false });
      while (placed < want) {
        const pick = spots.find((c) => { const b = boxOf(c); return !colliders.some((o) => o.x0 < b.x1 && o.x1 > b.x0 && o.z0 < b.z1 && o.z1 > b.z0); });
        if (!pick) break;
        put(pick);
      }
    }
    carsInfo = { want: asked ? want : Math.min(want, inside), inside, outside: placed - inside };
  }
  // street lamps
  for (const lx of context === 'front' ? [] : [-18, W + 18]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 16, 10), mat('#3a3f44', { metalness: 0.5, roughness: 0.5 }));
    pole.position.set(lx, 8, -6); pole.castShadow = true; world.add(pole);
    box(world, lx - 0.3, lx + 0.3, 15.6, 16, -9, -6, mat('#3a3f44'));
    box(world, lx - 0.4, lx + 0.4, 15.4, 15.6, -9, -8, mat('#fff7dd', { emissive: '#fff0c0', emissiveIntensity: 0.6 }));
  }
  // neighbours on either side, plain and pale so they frame the house without competing with it
  if (context !== 'front') {
    world.add(foothills(lightweight || !!context,W,D));
    for (const [start,front,levels] of [[-41,8,2],[W+2,14,1]]) {
      for(let level=0;level<levels;level++) {
        const base=level*10.5;
        box(world,start,start+39,base+9.9,base+10.45,front-1.6,front,mTrim,false);
        for(let a=start+3;a<start+36;a+=10) {
          box(world,a,a+5,base+3,base+8,front-0.2,front,mFrame,false);
          for(const offset of [0.2,2.6]) box(world,a+offset,a+offset+2.2,base+3.2,base+7.8,front-0.26,front-0.21,mWindow,false);
        }
      }
    }
    const nm = mat('#d8d4cb', { roughness: 0.95 });
    box(world, -42, -1.2, 0, 21, 8, D - 6, nm); box(world, -42, -1.2, 21, 21.4, 8, D - 6, mat('#c9c4b9'));
    box(world, W + 1.2, W + 42, 0, 11, 14, D - 8, nm); box(world, W + 1.2, W + 42, 11, 11.4, 14, D - 8, mat('#c9c4b9'));
  }

  // Batch fixed, opaque trim by storey and material. Pivoting doors and textured UVs stay independent.
  for (const group of [...storeyG, roofG, facU, world]) {
    const batches = new Map();
    for (const mesh of group.children) {
      if (mesh.geometry?.type !== 'BoxGeometry') continue;
      const m = mesh.material;
      if (m.map || m.transparent || !mesh.castShadow || mesh.children.length || mesh.userData.door || !mesh.visible) continue;
      if (!batches.has(m)) batches.set(m, []);
      batches.get(m).push(mesh);
    }
    for (const [m, boxes] of batches) {
      if (boxes.length < 4) continue;
      const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), m, boxes.length);
      batch.castShadow = batch.receiveShadow = true;
      boxes.forEach((mesh, i) => {
        const { width, height, depth } = mesh.geometry.parameters;
        mesh.updateMatrix();
        batch.setMatrixAt(i, mesh.matrix.scale(new THREE.Vector3(width, height, depth)));
        group.remove(mesh);
        mesh.geometry.dispose();
      });
      group.add(batch);
    }
  }
  const mats = { mExt, mInt, mTrim, mAccent };
  const floorCache = {};
  function setFloors(f = {}) {                                      // living-room and bedroom floors, live
    for (const key of ['living', 'bed']) {
      const kind = f[key];
      if (!kind) continue;
      const m = (floorCache[kind] ||= texMat(kind, { roughness: kind.startsWith('marble') || kind === 'granite' ? 0.2 : 0.5, envMapIntensity: kind.startsWith('marble') ? 1.1 : 0.55 }, 4));
      for (const fm of floorMeshes) if (fm.mesh.userData.floorFor === key) {
        // Floor planes already have UVs in feet. Preserve the same scale when changing the finish.
        const current=fm.mesh.material;
        if(current.aoMap) {
          const {aoMap,aoMapIntensity}=current;
          current.copy(m);
          Object.assign(current,{aoMap,aoMapIntensity,needsUpdate:true});
        } else fm.mesh.material = m;
      }
    }
  }
  function setColors(c = {}) {
    if (c.wall) mExt.color.set(c.wall);
    if (c.interior) mInt.color.set(c.interior);
    if (c.trim) mTrim.color.set(c.trim);
    if (c.accent) mAccent.color.set(c.accent);
  }
  /** A new interior look, live: furniture colours, rugs, pictures, the walls inside and the floors. */
  function setLook(id) {
    lk = LOOKS[id]; if (!lk) return;
    setFurnitureLook(lk);
    for (const reg of decorRegs) { restyle(reg); restyleDecor(reg, lk); }
    mInt.color.set(lk.wall);
    setFloors({ living: lk.floorLiving, bed: lk.floorBed });
  }
  /** Every material that mirrors the surroundings, with its daylight strength (the lighting dims them at night). */
  const envMaterials = () => { const set = new Set(furnitureMaterials()); scene.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.isMeshStandardMaterial) set.add(m); }); for (const m of set) if (m.userData.env0 == null) m.userData.env0 = m.envMapIntensity; return [...set]; };
  return { pillarGlow, mWindow, roofBedroom:suite?.room, facadeUpper: facU, furnitureFloors, hemi, tray, mCeil, mGlass, mDownlight, setLook, envMaterials, mumty: mum ? { x0: mum.x0, x1: mum.x1, z0: mum.z0, z1: mum.z1 } : null, carsInfo, scene, sun, world, roofG, midG, stairsG, storeyG, doors: doorList, colliders, upperColliders, roofColliders, stairs, stairsRoom, upStairs, gateX, gateLo, gateHi, open, porch, innerPorch, mats, setColors, setFloors, furnReady, site, pieces: { ground: piecesG, upper: piecesU } };
}

function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.isInstancedMesh || o.isLight) o.dispose?.();
    if(o.material?.userData?.landscape)o.material.dispose();
    if(o.material?.aoMap?.isCanvasTexture) {
      o.material.aoMap.dispose();
      o.material.dispose();
    }
    if (o.geometry) o.geometry.dispose();
  });
}

// ---------- a photo of the house from the street, for the design cards and the plan sheet ----------
let shotRenderer = null;
/** Renders the front of the house as an image (data URL). Same scene as the walkthrough, without furniture. */
export function renderFront(L, styleId, U = null, { colors = {}, width = 960, height = 620, view = 'street', site = {}, canvas = null } = {}) {
  if (!shotRenderer) {
    shotRenderer = prepareRenderer(new THREE.WebGLRenderer({ antialias: true }));
    shotRenderer.setPixelRatio(1);
  }
  shotRenderer.setSize(width, height, false);
  const S = buildScene(shotRenderer, L, styleId, U, { colors, furniture: false, context: view, site });
  const { w: W } = L.plot, B = L.B;
  const roof = U?.B || B;
  const rise = S.site.roof === 'hip' ? Math.min(roof.w, roof.d) * 0.27 + 1.2 : S.mumty ? 13.5 : 5;
  const topH = (U ? STOREY + H : H) + SLAB + Math.max(6.5, rise);
  const aspect = width / height;
  const halfH = Math.max((W + 6) / aspect, topH + 4) / 2;
  const cam = view === 'front'
    ? new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 1, 2000)
    : new THREE.PerspectiveCamera(30, aspect, 1, 2000);
  const vf = Math.tan(THREE.MathUtils.degToRad(15)), hf = vf * (width / height);
  const span = Math.max(W + 10, 1);
  const dist = Math.max((span / 2) / hf, (topH * 0.62) / vf) + 6;
  const tx = W / 2, tz = B.z;
  if (view === 'street') cam.position.set(tx + dist * 0.3, 8 + topH * 0.16, tz - dist);
  else cam.position.set(tx, topH * 0.5, tz - dist);                                       // straight-on elevation
  cam.lookAt(tx, topH * (view === 'front' ? 0.5 : 0.42), tz);
  try {
    shotRenderer.render(S.scene, cam);
    // Copy directly to gallery canvases. Only the downloadable sheet needs JPEG encoding.
    if (canvas) {
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(shotRenderer.domElement, 0, 0);
      return;
    }
    return shotRenderer.domElement.toDataURL('image/jpeg', 0.9);
  } finally {
    disposeScene(S.scene);
  }
}

export { SITE_DEFAULT, STOREY, H, EYE, SLAB, prepareRenderer as prepare, disposeScene };
