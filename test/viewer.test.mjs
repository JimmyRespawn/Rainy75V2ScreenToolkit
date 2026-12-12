import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHarness} from './helpers/harness.mjs';

const read=path=>fs.readFile(new URL('../src/'+path,import.meta.url));

test('the 3D view loads on demand and ignores a late result after closing',async()=>{
  const html=(await read('index.html')).toString();
  assert.doesNotMatch(html,/(?:href|src)="[^"]*viewer\//);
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

test('the packaged GLB matches the viewer layout and contains no external resources',async()=>{
  const bytes=await read('viewer/rainy75.glb');
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,end));
  assert.equal(end+8+doc.buffers[0].byteLength,bytes.length);
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.buffers[0].uri,undefined);
  assert.equal(doc.images,undefined);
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
  const T=globalThis.THREE,bytes=await read('viewer/rainy75.glb');
  const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,end));
  function attribute(index,Type,size){
    const {bufferView,count}=doc.accessors[index];
    const offset=bytes.byteOffset+end+8+doc.bufferViews[bufferView].byteOffset;
    return new T.BufferAttribute(new Type(bytes.buffer,offset,count*size),size);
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

test('the assembled case has a smooth front, two scooped sides, a flush module and a blind rain engraving',async()=>{
  const {T,part,near,hit}=await modelProbe();
  const walls=['Front and upper sides','Upper scoop','Inset joint','Lower scoop','Lower sides'].map(part);
  const slope=8.5*Math.PI/180,bottom=-17.4-67.5*Math.sin(slope);
  for(const h of [1,8,16])near(hit(walls,new T.Vector3(0,bottom+h,80),new T.Vector3(0,0,-1)),80-67.5*Math.cos(slope));
  for(const side of [-1,1]){
    const inset=h=>hit(walls,new T.Vector3(180*side,bottom+h,0),new T.Vector3(-side,0,0))-20;
    near(inset(1),0);
    assert(inset(9)>4);
    near(inset(18),0);
  }
  const deck=['Upper shell','Rain engraving','Deck backing'].map(part);
  const tilt=deck[0].quaternion,normal=new T.Vector3(0,1,0).applyQuaternion(tilt);
  const sample=(z,side=1)=>hit(deck,new T.Vector3(7.5*19.05,side*10,1.5*19.05+z).applyQuaternion(tilt),normal.clone().multiplyScalar(-side));
  near(sample(-2.5),10); // Cloud island
  near(sample(.5),10.62); // Rim
  near(sample(4),10.62); // Centre raindrop
  near(sample(4,-1),10-5.45); // Solid backing
  const screen=part('IPS');
  near(screen.position.dot(normal)+screen.userData.faceOffset,0);
  for(const name of ['IPS housing','IPS glass','IPS']){
    const item=part(name);
    item.geometry.computeBoundingBox();
    assert(item.position.dot(normal)+item.geometry.boundingBox.max.y*1000<=0);
  }
});

test('the recessed rear runs straight down to the base with a deeper pocket for the port and switch',async()=>{
  const {T,part,near,hit,nodes}=await modelProbe();
  const rear=nodes.filter(n=>n.extras.lift===-74||n.name==='Rear rail').map(n=>part(n.name));
  const depth=(x,y)=>hit(rear,new T.Vector3(x,y,-80),new T.Vector3(0,0,1));
  const outer=depth(55,0);
  for(const y of [-12,-18,-25,-26.7])near(depth(55,y),outer+3.2);
  const edge=new T.Box3().setFromObject(part('Base bevel'));
  near(edge.min.z+80,outer+3.2);
  const center=part('USB-C').position.y,well=depth(13,center);
  assert(well>outer+6);
  for(const x of [5.9,-7.55]){
    const component=depth(x,center);
    assert(component>outer+3.2&&component<well);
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
