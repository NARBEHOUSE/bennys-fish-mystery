/* Submerged research station. Built once for all visits. The animals use
   the same rig as the logbook. The mouth remains the pivot of the handover. */
RT.trench=(()=>{
  const T=THREE,V=T.Vector3,sin=Math.sin,cos=Math.cos,lerp=T.MathUtils.lerp;
  const g=new T.Group(), station=new T.Group(),school=[],young=[];
  const local=new T.PointLight(0xffd292,9,8,2);
  const material=new T.MeshStandardMaterial({color:0x244746,roughness:.91});
  const dark=new T.MeshStandardMaterial({color:0x123336,roughness:1});
  const timber=new T.BoxGeometry(1,1,1);
  const motes=new T.BufferGeometry(),pts=[];
  let rng=913491;
  const random=()=>((rng=(rng*1664525+1013904223)>>>0)/4294967296);
  let setup=false,scene,head,bell,watch,kind,surface,fill,rim,hemisphere,prev=-1,phase=0;
  function beam(x,y,z,w,h,d,rot=0,m=material){
    const b=new T.Mesh(timber,m);b.position.set(x,y,z);b.rotation.z=rot;
    b.scale.set(w,h,d);station.add(b);
  }
  function ruin(){
    // A collapsed pier, broken roof line and ladder in the drowned station.
    for(let i=0;i<8;i++){
      beam(-5+i*1.36,-2.95,-.12,.29,5+random(),.33,(random()-.5)*.13);
      beam(-5+i*1.36,-.44,.15,1.31,.24,1.82,-.05*random());
    }
    beam(-1,1.1,0,4.7,3.15,.2,0,dark);
    for(let i=-2;i<3;i++)beam(-1+i*1.16,1.2,.42,.18,3.23,.15);
    beam(-1,.7,.49,4.8,.18,.16);beam(-1,2.33,.4,4.8,.19,.16);
    beam(-2.49,3.05,.1,3.53,.35,2.35,.34);
    beam(.52,3.06,.1,3.45,.34,2.32,-.34);
    beam(.48,3.65,0,.55,1.83,.54);
    beam(-2.18,1.15,.68,3.28,.16,.13,.78);
    for(const x of [2.8,3.7])beam(x,-1.62,1.12,.11,4.62,.13);
    for(let i=0;i<8;i++)beam(3.25,-3.63+i*.56,1.25,.92,.084,.12);
    for(const sign of [-1,1])for(let i=0;i<12;i++){
      const h=.8+random()*2.3;
      beam(sign*(2.8+random()*4.9),-2.77,1+random(),.03+random()*.093,h,.04,sign*(random()-.57)*.92);
    }
    station.position.set(-3.65,-2.41,-6.7);station.rotation.z=-.13;station.rotation.y=.43;
    g.add(station);
  }
  function init(args){
    ({scene,sun:fill,rim,field:surface,hemisphere}=args);
    scene.fog=new T.FogExp2(0x053542,.078);
    ruin();
    for(let i=0;i<490;i++)pts.push((random()-.5)*20,random()*8-4,-5.6+random()*9);
    motes.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    const snow=new T.Points(motes,new T.PointsMaterial({size:.018,transparent:true,opacity:.35,color:0xc2fff4,depthWrite:false}));
    snow.name='Silt';g.add(snow);
    head=RT.catches.fish('barnaby',5.75);g.add(head);
    bell=RT.catches.item('warden_bell',.85);g.add(bell);
    watch=RT.catches.item('railroad_watch',1.42);g.add(watch);
    for(let i=0;i<12;i++){
      const f=RT.catches.fish(i%3?'golden_shiner':'minnow',.22+random()*.26,true);
      school.push(f);g.add(f);
    }
    for(let i=0;i<2;i++){const f=RT.catches.fish('sterlet',i?.98:1.18);young.push(f);g.add(f)}
    g.add(local);setup=true;
  }
  function open(args,k){
    if(!setup)init(args);
    scene.add(g);kind=k;prev=-1;phase=0;
    bell.visible=k==='bell';watch.visible=k==='spring';
    surface.material.uniforms.trench.value=1;
    return head;
  }
  function close(){
    if(!setup||!g.parent)return;
    scene.remove(g);scene.fog=null;
    fill.intensity=2.8;rim.intensity=3.2;hemisphere.intensity=1.8;
    surface.material.uniforms.trench.value=0;
    surface.material.uniforms.gleam.value=0;
  }
  const sonar=[
    [-3,-.52,-8,-.92,.05,.11],[-2.4,-.21,-6,-.84,.09,.13],[-1.8,-.27,-4,-.81,.06,.17],
    [-1,-.19,-3.1,-.66,.03,.24],[.51,.05,-2.1,-.47,.09,.41],[2.32,.23,.42,-.48,.035,1],[2.85,.17,-.5,.72,-.08,.57]
  ];
  const pass=[
    // Keep nudging forward as the cord changes hands. The bell rises
    // independently, leaving Barnaby free to turn and dive after the fry.
    [1.1,.44,-.69,-.53,.055,.88],[1.37,.42,1.36,-.39,.01,1],[1.53,.36,1.19,-.19,.012,.9],
    [1.63,.43,1.03,-.01,.03,.83],[2.07,-.12,-1.6,.96,-.21,.69],[2.45,-.72,-6,1.53,-.32,.41]
  ];
  const spring=[
    [-2,-.3,-8,-.61,0,.06],[-1,-.5,-7,-.64,0,.1],[-.41,.32,-5,-.47,.03,.26],
    [1.56,.51,-1.24,-.51,.062,.87],[2.57,.64,-.61,-.23,.05,1]
  ];
  const pos=new V(),bellPos=new V(),schoolPos=new V();
  const temp=new V();
  let wasPaused=false;
  // The mouth is local +X. While the school changes depth its actual
  // displacement includes the approach to the new loop. At a cut or in
  // a still frame use the tangent of the loop instead of that jump.
  function glide(fish,blend,dx,dy,dz){
    if(blend<1){
      temp.subVectors(schoolPos,fish.position);
      if(temp.lengthSq()>1e-12){dx=temp.x;dy=temp.y;dz=temp.z}
    }
    fish.position.lerp(schoolPos,blend);
    fish.rotation.set(0,Math.atan2(-dz,dx),Math.atan2(dy,Math.hypot(dx,dz)),'YZX');
  }
  function update(t,line,dt,aspect,paused){
    const still=RT.v2.reduced(),stable=RT.v2.steady(),simple=RT.v2.quality()==='low';
    const ping=kind==='sonar',epilogue=kind==='spring';
    const frames=ping?sonar:epilogue?spring:pass;
    const [x,y,z,ry,rz,light]=frames[Math.min(line,frames.length-1)];
    const side=paused&&aspect>=1.2&&innerWidth>=760;
    const compact=paused&&!side;
    // The caption panel reframes the whole tableau. Restore its original
    // pose as a cut on resume, without making the fish swim out of the panel.
    const transition=prev===-1||still||paused||wasPaused||stable?1:1-Math.exp(-dt*1.55);
    wasPaused=paused;
    if(prev!==line){phase=0;prev=line}
    if(!paused&&!still)phase+=dt;
    const k=side?Math.min(.71,aspect*.34):compact?Math.min(.52,aspect*.62):Math.min(1,aspect*.64);
    const shift=side?-aspect*1.1:compact?0:0;
    g.scale.setScalar(k);g.position.set(shift,compact?1.51:0,0);
    scene.fog ||= new T.FogExp2(0x053542,.078);
    scene.fog.density=side||compact?.057:.072;
    // Idle movement comes from the breathing rig and tail. Moving the
    // jaw back and forth made him reverse course between story beats.
    pos.set(x,y,z);
    if(paused){pos.z*=.6;pos.x=Math.min(2.36,pos.x);pos.y-=.22}
    if(stable&&!paused){pos.z=Math.min(.2,pos.z);pos.y=y}
    const swimAway=kind==='bell'&&line>=4;
    if(swimAway&&line===5)pos.z-=Math.min(4,phase);
    if(transition<1 && ry>0){
      // Lead the dive with his head. Hold off on the descent while he is
      // still facing the viewer, then pick up speed as the turn completes.
      const dive=T.MathUtils.smoothstep(head.rotation.y,-.06,.76);
      pos.z=lerp(head.position.z,pos.z,dive);
      pos.y=lerp(head.position.y,pos.y,dive);
    }
    head.position.lerp(pos,transition);
    head.rotation.y=lerp(head.rotation.y,ry+.043*sin(t*1.5),transition);
    head.rotation.z=lerp(head.rotation.z,rz+.02*sin(t*1.35),transition);
    head.rotation.x=.041*cos(t*.8);
    RT.catches.swim(head,t,still?0:swimAway?.97:.63);
    const strength=RT.v2.contrast()?Math.max(.42,light):light;
    fill.intensity=lerp(fill.intensity,strength*2.5,transition);
    rim.intensity=lerp(rim.intensity,1.22+strength*2.16,transition);
    hemisphere.intensity=lerp(hemisphere.intensity,.18+strength*1.38,transition);
    local.intensity=lerp(local.intensity,epilogue&&line<2?5:ping?strength*3:5.6,transition);
    local.position.set(1.87,1.94,3.22);
    if(bell.visible){
      const before=line<2;
      if(before)bell.position.copy(head.position);
      else{
        bellPos.set(paused?2.15:line<4?2.08:1.5,paused?.76:1.13,paused?.56:line>=4?.62:2.05);
        bell.position.lerp(bellPos,transition);
      }
      const a=phase>=1.5?phase-1.5:phase;
      const amplitude=line===3&&!still?.54*Math.exp(-a*1.95):0;
      bell.rotation.z=.072*sin(t*2.5)+amplitude*cos(9.6*a);
      bell.rotation.y=before?-.29:sin(t*1.61)*.19-.07;
      bell.rotation.x=before?-.11:.08;
      RT.catches.ringBell?.(bell,amplitude*.8*sin(9.6*a-1.44));
      const s=before?.84:line<4?1.17:.79;
      bell.scale.lerp(temp.setScalar(s),transition);
    }
    watch.visible=epilogue&&line<2;
    watch.position.set(.06,1.26,.72);
    watch.rotation.y=-.24+.18*sin(t);
    const schoolOn=epilogue&&line>=2 || kind==='bell'&&line>=4;
    for(let i=0;i<school.length;i++){
      const fish=school[i],near=schoolOn&&i<6;
      fish.visible=!simple||i<6;
      const a=t*(.38+.02*(i%3))+i*.25;
      schoolPos.set(near?.48+sin(a)*2.45:-3.75+sin(a)*2.83,
        near?-.49+sin(i*37)*.29+sin(a*3)*.22:1.02+sin(i*33)*.45+sin(a)*.25,
        near?.43+cos(a)*.92:-4.54+cos(a));
      glide(fish,transition,(near?2.45:2.83)*cos(a),near?.66*cos(3*a):.25*cos(a),-(near?.92:1)*sin(a));
      RT.catches.swim(fish,t+i,still?0:.86);
    }
    young.forEach((f,i)=>{
      f.visible=epilogue&&line>=2;
      // Give each sterlet room to turn through the depth of the water.
      const a=t*.53+i*2.5;
      schoolPos.set(.33+1.49*sin(a),-.42+.23*i+.19*sin(a+i),.94+.48*cos(a));
      glide(f,1,1.49*cos(a),.19*cos(a+i),-.48*sin(a));
      RT.catches.swim(f,t+i*2,still?0:.84);
    });
    station.visible=!simple||ping;
    g.getObjectByName('Silt').position.y=.41*sin(t*.2);
    surface.material.uniforms.gleam.value=epilogue?.93:ping?light*.66:.63;
    surface.material.uniforms.echo.value=ping&&line<5?1:0;
  }
  return {open,close,update};
})();
