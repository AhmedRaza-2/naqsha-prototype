// Detailed GLB cars, sized in feet. See assets/cars/License.txt.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const DIR = new URL('../assets/cars/', import.meta.url);
const loader = new GLTFLoader();
loader.setDRACOLoader(new DRACOLoader().setDecoderPath(new URL('../vendor/three/addons/libs/draco/gltf/', import.meta.url).href));      // for the sports car (compressed)
const cache = new Map();
// real sizes (ft): length, width, height
export const CARS = {
  bmw: { file:'bmw-m4.web', l:15.75, w:6.2, h:4.57, paint:true },
  ferrari: { file: 'ferrari', l: 14.85, w: 6.5, h: 3.9, paint: true, flip: true },
};

export const CAR_COLORS = { white: [236, 236, 238], silver: [178, 184, 190], black: [38, 40, 46], graphite: [86, 92, 100], maroon: [122, 38, 46], navy: [38, 62, 104], red: [196, 44, 44] };

/** A car facing +Z (nose toward +z), standing on y = 0, centred on its footprint. Resolves to null if the model is missing. */
export async function loadCar(kind = 'ferrari', color = null) {
  const spec = CARS[kind] || CARS.ferrari;
  if (!cache.has(spec.file)) cache.set(spec.file, (async()=>{
    if(kind==='bmw') {
      const {MeshoptDecoder}=await import('./meshopt_decoder.module.js');
      loader.setMeshoptDecoder(MeshoptDecoder);
    }
    return loader.loadAsync(new URL(`${spec.file}.glb`, DIR).href);
  })().catch(err=>{ cache.delete(spec.file); console.warn('Car model unavailable',err); return null; }));
  const g = await cache.get(spec.file);
  if (!g) return null;
  const obj = new THREE.Group();
  obj.add(g.scene.clone(true));
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  // the kit's cars are longest along z; turn the model if it is longest along x
  const turn = size.x > size.z;
  const [sx, sy, sz] = turn ? [spec.l / size.x, spec.h / size.y, spec.w / size.z] : [spec.w / size.x, spec.h / size.y, spec.l / size.z];
  const holder = new THREE.Group(), inner = new THREE.Group();
  obj.scale.set(sx, sy, sz);
  obj.position.set(-c.x * sx, -box.min.y * sy, -c.z * sz);
  inner.add(obj);
  if (turn) inner.rotation.y = Math.PI / 2;
  if (spec.flip) inner.rotation.y += Math.PI;                       // this model's nose points the other way
  holder.add(inner);
  if (spec.paint) {                                                 // glossy car paint, as in the three.js car example: coloured metal under a clear coat
    const c = CAR_COLORS[color] || CAR_COLORS.red;
    holder.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if ((kind==='bmw' ? /body151/i : /body/i).test(o.material.name)) {
        const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255), metalness: 0.63, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 });
        m.name = o.material.name; o.material = m;
      }
    });
  }
  holder.traverse(o=>{if(o.isMesh) o.castShadow=o.receiveShadow=true;});
  return holder;
}
