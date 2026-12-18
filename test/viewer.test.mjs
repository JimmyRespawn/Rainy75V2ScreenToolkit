import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHarness} from './helpers/harness.mjs';

const read=path=>fs.readFile(new URL('../src/'+path,import.meta.url));

test('the 3D view loads on demand and ignores a late result after closing',async()=>{
  const html=(await read('index.html')).toString();
  assert.doesNotMatch(html,/(?:href|src)="[^"]*viewer\//);
  assert.match(html,/data-view="switch"/);
  const {ctx,get}=await createHarness();
  const dialog=get('keyboard-viewer'),open=get('info-3d').onclick;
  const close=()=>{
    dialog.close();
    for(const fn of dialog.handlers.get('close'))fn();
  };
  const requests=[],mounted=[];
  ctx.document.head={append(node){requests.push(node.src||node.href);node.onload();}};
  ctx.location={protocol:'https:'};
  ctx.AbortController=AbortController;
  ctx.RainyViewer={mount:(target,model,signal)=>mounted.push({target,model,signal})};
  let done;
  ctx.fetch=(path,{signal})=>{
    requests.push(path);
    assert.equal(signal.aborted,false);
    return new Promise(resolve=>{done=model=>resolve({ok:true,arrayBuffer:()=>model});});
  };
  assert.equal(requests.length,0);
  const first=open();
  assert.equal(dialog.open,true);
  assert.equal(get('viewer-content').hidden,true);
  assert.deepEqual(requests,['./viewer/rainy75.glb','./viewer/viewer.css','./viewer/vendor/three.min.js','./viewer/viewer.js']);
  const late=done;
  close();
  const second=open();
  late('old');await first;
  assert.equal(mounted.length,0);
  done('new');await second;
  assert.equal(mounted[0].model,'new');
  assert.equal(mounted[0].target,dialog);
  assert.equal(requests.filter(r=>r.endsWith('.js')).length,2);
  assert.equal(get('viewer-content').hidden,false);
  close();assert.equal(mounted[0].signal.aborted,true);

  ctx.fetch=async()=>({ok:false,status:404});
  await open();
  assert.equal(get('viewer-retry').hidden,false);
  assert.equal(get('viewer-content').hidden,true);
  ctx.fetch=async()=>({ok:true,arrayBuffer:async()=>'retried'});
  await get('viewer-retry').onclick();
  assert.equal(mounted.at(-1).model,'retried');
  close();
});

test('offline preview uses only local sidecars and has no firmware dependency',async()=>{
  const {ctx,get}=await createHarness();
  const resources=[];
  ctx.location={protocol:'file:'};
  ctx.AbortController=AbortController;ctx.atob=atob;
  ctx.RainyOffline={};ctx.RainyModel=(await read('viewer/rainy75.glb')).toString('base64');
  ctx.document.head={append(node){resources.push(node.src||node.href);node.onload();}};
  let signature;
  ctx.RainyViewer={mount:(_,bytes)=>{signature=Buffer.from(bytes).toString('ascii',0,4);}};
  await get('info-3d').onclick();
  assert.equal(signature,'glTF');
  assert(resources.includes('./viewer/model.js'));
  assert(resources.every(url=>url.startsWith('./viewer/')));
  for(const url of resources.filter(url=>!url.endsWith('/model.js')))await read(url);
});

test('raised dial and per-switch lighting respond to viewer controls and simulated power',async()=>{
  await import('../src/viewer/vendor/three.min.js');
  const T=globalThis.THREE;
  // Keep the real model, camera and raycaster. Stub only the drawing surface and DOM.
  let scene,camera,draw,canvas,now=0;
  class Renderer {
    setPixelRatio(){} setSize(){} dispose(){} forceContextLoss(){}
    render(s,c){scene=s;camera=c;s.updateMatrixWorld();c.updateMatrixWorld();}
  }
  const brush=new Proxy({},{get:()=>()=>brush});
  function element(){
    return {dataset:{},handlers:{},clientWidth:980,clientHeight:500,value:'idle',
      addEventListener(name,fn){this.handlers[name]=fn;},
      setAttribute(){},append(){},replaceChildren(){},focus(){},setPointerCapture(){},remove(){},
      getContext(){return brush;},getBoundingClientRect(){return {left:0,top:0,width:980,height:500};}};
  }
  const elements=new Map(),get=id=>{
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  };
  const power=element(),screen=element(),dialog=element(),layers=element();
  layers.dataset.view='layers';
  power.dataset.view='power';screen.dataset.view='screen';
  dialog.querySelectorAll=key=>key==='[data-view]'?[power,screen,layers]:[];
  dialog.querySelector=()=>screen;
  const window={...element(),THREE:{...T,WebGLRenderer:Renderer},RainyCatalog:{previews:async()=>[]},
    matchMedia:()=>({matches:false})};
  const manualF8={dataset:{key:'F8'},querySelector:()=>({getAttribute:()=> 'M4 5v14l10-7z'}),
    querySelectorAll:()=>[{children:[{textContent:'Play / pause'}]}]};
  const document={createElement:()=>element(),getElementById:get,
    querySelectorAll:selector=>selector==='#keyboard-manual-rows [data-key]'?[manualF8]:[]};
  get('viewer-stage').replaceChildren=node=>{canvas=node;};
  const photos=[];
  class Photo {
    constructor(){this.naturalWidth=750;this.naturalHeight=749;photos.push(this);}
  }
  vm.runInNewContext((await read('viewer/viewer.js')).toString(),{
    Image:Photo,Path2D:class{},
    window,document,TextDecoder,performance:{now:()=>now},Option:class{},ResizeObserver:class{observe(){} disconnect(){}},
    requestAnimationFrame(fn){draw=fn;return 1;},cancelAnimationFrame(){}
  });
  const controller=new AbortController(),bytes=await read('viewer/rainy75.glb');
  window.RainyViewer.mount(dialog,Uint8Array.from(bytes).buffer,controller.signal,assert.fail);
  function settle(){
    for(let i=0;draw&&i<100;i++){const next=draw;draw=null;next(now+=32);}
    assert(!draw);
  }
  settle();
  const ips=scene.getObjectByName('IPS'),glass=scene.getObjectByName('IPS glass');
  const original=glass.geometry,display=ips.children[0],select=get('viewer-theme');
  select.value='matrix';select.handlers.change();settle();
  const normal=new T.Vector3(0,1,0).applyQuaternion(ips.quaternion);
  const face=x=>new T.Raycaster(ips.localToWorld(new T.Vector3(x,10,0)),normal.clone().negate())
    .intersectObjects([glass,...ips.children.filter(item=>item.visible)],true)[0].distance;
  assert(Math.abs(face(0)-face(9)-8.2)<.01);
  const rgb=get('viewer-rgb');
  const choose=value=>{rgb.value=value;rgb.handlers.change();};
  assert(!scene.getObjectByName('RGB LEDs'));
  const fn=()=>{
    dialog.handlers.keydown({target:canvas,key:'Fn',code:'Unidentified'});
    dialog.handlers.keyup({key:'Fn',code:'Unidentified'});
    settle();
  };
  const f8=scene.getObjectByName('F8');
  const plane=f8.children.find(o=>o.geometry?.type==='PlaneGeometry'),ink=plane.material;
  fn();
  assert.notEqual(plane.material,ink);
  const point=f8.localToWorld(new T.Vector3(0,10,0)).project(camera);
  canvas.handlers.pointermove({pointerId:2,pointerType:'mouse',clientX:(1+point.x)*490,clientY:(1-point.y)*250});
  assert.match(get('viewer-hint').textContent,/Fn \+ F8.*Play/);
  fn();
  assert.equal(plane.material,ink);
  fn();
  choose('wave');
  assert.equal(plane.material,ink);
  draw(now+=32);
  const leds=scene.getObjectByName('RGB LEDs'),halos=scene.getObjectByName('Switch glow');
  assert.equal(leds.count,79);
  assert.equal(halos.count,79);
  const keys=scene.children.flatMap(layer=>layer.children).filter(item=>item.userData.code);
  const matrix=new T.Matrix4();
  assert.equal(keys.length,leds.count);
  for(let index=0;index<leds.count;index++){
    leds.getMatrixAt(index,matrix);
    const origin=new T.Vector3(0,4.31,-7.32).applyMatrix4(matrix);
    const key=keys.find(item=>item.position.distanceTo(origin)<.001);
    assert(key);
    const tint=new T.Color();
    leds.getColorAt(index,tint);
    for(const channel of ['r','g','b'])assert(Math.abs(key.material.emissive[channel]-tint[channel]*1.32)<.001);
  }
  const colors=leds.instanceColor.array.slice();
  assert(colors.every(Number.isFinite));
  assert(new Set(colors).size>20);
  draw(now+=64);
  assert.notDeepEqual(leds.instanceColor.array,colors);
  choose('neon');draw(now+=32);
  assert.notDeepEqual(leds.instanceColor.array,colors);
  choose('ripple');settle();
  const dim=leds.instanceColor.array.slice();
  dialog.handlers.keydown({target:canvas,code:'KeyA'});
  draw(now+=32);
  assert.notDeepEqual(leds.instanceColor.array,dim);
  dialog.handlers.keyup({code:'KeyA'});settle();
  assert.deepEqual(leds.instanceColor.array,dim);
  choose('white');settle();
  assert(leds.instanceColor.array.every(value=>value===1));
  const heat=get('viewer-heat');
  fn();
  assert.notEqual(plane.material,ink);
  heat.handlers.click();settle();assert(!leds.visible);
  assert.equal(plane.material,ink);
  heat.handlers.click();settle();assert(leds.visible);
  power.handlers.click();settle();
  const lever=scene.getObjectByName('Power slider'),base=scene.getObjectByName('Slider base');
  const indicator=scene.getObjectByName('Indicator');
  const pointer=(type,dx=0)=>{
    const p=lever.getWorldPosition(new T.Vector3()).project(camera);
    canvas.handlers[type]({button:0,pointerId:1,clientX:(1+p.x)*490+dx,clientY:(1-p.y)*250});
  };
  const start=lever.position.x,view=camera.position.clone();
  pointer('pointerdown');pointer('pointerup');settle();
  assert(lever.position.x<start-3.9);
  assert.equal(base.position.x,lever.position.x);
  assert.equal(indicator.material.emissive.getHex(),0);
  assert(!leds.visible&&!halos.visible);
  assert(!display.visible);
  pointer('pointerdown');pointer('pointermove',-45);pointer('pointerup',-45);settle();
  assert.equal(lever.position.x,start);
  assert(leds.visible&&halos.visible);
  assert(camera.position.equals(view));
  const space=()=>{dialog.handlers.keydown({target:canvas,code:'Space',preventDefault(){}});settle();};
  space();
  select.value='idle';select.handlers.change();settle();
  assert.equal(glass.geometry,original);
  assert(!display.visible);
  power.handlers.click();settle();space();
  assert(display.visible);
  choose('off');settle();
  assert(!leds.visible&&!halos.visible);
  const panel=scene.getObjectByName('Magnetic backplate'),finish=panel.material.map;
  const picker=get('viewer-backplate');
  const pick=id=>{picker.value=id;picker.handlers.change();};
  assert.equal(photos.length,0);
  pick('rain');pick('sakura');
  photos[1].onload();photos[0].onload();settle();
  assert.equal(panel.material.map.image,photos[1]);
  assert.equal(photos[1].src,'./viewer/backplates/sakura.webp');
  assert(camera.position.y<0);
  assert.equal(panel.material.map.matrixAutoUpdate,false);
  const location=panel.localToWorld(new T.Vector3(0,-.49,0)).project(camera);
  picker.options=[{value:'sakura'},{value:'oni'}];picker.selectedIndex=0;
  const click={button:0,pointerId:1,clientX:(1+location.x)*490,clientY:(1-location.y)*250};
  canvas.handlers.pointerdown(click);canvas.handlers.pointerup(click);
  assert.equal(picker.value,'oni');
  photos[2].onerror();settle();
  assert.equal(picker.value,'sakura');
  assert.equal(panel.material.map.image,photos[1]);
  layers.handlers.click();settle();
  window.RainyBackplates={oni:'data:image/webp;base64,offline'};
  pick('oni');assert.equal(photos[3].src,window.RainyBackplates.oni);
  photos[3].onload();settle();
  assert.equal(panel.material.map.image,photos[3]);
  assert.equal(panel.parent.position.y,-95);
  pick('plain');settle();
  assert.equal(panel.material.map,finish);
  pick('rain');
  controller.abort();
  photos[4].onload();
  assert.equal(panel.material.map,finish);
});

async function unpackModel(file){
  const bytes=await read('viewer/'+file);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,end));
  assert.equal(end+8+doc.buffers[0].byteLength,bytes.length);
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.buffers[0].uri,undefined);
  assert.equal(doc.images,undefined);
  return {doc,bin:bytes.subarray(end+8)};
}

test('the standalone switch and all 79 mounted switches share the same geometry and finishes',async()=>{
  const {doc:unit,bin}=await unpackModel('switch.glb');
  const {doc:board,bin:assembly}=await unpackModel('rainy75.glb');
  assert(assembly.subarray(0,bin.length).equals(bin));
  const finishes=new Set();
  assert.equal(unit.scenes[unit.scene].nodes.length,6);
  for(const id of unit.scenes[unit.scene].nodes){
    const {mesh}=unit.nodes[id],part=unit.meshes[mesh];
    assert(part.extras.switchPart);
    assert.deepEqual(board.meshes[mesh],part);
    const [{material,attributes}]=part.primitives;
    assert.deepEqual(board.materials[material],unit.materials[material]);
    const finish=unit.materials[material].name;
    finishes.add(finish);
    const bounds=unit.accessors[attributes.POSITION];
    if(finish==='stem')assert(bounds.max[1]>.0079);
    if(finish==='stem'||finish==='switchLens'){
      assert.deepEqual(unit.materials[material].pbrMetallicRoughness.baseColorFactor,[1,1,1,1]);
    }
    if(finish==='brass')assert(bounds.min[1]<-.0078);
    const copies=board.nodes.filter(n=>n.mesh===mesh);
    assert.equal(copies.length,79);
    assert.equal(new Set(copies.map(n=>n.translation.join(','))).size,79);
    assert(copies.every(n=>n.extras.lift===26));
  }
  assert.deepEqual(finishes,new Set(['switch','switchBase','switchInset','switchLens','stem','brass']));
});

test('the packaged GLB matches the viewer layout and contains no external resources',async()=>{
  const {doc}=await unpackModel('rainy75.glb');
  const codes=doc.nodes.map(n=>n.extras.code).filter(Boolean);
  assert.equal(codes.length,79);
  assert.equal(new Set(codes).size,codes.length);
  for(const code of ['Fn','KeyH','Space','Enter','ArrowUp'])assert(codes.includes(code));
  for(const role of ['display','bezel','logo'])assert.equal(doc.nodes.filter(n=>n.extras[role]).length,1);
  for(const view of doc.bufferViews){
    assert(view.byteOffset%4===0&&view.byteOffset+view.byteLength<=doc.buffers[0].byteLength);
  }
  for(const node of doc.nodes)assert(doc.meshes[node.mesh]);
});

async function modelProbe(){
  await import('../src/viewer/vendor/three.min.js');
  const T=globalThis.THREE,{doc,bin}=await unpackModel('rainy75.glb');
  function attribute(index,Type,size){
    const {bufferView,count}=doc.accessors[index];
    const offset=bin.byteOffset+doc.bufferViews[bufferView].byteOffset;
    return new T.BufferAttribute(new Type(bin.buffer,offset,count*size),size);
  }
  const surface=new T.MeshBasicMaterial();
  function part(name){
    const node=doc.nodes.find(n=>n.name===name);
    const primitive=doc.meshes[node.mesh].primitives[0];
    const g=new T.BufferGeometry();
    g.setAttribute('position',attribute(primitive.attributes.POSITION,Float32Array,3));
    g.setIndex(attribute(primitive.indices,Uint16Array,1));
    const item=new T.Mesh(g,surface);
    item.scale.setScalar(1000);
    item.quaternion.fromArray(node.rotation);
    item.position.fromArray(node.translation).multiplyScalar(1000);
    item.userData=node.extras;
    item.updateMatrixWorld();
    return item;
  }
  // Probe the exported surfaces in millimetres, including the actual cutouts.
  const near=(actual,expected)=>assert(Math.abs(actual-expected)<.01,actual+' ≈ '+expected);
  const hit=(items,origin,dir)=>new T.Raycaster(origin,dir).intersectObjects(items,false)[0]?.distance;
  return {T,part,near,hit,nodes:doc.nodes};
}

test('the assembled case has a smooth front, two scooped sides and a flush module',async()=>{
  const {T,part,near,hit}=await modelProbe();
  const walls=['Front and upper sides','Upper scoop','Inset joint','Lower sweep','Lower sides','Base bevel'].map(part);
  const slope=8.5*Math.PI/180,bottom=-17.4-67.5*Math.sin(slope);
  for(const h of [1,8,16])near(hit(walls,new T.Vector3(0,bottom+h,80),new T.Vector3(0,0,-1)),80-67.5*Math.cos(slope));
  const shell=new T.Box3().setFromObject(walls[0]);
  const shoulder=1.9;
  for(const side of [-1,1]){
    const edge=side>0?shell.max.x:-shell.min.x;
    near(edge-8*19.05,3.8);
    const inset=(h,z=0)=>hit(walls,new T.Vector3(180*side,bottom+h,z),new T.Vector3(-side,0,0))-(180-edge);
    near(inset(2.6),shoulder);
    near(inset(6,-48),12);
    for(const h of [.6,1.75,6,10])near(inset(h,-54),12);
    assert(inset(.3,0)>12.15);
    for(const z of [-48,-30,-12,0,18])near(inset(.63,z),12);
    near(inset(.59,35),12);
    near(inset(.67,35),shoulder);
    for(const z of [53,57,60])near(inset(.63,z),shoulder);
    near(inset(2,61),0);
    near(inset(4.5,37.5*Math.cos(slope)),0);
    assert(inset(8,12.5*Math.cos(slope))>1);
    for(const t of [.1,.25,.4,.5,.625,.8,.925]){
      const z=(.5-t)*125*Math.cos(slope),seam=.56+17.45*t;
      const ledge=.56+15.9*t**3.6;
      near(inset(seam-.1,z),1.9);
      for(const fraction of [.1,.25,.5,.75,.95]){
        const h=ledge+(seam-.32-ledge)*fraction;
        near(inset(h,z),shoulder);
        near(hit([walls[3]],new T.Vector3(180*side,bottom+h,z),new T.Vector3(-side,0,0)),180-edge+shoulder);
      }
    }
    near(inset(18),0);
  }
  const screen=part('IPS');
  const normal=new T.Vector3(0,1,0).applyQuaternion(part('Upper shell').quaternion);
  near(screen.position.dot(normal)+screen.userData.faceOffset,0);
  for(const name of ['IPS housing','IPS glass','IPS']){
    const item=part(name);
    item.geometry.computeBoundingBox();
    assert(item.position.dot(normal)+item.geometry.boundingBox.max.y*1000<=0);
  }
});

test('the entire cloud below PgDn is recessed, with three separate drops and solid backing',async()=>{
  const {T,part,near,hit}=await modelProbe();
  const deck=['Upper shell','Rain engraving','Deck backing'].map(part);
  const tilt=deck[0].quaternion,normal=new T.Vector3(0,1,0).applyQuaternion(tilt);
  function sample(x,z,side=1){
    const origin=new T.Vector3(7.5*19.05+x,side*10,1.5*19.05+z).applyQuaternion(tilt);
    return hit(deck,origin,normal.clone().multiplyScalar(-side));
  }
  for(const [x,z] of [[-5,-1.5],[0,-2.5],[5,-1.5],[0,-5.6],[0,.5]]){
    near(sample(x,z),10.62);
    near(sample(x,z,-1),10-5.45);
  }
  for(const x of [-3.36,0,3.36])near(sample(x,4),10.62);
  near(sample(0,1.8),10); // Metal between cloud and rain
  near(sample(7,-1.5),10); // Uncut deck outside the cloud
});

test('the sole stays level along the sides and rolls up across the full USB edge',async()=>{
  const {T,part,near,hit,nodes}=await modelProbe();
  const base=['Underside','Base bevel','Lower sides'].map(part);
  const elevation=(x,z)=>hit(base,new T.Vector3(x,-40,z),new T.Vector3(0,1,0));
  const plane=elevation(0,38);
  for(const side of [-1,1]){
    for(const z of [-12,40,60])near(elevation(142*side,z),plane);
    near(elevation(151*side,60),plane);
    const shelf=['Rail underside','Rail bevel','Base return'].map(part);
    for(const t of [.25,.5,.75,.9]){
      const z=(.5-t)*125*Math.cos(8.5*Math.PI/180);
      const under=x=>hit(shelf,new T.Vector3(x*side,-40,z),new T.Vector3(0,1,0));
      near(under(153)-plane,.56+15.9*t**3.6);
      assert(under(147)<under(153));
      assert.equal(elevation(151*side,z),undefined);
    }
  }
  for(const x of [-140,-70,0,70,140]){
    near(elevation(x,-56),plane);
    assert(elevation(x,-58)>plane+.2);
    assert(elevation(x,-60)>plane+1.8);
    near(elevation(x,-60),elevation(35,-60));
  }
  const feet=nodes.filter(n=>n.name==='Foot');
  assert.equal(feet.length,4);
  assert.equal(new Set(feet.map(n=>n.translation[1])).size,1);
  for(const {translation:[x,,z]} of feet){
    for(const end of [-12.8,12.8])near(elevation(x*1000+end,z*1000),plane);
  }
});

test('the rear curves in from the groove on both sides of the recessed USB port and power switch',async()=>{
  const {T,part,near,hit,nodes}=await modelProbe();
  const rear=nodes.filter(n=>n.extras.lift===-74||n.name==='Rear rail').map(n=>part(n.name));
  const depth=(x,y)=>hit(rear,new T.Vector3(x,y,-80),new T.Vector3(0,0,1));
  const outer=depth(55,0);
  for(const x of [-140,-72,-18,18,72,140]){
    const [lip,shoulder,mid,lower,edge]=[-11,-15,-19,-23,-27].map(y=>depth(x,y)-outer);
    near(lip,3.2);
    assert(shoulder>lip+.12);
    assert(mid-shoulder>shoulder-lip);
    assert(lower-mid>mid-shoulder);
    assert(edge-lower>lower-mid);
    near(depth(x,-26),depth(0,-26)); // Continuous panel below the cutout.
  }
  const center=part('USB-C').position.y,well=depth(15.5,center);
  assert(depth(-7.55,center)<depth(-12,center)-1.5);
  assert(depth(-12,center)<well-.15);
  assert(well>depth(18,center-5)+2);
  for(const x of [5.9,-7.55]){
    const component=depth(x,center);
    assert(component>depth(18,center)&&component<well);
  }
});

test('the USB elevation has a thin overhanging rail above square recessed base corners',async()=>{
  const {T,part,hit}=await modelProbe();
  const wall=['Lower sides','Base bevel','Tray walls','Lower shell'].map(part);
  const bottom=-17.4-67.5*Math.sin(8.5*Math.PI/180);
  const visible=(x,h)=>hit(wall,new T.Vector3(x,bottom+h,-80),new T.Vector3(0,0,1))<30;
  for(const side of [-1,1]){
    const edge=8*19.05+3.8-12;
    const rearRay=x=>hit([part('Lower sweep')],new T.Vector3(side*x,bottom+17,-80),new T.Vector3(0,0,1));
    assert(rearRay(154.2)<20);
    assert.equal(rearRay(154.4),undefined);
    for(const h of [.6,1,2,6,10,15]){
      assert(visible(side*(edge-.05),h));
      assert(!visible(side*(edge+.05),h));
    }
    assert(visible(side*(edge-.55),.05));
    assert(!visible(side*(edge-.55),-.05));
  }
});

test('the removable glass has a notch for both fixed clouds, with the rain below them',async()=>{
  const {T,part,hit,nodes}=await modelProbe();
  const glass=part('Magnetic backplate'),front=part('Front cloud'),back=part('Rear cloud');
  const under=(piece,x,z)=>hit([piece],new T.Vector3(x,-45,z),new T.Vector3(0,1,0));
  const fixed=part('Underside').userData.lift;
  assert(glass.userData.lift<fixed);
  for(const [cloud,x,z] of [[front,96,14],[back,84,10]]){
    assert.equal(cloud.userData.lift,fixed);
    assert(under(cloud,x,z)>0);
    assert.equal(under(glass,x,z),undefined);
    assert(under(glass,x,-5)>0);
  }
  assert(under(glass,48,14)>0);
  const rain=nodes.filter(n=>n.name==='Rain dash');
  assert.equal(rain.length,13);
  assert(rain.every(n=>n.extras.lift===fixed&&n.translation[0]>0&&n.translation[2]>.029));
});

test('previewing catalog artwork does not fetch BINs or touch a pending selection',async()=>{
  const h=await createHarness(),{ctx,get}=h;
  await h.selectBin();
  const before=ctx.RainyFirmwareSource.getSelection(),requests=[];
  ctx.location={protocol:'https:',hostname:'example.org'};
  ctx.document.baseURI='https://example.org/rainy/';
  ctx.URL=URL;
  ctx.fetch=async url=>{
    requests.push(url.pathname);
    assert(url.pathname.endsWith('/catalog.json'));
    return new Response(await fs.readFile(new URL(url.pathname.replace('/rainy/','../'),import.meta.url)));
  };
  vm.runInContext((await read('js/ui/theme-browser.js')).toString(),ctx);
  const results=await ctx.RainyCatalog.previews();
  assert.equal(requests.length,2);
  assert(results.some(entry=>entry.name==='Code'));
  assert(results.every(entry=>entry.cover.endsWith('.png')&&!entry.file));
  assert.deepEqual(ctx.RainyFirmwareSource.getSelection(),before);
  assert(!get('catalog-dialog').open);
});
