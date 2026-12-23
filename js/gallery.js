// Reserve a clear circulation strip on the upper level. The same opening is
// cut through the ground ceiling, structural slab and upstairs finish.
export function galleryOpening(lower, upper) {
  if(!upper) return null;
  const lounge=L=>L.rooms.find(r=>r.type==='lounge' && !r.att && !r.annex);
  const a=lounge(lower), b=lounge(upper);
  if(!a || !b) return null;
  const x=Math.max(a.x+1.6,b.x+3.35), z=Math.max(a.z+1.6,b.z+3.35);
  const w=Math.min(a.x+a.w-1.6,b.x+b.w-3.35)-x;
  const d=Math.min(a.z+a.d-1.6,b.z+b.d-3.35)-z;
  if(w<4 || d<4 || w*d<23) return null;
  // Reserve the existing seat and a clear aisle on one side of the void.
  const opening={x,z,w,d,lower:a.id,upper:b.id};
  for(const seat of upper.furniture||[]){
    if(seat.room!==b.id || !['sofa3','sofa2','armchair'].includes(seat.k))continue;
    const left=seat.x-seat.w/2-3.25,right=seat.x+seat.w/2+3.25;
    const front=seat.z-seat.d/2-3.25,back=seat.z+seat.d/2+3.25;
    const options=[
      {x,z,w:Math.min(w,left-x),d},{x:Math.max(x,right),z,w:x+w-Math.max(x,right),d},
      {x,z,w,d:Math.min(d,front-z)},{x,z:Math.max(z,back),w,d:z+d-Math.max(z,back)}
    ].filter(r=>r.w>=4 && r.d>=4 && r.w*r.d>=23).sort((p,q)=>q.w*q.d-p.w*p.d);
    if(options.length)return {...opening,...options[0],seat};
  }
  return opening;
}
export function cutPanels(rect,holes) {
  let panels=[rect];
  for(const hole of holes.filter(Boolean)) panels=panels.flatMap(r=>{
    const a=Math.max(r.x,hole.x), b=Math.min(r.x+r.w,hole.x+hole.w);
    const c=Math.max(r.z,hole.z), d=Math.min(r.z+r.d,hole.z+hole.d);
    if(a>=b || c>=d) return [r];
    return [{...r,d:c-r.z},{...r,z:d,d:r.z+r.d-d},
      {x:r.x,z:c,w:a-r.x,d:d-c},{x:b,z:c,w:r.x+r.w-b,d:d-c}].filter(p=>p.w>0.001 && p.d>0.001);
  });
  return panels;
}
export function applyExtra(lower,upper,extra) {
  const g=upper.gallery=extra==='atrium'?galleryOpening(lower,upper):null;
  upper.fullCovered ??= upper.covered;
  upper.covered=upper.fullCovered-(g?g.w*g.d:0);
  const lounge=upper.rooms.find(r=>r.type==='lounge' && !r.att);
  upper.play=extra==='play' && lounge && Math.min(lounge.w,lounge.d)>=9 ? lounge.id : null;
  return g;
}
