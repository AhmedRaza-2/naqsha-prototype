const MUM = { short: 10, long: 14 };
export function mumtyBox(sr,RB){
    if (!sr) return null;
    const alongX = sr.w >= sr.d, m = 1.4, cx = RB.x + RB.w / 2, cz = RB.z + RB.d / 2;
    const grow = (lo, hi, want, c, l0, l1) => {                    // widen [lo, hi] to `want`, towards c, inside [l0, l1]
      let need = want - (hi - lo);
      if (need <= 0) return [lo, hi];
      const up = c >= (lo + hi) / 2;
      const take = (room) => { const g = Math.max(0, Math.min(need, room)); need -= g; return g; };
      if (up) { hi += take(l1 - hi); lo -= take(lo - l0); } else { lo -= take(lo - l0); hi += take(l1 - hi); }
      return [lo, hi];
    };
    const [x0, x1] = grow(sr.x, sr.x + sr.w, alongX ? MUM.long : MUM.short, cx, RB.x + m, RB.x + RB.w - m);
    const [z0, z1] = grow(sr.z, sr.z + sr.d, alongX ? MUM.short : MUM.long, cz, RB.z + m, RB.z + RB.d - m);
    return { x0, x1, z0, z1, rb: RB, sr };
}

// A separate, furnished room reached across the roof landing. Coordinates in feet.
export function roofRoom(U){
  if(!U?.plan?.roofBed) return null;
  const B=U.B, mum=mumtyBox(U.rooms.find(r=>r.type==='stairs'),B);
  if(!mum) return null;
  const w=B.w>=28?13:11,d=B.w>=28?14:12;
  const x=Math.max(B.x+6.5,Math.min(B.x+B.w-2-w,(mum.x0+mum.x1-w)/2));
  const z=mum.z1+5;
  if(z+d>B.z+B.d-1.5) return null;
  const room={id:'roofBed',type:'bed',name:'Roof Bedroom',x,z,w,d};
  const head={id:'mumty',type:'stairs',name:'Mumty',x:mum.x0,z:mum.z0,w:mum.x1-mum.x0,d:mum.z1-mum.z0};
  const doorX=U.plan.linked || Math.abs(B.x+B.w/2-head.x-head.w/2)>Math.abs(B.z+B.d/2-head.z-head.d/2)+2;
  // Keep the exit beside the guarded stairwell, on the wider strip of landing.
  const exitX=mum.sr.x-mum.x0>mum.x1-mum.sr.x-mum.sr.w?mum.x0+1.85:mum.x1-1.85;
  const openings=[
    {room:'roofBed',kind:'door',o:'h',c:z,at:x+2.5,w:3.2},
    {room:'roofBed',kind:'window',o:'v',c:x+w,at:z+d/2,w:3.6},
    {room:'mumty',kind:'door',o:doorX?'v':'h',c:doorX?(head.x+head.w/2<B.x+B.w/2?mum.x1:mum.x0):mum.z1,at:doorX?head.z+head.d/2:exitX,w:3.2}
  ];
  const piece=(k,cx,cz,width,depth,h)=>({k,key:'roof-'+k,room:room.id,x:cx,z:cz,w:width,d:depth,h,y:0,fx:0,fz:-1});
  const furniture=[piece('bedQueen',x+w/2,z+d-3.9,5,6.7,2.2),piece('bedside',x+w/2+3.65,z+d-1.5,1.65,1.6,1.9)];
  const rooms=[room,head];
  const bath={id:'roofBath',type:'bath',name:'Washroom',x:x-5,z,w:5,d:8};
  if(bath){
    rooms.push(bath);
    openings.push({room:bath.id,to:room.id,kind:'door',o:'v',c:x,at:z+4,w:2.8});
    for(const [k,cx,cz,width,depth,h,fz] of [
      ['basin',x-3.7,z+0.95,1.6,1.3,3,1],
      ['toilet',x-1.5,z+1.35,1.4,2.2,2.2,1],
      ['shower',x-3.2,z+6.25,2.9,2.9,7,-1]
    ]) furniture.push({...piece(k,cx,cz,width,depth,h),room:bath.id,fz});
  }
  return {plot:U.plot,B,plan:{},label:'Roof',upper:true,beds:1,rooms,openings,furniture,open:[],room,bath};
}
