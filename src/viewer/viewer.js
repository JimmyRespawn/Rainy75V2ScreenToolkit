(function(){
  'use strict';
  const colors={
    silver:['#c1c7d3','#ecf0f7','#494f64','#d1d8e3'],
    graphite:['#4c5160','#363b48','#edf0ff','#272c3c'],
    blue:['#93bbd5','#d4eefe','#285371','#b4cddd'],
    pink:['#db98aa','#ffdeea','#74405f','#e1bdcd']
  };
  const home={yaw:-.265,pitch:.93,spread:0,x:0,y:0,z:0,zoom:1.055};
  const views={
    default:home,
    top:{...home,yaw:0,pitch:Math.PI/2-.001,zoom:1},
    back:{...home,yaw:Math.PI,pitch:-1.24,y:-13},
    layers:{...home,yaw:-.46,pitch:.36,spread:1,y:-12,zoom:1},
    switch:{...home,yaw:-2.49,pitch:.32,zoom:1.04},
    screen:{...home,yaw:0,pitch:1.42,zoom:6.2}
  };
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));

  // Only the local generator's packed GLB subset is needed. No external meshes,
  // redirects, decoders or firmware data are accepted by this reader.
  function readModel(T,bytes,scene){
    const header=new DataView(bytes);
    if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==bytes.byteLength)throw Error('Invalid GLB');
    const size=header.getUint32(12,true);
    const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,size)));
    const start=size+28;
    function attribute(id){
      const {bufferView,componentType,type,count}=doc.accessors[id];
      const components=type==='SCALAR'?1:3,Type=componentType===5123?Uint16Array:Float32Array;
      const data=new Type(bytes,start+doc.bufferViews[bufferView].byteOffset,count*components);
      return new T.BufferAttribute(data,components);
    }
    const materials=Object.fromEntries(doc.materials.map(({name,pbrMetallicRoughness:pbr})=>{
      const [r,g,b,opacity]=pbr.baseColorFactor;
      return [name,new T.MeshStandardMaterial({color:new T.Color(r,g,b),metalness:pbr.metallicFactor,
        roughness:pbr.roughnessFactor,transparent:opacity<1,opacity})];
    }));
    const shapes=doc.meshes.map(({primitives:[part],extras})=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',attribute(part.attributes.POSITION));
      geometry.setAttribute('normal',attribute(part.attributes.NORMAL));
      geometry.setIndex(attribute(part.indices));
      geometry.scale(1000,1000,1000);
      const material=materials[doc.materials[part.material].name];
      if(material===materials.cap){
        // Soften the rim and shade the narrow gaps between the frosted caps.
        material.vertexColors=true;
        const position=geometry.attributes.position,tones=[];
        for(let i=0;i<position.count;i++){
          const t=clamp(position.getY(i)/9.4,0,1);
          tones.push(.38+.62*t,.43+.57*t,.52+.48*t);
        }
        geometry.setAttribute('color',new T.Float32BufferAttribute(tones,3));
      }
      return {geometry,material,nodes:[],switchPart:extras?.switchPart};
    });
    for(const node of doc.nodes)shapes[node.mesh].nodes.push(node);
    const layers=new Map(),keys=new Map();
    const switchGroup=new T.Group();
    switchGroup.visible=false;
    scene.add(switchGroup);
    let screen,backplate,bezel,slider;
    function place(item,lift){
      if(!layers.has(lift)){
        const group=new T.Group();
        layers.set(lift,group);scene.add(group);
      }
      layers.get(lift).add(item);
    }
    function transform(obj,node){
      obj.position.fromArray(node.translation).multiplyScalar(1000);
      obj.quaternion.fromArray(node.rotation);
    }
    for(const {geometry,material,nodes,switchPart} of shapes){
      if(switchPart){
        // One unrotated copy shares its buffers with the 79-key instanced set.
        const piece=new T.Mesh(geometry,material);
        switchGroup.add(piece);
        if(material===materials.stem)slider=piece;
      }
      const first=nodes[0].extras;
      if(!first.code&&nodes.length>1&&nodes.every(n=>n.extras.lift===first.lift)){
        const batch=new T.InstancedMesh(geometry,material,nodes.length),dummy=new T.Object3D();
        nodes.forEach((node,i)=>{
          transform(dummy,node);dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
        });
        place(batch,first.lift);
        continue;
      }
      for(const node of nodes){
        const item=new T.Mesh(geometry,material);
        transform(item,node);item.name=node.name;item.userData=node.extras;
        const {code,display,lift}=node.extras;
        if(code){
          item.userData.home=item.position.y;
          keys.set(code,item);
        }
        if(display)screen=item;
        if(node.extras.bezel)bezel=item;
        if(material===materials.insert)backplate=item;
        place(item,lift);
      }
    }
    return {keys,screen,layers,materials,backplate,bezel,switchGroup,slider};
  }

  function texture(T,w,h,draw){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    draw(canvas.getContext('2d'),w,h);
    const map=new T.CanvasTexture(canvas);
    map.encoding=T.sRGBEncoding;map.anisotropy=4;
    return map;
  }
  function decal(T,object,map,width,height,y){
    const plane=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
    plane.rotation.x=-Math.PI/2;plane.position.y=y;
    plane.renderOrder=3;object.add(plane);
    return plane;
  }

  function details(T,model,scene){
    // One text atlas for the entire board. A label moves with its own keycap.
    const cells=[...model.keys.values()].filter(key=>key.userData.label);
    const atlas=texture(T,2048,1024,ctx=>{
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
      cells.forEach(({userData:{label}},i)=>{
        ctx.font='600 '+(label.length>1?37:50)+'px "Segoe UI",sans-serif';
        ctx.fillText(label,i%8*256+128,Math.floor(i/8)*100+50,230);
      });
    });
    const ink=new T.MeshBasicMaterial({map:atlas,transparent:true,depthWrite:false});
    cells.forEach((key,i)=>{
      const {w}=key.userData;
      const geometry=new T.PlaneGeometry(Math.min(w-4,20.48),8);
      const uv=geometry.attributes.uv;
      for(let j=0;j<uv.count;j++){
        const u=uv.getX(j),v=uv.getY(j);
        const span=Math.min(w-4,20.48)/20.48;
        uv.setXY(j,(i%8+.5+(u-.5)*span)/8,1-(Math.floor(i/8)+1-v)*100/1024);
      }
      const plane=new T.Mesh(geometry,ink);
      plane.position.y=10.66;plane.rotation.x=-Math.PI/2-.1;
      plane.renderOrder=2;key.add(plane);
    });

    const cloud=texture(T,192,168,ctx=>{
      ctx.lineWidth=8;ctx.strokeStyle='#fafcff';ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(44,103);
      ctx.bezierCurveTo(0,101,12,46,46,50);ctx.bezierCurveTo(57,-4,128,-1,137,49);
      ctx.bezierCurveTo(191,40,191,105,143,103);ctx.lineTo(44,103);ctx.stroke();
      for(const x of [62,99,136]){ctx.beginPath();ctx.moveTo(x,126);ctx.lineTo(x-11,144);ctx.stroke();}
    });
    // Map the finish onto the cut glass itself so the scalloped edge stays
    // open from both sides, including when the magnetic plate is detached.
    const insert=model.backplate,points=insert.geometry.attributes.position;
    const glassUV=[];
    insert.geometry.computeBoundingBox();
    const {min,max}=insert.geometry.boundingBox;
    for(let i=0;i<points.count;i++){
      glassUV.push((max.x-points.getX(i))/(max.x-min.x),(max.z-points.getZ(i))/(max.z-min.z));
    }
    insert.geometry.setAttribute('uv',new T.Float32BufferAttribute(glassUV,2));
    insert.material.roughness=.24;
    insert.material.metalness=.23;
    insert.material.map=texture(T,768,160,(ctx,w,h)=>{
      const sheen=ctx.createLinearGradient(0,0,w,h*1.85);
      for(const [at,tint] of [[0,'#d0d1d6'],[.23,'#eeeff1'],[.35,'#fff'],[.63,'#e1e3ea'],[.86,'#f8f8fb'],[1,'#dadde3']]){
        sheen.addColorStop(at,tint);
      }
      ctx.fillStyle=sheen;ctx.fillRect(0,0,w,h);
    });
    const display=decal(T,model.screen,null,31.75,17.06,model.screen.userData.faceOffset);
    display.material.transparent=false;
    const idle=texture(T,320,172,ctx=>{
      const g=ctx.createLinearGradient(0,0,320,172);
      g.addColorStop(0,'#475091');g.addColorStop(1,'#1c2142');
      ctx.fillStyle=g;ctx.fillRect(0,0,320,172);
      ctx.drawImage(cloud.image,109,40,102,89);
    });
    display.material.map=idle;

    const shadow=texture(T,1024,512,(ctx,w,h)=>{
      ctx.fillStyle='#101229';
      ctx.filter='blur(22px)';
      ctx.beginPath();ctx.roundRect(107,86,w-214,h-166,20);ctx.fill();
    });
    const ground=decal(T,scene,shadow,398,199,-29);
    ground.renderOrder=-5;
    return {ink,display,idle,ground,cloud};
  }

  // Optional two-unit modules are constructed only when selected, over the shared tray.
  function accessories(T,model,cloud){
    const {screen,materials}=model;
    const face=screen.userData.faceOffset;
    const matrix=texture(T,256,256,ctx=>{
      ctx.fillStyle='#10121b';ctx.fillRect(0,0,256,256);
      const rows=[0,102,255,255,126,60,24,0];
      rows.forEach((bits,y)=>{
        for(let x=0;x<8;x++){
          ctx.fillStyle=bits&(1<<x)?'#89edff':'#303345';
          ctx.beginPath();ctx.arc(x*32+16,y*32+16,10,0,Math.PI*2);ctx.fill();
        }
      });
    });
    const dots=decal(T,screen,matrix,14,14,face);
    dots.position.x=-9;
    const dial=new T.Group();screen.add(dial);dial.position.set(9,face,0);
    // The visible annulus is recessed. Even the index mark stays flush with the deck.
    const groove=new T.Mesh(new T.RingGeometry(6.45,7.74,96).rotateX(-Math.PI/2),materials.gap);
    groove.position.y=-.075;
    const lid=new T.Mesh(new T.CylinderGeometry(6.72,7.08,.14,96),materials.shell);
    lid.position.y=-.09;
    const notch=new T.Mesh(new T.BoxGeometry(.45,.035,2.65),materials.gap);
    notch.position.set(0,-.0175,-4.92);
    dial.add(groove,lid,notch);
    const engraving=texture(T,640,320,(ctx,w,h)=>{
      ctx.fillStyle='#fff';ctx.font='700 78px "Segoe UI", sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.drawImage(cloud.image,75,104,128,112);
      ctx.fillText('RAINY',380,h/2);
    });
    const plate=decal(T,screen,engraving,31,15,face);
    plate.material.color.set('#5e6889');
    return type=>{
      dots.visible=dial.visible=type==='matrix';
      plate.visible=type==='plate';
    };
  }

  function mount(dialog,bytes,signal,fail){
    const T=window.THREE;
    T.ColorManagement.enabled=true;
    const $=id=>document.getElementById('viewer-'+id);
    const stage=$('stage'),hint=$('hint'),select=$('theme');
    const canvas=document.createElement('canvas');
    const options={antialias:true,alpha:true,powerPreference:'low-power'};
    const context=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
    if(!context){fail('当前浏览器无法显示 3D，请启用硬件加速后重试。');return;}
    const renderer=new T.WebGLRenderer({canvas,context,...options});
    renderer.outputEncoding=T.sRGBEncoding;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(22,1,1,4000);
    let frame=0,observer,image,themeMap;
    const disposables=new Set();
    function release(){
      cancelAnimationFrame(frame);
      observer?.disconnect();
      if(image){image.onload=image.onerror=null;image.removeAttribute('src');}
      scene.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose();
        if(obj.geometry)disposables.add(obj.geometry);
        if(obj.material){
          disposables.add(obj.material);
          if(obj.material.map)disposables.add(obj.material.map);
        }
      });
      disposables.forEach(resource=>resource.dispose());
      renderer.dispose();renderer.forceContextLoss();
      canvas.remove();$('ips').replaceChildren();
      $('themes').hidden=true;
    }
    signal.addEventListener('abort',release,{once:true});
    const listen=(node,event,fn,options={})=>node.addEventListener(event,fn,{...options,signal});
    listen(canvas,'webglcontextlost',()=>fail('3D 模型加载失败，请重试。'));
    stage.replaceChildren(canvas);canvas.tabIndex=0;
    canvas.setAttribute('aria-label','3D 键盘预览');
    const model=readModel(T,bytes,scene);
    const {keys,layers,materials}=model;
    Object.values(materials).forEach(material=>disposables.add(material));
    const {ink,display,idle,ground,cloud}=details(T,model,scene);
    const boardShadow=ground.material.map;
    disposables.add(boardShadow);
    let switchShadow;
    const moduleCenter=display.getWorldPosition(new T.Vector3());
    disposables.add(idle);
    scene.add(new T.HemisphereLight(0xfffaff,0xc0cef5,.44));
    function light(x,y,z,tint,power){
      const lamp=new T.DirectionalLight(tint,power);
      lamp.position.set(x,y,z);scene.add(lamp);
    }
    light(-2,5,3,0xfff9f6,.59);
    light(3,2,-4,0xdeeaff,.32);
    light(-3,-4,-1,0xf2edff,.76);

    const pose={...home},target={...home};
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let mode='default',last=0;
    let heldSwitch=false,switchUntil=0;
    const presses=new Map();
    function request(){
      if(!frame&&!signal.aborted)frame=requestAnimationFrame(draw);
    }
    function draw(now){
      frame=0;
      const dt=clamp(now-last,1,48);last=now;
      let moving=false;
      for(const key of Object.keys(target)){
        const delta=target[key]-pose[key];
        if(reduced||Math.abs(delta)<.0008)pose[key]=target[key];
        else{pose[key]+=delta*(1-Math.exp(-dt/68));moving=true;}
      }
      const closeUp=mode==='switch';
      for(const [lift,group] of layers)group.position.y=pose.spread*lift;
      if(closeUp){
        const goal=heldSwitch||now<switchUntil ? -3.6 : 0;
        const slider=model.slider.position;
        slider.y=reduced?goal:T.MathUtils.lerp(slider.y,goal,1-Math.exp(-dt/22));
        if(Math.abs(goal-slider.y)<.005)slider.y=goal;
        if(slider.y!==goal||(!heldSwitch&&now<switchUntil))moving=true;
      }
      ground.visible=pose.pitch>.02&&pose.spread<.05;
      ground.material.opacity=clamp(pose.pitch*1.25,0,.64);
      for(const [key,state] of presses){
        const down=state.held||now<state.until;
        const goal=down?1:0;
        state.value=reduced?goal:state.value+(goal-state.value)*(1-Math.exp(-dt/23));
        key.position.y=key.userData.home-3.6*state.value;
        if(!down&&state.value<.005){
          key.position.y=key.userData.home;
          key.material=normal(key);presses.delete(key);
        }else if(Math.abs(goal-state.value)>.005||!state.held)moving=true;
      }
      // Fit the projected case or individual switch, including portrait viewports.
      const {yaw,pitch,x,y,z,zoom,spread}=pose;
      const direction=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
      const right=new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
      const up=new T.Vector3().crossVectors(direction,right);
      // Near a straight rear view, move back with a longer lens so the
      // receding USB wall doesn't make the square ends appear tapered.
      const rearView=closeUp?0:T.MathUtils.smoothstep(-direction.z,.94,.999);
      const baseFov=Math.tan(camera.fov*Math.PI/360);
      // Keep enough perspective to hide the wider front lip behind the base.
      const rearFit=1.09*Math.max(160/camera.aspect,26+90*spread)/baseFov;
      camera.zoom=T.MathUtils.lerp(1,(1120*zoom-70)/rearFit,rearView);
      const fov=baseFov/camera.zoom;
      let distance=0;
      const box=closeUp?[[-7.8,7.8],[-7.9,8],[-7.8,7.8]]:[[-160,160],[-26-90*spread,23+83*spread],[-70,70]];
      for(const a of box[0])for(const b of box[1])for(const c of box[2]){
        const corner=new T.Vector3(a,b,c);
        const fit=Math.max(Math.abs(corner.dot(right))/camera.aspect,Math.abs(corner.dot(up)))/fov;
        distance=Math.max(distance,fit*1.09+corner.dot(direction));
      }
      const focus=new T.Vector3(x,y,z),radius=distance/zoom;
      camera.near=Math.max(1,radius-400);
      camera.far=Math.max(4000,radius+400);
      camera.updateProjectionMatrix();
      camera.position.copy(focus).addScaledVector(direction,radius);
      camera.lookAt(focus);
      renderer.render(scene,camera);
      if(moving)request();
    }
    function resize(){
      const w=stage.clientWidth,h=stage.clientHeight;
      if(!w||!h)return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      request();
    }
    observer=new ResizeObserver(resize);observer.observe(stage);
    const viewButtons=dialog.querySelectorAll('[data-view]');
    const colorButtons=dialog.querySelectorAll('[data-color]');
    const pressed=materials.cap.clone(),shortcut=materials.cap.clone();
    pressed.color.set('#9485f4');pressed.emissive.set('#5745aa');pressed.opacity=1;
    shortcut.color.set('#9cbbff');shortcut.emissive.set('#263267');
    disposables.add(pressed);disposables.add(shortcut);
    const shortNames={MetaLeft:'Win-L',Backslash:'|',BracketLeft:'{',BracketRight:'}',Period:'>',Delete:'Delete',KeyA:'A / S',KeyS:'A / S'};
    const manual=new Map();
    for(const row of document.querySelectorAll('#keyboard-manual-rows [data-key]')){
      manual.set(row.dataset.key,row);
    }
    const heat=$('heat'),counts=new Map();
    const heatColors=['#90cfff','#78aafe','#c898f6','#ffa881','#f67466'].map(tint=>{
      const material=materials.cap.clone();
      material.color.set(tint);material.opacity=1;disposables.add(material);
      return material;
    });
    let guide=false,tracking=false,accessory=null;
    const moduleButton=dialog.querySelector('[data-view=screen]');
    heat.setAttribute('aria-pressed','false');
    moduleButton.textContent='彩屏';
    function action(key){
      const name=shortNames[key.name]||key.userData.label;
      return manual.get(name);
    }
    function normal(key){
      if(counts.has(key))return heatColors[Math.min(counts.get(key),heatColors.length)-1];
      return guide&&(key.name==='Fn'||action(key))?shortcut:materials.cap;
    }
    function repaintKeys(){
      for(const key of keys.values())if(!presses.has(key))key.material=normal(key);
      request();
    }
    function showHint(){
      const captions={
        back:'磁吸背板 · 拖动查看底壳',
        layers:'结构示意 · 各层间距已放大',
        switch:'五脚轴 · 点击试按，拖动旋转，按住空格键持续下压',
        screen:display.visible?'彩屏模拟预览 · 不会写入设备':'模组外观示意 · 拖动旋转'
      };
      hint.textContent=captions[mode]||(tracking?'敲击越多，颜色越暖。关闭热力图或弹窗后清空。':
        guide?'点击高亮键查看 Fn 功能':'拖动旋转 · 滚轮或双指缩放 · 点 Fn 查看快捷键');
    }
    listen(heat,'click',()=>{
      tracking=!tracking;guide=false;counts.clear();
      heat.setAttribute('aria-pressed',String(tracking));
      repaintKeys();
      if(tracking)setView('top');else showHint();
      canvas.focus({preventScroll:true});
    });
    function setView(name){
      const closeUp=name==='switch';
      const changeScale=closeUp!==model.switchGroup.visible;
      mode=name;
      Object.assign(target,views[name]);
      if(name==='screen')Object.assign(target,{x:moduleCenter.x,y:moduleCenter.y,z:moduleCenter.z});
      if(changeScale){
        // Switch instantly between millimetre-scale and full-board framing.
        Object.assign(pose,target);
        for(const layer of layers.values())layer.visible=!closeUp;
        model.switchGroup.visible=closeUp;
        if(closeUp&&!switchShadow){
          switchShadow=texture(T,128,128,ctx=>{
            const shade=ctx.createRadialGradient(64,64,0,64,64,64);
            shade.addColorStop(0,'#090c20');
            shade.addColorStop(1,'#090c2000');
            ctx.fillStyle=shade;ctx.fillRect(0,0,128,128);
          });
          disposables.add(switchShadow);
        }
        ground.material.map=closeUp?switchShadow:boardShadow;
        ground.position.y=closeUp?-8.15:-29;
        ground.scale.set(closeUp ? .067 : 1,closeUp ? .134 : 1,1);
        heldSwitch=false;switchUntil=0;
        model.slider.position.y=0;
      }
      if(closeUp)canvas.focus({preventScroll:true});
      pose.yaw-=Math.round((pose.yaw-target.yaw)/(2*Math.PI))*2*Math.PI;
      for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.view===name));
      showHint();request();
    }
    function setColor(code){
      const [shell,cap,legend,plate]=colors[code];
      materials.shell.color.set(shell);materials.edge.color.set(shell);
      materials.plate.color.set(plate);materials.cap.color.set(cap);
      materials.stem.color.set({silver:'#e3e8f8',graphite:'#81879a',blue:'#8bcfe8',pink:'#ffc0ce'}[code]);
      materials.waist.color.set(shell).multiplyScalar(.67);
      materials.engraving.color.set(shell).multiplyScalar(.28);
      materials.enamel.color.set(shell).multiplyScalar(.43);
      materials.satin.color.set(shell).multiplyScalar(.71);
      materials.insert.color.set(plate).lerp(new T.Color('#eff0f4'),.55);
      ink.color.set(legend);
      for(const button of colorButtons)button.setAttribute('aria-pressed',String(button.dataset.color===code));
      request();
    }
    function zoom(factor){target.zoom=clamp(target.zoom*factor,.55,mode==='switch'?3.1:9);request();}
    for(const button of viewButtons)listen(button,'click',()=>setView(button.dataset.view));
    for(const button of colorButtons)listen(button,'click',()=>{
      setColor(button.dataset.color);
      if(mode==='switch')canvas.focus({preventScroll:true});
      try{localStorage.setItem('rainy-3d-color',button.dataset.color);}catch{/* Optional preference. */}
    });
    listen($('in'),'click',()=>zoom(1.22));
    listen($('out'),'click',()=>zoom(1/1.22));
    listen($('reset'),'click',()=>setView('default'));
    listen(canvas,'wheel',event=>{
      event.preventDefault();
      zoom(Math.exp(-clamp(event.deltaY*(event.deltaMode?16:1),-180,180)*.00155));
    },{passive:false});

    function press(key,held){
      if(!key)return;
      const state=presses.get(key)||{value:0};
      state.held=held;state.until=performance.now()+130;
      presses.set(key,state);key.material=pressed;
      if(tracking){
        counts.set(key,(counts.get(key)||0)+1);
      }else if(!held){
        if(key.name==='Fn'){
          guide=!guide;
          repaintKeys();
          showHint();
        }else{
          const row=action(key);
          if(row){
            const text=[...row.querySelectorAll('.manual-action')].map(line=>[...line.children].map(item=>item.textContent).join(' ')).join('  /  ');
            hint.textContent='Fn + '+row.dataset.key+'  ·  '+text;
          }else showHint();
        }
      }
      request();
    }
    function liftAll(){
      heldSwitch=false;
      for(const state of presses.values())state.held=false;
      request();
    }
    // Only transient, physical key codes reach the animation. Never capture text or talk to HID.
    listen(dialog,'keydown',event=>{
      if(event.target===select||event.isComposing||event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.key==='Escape')return;
      if(mode==='switch'){
        if(event.target===canvas&&event.code==='Space'){
          event.preventDefault();heldSwitch=true;request();
        }
        return;
      }
      if(event.target===canvas&&['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code))event.preventDefault();
      press(keys.get(event.code),true);
    });
    listen(dialog,'keyup',event=>{
      if(event.code==='Space'&&heldSwitch){heldSwitch=false;request();}
      const state=presses.get(keys.get(event.code));
      if(state){state.held=false;request();}
    });
    listen(window,'blur',liftAll);
    listen(dialog,'focusout',liftAll);

    const ray=new T.Raycaster(),pointers=new Map();
    const hits=[...keys.values(),model.bezel];
    let moved=false;
    function hit(event){
      const rect=canvas.getBoundingClientRect();
      ray.setFromCamera({x:2*(event.clientX-rect.left)/rect.width-1,y:1-2*(event.clientY-rect.top)/rect.height},camera);
      if(mode==='switch'){
        if(ray.intersectObject(model.switchGroup,true).length){switchUntil=performance.now()+160;request();}
        return;
      }
      const obj=ray.intersectObjects(hits,false)[0]?.object;
      if(obj===model.bezel)setView('screen');
      else if(obj)press(obj,false);
    }
    listen(canvas,'pointerdown',event=>{
      if(event.button!==0)return;
      canvas.focus({preventScroll:true});
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      moved=pointers.size>1;
    });
    listen(canvas,'pointermove',event=>{
      const prev=pointers.get(event.pointerId);
      if(!prev)return;
      const x=event.clientX,y=event.clientY,dx=x-prev.x,dy=y-prev.y;
      if(!moved&&Math.hypot(dx,dy)<4)return;
      moved=true;
      if(pointers.size===1){
        target.yaw-=dx*.009;
        target.pitch=clamp(target.pitch+dy*.009,-1.569,1.569);
        request();
      }else if(pointers.size===2){
        const other=[...pointers.values()].find(p=>p!==prev);
        const d=Math.hypot(prev.x-other.x,prev.y-other.y);
        if(d>0)zoom(Math.hypot(x-other.x,y-other.y)/d);
      }
      prev.x=x;prev.y=y;
    });
    listen(canvas,'pointerup',event=>{
      if(pointers.delete(event.pointerId)&&!moved&&(mode==='switch'||pose.pitch>0))hit(event);
    });
    listen(canvas,'lostpointercapture',event=>pointers.delete(event.pointerId));

    // Only approved catalog artwork is exposed here. The flash selection is read-only.
    function showCover(entry){
      if(image)image.src='';
      const current=image=new Image();
      current.onload=()=>{
        if(signal.aborted||image!==current)return;
        themeMap?.dispose();themeMap=new T.Texture(current);
        themeMap.encoding=T.sRGBEncoding;themeMap.anisotropy=4;themeMap.needsUpdate=true;
        display.material.map=themeMap;request();
        if(mode==='screen')showHint();
      };
      current.onerror=()=>{
        if(signal.aborted||image!==current)return;
        themeMap?.dispose();themeMap=null;display.material.map=idle;
        hint.textContent='主题封面加载失败';request();
      };
      current.src=entry.cover;
    }
    let entries=[];
    const ips=$('ips');
    ips.append(new Option('Rainy75 V2','idle',true,true));
    $('themes').hidden=false;
    listen(select,'change',()=>{
      const value=select.value;
      const lcd=value!=='matrix'&&value!=='plate';
      if(!lcd&&!accessory)accessory=accessories(T,model,cloud);
      accessory?.(value);
      display.visible=materials.screen.visible=lcd;
      model.bezel.material=lcd?materials.glass:materials.edge;
      moduleButton.textContent=lcd?'彩屏':'模组';
      if(lcd&&entries[Number(value)])showCover(entries[Number(value)]);
      setView('screen');
    });
    async function populateThemes(){
      const results=await window.RainyCatalog.previews(signal);
      if(signal.aborted||!results.length)return;
      entries=results;
      const selected=window.RainyFirmwareSource.getSelection()?.sha256;
      const initial=Math.max(0,entries.findIndex(item=>item.hash===selected));
      const current=select.value;
      ips.replaceChildren(...entries.map((entry,index)=>{
        const option=new Option(entry.name,String(index));option.setAttribute('data-no-i18n','');return option;
      }));
      if(current==='idle'){
        select.value=String(initial);showCover(entries[initial]);
      }else select.value=current;
    }
    let preference;
    try{preference=localStorage.getItem('rainy-3d-color');}catch{/* Storage may be blocked. */}
    setColor(Object.hasOwn(colors,preference)?preference:'silver');setView('default');resize();
    canvas.focus({preventScroll:true});
    populateThemes().catch(()=>{ /* An unavailable catalog leaves the built-in cloud on screen. */ });
  }
  window.RainyViewer={mount};
})();
