// Run with Node after installing landing dependencies. Dimensions in feet, +Z faces the room.
import * as T from '../landing/node_modules/three/build/three.module.js';
import {RoundedBoxGeometry} from '../landing/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from '../landing/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import {GLTFExporter} from '../landing/node_modules/three/examples/jsm/exporters/GLTFExporter.js';
import {writeFileSync} from 'node:fs';
globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};
const parts=new Map();
const finishes={
 oak:['#a87850',.46],stone:['#f3ece3',.28],brass:['#d9ae70',.24,.85],ceramic:['#faf9f3',.16],
 charcoal:['#282629',.32,.3],fabric:['#b4a391',.89],sheet:['#f8f3ed',.83],
 steel:['#bec9cd',.21,.88],glass:['#a4c2be',.1,.15],mirror:['#bccad0',.08,.94],led:['#fff0cc',.35]
};
function put(m,g,x,y,z){
 if(!parts.has(m))parts.set(m,[]);
 parts.get(m).push((g.index?g.toNonIndexed():g).translate(x,y,z));
}
function box(m,w,h,d,x,y,z,r=0){
 put(m,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z);
}
function pipe(m,r,points){
 const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
 put(m,new T.TubeGeometry(curve,points.length*3,r,8,false),0,0,0);
}
function oval(m,w,h,d,x,y,z){
 put(m,new T.SphereGeometry(1,24,12).scale(w/2,h/2,d/2),x,y,z);
}
async function save(name){
 const group=new T.Group();
 for(const [key,geos] of parts){
  const [color,roughness,metalness=0]=finishes[key];
  const mat=new T.MeshStandardMaterial({color,roughness,metalness});
  mat.name=key;
  if(key==='glass'){mat.transparent=true;mat.opacity=.19;mat.depthWrite=false;}
  if(key==='led')mat.emissive.set('#ffcd80');
  group.add(new T.Mesh(mergeVertices(mergeGeometries(geos)),mat));
 }
 const data=await new GLTFExporter().parseAsync(group,{binary:true});
 writeFileSync(new URL('../assets/furniture/studio-'+name+'.glb',import.meta.url),new Uint8Array(data));
 console.log(name,data.byteLength);
 parts.clear();
}
for(const w of [3.3,5.5]){
 const n=w<4?5:9;
 box('charcoal',w-.44,.32,6.1,0,.16,0,.08);
 box('fabric',w,.66,6.56,0,.57,.05,.14);
 box('sheet',w-.08,.64,6.23,0,1.14,.16,.16);
 box('charcoal',w,.032,6.43,0,.84,.04);
 for(let i=0;i<n;i++)box('fabric',w/n-.014,3.65,.29,(i-(n-1)/2)*w/n,2,-3.19,.12);
 for(const s of [-1,1])box('brass',.028,3.2,.04,s*(w/2-.08),2.1,-3.04);
 for(const x of w<4?[0]:[-1.18,1.18]){
  const g=new RoundedBoxGeometry(w<4?2.55:2.23,.47,1.45,2,.23);
  g.rotateX(.17);put('sheet',g,x,1.69,-2.23);
 }
 await save(w<4?'single':'double');
}
function cabinet(w,d,h,rows){
 box('charcoal',w-.14,.32,d-.22,0,.16,-.05);
 box('charcoal',w-.04,h-.34,d-.11,0,h/2+.13,-.054);
 const dh=(h-.4)/rows;
 for(let i=0;i<rows;i++){
  const y=.32+(i+.5)*dh;
  box('oak',w-.04,dh-.026,.09,0,y,d/2-.06,.02);
  box('brass',w*.6,.034,.09,0,y+dh*.28,d/2+.017,.012);
 }
}
function tap(x,y,z){
 pipe('steel',.045,[[x,y,z],[x,y+.7,z],[x,y+.89,z+.12],[x,y+.89,z+.39],[x,y+.65,z+.52]]);
 box('brass',.24,.035,.07,x+.1,y+.34,z);
}
for(const name of ['counter','sink','stove','night']){
 const w=name==='sink'?2.4:name==='night'?1.6:2.1,h=name==='night'?1.8:3,d=name==='night'?1.4:2.1;
 cabinet(w,d,h-.12,name==='sink'?1:name==='counter'?3:2);
 if(name==='sink'){
  for(const s of [-1,1]) {
   box('stone',.36,.14,d,s*1.02,2.93,0,.02);
   box('stone',1.68,.14,.46,0,2.93,s*.82,.02);
   box('steel',.05,.16,1.2,s*.83,2.88,0);
   box('steel',1.66,.16,.04,0,2.88,s*.59);
  }
  box('steel',1.68,.025,1.18,0,2.81,0);
  tap(0,3,-.82);
 } else if(name==='stove'){
  box('charcoal',w,.13,d,0,h-.07,0,.04);
  for(const x of [-.48,.48])for(const z of [-.48,.39]){
   put('steel',new T.TorusGeometry(.34,.015,5,24).rotateX(Math.PI/2),x,h,z);
   put('steel',new T.TorusGeometry(.18,.012,5,18).rotateX(Math.PI/2),x,h,z);
  }
  for(let i=0;i<4;i++)oval('brass',.09,.06,.09,(i-1.5)*.28,3,.89);
 } else box('stone',w,.14,d,0,h-.07,0,.035);
 await save(name);
}
for(const upper of [true,false]){
 const w=upper?2:5,h=upper?2.2:7,d=upper?1:2,n=upper?2:4;
 box('charcoal',w-.04,h-.04,d-.12,0,h/2,-.06);
 for(let i=0;i<n;i++){
  const x=(i-(n-1)/2)*w/n;
  box(upper?'stone':'oak',w/n-.026,h-.08,.08,x,h/2,d/2-.07,.015);
  box('brass',.032,upper?.4:2.4,.07,x+(i%2?-1:1)*(w/n/2-.1),upper?.4:3.3,d/2);
 }
 if(upper)box('led',w-.06,.045,.09,0,.023,.33);
 await save(upper?'wall':'wardrobe');
}
cabinet(1.7,1.33,2.41,2);
box('stone',1.77,.11,1.37,0,2.46,0,.03);
const bowl=[[.01,0],[.25,.01],[.55,.14],[.68,.43],[.68,.5],[.63,.5],[.59,.38],[.49,.22],[.18,.07],[.01,.07]].map(p=>new T.Vector2(...p));
put('ceramic',new T.LatheGeometry(bowl,36).scale(1,1,.7),0,2.52,.13);
tap(.38,2.52,-.47);
await save('vanity');
box('led',1.46,1.96,.05,0,1,-.045,.02);
box('brass',1.4,1.91,.08,0,1,0,.04);
box('mirror',1.34,1.85,.04,0,1,.06,.02);
await save('mirror');
box('ceramic',1.22,2.18,.46,0,1.09,-.86,.14);
oval('ceramic',1.32,1.06,1.82,0,.86,.14);
box('ceramic',.94,.82,1.14,0,.41,-.12,.18);
oval('charcoal',1.28,.055,1.65,0,1.35,.18);
oval('ceramic',1.33,.16,1.71,0,1.43,.18);
oval('steel',.22,.05,.12,0,2.18,-.86);
await save('wc');
box('stone',3,.095,3,0,.05,0,.04);
box('steel',1.6,.018,.14,0,.104,1.17);
box('glass',.045,6.75,2.61,-1.44,3.47,-.13);
for(const z of [-1.41,1.17])box('brass',.06,6.78,.05,-1.44,3.48,z);
pipe('brass',.046,[[0,2.8,-1.29],[0,6.4,-1.29],[0,6.87,-1.18],[0,6.9,-.12]]);
put('brass',new T.CylinderGeometry(.54,.54,.08,32),0,6.84,-.12);
box('steel',.68,.13,.19,0,3.32,-1.27,.04);
pipe('steel',.025,[[.25,3.32,-1.22],[.46,1.86,-1.12],[.88,3,-1.22],[.7,4.8,-1.22]]);
oval('brass',.25,.43,.08,.7,4.89,-1.23);
await save('shower');
