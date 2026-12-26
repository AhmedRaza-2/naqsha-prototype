import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finalize, ruleFor } from '../js/layout.js';
import { parseRequest } from '../js/nlp.js';
import { STYLES } from '../js/styles.js';
import { LOOKS } from '../js/interior.js';

function ground(openLiving, depth = 14) {
  return finalize({
    plan: { openLiving }, B: { x: 3, z: 12, w: 34, d: depth }, rule: ruleFor(40, 60),
    rooms: [
      { id: 'lounge', type: 'lounge', x: 3, z: 12, w: 20, d: depth },
      { id: 'dining', type: 'dining', x: 23, z: 12, w: 14, d: depth },
    ],
  });
}

test('open living joins a shared wall while keeping the normal doorway option', () => {
  const open = ground(true);
  const span = open.openings.find(o => o.join);
  assert.equal(span.w, 14);
  assert.equal(span.c, 23);
  assert.equal(span.to, 'lounge');
  assert.equal(ground(false).openings.find(o => o.to === 'lounge').w, 6);
  assert.ok(!ground(true, 4).openings.some(o => o.join));
});

test('regional prompts select a matching facade and interior', () => {
  for (const [text, id, look] of [['Timber Court', 'timber', 'indus'], ['Garden Villa', 'garden', 'atelier'], ['modern Pakistani', 'lahore', 'indus'], ['Arab villa', 'gulf', 'majlis'], ['European house', 'paris', 'atelier']]) {
    const request = parseRequest(text + ' with open plan living and open kitchen');
    assert.equal(request.style, id);
    assert.equal(request.openLiving, true);
    assert.equal(request.openKitchen, true);
    assert.equal(STYLES[id].look, look);
    assert.ok(LOOKS[look]);
  }
});

import { reviewPlan } from '../js/planning.js';
import { proportionBaths } from '../js/plantweak.js';

test('a bedroom must not be the only path to another room', () => {
  const rooms=['lobby','bed','bed'].map((type,i)=>({type,id:String(i),name:type,w:12,d:13,x:0,z:i*13}));
  const openings=[{room:'0',w:3},{room:'0',to:'1',w:3},{room:'1',to:'2',w:3}];
  const L={rooms,openings,B:{x:0,z:0,w:12,d:39}};
  assert.deepEqual(reviewPlan(L).through.map(r=>r.id),['2']);
  openings.push({room:'0',to:'2',w:3});
  assert.equal(reviewPlan(L).through.length,0);
  rooms[2].att={w:5,d:8};
  rooms[2].d=9;
  assert.ok(reviewPlan(L).cramped);
  openings.pop();
  openings.pop();
  assert.equal(reviewPlan(L).missed.length,1);
});

test('washrooms stay out of the lounge and leave space for beds',()=>{
  const plan={plot:{w:24,d:12},baths:2,tree:{k:'V',sizes:[12],kids:['bed','lounge'].map(t=>({k:'room',t,bath:[7,9,'L']}))}};
  const p=proportionBaths(plan);
  const [w,d]=p.tree.kids[0].bath;
  assert.ok(w*d<=36);
  assert.equal(p.tree.kids[1].bath,undefined);
  assert.equal(p.baths,1);
  assert.equal(plan.baths,2);
});

test('two neighbouring bedrooms get individual doors off the lounge',()=>{
  const L=finalize({plan:{},B:{x:0,z:0,w:24,d:24},rule:ruleFor(24,24),rooms:[
    {id:'lounge',type:'lounge',x:0,z:0,w:24,d:12},
    {id:'a',type:'bed',x:0,z:12,w:12,d:12},
    {id:'b',type:'bed',x:12,z:12,w:12,d:12},
  ]});
  for(const id of ['a','b']) assert.ok(L.openings.some(o=>o.room===id && o.to==='lounge'));
  assert.equal(reviewPlan(L).missed.length,0);
});

import {frontStairPlan} from '../js/plantweak.js';
import {check as treeCheck} from '../js/tree.js';
import {planToLayout} from '../js/modelplans.js';

test('compact front stair leaves independent access to both bedrooms and kitchen',()=>{
  const plan=proportionBaths(frontStairPlan({plot:{w:25,d:45},beds:2,baths:2,storeys:2,tidy:{entrance:true}}));
  const checks=treeCheck(plan,2);
  assert.ok(checks.every(c=>c.level==='ok'));
  const L=planToLayout({plan,checks},0,true);
  assert.equal(L.review.missed.length+L.review.through.length,0);
  assert.equal(L.review.cramped,false);
  assert.equal(L.review.hasWindows,true);
  assert.equal(L.rooms.find(r=>r.type==='lounge').w,18.5);
});

import {stackedUpper,stackShare,outlineGap} from '../js/modelplans.js';
test('compact paired floors line up the stair and plumbing without covering the porch',()=>{
  const plan=proportionBaths(frontStairPlan({plot:{w:25,d:45},beds:2,baths:2,storeys:2}));
  const ground=planToLayout({plan,checks:treeCheck(plan)},0,true);
  const upper=stackedUpper(ground);
  assert.ok(upper);
  assert.equal(stackShare(upper.rects,ground.rects),1);
  assert.equal(outlineGap(upper.rects,ground.rects),0);
  const L=planToLayout(upper,0,true);
  assert.deepEqual(L.review.missed,[]);
  assert.equal(L.review.hasWindows,true);
});

import {applyExtra,cutPanels} from '../js/gallery.js';
import {planSVG} from '../js/svg.js';
test('compact one plus three keeps circulation around the gallery and deducts its area once',()=>{
  const plan=proportionBaths(frontStairPlan({plot:{w:25,d:45},beds:1,baths:1,storeys:2}));
  const ground=planToLayout({plan,checks:treeCheck(plan)},0);
  const upper=planToLayout(stackedUpper(ground),0);
  assert.deepEqual([ground.beds,upper.beds],[1,3]);
  assert.ok(ground.furniture.some(i=>i.k==='fridge'));
  const total=upper.covered;
  const g=applyExtra(ground,upper,'atrium');
  const lounge=upper.rooms.find(r=>r.id===g.upper);
  const panels=cutPanels(lounge,[g]);
  assert.ok(Math.abs(panels.reduce((n,r)=>n+r.w*r.d,0)+g.w*g.d-lounge.w*lounge.d)<1e-6);
  applyExtra(ground,upper,'atrium');
  assert.equal(upper.covered,total-g.w*g.d);
  assert.match(planSVG(upper),/Open below/);
  applyExtra(ground,upper,'play');
  assert.equal(upper.covered,total);
  assert.match(planSVG(upper),/Play area/);
});

test('5 marla independent stair turns back to a front terrace with a separate lounge entrance',()=>{
  const plan=proportionBaths(frontStairPlan({plot:{w:25,d:45},beds:2,baths:2,storeys:2,sepStairs:true,tidy:{entrance:true}}));
  const ground=planToLayout({plan,checks:treeCheck(plan)},0);
  const upper=planToLayout(stackedUpper(ground),0);
  const stairDoors=L=>L.openings.filter(o=>o.kind==='door' && (o.room==='stairs'||o.to==='stairs'));
  assert.deepEqual(stairDoors(ground).map(d=>d.to),[undefined]);
  assert.equal(stairDoors(ground)[0].c,5);
  assert.deepEqual(stairDoors(upper).map(d=>d.to),['terrace']);
  assert.ok(stairDoors(upper)[0].at<8.2);
  assert.ok(upper.openings.some(o=>o.landing && o.room==='lounge'));
  for(const L of [ground,upper]) assert.deepEqual([...L.review.missed,...L.review.through],[]);
});

import {hasOpenStair} from '../js/layout.js';
test('both exterior stair positions need aligned flights and a public terrace exit',()=>{
  for(const besidePorch of [false,true]) {
    const plan=frontStairPlan({plot:{w:25,d:45},beds:2,baths:2,storeys:2,sepStairs:true});
    if(besidePorch) {
      const front=plan.tree.kids[1];
      front.sizes.reverse();
      [front.kids[0],front.kids[1]]=[front.kids[1],front.kids[0]];
    }
    const ground=planToLayout({plan:proportionBaths(plan),checks:treeCheck(plan)},0);
    const upper=planToLayout(stackedUpper(ground),0);
    assert.ok(hasOpenStair(ground,upper));
    assert.ok(ground.furniture.filter(f=>f.room==='lounge' && f.k==='armchair').length<=1);
    assert.match(planSVG(upper,{openStair:true}),/Open stairs/);
    assert.equal(hasOpenStair(ground,{...upper,openings:upper.openings.filter(o=>!o.landing)}),false);
    upper.rooms.find(r=>r.type==='stairs').x+=1;
    assert.equal(hasOpenStair(ground,upper),false);
  }
});

import {readFileSync} from 'node:fs';
test('interior GLBs are self-contained with a compact transfer size',()=>{
  let bytes=0;
  for(const file of ["sofa_02","sofa_03","modern_arm_chair_01","modern_coffee_table_01","potted_plant_04","throw_pillows_01"]) {
    const b=readFileSync(new URL('../assets/furniture/'+file+'.glb',import.meta.url));
    bytes+=b.length;
    assert.equal(b.toString('ascii',0,4),'glTF');
    assert.equal(b.readUInt32LE(4),2);
    assert.equal(b.readUInt32LE(8),b.length);
    const end=20+b.readUInt32LE(12);
    const g=JSON.parse(b.toString('utf8',20,end));
    assert.equal(end+8+g.buffers[0].byteLength,b.length);
    assert.ok(g.meshes.length && g.images.length);
    for(const image of g.images){
      assert.ok(!image.uri);
      const view=g.bufferViews[image.bufferView];
      assert.ok(view.byteOffset+view.byteLength<=g.buffers[0].byteLength);
      assert.equal(b.readUInt16BE(end+8+view.byteOffset),0xffd8);
    }
  }
  assert.ok(bytes<2300000);
});

import {familyCourt} from '../js/plantweak.js';
import {oppositeDriveway} from '../js/modelplans.js';
test('opposite driveway and central entrance align stairs, bathrooms and both floors',()=>{
  for(const [factory,plot,baths] of [[frontStairPlan,{w:25,d:45},2],[familyCourt,{w:35,d:65},3]]) {
    const plan=proportionBaths(factory({plot,beds:2,baths,storeys:2,sepStairs:plot.w===25}));
    const ground=planToLayout({plan,checks:treeCheck(plan,2)},0);
    const other=oppositeDriveway(ground,1);
    assert.ok(other);
    assert.notEqual(ground.rooms.find(r=>r.type==='stairs').x,other.rooms.find(r=>r.type==='stairs').x);
    for(const g of [ground,other]) {
      if(plot.w===35) {
        const options=[0,1,2].map(v=>stackedUpper(g,v));
        assert.equal(new Set(options.map(o=>o.text)).size,3);
        for(const candidate of options) {
          const review=planToLayout(candidate,0,true).review;
          assert.deepEqual([...review.missed,...review.through],[]);
        }
      }
      const upper=planToLayout(stackedUpper(g),0);
      assert.equal(outlineGap(upper.rects,g.rects),0);
      assert.equal(stackShare(upper.rects,g.rects),1);
      for(const L of [g,upper]) {
        assert.deepEqual([...L.review.missed,...L.review.through],[]);
        assert.equal(L.review.invalidBath,false);
      }
      if(plot.w===25)assert.ok(hasOpenStair(g,upper));
    }
  }
});
test('fitted GLBs have internal geometry and bounded transfer size',()=>{
  let total=0;
  for(const key of ['single','double','night','wardrobe','wall','counter','stove','sink','mirror','vanity','wc','shower']){
    const data=readFileSync(new URL('../assets/furniture/studio-'+key+'.glb',import.meta.url));
    const gltf=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
    assert.equal(data.readUInt32LE(8),data.length);
    assert.equal(gltf.buffers[0].uri,undefined);
    assert.ok(gltf.meshes.length>=2 && gltf.meshes.length<=6);
    assert.ok(gltf.materials.every(m=>m.pbrMetallicRoughness));
    total+=data.length;
  }
  assert.ok(total<650000);
});

import {offerGroundOptions} from '../js/modelplans.js';
test('three ground programmes have distinct room zones and accessible paired floors',()=>{
  for(const plot of [{w:25,d:45},{w:35,d:65}]){
    const compact=plot.w===25;
    const zones=new Set();
    offerGroundOptions(plot,{beds:2,baths:2,tidy:{entrance:true}},compact,'any',[],true,source=>{
      const plan=proportionBaths(source);
      const checks=treeCheck(plan,2);
      assert.ok(checks.every(c=>c.level==='ok'));
      const g=planToLayout({plan,checks},0);
      const u=planToLayout(stackedUpper(g),0);
      for(const floor of [g,u]){
        assert.equal(floor.beds,2);
        assert.deepEqual(floor.review.missed,[]);
        assert.deepEqual(floor.review.through,[]);
        assert.ok(!floor.review.invalidBath && !floor.review.cramped);
      }
      if(compact) assert.ok(hasOpenStair(g,u));
      zones.add(g.rooms.map(r=>r.type+':'+r.z).sort().join('/'));
    });
    assert.equal(zones.size,3);
  }
});

import {unitGrounds,unitUppers} from '../js/modelplans.js';
test('30 by 50 keeps a full guest room and different first floor programmes',()=>{
  const grounds=unitGrounds({w:30,d:50},{unit:'family',beds:1,baths:2,cars:2});
  assert.equal(grounds.length,3);
  for(const g of grounds){
    const drawing=g.rooms.find(r=>r.type==='drawing');
    assert.equal(drawing.w*drawing.d,156);
    assert.ok(g.openings.some(o=>o.room==='stairs' && o.to==='lobby'));
    const options=unitUppers(g,2);
    assert.equal(options.length,3);
    assert.equal(new Set(options.map(l=>l.rooms.filter(r=>['study','bed'].includes(r.type)).map(r=>r.type+r.z).sort().join('/'))).size,3);
    for(const u of unitUppers(g,3)) assert.equal(u.beds,3);
  }
});
test('separate portions have independent entries, kitchens and aligned terrace landings',()=>{
  for(const plot of [{w:25,d:45},{w:30,d:50},{w:35,d:65}]){
    const homes=unitGrounds(plot,{unit:'portions',beds:2,baths:3,cars:1});
    assert.ok(homes.length);
    for(const g of homes){
      assert.ok(!g.links.some(pair=>pair.includes('stairs') && !pair.includes('outside')));
      const uppers=unitUppers(g,2);
      assert.ok(uppers.length);
      for(const u of uppers){
        assert.ok(hasOpenStair(g,u));
        for(const l of [g,u]){
          assert.ok(l.rooms.some(r=>r.type==='kitchen'));
          assert.deepEqual(l.review.missed,[]);
          assert.deepEqual(l.review.through,[]);
        }
      }
    }
  }
});

import {modelLayouts,upperLayouts} from '../js/modelplans.js';
test('full width schemes retain real beds, a fitted kitchen and the requested parking trade-off',async()=>{
  for(const unit of ['family','portions']) for(const wideBay of [false,true]){
    const beds=unit==='family'?1:2,upBeds=4-beds;
    const gs=await modelLayouts({w:30,d:50},{fullWidth:true,storeys:2,unit,beds,upBeds,baths:beds+1,wideBay,cars:2});
    assert.ok(gs.length>=2);
    for(const g of gs){
      assert.equal(g.B.w,30);
      assert.equal(g.B.z,3);
      assert.equal(g.open.find(p=>p.type==='porch').w,wideBay?23:10);
      assert.equal(g.rooms.some(r=>r.type==='drawing'),!wideBay);
      const us=await upperLayouts(g,{beds:upBeds});
      assert.ok(us.length);
      const u=us[0];
      assert.equal(u.rooms.some(r=>r.type==='kitchen'),unit==='portions');
      assert.equal(u.rooms.some(r=>r.type==='drawing'),unit==='portions');
      for(const l of [g,u]){
        assert.equal(l.furniture.filter(f=>['bedKing','bedQueen'].includes(f.k)).length,l.beds);
        if(l.rooms.some(r=>r.type==='kitchen')) for(const k of ['sink','fridge','stove'])
          assert.ok(l.furniture.some(f=>f.k===k),unit+' '+l.id+' needs '+k);
        assert.deepEqual(l.review.missed,[]);
        assert.deepEqual(l.review.through,[]);
      }
    }
  }
});

import {roofRoom} from '../js/roofroom.js';
test('5 and 10 marla paired plans fit double beds and an optional roof bedroom', async()=>{
  for(const [w,d] of [[25,45],[35,65]]) {
    for(const [unit,beds,upBeds] of [['family',1,3],['portions',2,2],['family',2,2]]) {
      const plans=await modelLayouts({w,d},{storeys:2,unit,beds,upBeds,baths:beds+1,cars:1,roofBed:true});
      assert.equal(plans.length,3);
      const zones=new Set();
      for(const g of plans){
        zones.add(g.rooms.filter(r=>['kitchen','dining','study','drawing','store','bed'].includes(r.type))
          .map(r=>r.type+'@'+r.z).sort().join(','));
        const upper=await upperLayouts(g,{beds:upBeds});
        assert.ok(upper.length);
        for(const l of [g,...upper]){
          assert.equal(l.furniture.filter(f=>['bedQueen','bedKing'].includes(f.k)).length,l===g?beds:upBeds);
        }
        for(const u of upper){
          const roof=roofRoom(u),r=roof.room;
          assert.ok(r.z>=roof.rooms[1].z+roof.rooms[1].d+5);
          assert.ok(r.z+r.d<=u.B.z+u.B.d && r.x+r.w<=u.B.x+u.B.w);
          assert.match(planSVG(roof,{furniture:true}),/Roof Bed/i);
          assert.equal(roofRoom({...u,plan:{...u.plan,roofBed:false}}),null);
        }
      }
      assert.equal(zones.size,3,w+' '+unit+' '+beds);
    }
  }
});

test('gallery keeps the upper sofa only when the opening leaves an aisle',()=>{
  for(const w of [25,35]){
    const g=unitGrounds({w,d:w===25?45:65},{unit:'family',beds:1,baths:2,cars:1})[0];
    const upper=unitUppers(g,3)[0],voidBox=applyExtra(g,upper,'atrium');
    const {x,z,w:width,d,seat}=voidBox;
    assert.ok(seat && upper.furniture.includes(seat));
    assert.ok(Math.max(x-seat.x-seat.w/2,seat.x-seat.w/2-x-width,
      z-seat.z-seat.d/2,seat.z-seat.d/2-z-d)>=3.24);
    assert.ok(width*d>=23);
  }
});

import {roomArea} from '../js/planning.js';
test('paired homes reserve usable master space and keep compact baths furnished',async()=>{
  for(const [w,d,minimum,hall] of [[25,45,126,0],[30,50,208,81],[35,65,212,61]]){
    for(const [unit,beds,upBeds] of [['family',1,3],['portions',2,2],['family',2,2]]){
      const plans=await modelLayouts({w,d},{storeys:2,unit,beds,upBeds,baths:beds+1,cars:1,fullWidth:w===30});
      assert.ok(plans.length>=2);
      for(const g of plans){
        const [u]=await upperLayouts(g,{beds:upBeds});
        for(const l of [g,u]){
          const master=l.rooms.find(r=>r.id==='bed1');
          assert.ok(roomArea(master)>=minimum);
          assert.match(planSVG(l),/sq ft net/);
          const halls=l.rooms.filter(r=>['lobby','passage'].includes(r.type));
          assert.ok(halls.reduce((n,r)=>n+r.w*r.d,0)<=hall);
          for(const bath of l.rooms.filter(r=>r.parent)){
            const pieces=l.furniture.filter(f=>f.room===bath.id);
            for(const k of ['toilet','basin'])assert.ok(pieces.some(f=>f.k===k));
            const entry=l.openings.find(o=>o.kind==='door' && o.room===bath.id && o.to===bath.parent);
            assert.ok(entry);
            if(bath.w<=4.5) assert.ok(entry.pocket);
          }
        }
      }
    }
  }
  assert.equal(roomArea({x:0,z:0,w:12,d:12,att:{x:12,z:0,w:4,d:6}}),144);
});

test('preset duplex bedrooms have clear rectangles and private, adjacent baths',async()=>{
  for(const [w,d,fullWidth] of [[25,45,false],[30,50,true],[30,50,false],[35,65,false]]){
    for(const [unit,beds,upBeds] of [['family',1,3],['portions',2,2],['family',2,2]]){
      const gs=await modelLayouts({w,d},{storeys:2,unit,beds,upBeds,baths:beds+1,cars:1,fullWidth});
      assert.equal(gs.length,3,w+' '+unit+' '+beds);
      for(const g of gs){
        const us=await upperLayouts(g,{beds:upBeds});
        assert.ok(us.length);
        for(const l of [g,...us]){
          assert.equal(l.rooms.filter(r=>r.type==='passage').length,0);
          assert.equal(l.review.missed.length+l.review.through.length,0);
          for(const r of l.rooms.filter(r=>r.type==='bed')){
            const b=r.att;
            assert.ok(b?.separate,JSON.stringify([w,l.id,r]));
            assert.equal(roomArea(r),r.w*r.d);
            const door=l.openings.find(o=>o.kind==='door' && o.room===b.id && o.to===r.id);
            assert.ok(door && [r.x,r.x+r.w].includes(door.c));
            assert.ok(door.at-door.w/2>=r.z && door.at+door.w/2<=r.z+r.d);
            assert.ok(l.furniture.some(f=>f.room===r.id && ['bedKing','bedQueen'].includes(f.k)),w+' '+l.id+' '+r.id);
          }
        }
      }
    }
  }
});

test('8 marla family keeps porch, independent bedroom doors, terrace and roof suite',async()=>{
  for(const upBeds of [1,2,3]){
    const plans=await modelLayouts({w:30,d:60},{storeys:2,fullWidth:true,roofBed:true,beds:1,baths:2,unit:'family',cars:1,upBeds});
    assert.equal(plans.length,3);
    assert.ok(plans.some(g=>g.open.some(r=>r.type==='courtyard')));
    for(const g of plans){
      assert.ok(g.open.some(r=>r.type==='porch' && r.w>=10 && r.d>=18));
      assert.ok(g.openings.some(o=>o.main && o.room==='lounge'));
      assert.ok(g.openings.some(o=>o.room==='drawing' && o.to==='lounge'));
      assert.ok(g.openings.some(o=>o.room==='stairs' && o.join));
      const [u]=await upperLayouts(g,{beds:upBeds});
      assert.ok(u.terrace>0);
      assert.equal(u.openings.filter(o=>o.kind==='door' && o.to==='lounge' && o.room.startsWith('bed')).length,upBeds);
      const roof=roofRoom(u);
      assert.ok(roof.bath.x>=u.B.x && roof.bath.z+roof.bath.d<=u.B.z+u.B.d);
      assert.ok(roof.furniture.some(f=>f.room===roof.bath.id && f.k==='shower'));
    }
  }
});

test('Porch, terrace and roof washroom fit across the larger presets',async()=>{
  for(const [w,d] of [[30,50],[35,65],[40,68],[50,90],[75,120]]){
    for(const [unit,beds,upBeds] of [['family',1,3],['portions',2,2]]){
      const plans=await modelLayouts({w,d},{storeys:2,unit,beds,upBeds,baths:beds+1,cars:1,roofBed:true,fullWidth:true});
      assert.ok(plans.length>=2,w+' '+unit);
      for(const g of plans){
        assert.ok(g.open.some(o=>o.type==='porch' && o.w>=10));
        const [u]=await upperLayouts(g,{beds:upBeds});
        assert.ok(u.terrace>0 && !u.review.through.length);
        const roof=roofRoom(u);
        assert.ok(roof.bath.x>=u.B.x && roof.bath.z+roof.bath.d<=u.B.z+u.B.d);
        assert.ok(roof.furniture.some(f=>f.k==='toilet'));
      }
    }
  }
});
