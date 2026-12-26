import * as THREE from 'three';

// A seeded garden must not change car placement or the facade's random sequence.
function randomStream(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// Two concentric foothills. Vary the crest distance to expose spurs and valleys
// as the camera moves. All displacement and slope colouring runs at build time.
export function foothills(compact, width, depth) {
  const columns=compact?160:320, rows=compact?9:18;
  const vertices=[], colours=[], triangles=[];
  const rock=new THREE.Color('#928779'), pine=new THREE.Color('#34584a');
  const scrub=new THREE.Color('#758158'), mist=new THREE.Color('#99b0ba');
  const {sin,cos,PI}=Math;
  for(let layer=0;layer<2;layer++){
    const start=vertices.length/3;
    for(let j=0;j<=rows;j++){
      const v=j/rows;
      for(let i=0;i<=columns;i++){
        const a=2*PI*i/columns, b=a+layer*1.9;
        const folds=sin(13*b+v*3)+0.55*cos(31*b-v*4)+0.28*sin(73*b+v*8)+0.14*cos(127*b-v*11);
        const crest=0.56+0.08*sin(b*5)+0.04*cos(b*13);
        const mass=Math.max(0,1-Math.abs(v-crest)/(v<crest?crest:1-crest));
        const radius=depth+95+layer*152+v*165+15*sin(b*5)+6*folds;
        const height=(layer?76:39)*(1+0.23*sin(b*4)+0.15*cos(b*9)+0.15*folds);
        const y=height*mass-5;
        vertices.push(width/2+radius*sin(a),y,depth/2+radius*cos(a));
        const colour=pine.clone().lerp(scrub,0.48+0.24*folds)
          .lerp(rock,THREE.MathUtils.smoothstep(mass+0.16*folds,0.68,1.12))
          .lerp(mist,(layer?0.43:0.12)+0.32*(1-mass));
        colours.push(colour.r,colour.g,colour.b);
        const k=start+j*(columns+1)+i;
        if(i&&j)triangles.push(k-columns-2,k-1,k,k-columns-2,k,k-columns-1);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setIndex(triangles);g.computeVertexNormals();
  const mesh=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.material.userData.landscape=true;
  mesh.name='Foothills';
  return mesh;
}

// Draw botanical silhouettes once. Alpha testing keeps the depth buffer usable
// from both sides, including through the windows of the house.
const sprites=new Map();
function silhouette(kind){
  if(sprites.has(kind))return sprites.get(kind);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),rand=randomStream(19);
  function stroke(x,y,u,v,w,c){
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  function oval(x,y,w,h,angle,c){
    ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,w,h,angle,0,Math.PI*2);ctx.fill();
  }
  if(kind==='sprig'){
    stroke(64,128,64,11,3,'#7b8542');
    for(let j=0;j<6;j++)for(const sign of [-1,1]){
      const y=110-j*16+rand()*6,x=64+sign*(31-j*2);
      stroke(64,y,x,y-17,2,'#8d9855');
      oval(x,y-17,8,19,-sign*1.02,j<3?'#acba78':'#e4e6ae');
    }
    oval(64,14,7,13,0,'#eff2bb');
  }else{
    for(let i=0;i<22;i++){
      const x=64+(rand()-0.5)*58, tip=6+rand()*83;
      const gradient=ctx.createLinearGradient(0,128,0,tip);
      gradient.addColorStop(0,'#172f23');gradient.addColorStop(1,i%2?'#aec464':'#789647');
      ctx.fillStyle=gradient;ctx.beginPath();ctx.moveTo(x-4,128);
      ctx.quadraticCurveTo(x,tip+13,x+(rand()-0.5)*61,tip);
      ctx.lineTo(x+4,128);ctx.fill();
    }
    if(kind==='bloom')for(let j=0;j<3;j++){
      const x=27+j*36,y=14+rand()*20;
      stroke(64,128,x,y,2,'#688243');
      for(let n=0;n<5;n++){
        const a=n*2*Math.PI/5;
        oval(x+7*Math.cos(a),y+7*Math.sin(a),7,4,a,j===1?'#ffad88':'#fff4cf');
      }
      oval(x,y,4,4,0,'#efb342');
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;sprites.set(kind,map);return map;
}

function batch(kind,instances){
  const geometry=new THREE.PlaneGeometry(1,1);
  geometry.translate(0,0.5,0);
  const m=new THREE.MeshLambertMaterial({map:silhouette(kind),side:THREE.DoubleSide,alphaTest:0.43});
  m.userData.landscape=true;
  // A thin leaf transmits sunlight from the back. Reuse the existing sun
  // direction and irradiance, so the effect fades out naturally at night.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        float backlight=max(0.0,-dot(normal,directionalLights[0].direction));
        outgoingLight+=0.16*backlight*directionalLights[0].color*diffuseColor.rgb;
      #endif
      #include <opaque_fragment>
    `);
  };
  const mesh=new THREE.InstancedMesh(geometry,m,instances.length);
  mesh.name=kind;mesh.receiveShadow=true;
  instances.forEach(([matrix,colour],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,colour);});
  return mesh;
}

export function plantGarden(world,compact,crowns,width,gateLo,gateHi){
  const rand=randomStream(6329),sprigs=[],grass=[],flowers=[];
  const obj=new THREE.Object3D(),v=new THREE.Vector3();
  function put(list,colour){
    obj.updateMatrix();list.push([obj.matrix.clone(),colour]);
  }
  for(const {mesh,r,squash} of crowns){
    const n=compact?12:32;
    for(let i=0;i<n;i++){
      v.setFromSphericalCoords(1,Math.acos(1-2*(i+0.5)/n),i*2.39996);
      v.y*=squash;
      obj.position.copy(v).multiplyScalar(r*0.78).applyMatrix4(mesh.matrixWorld);
      obj.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,v.normalize());
      obj.rotateY(rand()*Math.PI);
      obj.scale.set(r*0.62,r*(0.5+rand()*0.3),1);
      put(sprigs,mesh.material.color.clone().multiplyScalar(1.3+rand()));
    }
  }
  // A low border against the compound wall. Leave the pavement and gate clear.
  for(let x=0.75;x<width-0.75;x+=compact?0.24:0.11){
    if(x>gateLo-1.1 && x<gateHi+1.1)continue;
    for(const side of [-1,1]){
      obj.position.set(x,side===1?0.018:-0.012,side*(0.42+rand()*0.52));
      const bloom=rand()<0.14,h=bloom?0.85+rand()*0.45:0.36+rand()*0.5;
      obj.scale.set(h*0.94,h,1);
      obj.rotation.set(0,rand()*Math.PI,0);
      const col=new THREE.Color().setScalar(0.65+rand()*0.5);
      for(let i=0;i<2;i++){
        put(bloom?flowers:grass,col);obj.rotateY(Math.PI/2);
      }
    }
  }
  const group=new THREE.Group();group.name='Garden';
  for(const [name,list] of [['sprig',sprigs],['grass',grass],['bloom',flowers]]){
    if(list.length)group.add(batch(name,list));
  }
  world.add(group);
  return group;
}

// Curved midribs and tapering paired leaflets in a single indexed mesh.
export function palmCrown(compact){
  const pos=[],col=[],idx=[],random=randomStream(43);
  function ribbon(a,b,c,w,tint){
    const k=pos.length/3;
    for(const [p,scale] of [[a,0.5],[b,1],[c,0.03]]){
      for(const sign of [-1,1]){
        pos.push(...p.clone().addScaledVector(w,scale*sign).toArray());
        col.push(...tint.toArray());
      }
    }
    idx.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4,k+4,k+3,k+5);
  }
  for(let i=0;i<19;i++){
    const angle=i*2.39996,level=i/18;
    const axis=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
    const across=new THREE.Vector3(-axis.z,0,axis.x);
    const curve=t=>axis.clone().multiplyScalar(t*(5-3.3*level)).setY(t*(3.1+level)-t*t*(5.7-5*level));
    const colour=new THREE.Color('#355726').lerp(new THREE.Color('#8ca84c'),level);
    const count=compact?10:17;
    for(let j=0;j<count;j++){
      const t=j/count,start=curve(t);
      ribbon(start,curve(t+0.5/count),curve(t+1/count),across.clone().multiplyScalar(0.055),colour);
      const length=(0.32+Math.sin(Math.PI*t))*(0.74+random()*0.25);
      for(const sign of [-1,1]){
        const end=start.clone().addScaledVector(across,sign*length).addScaledVector(axis,0.45);
        end.y-=length*(0.5+random()*0.35);
        const mid=start.clone().lerp(end,0.5);mid.y+=0.16;
        ribbon(start,mid,end,axis.clone().multiplyScalar(1.65/count),colour.clone().multiplyScalar(0.72+random()*0.55));
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.material.userData.landscape=true;
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

let spill;
export function gateLights(world,centres,height){
  if(!spill){
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.scale(1,2);
    const gradient=ctx.createRadialGradient(32,32,0,32,32,32);
    gradient.addColorStop(0,'white');gradient.addColorStop(0.4,'rgba(255,255,255,0.35)');
    gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
    spill=new THREE.CanvasTexture(canvas);
  }
  const light=new THREE.MeshBasicMaterial({map:spill,color:'#ffb265',depthWrite:false,transparent:true,blending:THREE.AdditiveBlending});
  light.userData.landscape=true;
  const group=new THREE.Group();
  for(const x of centres){
    const plane=new THREE.Mesh(new THREE.PlaneGeometry(1.39,4.6),light);
    plane.rotation.y=Math.PI;
    plane.position.set(x,height*0.57,-0.77);
    group.add(plane);
  }
  group.visible=false;
  world.add(group);
  return group;
}
