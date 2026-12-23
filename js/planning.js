// Only the overlap counts. A separate bathroom beside a room takes none of its area.
export function roomArea(r){
  const b=r.att;
  if(!b)return r.w*r.d;
  if(b.x==null || b.z==null)return r.w*r.d-b.w*b.d;
  const width=Math.max(0,Math.min(r.x+r.w,b.x+b.w)-Math.max(r.x,b.x));
  const depth=Math.max(0,Math.min(r.z+r.d,b.z+b.d)-Math.max(r.z,b.z));
  return r.w*r.d-width*depth;
}

// Evaluate the door graph produced by finalize, including edits and merged rooms.
// The terrace and outside are destinations, never shortcuts between two doors.
export function reviewPlan(L) {
  const {rooms,openings,upper,B} = L;
  const byId = new Map(rooms.map(r=>[r.id,r]));
  const main = rooms.filter(r=>!r.annex && !r.parent);
  const roomsOf = type => main.filter(r=>r.type===type);
  const graph = new Map(rooms.map(r=>[r.id,new Set()]));
  const entries = [];
  for (const o of openings) {
    if (o.kind==='window' || o.w<2.2 || !graph.has(o.room)) continue;
    if (!o.to && !upper) entries.push(o.room);
    if(o.landing && o.to==='terrace') {
      if(!graph.has('frontLanding')) graph.set('frontLanding',new Set());
      graph.get('frontLanding').add(o.room);
      graph.get(o.room).add('frontLanding');
    }
    if (!graph.has(o.to)) continue;
    graph.get(o.room).add(o.to);
    graph.get(o.to).add(o.room);
  }
  if (upper) entries.push(...roomsOf('stairs').map(r=>r.id));
  function routes(starts, stop=[]) {
    const seen = new Map(starts.map(id=>[id,0]));
    for(const [id,n] of seen) {
      if(stop.includes(byId.get(id)?.type)) continue;
      for(const next of graph.get(id)||[]) if(!seen.has(next)) seen.set(next,n+1);
    }
    return seen;
  }
  const reached=routes(entries);
  const direct=routes(entries,['bed','bath','gbath','store','dress','servant']);
  const missed=main.filter(r=>!reached.has(r.id));
  const through=main.filter(r=>reached.has(r.id) && !direct.has(r.id) && r.type!=='dress');
  const checks=[], benefits=[], cautions=[];
  let rank=0;
  function check(ok,title,yes,no,weight) {
    checks.push({level:ok?'ok':'warn',title,detail:ok?yes:no});
    (ok?benefits:cautions).push(ok?yes:no);
    rank+=ok?weight:-weight;
  }
  const names=rs=>rs.map(r=>r.name).join(', ');
  check(!missed.length,'Door connections',upper?'All main rooms connect to the stairs.':'All main rooms connect to an entrance.',
    'No continuous door route to '+names(missed)+'.',100);
  if (!missed.length) check(!through.length,'Room privacy','No private room doubles as a corridor.',
    'Access runs through a private room to reach '+names(through)+'.',40);
  const drawing=roomsOf('drawing')[0], kitchen=roomsOf('kitchen')[0];
  const guest=routes(entries,['lounge','bed','kitchen','dining','store','servant','bath','gbath']);
  if (drawing && !upper) check(guest.has(drawing.id),'Guest access','Guests can enter the drawing room without crossing family living areas.',
    'The guest route crosses a family or service room.',L.plan?.priority==='privacy'?18:6);
  const dining=roomsOf('dining')[0] || roomsOf('lounge')[0];
  if(kitchen && dining) check(graph.get(kitchen.id).has(dining.id),'Serving route',
    'The kitchen opens directly to '+(dining.type==='dining'?'dining.':'the lounge.'),
    'Serving meals requires crossing another space.',L.plan?.priority==='hosting'?18:5);
  const beds=roomsOf('bed');
  const invalidBath=rooms.some(r=>r.parent && !['bed','drawing'].includes(byId.get(r.parent)?.type)) ||
    beds.some(r=>r.att && r.att.w*r.att.d>r.w*r.d*0.265);
  const net=beds.map(roomArea);
  const cramped=net.some(area=>area<85) || beds.some(r=>Math.min(r.w,r.d)<8);
  if(cramped) rank-=100;
  if(beds.length) {
    const smallest=Math.round(Math.min(...net));
    check(smallest>=95 && !invalidBath,'Bedroom space after washrooms',
      'Smallest sleeping area is '+smallest+' sq ft excluding its bath.',
      invalidBath?'Revise the bathroom position or size.':'Smallest sleeping area is only '+smallest+' sq ft after subtracting the bath.',9);
    rank+=Math.min(150,smallest)/10;
  }
  const daylight=new Set(openings.filter(o=>o.kind==='window').map(o=>byId.get(o.room)?.annex||o.room));
  const dark=beds.filter(r=>!daylight.has(r.id));
  if (beds.length) check(!dark.length,'Bedroom windows','Every bedroom has a window.',
    'No exterior window drawn for '+names(dark)+'.',12);
  const rear=beds.filter(r=>r.z+r.d/2>B.z+B.d/2).length;
  rank+=rear/Math.max(1,beds.length)*(L.plan?.priority==='privacy'?10:4);
  if (rear===beds.length && rear) benefits.unshift('All bedrooms are in the rear half.');
  if (drawing && drawing.z<=B.z+0.5) rank+=3;
  for(const r of main) {
    if(['bed','drawing','lounge'].includes(r.type))
      rank-=Math.max(0,Math.max(r.w/r.d,r.d/r.w)-1.6)*4;
    if(r.type==='passage') rank-=r.w*r.d/(B.w*B.d)*20;
  }
  return {checks,rank,hasWindows:dark.length===0,missed,through,invalidBath,cramped,summary:cautions[0]||benefits[2]||benefits[0]};
}
