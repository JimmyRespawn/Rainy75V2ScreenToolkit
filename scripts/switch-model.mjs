// Original five-pin switch study, in mm. Y is the plunger axis and the
// locating flange sits on top of the keyboard's plate at Y = -1.1.
export const switchPalette={
  switch:0xe5e7ef, switchBase:0xd4d8e3, switchInset:0x767f98,
  switchLens:0xffffff, stem:0xffffff, brass:0xe2ac61
};

export function switchParts(T,outline){
  const batches=new Map();
  function add(finish,geometry,x=0,y=0,z=0){
    if(!batches.has(finish))batches.set(finish,[]);
    batches.get(finish).push(geometry.translate(x,y,z));
  }

  // Separate rings preserve the tooling lines between the sloped faces.
  // A profile can turn back down inside itself to form an open guide bore.
  function mould(rings,closed=true,segments=3){
    const contours=rings.map(([w,d,r,y])=>outline(w,d,r,0,0,segments).map(([x,z])=>[x,y,z]));
    const coords=[],indices=[],n=contours[0].length;
    for(let k=1;k<contours.length;k++){
      const offset=coords.length/3;
      coords.push(...contours[k-1].flat(),...contours[k].flat());
      for(let i=0;i<n;i++){
        const a=offset+i,b=offset+(i+1)%n;
        indices.push(a,a+n,b,b,a+n,b+n);
      }
    }
    if(closed){
      const offset=coords.length/3;
      coords.push(...contours[0].flat(),...contours.at(-1).flat());
      for(let i=1;i<n-1;i++)indices.push(offset,offset+i,offset+i+1,offset+n,offset+n+i+1,offset+n+i);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    g.setIndex(indices);g.computeVertexNormals();
    return g;
  }
  function block(finish,x,y,z,w,h,d){
    add(finish,new T.BoxGeometry(w,h,d),x,y,z);
  }
  function boss(finish,x,z,lo,hi,base,top,segments=16){
    add(finish,new T.CylinderGeometry(top,base,hi-lo,segments),x,(lo+hi)/2,z);
  }

  // The housing is hollow all the way down to the slider stop.
  add('switch',mould([
    [15.42,15.42,.76,-.95],[15.55,15.55,.83,-.84],[15.55,15.55,.83,-.5],
    [14.15,14.15,.92,.35],[13.72,13.72,.99,.45],[11.45,11.12,1.2,3.63],
    [11.12,10.8,1.12,3.91],[10.64,10.32,1,4.02],[6.65,6.1,.81,4.02],
    [6.4,5.85,.72,4.15],[5.95,5.4,.61,4.15],[5.7,5.15,.51,4],
    [5.7,5.15,.51,-.95],[15.42,15.42,.76,-.95]
  ],false,5));
  add('switchInset',mould([
    [5.69,5.14,.50,-.88],[5.69,5.14,.50,3.97],[5.48,4.93,.43,3.97],
    [5.48,4.93,.43,-.88],[5.69,5.14,.50,-.88]
  ],false));
  add('switchBase',mould([
    [12.5,12.45,.57,-4.17],[13.42,13.35,.68,-3.55],[13.68,13.62,.7,-1.32],
    [14.4,14.38,.79,-1.15],[14.4,14.38,.79,-1.08]
  ]));
  add('switchInset',mould([[14.22,14.22,.77,-1.09],[14.22,14.22,.77,-.94]]));

  // Two retaining frames on either side with a recessed opening and snap lip.
  for(const side of [-1,1]){
    for(const z of [-3.86,3.86]){
      block('switchInset',side*6.78,-2.05,z,.19,1.46,1.86);
      for(const end of [-1,1])block('switch',side*7.02,-1.96,z+end*1.10,.59,2.46,.46);
      block('switch',side*7.02,-3.11,z,.59,.55,2.65);
      block('switchBase',side*7.01,-2.47,z,.46,.58,1.70);
      block('switch',side*6.75,.5,z,.65,1.14,2.61);
    }
    // Plate tabs and moulded stiffeners on the front and rear flats.
    block('switchInset',0,-2.29,side*6.77,5.06,1.73,.15);
    add('switchBase',mould([[4.18,.5,.14,-3.64],[4.54,1.13,.22,-2.41],
      [4.54,1.13,.22,-2.12],[4.29,.41,.14,-2.02]],true,1),0,0,6.96*side);
    for(const x of [-5.12,5.12])block('switchBase',x,-2.40,side*6.76,.64,2.24,.48);
    for(const x of [-3.57,3.57]){
      const rib=new T.BoxGeometry(.4,3.53,.49).rotateX(-side*.38);
      add('switch',rib,x,2.03,side*6.5);
    }
  }
  // Frosted light pipe and its three optical flutes.
  const lens=mould([[4.84,.91,.23,-.26],[4.64,1,.24,2.52],[4.26,.8,.18,2.76]],true,2);
  add('switchLens',lens.rotateX(-.38),0,.34,6.98);
  for(const x of [-1.25,0,1.25]){
    add('switchLens',new T.BoxGeometry(.17,2.15,.17).rotateX(-.38),x,1.48,7.02);
  }

  // The entire cruciform and its collar share a single moving mesh.
  add('stem',mould([[5.2,4.64,.39,.28],[5.20,4.64,.39,4.22],[4.91,4.36,.31,4.4]]));
  const cross=new T.Shape([[-.61,-2.04],[.61,-2.04],[.61,-.61],[2.04,-.61],
    [2.04,.61],[.61,.61],[.61,2.04],[-.61,2.04],[-.61,.61],[-2.04,.61],
    [-2.04,-.61],[-.61,-.61]].map(([x,y])=>new T.Vector2(x,y)));
  const post=new T.ExtrudeGeometry(cross,{depth:3.42,bevelThickness:.13,bevelSize:.11,
    bevelOffset:-.11,bevelSegments:1});
  add('stem',post.rotateX(-Math.PI/2),0,4.44,0);

  // Three plastic locating posts and two staggered, tapered metal contacts.
  boss('switchBase',0,0,-4.42,-4.11,2.24,2.32,24);
  boss('switchBase',0,0,-7.08,-4.41,1.84,1.94,24);
  boss('switchBase',0,0,-7.39,-7.08,1.51,1.84,24);
  boss('switchInset',0,0,-7.41,-7.38,.96,.96,20);
  for(const x of [-5.08,5.08]){
    boss('switchBase',x,0,-7.04,-4.12,.75,.84);
    boss('switchBase',x,0,-7.4,-7.04,.47,.75);
  }
  for(const [x,z] of [[-3.81,-2.54],[2.54,-5.08]]){
    block('switchInset',x,-4.17,z,1.6,.12,.99);
    add('brass',mould([[.44,.18,.07,-7.85],[.83,.29,.09,-7.51],
      [.83,.29,.09,-4.78],[1.15,.38,.11,-4.59],[1.15,.38,.11,-4.14]],true,1),x,0,z);
  }

  // One draw per finish across all 79 switches, preserving sharp normals.
  return Array.from(batches,([finish,pieces])=>{
    const positions=[],normals=[],indices=[];
    for(const g of pieces){
      const offset=positions.length/3;
      positions.push(...g.attributes.position.array);normals.push(...g.attributes.normal.array);
      if(g.index)for(const index of g.index.array)indices.push(offset+index);
      else for(let i=0;i<g.attributes.position.count;i++)indices.push(offset+i);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geometry.setIndex(indices);
    return {geometry,finish};
  });
}
