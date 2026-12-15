/* Fittings made to the original rig's dimensions. +Y follows the handle,
 * -Z is the belly of the landing net. All lengths are world units. */
RT.gear=(()=>{
  const T=THREE, tau=Math.PI*2;
  const finish=(color,metalness=.04,roughness=.52)=>new T.MeshStandardMaterial({color,metalness,roughness});
  function fit(p,g,m,x,y,z,rx=0,ry=0,rz=0){
    const o=new T.Mesh(g,m); o.position.set(x,y,z);o.rotation.set(rx,ry,rz);p.add(o);return o;
  }
  const band=(p,m,r,y,len=.024)=>fit(p,new T.CylinderGeometry(r,r,len,20),m,0,y,0);
  function bowl(pivot,head){
    const brass=finish(0xe4b66a,.46,.27),leather=finish(0x33251d,.03,.87);
    const silver=finish(0xc5d6d8,.55,.24), thread=finish(0x146462);
    fit(head,new T.TorusGeometry(.42,.021,12,64),silver,0,0,0);
    fit(head,new T.TorusGeometry(.42,.008,8,64),brass,0,0,.019);
    for(const y of [.07,.38,.48,1.37,1.48])band(pivot,brass,y<.4?.036:.027,y);
    band(pivot,leather,.032,1.43,.078);
    for(let j=0;j<10;j++)band(pivot,thread,.036,.1+.027*j,.004);
    // Diamond knotwork in two opposite spirals on a rounded, deep pouch.
    // Shared vertex buffers, open holes and a bound hem instead of alpha film.
    const pts=[],knots=[],n=32,rows=14;
    function point(i,j){
      const d=j/rows, t=i*tau/n;
      const radius=.417*Math.sqrt(Math.max(0,1-d*d))*(1-.025*Math.sin(8*t)*d);
      return [radius*Math.cos(t),radius*Math.sin(t),-.75*d];
    }
    for(let j=0;j<rows;j++)for(let i=0;i<n;i++){
      const a=i+.5*(j%2);
      pts.push(...point(a,j),...point(a+.5,j+1),...point(a,j),...point(a-.5,j+1));
      if(!j)knots.push(...point(i,0),...point(i,-.42));
    }
    for(const data of [pts,knots]){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(data,3));
      const mesh=new T.LineSegments(g,new T.LineBasicMaterial({color:data===pts?0xc6dacf:0x533019,
        transparent:true,opacity:data===pts ? .56:.78,depthWrite:false}));
      mesh.renderOrder=-3; // allow the water to tint the submerged pouch
      head.add(mesh);
    }
    for(let j=1;j<4;j++){
      const z=-j*.18;
      fit(head,new T.TorusGeometry(.417*Math.sqrt(1-z*z/.5625),.003,5,44),thread,0,0,z);
    }
    band(pivot,brass,.041,1.49,.115);
    for(const s of [-1,1]){
      const path=new T.CatmullRomCurve3([[0,1.45],[.05*s,1.5],[.18*s,1.54]].map(([x,y])=>new T.Vector3(x,y,0)));
      fit(pivot,new T.TubeGeometry(path,9,.014,7,false),silver,0,0,0);
    }
    // Beads gather on the lower binding before falling away on lift.
    const drops=new T.InstancedMesh(new T.SphereGeometry(.009,6,4),new T.MeshBasicMaterial({color:0xe0fcff,transparent:true,opacity:.84}),12);
    drops.visible=false;head.add(drops);
    const marker=new T.Object3D(),inverse=new T.Matrix4();
    const origins=Array.from({length:drops.count},()=>new T.Vector3());
    drops.renderOrder=-3;drops.frustumCulled=false;
    let elapsed=1,wet=false;
    return (dip,dt)=>{
      if(dip>.55){wet=true;elapsed=0}
      if(dip<.42&&wet)wet=false;
      drops.visible=!wet&&elapsed<.95&&!RT.v2.reduced();
      if(!drops.visible)return;
      const before=elapsed;
      elapsed+=dt;
      head.updateWorldMatrix(true,false);
      inverse.copy(head.matrixWorld).invert();
      for(let i=0;i<drops.count;i++){
        const at=.04*i,age=elapsed-at;
        // Once a drop separates from the rising bag it falls independently
        // of the net and the moving camera.
        if(before<=at && elapsed>=at)origins[i].set(.19*Math.sin(i*5),.19*Math.cos(i*5),-.67).applyMatrix4(head.matrixWorld);
        marker.position.copy(origins[i]);
        marker.position.y-=9.81*age*age;
        const size=age<0||marker.position.y<=0?0:Math.max(0,1.36-age*2.3);
        marker.position.applyMatrix4(inverse);
        marker.scale.setScalar(size);
        marker.updateMatrix();drops.setMatrixAt(i,marker.matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    };
  }
  // Pack rigid fittings per moving piece. Colour changes cost vertices,
  // not a separate draw for every thread, fastener and strand of braid.
  function pack(parent){
    const parts=parent.children.filter(o=>o.isMesh&&!o.material.map);
    if(parts.length<2)return;
    const idx=[],pos=[],normal=[],col=[],v=new T.Vector3(),m=new T.Matrix3();
    for(const mesh of parts){
      const a=mesh.geometry.attributes,c=mesh.material.color,base=pos.length/3;
      mesh.updateMatrix();m.getNormalMatrix(mesh.matrix);
      for(let i=0;i<a.position.count;i++){
        v.fromBufferAttribute(a.position,i).applyMatrix4(mesh.matrix);pos.push(v.x,v.y,v.z);
        v.fromBufferAttribute(a.normal,i).applyNormalMatrix(m);normal.push(v.x,v.y,v.z);
        col.push(c.r,c.g,c.b);
      }
      for(const j of mesh.geometry.index.array)idx.push(base+j);
      parent.remove(mesh);mesh.geometry.dispose();
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(idx);
    for(const [key,arr] of [['position',pos],['normal',normal],['color',col]]){
      geo.setAttribute(key,new T.Float32BufferAttribute(arr,3));
    }
    parent.add(new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.31,metalness:.41})));
  }
  function trim(g,look,blank,metal,wrap){
    const cos=Math.cos;
    const u=g.userData, pi=Math.PI;
    const cane=look.blank==='#c2925c',pro=look.blank==='#c6c9d2',fiber=look.blank==='#2f74d8';
    const trim=finish(pro?0xf5bf59:cane?0xe6b76f:fiber?0xbad9ff:0xff9a4c);
    const graphite=finish(0x14222d),enamel=finish(cane?0x78342a:fiber?0x104787:pro?0x182431:0x373049);
    const nickel=finish(0xdbe7df),rubber=finish(0x172024),braid=finish(cane?0xd5c59a:fiber?0x69d6cf:pro?0xe7cd71:0xec944f);
    function group(p,name,x=0,y=0,z=0){
      const o=new T.Group();o.position.set(x,y,z);o.name=name;p.add(o);return o;
    }
    function lathe(p,m,points){
      return fit(p,new T.LatheGeometry(points.map(v=>new T.Vector2(...v)),36),m,0,0,0);
    }
    function pipe(p,m,r,points,n=15){
      const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
      return fit(p,new T.TubeGeometry(path,n,r,7,false),m,0,0,0);
    }
    function axle(p,m,x,y,z,r,L,sides=24){
      return fit(p,new T.CylinderGeometry(r,r,L,sides),m,x,y,z,0,0,pi/2);
    }
    function oval(p,m,x,y,z,w,h,d){
      const o=fit(p,new T.SphereGeometry(1,24,16),m,x,y,z);
      o.scale.set(w,h,d);return o;
    }
    // Cork flecks or stippled EVA foam. The atlas is deterministic.
    const grain=new Uint8Array(128*256*4);
    let seed=4407;
    for(let j=0;j<256;j++)for(let i=0;i<128;i++){
      seed=(seed*16807)%2147483647;
      const n=seed/2147483647,k=4*(128*j+i);
      const v=look.cork?236-10*cos(j*.22)-n*20-(n<.05?112:0):223+27*n;
      grain[k]=grain[k+1]=grain[k+2]=v;grain[k+3]=255;
    }
    const map=new T.DataTexture(grain,128,256);map.generateMipmaps=true;
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
    const cork=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.00043,color:look.grip||0xcc9e6e,roughness:.86});
    const grip=group(g,'Reel seat');
    lathe(grip,cork,[[.001,-.877],[.067,-.875],[.075,-.841],[.067,-.797],[.056,-.66],[.055,-.517],
      [.061,-.438],[.064,-.416],[.054,-.391],[0,-.39]]);
    lathe(grip,cork,[[0,-.088],[.055,-.087],[.061,-.073],[.066,-.045],[.064,.04],[.055,.121],[.05,.146],[0,.15]]);
    lathe(grip,graphite,[[0,-.902],[.052,-.902],[.074,-.882],[.076,-.862],[.068,-.842],[0,-.842]]);
    band(grip,enamel,.052,-.24,.33);
    for(const [y,r] of [[-.858,.076],[-.416,.065],[-.37,.06],[-.29,.061],[-.126,.061],[.137,.054],[.155,.043]]){
      band(grip,trim,r,y,.012);
    }
    for(let i=0;i<8;i++)band(grip,i%2?metal:graphite,.059,-.357+i*.008,.007);
    for(let i=0;i<4;i++)band(grip,wrap,.061,-.16+i*.008,.006);
    if(!look.cork)for(let i=0;i<11;i++)band(grip,rubber,.057,-.66+i*.017,.004);
    // The casting foot sits between the two ferrules. A swept stem carries
    // the gearbox below the blank, on the same side as the ceramic guides.
    const reel=u.reel=group(g,'Spinning reel',0,-.19,-.265);
    fit(reel,new T.BoxGeometry(.065,.20,.019),enamel,0,-.018,.209);
    for(const y of [-.112,.066]){
      fit(reel,new T.BoxGeometry(.078,.037,.023),metal,0,y,.209);
      axle(reel,trim,0,y,.208,.012,.081);
    }
    pipe(reel,graphite,.034,[[0,.021,.205],[0,-.009,.17],[0,-.071,.11],[0,-.045,.061],[0,0,.021]]);
    for(const s of [-1,1])pipe(reel,trim,.006,[[s*.027,.022,.206],[s*.031,-.014,.165],[s*.027,-.08,.11],[s*.03,-.04,.058]]);
    oval(reel,enamel,0,-.014,0,.098,.143,.104);
    oval(reel,metal,0,-.067,-.002,.088,.11,.081);
    oval(reel,graphite,0,-.151,.005,.053,.036,.048);
    for(const s of [-1,1]){
      axle(reel,metal,s*.081,0,0,.076,.028);
      axle(reel,trim,s*.099,0,0,.064,.012);
      axle(reel,graphite,s*.109,0,0,.052,.014);
      axle(reel,nickel,s*.119,0,0,.033,.016,8);
      for(let i=0;i<5;i++)axle(reel,graphite,s*.106,.06*cos(i*tau/5),.06*Math.sin(i*tau/5),.005,.009,6);
    }
    const crank=u.crank=group(reel,'Drive handle',-.127,0,0);
    axle(crank,graphite,-.034,0,0,.023,.077);
    pipe(crank,trim,.017,[[-.069,0,0],[-.08,.033,0],[-.086,.106,.021],[-.095,.167,.025]]);
    axle(crank,metal,-.095,.163,.025,.026,.05);
    const knob=group(crank,'Free grip',-.158,.163,.025);
    axle(knob,nickel,0,0,0,.017,.107);
    oval(knob,rubber,-.009,0,0,.055,.048,.028);
    axle(knob,trim,-.058,0,0,.021,.008);
    axle(knob,enamel,-.065,0,0,.013,.008,6);
    // Fixed axle, oscillating spool and rotating bail are separate assemblies.
    band(reel,nickel,.019,.165,.218);
    const rotor=u.rotor=group(reel,'Rotor',0,.128,0);
    lathe(rotor,metal,[[0,-.047],[.083,-.044],[.103,-.032],[.12,.004],[.116,.015],[.087,.017],[0,.013]]);
    band(rotor,graphite,.116,.016,.018);band(rotor,trim,.118,.024,.007);
    for(const s of [-1,1]){
      pipe(rotor,enamel,.022,[[s*.077,-.014,0],[s*.126,.014,0],[s*.143,.074,0],[s*.144,.143,0]]);
      pipe(rotor,trim,.005,[[s*.103,-.024,0],[s*.145,.015,0],[s*.164,.08,0],[s*.164,.139,0]]);
      axle(rotor,metal,s*.145,.14,0,.034,.043);
      axle(rotor,graphite,s*.171,.14,0,.019,.012);
      axle(rotor,nickel,s*.178,.14,0,.011,.006,6);
    }
    const bail=u.bail=group(rotor,'Bail hinge',0,.14,0);
    pipe(bail,nickel,.006,[[.147,0,0],[.14,.066,-.012],[.077,.119,-.014],[0,.136,0],[-.086,.119,.008],[-.143,.065,0],[-.149,.02,0]],32);
    pipe(bail,graphite,.014,[[.146,0,0],[.14,.026,0],[.134,.057,-.01]]);
    axle(bail,trim,.133,.054,-.009,.016,.038);
    const roller=u.roller=group(bail,'Line roller',.133,.054,-.025);
    const spool=u.spool=group(reel,'Line spool',0,.226,0);
    lathe(spool,graphite,[[0,-.077],[.109,-.075],[.113,-.071],[.113,-.025],[.102,-.017],[.088,-.007],[.088,.068],[0,.068]]);
    band(spool,trim,.115,-.066,.012);band(spool,metal,.116,-.034,.024);
    band(spool,trim,.118,-.018,.008);
    band(spool,braid,.099,.026,.083);
    for(let i=0;i<17;i++)band(spool,i%3?braid:nickel,.1002,-.013+i*.0048,.0015);
    for(let i=0;i<18;i++){
      const a=tau*i/18;
      oval(spool,graphite,.116*Math.sin(a),-.034,.116*cos(a),.008,.008,.008);
    }
    lathe(spool,trim,[[0,.061],[.105,.061],[.117,.068],[.117,.073],[.113,.077],[.091,.081],[0,.081]]);
    band(spool,metal,.097,.081,.006);
    lathe(spool,enamel,[[0,.08],[.078,.08],[.071,.088],[.062,.096],[0,.096]]);
    band(spool,trim,.055,.096,.007);
    band(spool,graphite,.046,.102,.008);
    for(const s of [-1,1]){
      oval(spool,rubber,s*.026,.11,0,.033,.014,.016);
      axle(spool,trim,s*.042,.112,0,.012,.008);
    }
    band(spool,metal,.018,.108,.015);
    fit(spool,new T.CylinderGeometry(.011,.011,.006,6),trim,0,.117,0);
    for(const p of [grip,reel,crank,knob,rotor,spool,bail])pack(p);
    for(let i=0;i<7;i++){
      const p=u.segs[i],r=.0325-i*.00365,h=.056-i*.0056;
      band(p,wrap,r,.285,.061);band(p,trim,r+.001,.248,.01);band(p,trim,r+.001,.321,.009);
      for(const y of [.259,.31])band(p,enamel,r+.0003,y,.003);
      if(cane)band(p,trim,r-.0004,.053,.017);
      const y=i===6?.44:.348,z=-r-h-(i===6?.009:.023);
      p.userData.eye=group(p,'Guide '+(i+1),0,y,z);
      fit(p,new T.TorusGeometry(h,.006,7,24),metal,0,y,z,pi/2);
      fit(p,new T.TorusGeometry(h-.005,.004,6,24),graphite,0,y,z,pi/2);
      for(const s of [-1,1])pipe(p,metal,.0045,[[s*r*.44,.26,-r*.85],[s*r*.62,.305,-r],
        [s*h*.75,y-.02,z+h*.77],[s*h*.86,y,z+h*.51]],7);
      const a=group(p,'Guide assembly');
      for(const o of [...p.children].slice(1))if(o.isMesh)a.add(o);
      pack(a);
    }
    // The ceramic tip-top is the exit for the cast and the running line.
    u.tipEye=u.segs.at(-1).userData.eye;
    const attr=new T.BufferAttribute(new Float32Array((2+u.segs.length)*3),3);
    const line=new T.Line(new T.BufferGeometry().setAttribute('position',attr),new T.LineBasicMaterial({color:0xd5eadc}));
    line.name='Running line';line.frustumCulled=false;g.add(line);
    const v=new T.Vector3(),inverse=new T.Matrix4();
    function point(i,o,x=0,y=0,z=0){
      v.set(x,y,z).applyMatrix4(o.matrixWorld).applyMatrix4(inverse);
      attr.setXYZ(i,v.x,v.y,v.z);
    }
    let phase=0,drag=0;
    u.thread=(rate,dt,casting=false)=>{
      // Even a broken rig keeps the spool threaded through its guides.
      line.visible=true;
      if(!RT.v2.reduced()){
        if(rate>0&&!casting)phase+=rate*dt*7.2;
        if(rate<0)drag+=dt*rate*14;
        bail.rotation.x+=((casting?-1.28:0)-bail.rotation.x)*(1-Math.exp(-21*dt));
      }
      crank.rotation.x=phase;knob.rotation.x=-phase;
      rotor.rotation.y=-phase*5;
      spool.position.y=.226+.021*Math.sin(phase*2);
      spool.rotation.y=drag;
      g.updateWorldMatrix(true,true);inverse.copy(g.matrixWorld).invert();
      const a=casting?0:rotor.rotation.y+.62;
      point(0,spool,.1*cos(a-drag),.031,-.1*Math.sin(a-drag));
      if(casting)point(1,spool,.112,.076,0);else point(1,roller);
      for(let i=0;i<u.segs.length;i++)point(i+2,u.segs[i].userData.eye);
      attr.needsUpdate=true;
    };
    u.thread(0,0);
  }
  return {bowl,trim};
})();
