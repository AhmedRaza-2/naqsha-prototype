import * as THREE from 'three';

// Fetch once during drafting. Failed maps fall back to the built-in finishes.
const textures = new Map();
export const daylight = () => textures.get('sky');
const maps = ['sky','oak-diff','wood-diff','marble-diff','marble-rough','stone-diff','brick-diff','paving-diff','linen-diff'];
const relief = ['plaster-nor_gl','fabric-nor_gl','oak-nor_gl','brick-nor_gl','stone-nor_gl'];
export const lightweight = matchMedia('(pointer: coarse)').matches || navigator.deviceMemory <= 4;
let loading;
export function prepareSurfaces() {
  const files = navigator.connection?.saveData ? maps.slice(0, 3) : [...maps, ...relief.filter(k=>!lightweight || /stone|brick/.test(k))];
  const loader = new THREE.TextureLoader();
  return loading ??= Promise.allSettled(files.map(async name => {
    const t = await loader.loadAsync(new URL('../assets/surfaces/' + name + '.webp', import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (name === 'sky') t.mapping = THREE.EquirectangularReflectionMapping;
    if (name === 'sky' || name.endsWith('-diff')) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = lightweight ? 2 : 4;
    textures.set(name, t);
  }));
}

const surface = { wood: 'oak', oak: 'oak', 'wood-dark': 'wood', 'marble-warm': 'marble',
  marble: 'marble', brick: 'brick', ledge: 'stone', stone: 'stone', paving: 'paving', 'plaster-fine': 'plaster', plaster: 'plaster' };
const tint = { oak: [1.85, 2.1, 2.35], wood: [1.26, 1.32, 1.4], 'wood-dark': [1.65, 2.4, 3],
  marble: [1.7, 2.05, 2.95], 'marble-warm': [1.58, 1.65, 1.9], brick: [1.85, 1.28, 1.05], stone: [1.9, 2, 2.1], paving: [1.8, 1.85, 2] };
export function finish(kind, fallback, overrides) {
  const key = surface[kind];
  const photo = textures.get(key + '-diff');
  const options = { map: photo || fallback(), ...overrides };
  if (photo && tint[kind]) options.color = new THREE.Color(...tint[kind]);
  const normal = textures.get(key + '-nor_gl');
  if (normal && (!lightweight || key === 'brick' || key === 'stone')) {
    delete options.bumpMap;
    options.normalMap = normal;
    const scale = key === 'plaster' ? 0.35 : 0.65;
    options.normalScale = new THREE.Vector2(scale, scale);
  }
  if (key === 'marble' && textures.has('marble-rough')) {
    options.roughnessMap = textures.get('marble-rough');
    options.roughness = 0.58;
  }
  return options;
}

export function dressMaterial(m, role) {
  if (role.startsWith('wood')) {
    const grain = textures.get('wood-diff');
    if (grain) {
      m.map=grain;
      m.bumpMap=grain; m.bumpScale=0.025;
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          'vec3 woodGrain=texture2D(map,vMapUv).rgb; diffuseColor.rgb*=mix(vec3(1.),clamp(woodGrain*vec3(3.8,5.0,6.0),0.22,1.7),0.65);');
      };
    }
  } else {
    if(!m.map && textures.has('linen-diff')) {
      m.map=textures.get('linen-diff');
      m.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
          'float weave=texture2D(map,vMapUv*2.0).r; diffuseColor.rgb*=clamp(0.36+2.25*weave,0.5,1.45);');
      };
    }
    if(!lightweight && textures.has('fabric-nor_gl')) {
      m.normalMap=textures.get('fabric-nor_gl');
      m.normalScale.set(0.38,0.38);
    }
  }
}
