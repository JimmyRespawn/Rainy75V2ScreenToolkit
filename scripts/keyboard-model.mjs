// Run with node scripts/keyboard-model.mjs. Only the product rendering is modeled:
// dimensions besides front height, slope and nominal pitch are visual estimates.
import {writeFile} from 'node:fs/promises';
import '../src/viewer/vendor/three.min.js';
import {switchPalette,switchParts} from './switch-model.mjs';
const T=globalThis.THREE;
T.ColorManagement.enabled=true;
const pitch=19.05,sideRail=3.8,depth=135,angle=8.5*Math.PI/180;
const width=16*pitch+2*sideRail;
const bottom=-(17.4+Math.sin(angle)*depth/2);
const palette={
  ...switchPalette,
  shell:0xced2db, edge:0xe8eaf1, gap:0x373d50, plate:0xa6afc0, foam:0x323744,
  pcb:0x526e71, contact:0xd4a779, cap:0xf5f7fc,
  glass:0x121520, screen:0x2f3d64, badge:0x969fb4, insert:0xdadddf, rubber:0x595d6a,
  waist:0x969eac, engraving:0x5c6272, satin:0x9299a8, chrome:0xd6d9e2,
  socket:0x151722, enamel:0x747c90
};
const scene={asset:{version:'2.0',generator:'RainyMurphy · Rainy75 V2 IPS'},scene:0,scenes:[{nodes:[]}],
  nodes:[],meshes:[],bufferViews:[],accessors:[],materials:[],buffers:[]};
for(const [name,color] of Object.entries(palette)){
  const metal=['shell','edge','badge','plate','contact','insert','waist','engraving','satin','chrome','enamel'].includes(name);
  const pbrMetallicRoughness={
    baseColorFactor:[...new T.Color(color).toArray(),name==='cap' ? .86 : 1],
    metallicFactor:metal ? .38 : 0,roughnessFactor:metal ? .37 : .56
  };
  if(name==='brass')Object.assign(pbrMetallicRoughness,{metallicFactor:.67,roughnessFactor:.29});
  if(name==='switchLens')pbrMetallicRoughness.roughnessFactor=.25;
  scene.materials.push({name,pbrMetallicRoughness,...(name==='cap'?{alphaMode:'BLEND'}:{})});
}

// This GLB uses a single packed buffer, shared indexed primitives and flat mesh nodes.
const chunks=[];
let offset=0;
function pack(array,type,bounds={}){
  const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  const indices=type==='SCALAR';
  const bufferView=scene.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target:indices?34963:34962})-1;
  const pad=(4-bytes.length%4)%4;
  chunks.push(bytes,Buffer.alloc(pad));offset+=bytes.length+pad;
  return scene.accessors.push({bufferView,componentType:indices?5123:5126,count:array.length/(indices?1:3),type,...bounds})-1;
}
function mesh(geometry,finish){
  // Standard glTF units are metres. The modeling helpers below use millimetres.
  geometry.scale(.001,.001,.001);
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox;
  const positions=pack(geometry.attributes.position.array,'VEC3',{min:min.toArray(),max:max.toArray()});
  const normals=pack(geometry.attributes.normal.array,'VEC3');
  const index=geometry.index?.array??Array.from({length:geometry.attributes.position.count},(_,i)=>i);
  if(geometry.attributes.position.count>=65535)throw Error('Split large meshes');
  const indices=pack(new Uint16Array(index),'SCALAR');
  const primitive={attributes:{POSITION:positions,NORMAL:normals},indices,material:Object.keys(palette).indexOf(finish)};
  return scene.meshes.push({primitives:[primitive]})-1;
}
function put(name,mesh,x,y,z,lift,extra={},tilt=angle){
  const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),tilt);
  const position=new T.Vector3(x,y,z);
  if(tilt===angle)position.applyQuaternion(rotation);
  const translation=position.multiplyScalar(.001).toArray();
  const node={name,mesh,translation,rotation:rotation.toArray(),extras:{lift,...extra}};
  scene.scenes[0].nodes.push(scene.nodes.push(node)-1);
}
function outline(w,d,r,x=0,z=0,segments=4){
  const points=[];
  for(let corner=0;corner<4;corner++){
    const cx=x+(corner===0||corner===3?1:-1)*(w/2-r);
    const cz=z+(corner<2?1:-1)*(d/2-r);
    for(let i=0;i<=segments;i++){
      const a=(corner+i/segments)*Math.PI/2;
      points.push([cx+r*Math.cos(a),cz+r*Math.sin(a)]);
    }
  }
  return points;
}
// Rounded cross sections give the housing a chamfer and the keycaps a shallow dish.
function profile(rings){
  const coords=[],indices=[];
  let n;
  for(const [w,d,r,y] of rings){
    const points=outline(w,d,r);
    n=points.length;
    for(const [x,z] of points)coords.push(x,typeof y==='function'?y(x,z):y,z);
  }
  for(let k=0;k<rings.length-1;k++){
    for(let i=0;i<n;i++){
      const a=k*n+i,b=k*n+(i+1)%n;
      indices.push(a,a+n,b,b,a+n,b+n);
    }
  }
  const end=(rings.length-1)*n;
  for(let i=1;i<n-1;i++)indices.push(0,i,i+1,end,end+i+1,end+i);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
function slab(w,d,h,r,finish,bevel=.3){
  const b=Math.min(bevel,h*.44,r*.8);
  return mesh(profile([[w-2*b,d-2*b,r-b,0],[w,d,r,b],[w,d,r,h-b],[w-2*b,d-2*b,r-b,h]]),finish);
}
function cutout(w,d,r,h,holes,finish,bevel=0){
  const path=spec=>outline(...spec).map(([x,z])=>new T.Vector2(x,-z));
  const shape=new T.Shape(path([w,d,r]));
  shape.holes=holes.map(spec=>new T.Path(path(spec)));
  const geometry=new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1});
  return mesh(geometry.rotateX(-Math.PI/2),finish);
}

// Export the switch on its own, then reuse its existing packed primitives in
// the complete keyboard. Opening the switch view requires no second download.
const parts=switchParts(T,outline).map(({geometry,finish})=>{
  const id=mesh(geometry,finish);
  const name=({switch:'Upper housing',switchBase:'Lower housing',switchInset:'Guide and clips',
    switchLens:'Light pipe',stem:'Cross stem',brass:'Contact pins'})[finish];
  scene.meshes[id].extras={switchPart:true};
  return {name,mesh:id};
});
await writeModel('switch.glb',{
  ...scene,asset:{...scene.asset,generator:'RainyMurphy · Frosted five-pin switch'},
  nodes:parts,scenes:[{nodes:parts.map((_,i)=>i)}],
  materials:scene.materials.filter(m=>Object.hasOwn(switchPalette,m.name))
});

const keys=[];
function row(z,items){
  let left=-8;
  for(const item of items){
    if(typeof item==='number'){left+=item;continue;}
    const [code,label=code,units=1]=typeof item==='string'?[item]:item;
    keys.push({x:(left+units/2)*pitch,z:z*pitch,w:units*pitch-1,code,label});
    left+=units;
  }
  if(Math.abs(left-8)>.0001)throw Error('Incorrect keyboard row '+z);
}
const letters=word=>[...word].map(label=>['Key'+label,label]);
const fKeys=Array.from({length:12},(_,i)=>'F'+(i+1));
row(-2.7,[['Escape','Esc'],.45,...fKeys.slice(0,4),.2,...fKeys.slice(4,8),.2,...fKeys.slice(8),2.15]);
row(-1.5,[['Backquote','~'],...[...'1234567890'].map(n=>['Digit'+n,n]),['Minus','−'],['Equal','+'],['Backspace','Backspace',2],['Delete','Del']]);
row(-.5,[['Tab','Tab',1.5],...letters('QWERTYUIOP'),['BracketLeft','['],['BracketRight',']'],['Backslash','\\',1.5],['PageUp','PgUp']]);
row(.5,[['CapsLock','Caps',1.75],...letters('ASDFGHJKL'),['Semicolon',';'],['Quote',"'"],['Enter','Enter',2.25],['PageDown','PgDn']]);
row(1.5,[['ShiftLeft','Shift',2.25],...letters('ZXCVBNM'),['Comma',','],['Period','.'],['Slash','/'],['ShiftRight','Shift',1.75],['ArrowUp','↑'],1]);
row(2.5,[['ControlLeft','Ctrl',1.25],['MetaLeft','Win',1.25],['AltLeft','Alt',1.25],['Space','',6.25],['Fn','Fn',1.25],['ControlRight','Ctrl',1.25],.5,['ArrowLeft','←'],['ArrowDown','↓'],['ArrowRight','→']]);

// The IPS module occupies the two-key position above Backspace and Delete.
const right=7*pitch,top=-2.7*pitch;
const apertures=[
  [19.1,19.2,1.55,-7.5*pitch,top],[12.48*pitch,19.2,1.6,-.35*pitch,top],
  [38,19.2,1.5,right,top]
];
// Local Y = 0 is the machined deck. The whole cloud and the three rain
// strokes are blind cuts with their floors at the same depth.
const logoX=7.5*pitch,logoZ=1.5*pitch;
function rainMark(){
  const cloud=new T.Path();
  cloud.moveTo(-4,-.9);
  cloud.bezierCurveTo(-7.3,-.9,-7.25,3.95,-3.98,3.95);
  cloud.bezierCurveTo(-2.94,7.59,2.08,7.68,3.52,4.05);
  cloud.bezierCurveTo(7.18,4.43,7.47,-.9,4.03,-.9);
  const drops=[-3.36,0,3.36].map(x=>{
    const path=new T.Path();
    path.absarc(0,.94,.49,0,Math.PI);
    path.absarc(0,-.94,.49,Math.PI,2*Math.PI);
    return path.getPoints(5).map(p=>p.rotateAround(new T.Vector2(),-.46).add(new T.Vector2(x,-4)));
  });
  const paths=[cloud.getPoints(12),...drops];
  const pockets=paths.map(points=>new T.Path(points.map(p=>p.clone().add(new T.Vector2(logoX,-logoZ)))));
  const floors=paths.map(points=>new T.Shape(points));
  return {pockets,floors};
}
const mark=rainMark();
const chamfer=.8,deckThickness=5.45,engravingDepth=.62;
const frameOutline=outline(width-2*chamfer,depth-2*chamfer,5-chamfer,0,0,8);
const frame=new T.Shape(frameOutline.map(([x,z])=>new T.Vector2(x,-z)));
for(const spec of apertures)frame.holes.push(new T.Path(outline(...spec).map(([x,z])=>new T.Vector2(x,-z))));
frame.holes.push(new T.Path([[-8,-2],[8,-2],[8,1],[7,1],[7,2],[8,2],[8,3],[5,3],[5,2],[4.5,2],[4.5,3],[-8,3]].map(([x,z])=>new T.Vector2(x*pitch,-z*pitch))));
function deckSection(name,shape,from,to){
  const section=new T.ExtrudeGeometry(shape,{depth:to-from,bevelEnabled:false});
  section.rotateX(-Math.PI/2).translate(0,from,0);
  put(name,mesh(section,'shell'),0,0,0,47);
}
// Leave solid metal under the engraving even when looking up at the detached frame.
const pocketBase=-engravingDepth-.18;
deckSection('Deck backing',frame,-deckThickness,pocketBase);
frame.holes.push(...mark.pockets);
deckSection('Upper shell',frame,pocketBase,0);
const relief=new T.ShapeGeometry(mark.floors).rotateX(-Math.PI/2);
put('Rain engraving',mesh(relief,'engraving'),logoX,-engravingDepth,logoZ,47,{logo:true});

// Keep the front wall vertical. The seam follows the underside at the front,
// then climbs through a milled, concave waist along each short side.
const sin=Math.sin(angle),cos=Math.cos(angle);
const rear=-depth*cos/2,rearSetback=3.2,rearTop=bottom+.56+17.45;
const panelTop=rearTop-1.55,panelHeight=panelTop-bottom,rearRoll=6.8;
const portY=(panelTop+bottom+.56)/2,portZ=rear+rearSetback,wellDepth=5.35;
const portHalf=17.25,portHeight=10.65,portRadius=2.8;
const rearFlat=width/2-17;
// The narrow rail overhangs the load-bearing base. The underside photo
// puts the base edge ~12 mm in from the case (using the foot as scale).
const baseInset=12,railSetback=rearSetback-.85;
const perimeter=[];
function station(x,z,deckX,deckZ){
  const t=T.MathUtils.clamp(.5-z/(depth-10),0,1);
  // The upper lip follows the seam for the first 11 of 40 side intervals.
  const u=Math.max(0,(t-.275)/.725);
  const upperSweep=4*u*(1-u)*(.87+.26*u);
  const seam=T.MathUtils.lerp(bottom+.56,rearTop,t);
  // The bottom edge of the rail follows the sole for most of the front
  // half, then sweeps up to the shoulder of the rear connector panel.
  const ledgeY=bottom+.56+(panelTop-bottom-.56)*t**3.6;
  const side=T.MathUtils.clamp((Math.abs(x)-width/2+5)/5,0,1);
  const sideInset=side*sideRail/2;
  const run=T.MathUtils.smoothstep(t,.1,.15);
  const span=T.MathUtils.clamp((Math.abs(x)-rearFlat)/(width/2-5-rearFlat),0,1);
  const inset=sideInset+(baseInset-sideRail/2)*run*span;
  const top=-deckZ*sin;
  // Blend the rear offset around the two 5 mm corner radii only.
  const back=T.MathUtils.clamp(1-(z+depth/2)/5,0,1);
  const edge=(height,inset=0,setback=0)=>[x-Math.sign(x)*inset,height,z*cos+back*setback];
  const inner=(height,extra=0,inset=0)=>[
    x*(1-Math.max(sideRail-2.1,inset+.7)/(width/2)),height,z*cos*(depth-10)/depth+back*extra
  ];
  const roll=T.MathUtils.smoothstep(t,.72,1);
  perimeter.push({deck:[deckX,top,deckZ*cos],edge,inner,top,seam,ledgeY,upperSweep,back,sideInset,inset,
    gap:Math.min(.32,(seam-ledgeY)*.3),
    sign:Math.sign(x),roll,end:Math.abs(z)===depth/2,flat:back===1&&Math.abs(x)<=rearFlat,
    port:back===1&&Math.abs(x)===portHalf});
}
const border=outline(width,depth,5,0,0,8);
for(let i=0;i<border.length;i++){
  const [x,z]=border[i],next=border[(i+1)%border.length];
  station(x,z,...frameOutline[i]);
  if(z===-depth/2&&next[1]===z){
    for(const a of [-rearFlat,-portHalf,portHalf,rearFlat])station(a,z,a,z+chamfer);
  }
  if(Math.abs(next[1]-z)>100){
    for(let j=1;j<40;j++){
      const along=z+(next[1]-z)*j/40;
      station(x,along,frameOutline[i][0],along);
    }
  }
}

// Separate surface strips keep the crisp lips of the recess, with smooth
// normals through its interior. A strip that tapers to zero ends in a point.
function band(name,finish,lift,rows,{stations=perimeter,skip}={}){
  const coords=[],triangles=[],n=stations.length;
  const vertices=new Map();
  const grid=rows.map(row=>stations.map(p=>{
    const xyz=row(p).map(Math.fround);
    return {xyz,key:xyz.join(',')};
  }));
  function triangle(a,b,c){
    if(a.key===b.key||b.key===c.key||a.key===c.key)return;
    for(const {xyz,key} of [a,b,c]){
      if(!vertices.has(key)){
        vertices.set(key,coords.length/3);
        coords.push(...xyz);
      }
      triangles.push(vertices.get(key));
    }
  }
  for(let j=1;j<grid.length;j++){
    for(let i=0;i<n;i++){
      const next=(i+1)%n;
      if(skip?.(stations[i],stations[next],j))continue;
      const a=grid[j-1][i],b=grid[j-1][next],c=grid[j][i],d=grid[j][next];
      triangle(a,c,b);triangle(b,c,d);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setIndex(triangles);g.computeVertexNormals();
  put(name,mesh(g,finish),0,0,0,lift,{},0);
}
const upper=p=>p.edge(p.seam+6.9*p.upperSweep);
const shoulder=p=>p.edge(p.top-chamfer);
band('Deck bevel','edge',47,[shoulder,p=>p.deck]);
band('Front and upper sides','shell',47,[upper,shoulder],{skip:(a,b)=>a.flat&&b.flat});
const high=Array.from({length:9},(_,j)=>p=>{
  const f=j/8;
  return p.edge(p.seam+(.19+6.71*f**1.46)*p.upperSweep,p.sideInset*(1-f));
});
// The side rail has a vertical face and a real shelf underneath. Keep the
// return separate so its edge stays sharp from the rear three-quarter view.
const railBottom=p=>p.edge(p.ledgeY,p.sideInset,railSetback);
const jointBase=p=>p.edge(p.seam-p.gap,p.sideInset,railSetback);
const jointTop=p=>p.back?p.edge(p.seam,p.sideInset,railSetback):high[0](p);
// Bend only in the YZ plane. The USB elevation keeps vertical ends and a
// level baseline, while the side elevation rolls from the seam into the sole.
const panelShoulder=p=>p.edge(p.ledgeY,p.inset,rearSetback);
const rollDepth=a=>rearRoll*(1-Math.cos(a));
function lowerWall(p,a){
  const [x,y,z]=panelShoulder(p);
  return [x,T.MathUtils.lerp(y,bottom+.56*(1-p.back),Math.sin(a)),z+p.roll*rollDepth(a)];
}
function sole(p){
  const [x,,z]=lowerWall(p,Math.PI/2);
  // Fade the narrow side chamfer out where the rear curve meets the base.
  return [x-x*1.15/width*(1-p.back),bottom,z-z*1.15/depth*(1-p.roll)];
}
// The straight front and rear spans are already closed by the upper return.
band('Upper scoop','waist',47,high,{skip:(a,b)=>a.end&&b.end});
band('Inset joint','gap',-74,[jointBase,jointTop]);
band('Lower sweep','shell',-74,[railBottom,jointBase]);
// A narrow milled bevel catches light between the two underside flats.
// Fade its depth out as the rail rejoins the sole at the front.
const shelf=(fraction,drop)=>p=>{
  const outside=railBottom(p),inside=panelShoulder(p);
  const reach=Math.abs(inside[0]-outside[0]);
  const y=p.ledgeY-Math.min(drop,reach*.04,(p.ledgeY-bottom-.56)*.6);
  return [T.MathUtils.lerp(outside[0],inside[0],fraction),y,
    T.MathUtils.lerp(outside[2],inside[2],fraction)];
};
const shelfEdge=shelf(.38,0),shelfHeel=shelf(.41,.28);
band('Rail underside','satin',-74,[shelfEdge,railBottom]);
band('Rail bevel','edge',-74,[shelfHeel,shelfEdge]);
band('Base return','waist',-74,[panelShoulder,shelfHeel]);
// Sample the rounded connector opening at the same heights as the curved
// surface. Its outer mouth follows the roll, its inner seat stays planar.
const heights=outline(portHalf*2,portHeight,portRadius,0,portY,8)
  .filter(([x])=>x>0).map(([,y])=>y);
for(let i=0;i<=24;i++){
  const y=panelTop-panelHeight*Math.sin(i*Math.PI/48);
  if(!heights.some(h=>Math.abs(h-y)<.01))heights.push(y);
}
const sections=heights.sort((a,b)=>a-b).map(y=>{
  const a=Math.asin(T.MathUtils.clamp((panelTop-y)/panelHeight,0,1));
  const dy=Math.max(0,Math.abs(y-portY)-portHeight/2+portRadius);
  const width=portHalf-portRadius+Math.sqrt(Math.max(0,portRadius**2-dy**2));
  return {a,y,width,open:dy<=portRadius+1e-6};
});
const profileRows=sections.map(({a,width})=>p=>{
  const xyz=lowerWall(p,a);
  if(p.port)xyz[0]=p.sign*width;
  return xyz;
});
band('Lower sides','satin',-74,profileRows,{
  skip:(a,b,j)=>a.port&&b.port&&sections[j-1].open&&sections[j].open
});
const rim=sections.filter(s=>s.open).map(({a,y,width})=>[width,y,portZ+rollDepth(a)]);
band('Connector recess','shell',-74,[p=>p,([x,y])=>[x,y,portZ+wellDepth]],{
  stations:[...rim,...rim.slice().reverse().map(([x,y,z])=>[-x,y,z])]
});
band('Base bevel','edge',-74,[sole,p=>lowerWall(p,Math.PI/2)]);
// Close the backs of the shells so the separate halves also read in the exploded view.
const jointLip=p=>p.inner(p.seam,0,p.sideInset);
const trayLip=p=>p.inner(p.seam,5.6,p.inset);
const trayEdge=p=>p.inner(bottom+.56,6.1,p.inset);
band('Upper return','shell',47,[p=>p.inner(p.top-deckThickness+1),jointLip,high[0]]);
band('Lower lip','shell',-74,[jointTop,trayLip]);
band('Tray walls','shell',-74,[trayLip,trayEdge]);
band('Lower shell','shell',-74,[trayEdge,()=>[0,bottom+.56,0]]);
put('Underlay',slab(308,122,1.2,3,'foam'),0,-6.65,-2,-53);
put('PCB',slab(308,122,1.2,3,'pcb'),0,-5.45,-2,-33);
const contact=slab(5.6,2,.22,.5,'contact');
const holes=[];
for(const key of keys){
  put('Socket',contact,key.x,-4.2,key.z,-33);
  holes.push([14,14,.6,key.x,key.z+2,1]);
}
put('Damping',slab(308,122,1.32,3,'foam'),0,-4,-2,-14);
put('Switch plate',cutout(309,124,3,1.5,holes,'plate'),0,-2.6,-2,5);
const caps=new Map();
for(const {x,z,w,code,label} of keys){
  for(const part of parts)put(part.name,part.mesh,x,0,z,26);
  if(!caps.has(w)){
    const dome=(x,z)=>10.25+.52*Math.pow(2*x/(w-4),2)+.1*z;
    caps.set(w,mesh(profile([
      [w-.7,17.4,1.52,0],[w,18.05,1.7,.5],[w-.2,17.9,1.65,1.15],
      [w-3.7,14.4,1.45,(x,z)=>dome(x,z)-.75],[w-4.2,13.8,1.35,(x,z)=>dome(x,z)-.18],
      [w-5,13,1.12,dome],[w-5.8,12.1,.85,dome],[(w-6)*.48,11.7,.55,dome]
    ]),'cap'));
  }
  put(code,caps.get(w),x,.32,z,76,{code,label,w});
}
// The glass and inlays sit flush. The viewer adds the optional raised dial.
const faceOffset=.18;
put('IPS housing',slab(37.5,18.85,4.76,1.65,'edge',.2),right,-5.45,top,47);
put('IPS glass',slab(36.5,18.3,.59,1.55,'glass',.09),right,-.69,top,47,{bezel:true});
put('IPS',slab(31.8,17.1,.14,.72,'screen'),right,-faceOffset,top,47,{display:true,faceOffset});

// The underside sits level on the desk. Four feet surround a magnetic insert.
function base(name,id,x,y,z,lift=-74){put(name,id,x,bottom+y,z,lift,{},0);}
const foot=slab(26,3.8,1.45,1.8,'rubber');
const bolt=slab(3.4,3.4,.35,1.68,'gap');
for(const sign of [-1,1]){
  for(const end of [-1,1]){
    base('Foot',foot,sign*(end<0?126:136),-1.35,end*54+3);
    base('Mount',bolt,sign*140,.18,end*23-13);
  }
}

// Viewed from below with the USB edge at the top, +X is left and +Z is down.
// The glass and its pocket share the same scalloped outline. The two reliefs
// belong to the case and stay behind when the magnetic insert is removed.
const rainX=96,rainZ=17;
const glass=new T.Shape();
const cornerX=129,cornerR=7;
glass.moveTo(-cornerX,rainZ);
glass.lineTo(rainX-26.5,rainZ);
glass.bezierCurveTo(rainX-24.6,17,rainX-25.3,13.4,rainX-20.5,11.7);
glass.bezierCurveTo(rainX-19,3,rainX-9.6,.7,rainX-4.2,7.7);
glass.quadraticCurveTo(rainX-2,7.2,rainX+.6,8.25);
glass.bezierCurveTo(rainX+11.7,7.5,rainX+10.5,17,rainX+14.6,17);
glass.lineTo(cornerX,rainZ);
glass.absarc(cornerX,rainZ-cornerR,cornerR,Math.PI/2,0,true);
glass.absarc(cornerX,-43+cornerR,cornerR,0,-Math.PI/2,true);
glass.absarc(-cornerX,-43+cornerR,cornerR,-Math.PI/2,-Math.PI,true);
glass.absarc(-cornerX,rainZ-cornerR,cornerR,-Math.PI,Math.PI/2,true);
const underside=new T.Shape(perimeter.map(p=>{
  const [x,,z]=sole(p);
  return new T.Vector2(x,z);
}));
underside.holes.push(glass);
function undersidePart(shape,finish,depth,bevelSize=0,bevelOffset=0){
  const g=new T.ExtrudeGeometry(shape,{depth,curveSegments:7,bevelEnabled:bevelSize>0,
    bevelSize,bevelOffset,bevelThickness:Math.min(.18,bevelSize),bevelSegments:1});
  return mesh(g.rotateX(Math.PI/2),finish);
}
base('Underside',undersidePart(underside,'shell',.47),0,.47,0);
base('Backplate recess',mesh(new T.ShapeGeometry(glass,7).rotateX(Math.PI/2),'gap'),0,.48,0);
base('Magnetic backplate',undersidePart(glass,'insert',.49,.3,-.98),0,.19,0,-95);
const farCloud=new T.Shape();
farCloud.moveTo(10.7,.9);
farCloud.bezierCurveTo(10.1,-5.6,6.1,-8.4,.45,-7.7);
farCloud.quadraticCurveTo(-2,-8.7,-4.5,-8.1);
farCloud.bezierCurveTo(-10,-14.9,-18.9,-11.9,-19.8,-4.6);
farCloud.bezierCurveTo(-27.5,-1.6,-24.2,7.8,-18.1,7.8);
farCloud.lineTo(4,7.8);
farCloud.quadraticCurveTo(10.7,7.8,10.7,.9);
const nearCloud=new T.Shape();
nearCloud.moveTo(9.9,12.25);
nearCloud.bezierCurveTo(19.5,12.25,19.6,2.7,10.6,.9);
nearCloud.bezierCurveTo(9.4,-7.7,-1.3,-8.83,-4.5,-2.05);
nearCloud.quadraticCurveTo(-8.3,-3.24,-9.8,1.32);
nearCloud.bezierCurveTo(-17.9,3.23,-15.8,12.25,-9.4,12.25);
nearCloud.lineTo(9.9,12.25);
base('Rear cloud',undersidePart(farCloud,'enamel',.5,.16),rainX,.04,rainZ);
base('Front cloud',undersidePart(nearCloud,'satin',.97,.17),rainX,.04,rainZ);
const dash=new T.Shape(outline(1.1,2.95,.54).map(([x,y])=>new T.Vector2(x,y).rotateAround(new T.Vector2(),-.68)));
const streak=undersidePart(dash,'enamel',.44,.12);
for(const [line,count] of [4,5,4].entries()){
  for(let i=0;i<count;i++){
    base('Rain dash',streak,rainX+1.4+(i-(count-1)/2)*3.3+line*1.45,.03,rainZ+12.93+line*3.85);
  }
}

// Rear elevation, drawn left to right as seen from the cable side (-Z).
function rearFace(name,lo,hi,z,depth,holes,lift){
  const half=rearFlat;
  const face=new T.Shape([[-half,lo],[half,lo],[half,hi],[-half,hi]].map(([x,y])=>new T.Vector2(x,y)));
  face.holes=holes;
  const wall=new T.ExtrudeGeometry(face,{depth,bevelEnabled:false,curveSegments:6});
  put(name,mesh(wall.rotateY(Math.PI),'shell'),0,0,z+depth,lift,{},0);
}
function rainyLetters(){
  const r=new T.Path();
  r.moveTo(-15.9,-2.2);r.lineTo(-15.9,.45);
  r.bezierCurveTo(-15.9,1.84,-14.7,2.5,-12.8,2.25);
  r.lineTo(-12.8,1.59);r.bezierCurveTo(-14.5,1.8,-15.2,1.23,-15.2,.31);
  r.lineTo(-15.2,-2.2);
  function arch(x){
    const path=new T.Path();
    path.moveTo(x-2.45,-2.2);path.lineTo(x-2.45,.03);
    path.bezierCurveTo(x-2.45,3.13,x+2.45,3.13,x+2.45,.03);
    path.lineTo(x+2.45,-2.2);path.lineTo(x+1.76,-2.2);path.lineTo(x+1.76,.03);
    path.bezierCurveTo(x+1.76,2.24,x-1.76,2.24,x-1.76,.03);
    path.lineTo(x-1.76,-2.2);
    return path;
  }
  const bar=new T.Path(outline(2.25,.63,.3,-7.88,-.44).map(([x,y])=>new T.Vector2(x,y)));
  const i=new T.Path();
  i.moveTo(-2.37,2.24);i.lineTo(-1.7,2.24);i.lineTo(-1.7,-.5);
  i.bezierCurveTo(-1.7,-1.5,-.7,-1.6,.55,-1.6);i.lineTo(.55,-2.28);
  i.bezierCurveTo(-1.05,-2.28,-2.37,-2,-2.37,-.5);
  const y=new T.Path();
  y.moveTo(10.95,2.24);y.lineTo(11.65,2.24);y.lineTo(11.65,.82);
  y.bezierCurveTo(11.65,-1.14,14.6,-1.14,14.6,.82);
  y.lineTo(14.6,2.24);y.lineTo(15.29,2.24);y.lineTo(15.29,.2);
  y.quadraticCurveTo(15.29,-1.75,13.25,-2.48);y.lineTo(13.05,-1.92);
  y.quadraticCurveTo(14,-1.55,14.3,-.94);
  y.bezierCurveTo(13.14,-1.73,10.95,-1.08,10.95,.82);
  return [r,arch(-7.88),bar,i,arch(5.65),y];
}
rearFace('Rear rail',rearTop,(depth/2-chamfer)*sin-chamfer,rear,.5,rainyLetters(),47);
put('Rear lettering',slab(33,5.6,.42,.5,'engraving'),0,0,rear+.93,47,{},-Math.PI/2);
function port(name,id,x,offset=0){
  put(name,id,-x,portY,portZ+wellDepth-offset,-74,{},-Math.PI/2);
}
port('Connector well',slab(35.4,11.55,.45,3,'gap'),0,-.46);
port('USB surround',slab(10.1,4.44,.72,2.11,'chrome',.15),-5.9);
port('USB-C',slab(9.46,3.82,.26,1.85,'socket',.08),-5.9,.53);
port('USB tongue',slab(7.2,.77,.2,.36,'plate'),-5.9,.73);
port('Indicator',slab(.74,.74,.28,.36,'socket'),2.35);
port('Switch track',slab(9.65,5.34,.24,2.65,'socket',.09),9.55);
port('Slider base',slab(4.88,4.88,.62,2.43,'gap',.13),7.55,.2);
port('Power slider',slab(3.04,3.04,1.34,1.51,'chrome',.18),7.55,.74);

async function writeModel(file,doc){
  const json=Buffer.from(JSON.stringify({...doc,buffers:[{byteLength:offset}]}));
  const jsonSize=Math.ceil(json.length/4)*4;
  const head=Buffer.alloc(20),bin=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+jsonSize+offset,8);
  head.writeUInt32LE(jsonSize,12);head.write('JSON',16);
  bin.writeUInt32LE(offset);bin.write('BIN\0',4);
  const payload=Buffer.concat([head,json,Buffer.alloc(jsonSize-json.length,32),bin,...chunks]);
  await writeFile(new URL('../src/viewer/'+file,import.meta.url),payload);
  console.log('Generated',file,payload.length,'bytes');
}
await writeModel('rainy75.glb',scene);
