import * as THREE from 'three';

// Profiles are in feet, viewed from the road. All additions sit above the
// openings and outside the plan so they never narrow a door or a parking bay.
export function buildCrown({ box, roofG, B, y, styleId, hip, mTrim, mExt, mBrick, mFrame, mSlats, mAccent, mGlass, mRoofTile }) {
  const x = B.x, end = x + B.w, z = B.z, mid = (x + end) / 2;
  const block = (a,b,lo,hi,front,back,m) => box(roofG,a,b,y+lo,y+hi,z+front,z+back,m,false);
  function profile(shape, front, depth, material) {
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: false, curveSegments: 12,
    }), material);
    mesh.position.set(0,y,z+front);
    mesh.castShadow = mesh.receiveShadow = true;
    roofG.add(mesh);
  }
  function pediment(a,b,base,rise,front,material) {
    const triangle = new THREE.Shape();
    triangle.moveTo(a,base);
    triangle.lineTo((a+b)/2,base+rise);
    triangle.lineTo(b,base);
    triangle.closePath();
    profile(triangle,front,1.25,material);
    block(a-0.2,b+0.2,base-0.24,base,front-0.1,front+1.3,mTrim);
  }
  function arcade(pointed, count, height, front, material) {
    const shape = new THREE.Shape();
    const w = B.w / count;
    shape.moveTo(x,0.28);
    shape.lineTo(end,0.28);
    for (let i=count-1;i>=0;i--) {
      const a=x+i*w, b=a+w, c=(a+b)/2;
      shape.lineTo(b,-2.25);
      shape.lineTo(b-0.24,-2.25);
      if (pointed) {
        shape.bezierCurveTo(b-0.24,-1.1,c+0.7,height-0.65,c,height);
        shape.bezierCurveTo(c-0.7,height-0.65,a+0.24,-1.1,a+0.24,-2.25);
      } else shape.bezierCurveTo(b-0.24,height+0.58,a+0.24,height+0.58,a+0.24,-2.25);
      shape.lineTo(a,-2.25);
    }
    shape.closePath();
    profile(shape,front,0.48,material);
    block(x-0.2,end+0.2,0.12,0.4,front-0.12,0,mTrim);
  }
  const bays = Math.max(2, Math.round(B.w/8));
  switch (styleId) {
    case 'courtyard': {
      block(x-0.5,end+0.5,-0.65,0.15,-3.3,0,mTrim);
      block(x,end,-0.76,-0.66,-3.14,0,mSlats);
      if(!hip) {
        const a=x+B.w*0.18,b=end-B.w*0.13;
        block(a,b,0.15,4.6,-0.7,0,mFrame);
        for(let i=a;i<b;i+=0.54) block(i,i+0.16,0.15,4.6,-1.13,-0.71,mAccent);
        block(a-0.3,b+0.3,4.6,4.9,-1.48,0,mTrim);
      }
      break;
    }
    case 'gulf':
      arcade(true,bays,-0.16,-2.45,mTrim);
      if (!hip) {
        // A perforated bronze parapet with staggered openings above the coping.
        const n = Math.ceil(B.w/0.9);
        for (let i=0;i<=n;i++) {
          const a = x+B.w*i/n;
          block(a-0.09,a+0.09,2.7,4.25,-0.56,-0.1,mAccent);
        }
        for (const h of [2.82,3.45,4.12]) block(x-0.1,end+0.1,h,h+0.15,-0.6,-0.1,mAccent);
      }
      break;
    case 'lahore': {
      // A projecting brick screen above a deep timber soffit.
      block(x-0.3,end+0.3,-0.7,-0.22,-3.2,0,mFrame);
      block(x,end,-0.76,-0.7,-3.1,-0.25,mSlats);
      const a = x+B.w*0.24, b = x+B.w*0.76;
      if (!hip) {
        block(a,b,0,3.6,-1.35,-0.6,mBrick);
        for (let q=a+0.18;q<b-0.15;q+=0.67) block(q,q+0.19,0,3.6,-1.75,-1.32,mAccent);
        block(a-0.2,b+0.2,3.6,3.84,-1.95,-0.3,mFrame);
      }
      break;
    }
    case 'paris':
      if (hip) {
        const n=Math.max(1,Math.floor(B.w/10));
        for (let i=0;i<n;i++) {
          const c=x+B.w*(i+0.5)/n;
          block(c-1.64,c+1.64,0,3.22,-1,4.5,mTrim);
          block(c-1.25,c+1.25,0.25,2.97,-1.09,-1,mFrame);
          for (const dx of [-1.1,0.08]) block(c+dx,c+dx+1.02,0.4,2.8,-1.13,-1.1,mGlass);
          pediment(c-1.85,c+1.85,3.35,1.1,-1.32,mTrim);
        }
      }
      block(x-0.5,end+0.5,-0.65,-0.34,-1.28,0,mTrim);
      break;
    case 'timber': {
      const split = x+B.w*0.57;
      block(x-0.48,split,-0.7,0.2,-3.6,0,mTrim);
      block(x,split-0.12,-0.81,-0.71,-3.4,0,mSlats);
      block(split-1,end+0.55,-0.2,0.6,-1.85,0,mExt);
      block(x-0.48,x+0.24,-3.7,-0.7,-3.6,0,mTrim);
      if (!hip) {
        block(split,end+0.12,0.6,3.8,-1.1,0,mFrame);
        for(let a=split+0.25;a<end-0.14;a+=0.48) block(a,a+0.14,0.6,3.8,-1.42,-1.1,mSlats);
        block(split-0.4,end+0.5,3.8,4.18,-1.95,0,mExt);
      }
      break;
    }
    case 'garden': {
      arcade(false,bays,-0.48,-1.7,mTrim);
      const base = hip ? 0.55 : 3.34, span = B.w*0.32;
      for(const a of [x,end-span]) {
        pediment(a,a+span,base,2.75,-1.74,mTrim);
        pediment(a+0.92,a+span-0.92,base+0.22,1.82,-1.81,mExt);
        for(let i=0;i<3;i++) block(a-0.26,a+span+0.26,base-0.45+i*0.15,base-0.3+i*0.15,-1.9-i*0.14,0,mTrim);
      }
      break;
    }
    case 'classic': {
      const w = Math.min(9,B.w*0.33), base = hip ? 0.28 : 3.38;
      pediment(mid-w,mid+w,base,3,-1.35,mTrim);
      pediment(mid-w*0.72,mid+w*0.72,base+0.31,1.95,-1.42,mExt);
      break;
    }
    case 'colonial':
      block(x-0.5,end+0.5,-0.85,-0.45,-2.2,0,mTrim);
      for(let q=x;q<end;q+=1.2) block(q,q+0.29,-1.26,-0.85,-2.05,-0.4,mTrim);
      pediment(mid-4,mid+4,0.1,2,-2.25,mTrim);
      break;
    case 'spanish':
      arcade(false,bays,-0.28,-2.1,mExt);
      block(x-0.4,end+0.4,0.4,0.71,-2.5,0,mRoofTile);
      break;
    case 'haveli':
      arcade(true,bays+1,-0.25,-2.05,mTrim);
      if (!hip) for (const c of [x+1.8,end-1.8]) {
        block(c-1.75,c+1.75,0.4,4,-1.25,-0.3,mExt);
        for (let j=-1;j<=1;j++) block(c+j-0.26,c+j+0.26,1.2,3.4,-1.32,-1.24,mAccent);
        block(c-2,c+2,4,4.34,-1.65,0,mTrim);
      }
      break;
    case 'box':
      block(x-0.65,end+0.65,-0.5,0.1,-3.2,0,mFrame);
      for (let q=x;q<mid;q+=0.72) block(q,q+0.24,-1.3,-0.5,-3,-0.25,mSlats);
      break;
  }
}
