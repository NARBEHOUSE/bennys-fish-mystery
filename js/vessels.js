/* Whispering Lake — boatyard. Hull station data lives in art.js.
 * Axes are X starboard, Y up from keel, -Z ahead. Model coordinates retain
 * the seat, helm, rail and waterline conventions used by the original game.
 */
RT.vessels = (function(T) {
  'use strict';
  const {sin,cos,PI}=Math, tau=2*PI, V=T.Vector3, clamp=v=>Math.max(0,Math.min(1,v));
  const cache=new Map();
  const enamel=0xf8e9cb, vermilion=0xb92d25, ochre=0xf5ac17, charcoal=0x1c292e;
  const cedar=0xb27641, oak=0xe0aa63, brass=0xd9a351, navy=0x193648, steel=0xcddce0;
  const paint=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.36});
  const metal=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.32,roughness:.29});
  const rubber=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.92});
  let timber;
  function grain(){
    if(timber) return timber;
    const cv=document.createElement('canvas');cv.width=cv.height=256;
    const c=cv.getContext('2d');
    c.fillStyle='#fff8ef';c.fillRect(0,0,256,256);
    for(let i=0;i<350;i++) {
      const x=i*.73;
      c.strokeStyle=i%3 ? '#591d0914' : '#55280d2a';
      c.lineWidth=.3+(i%5)*.11;
      c.beginPath();c.moveTo(x,0);
      for(let j=1;j<=16;j++) c.lineTo(x+1.8*sin(j*.393+x*.05)+.45*cos(j*1.178),j*16);
      c.stroke();
    }
    const map=new T.CanvasTexture(cv);
    map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
    return timber=new T.MeshStandardMaterial({map,side:T.DoubleSide,vertexColors:true,roughness:.58});
  }
  function surface(nx,ny,fn){
    const p=[],uv=[],idx=[];
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const x=i/nx,y=j/ny;
      p.push(...fn(x,y));uv.push(x,y);
      const k=j*(nx+1)+i;
      if(i&&j)idx.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(idx);g.computeVertexNormals();return g;
  }
  function group(parent,name,x=0,y=0,z=0){
    const g=new T.Group();
    g.name=name;parent.add(g);g.position.set(x,y,z);return g;
  }
  function craft(){
    const {Bundle}=RT.scenery;
    class Parts extends Bundle {
      face(col,g,x=0,y=0,z=0,rx=0,ry=0,rz=0){
        this.add(g,col,x,y,z,1,1,1,rx,ry,rz); g.dispose();
      }
      pole(col,r,coords){
        const path=new T.CatmullRomCurve3(coords.map(p=>new V(...p)));
        this.face(col,new T.TubeGeometry(path,coords.length*2,r,7,false));
      }
      ellipse(col,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
        this.face(col,new T.SphereGeometry(1,18,10).scale(w,h,d),x,y,z,rx,ry,rz);
      }
      round(col,x,y,z,w,h,d,r,rx=0,ry=0,rz=0) {
        const geo=new T.BoxGeometry(w,h,d,5,5,5), p=geo.attributes.position;
        const inner=new V(w*.5-r,h*.5-r,d*.5-r), lo=inner.clone().negate(), v=new V(), s=new V();
        for(let i=0;i<p.count;i++) {
          v.fromBufferAttribute(p,i);
          s.copy(v).clamp(lo,inner);
          v.sub(s).normalize().multiplyScalar(r).add(s);
          p.setXYZ(i,v.x,v.y,v.z);
        }
        geo.computeVertexNormals();
        this.face(col,geo,x,y,z,rx,ry,rz);
      }
      rim(col,x,y,z,r,t,rx=0,rz=0){
        this.face(col,new T.TorusGeometry(r,t,7,32),x,y,z,rx,0,rz);
      }
    }
    return new Parts();
  }
  function build(id,stations,opt={}){
    const motor=id==='motorboat', kayak=id==='kayak', canoe=id==='canoe';
    const key=id+(motor&&opt.sonar?'-sonar':'')+(opt.contrast?'-contrast':'');
    if(cache.has(key)){
      const g=cache.get(key);
      reset(g);
      return g;
    }
    const root=new T.Group();root.name=id;
    const data=root.userData;data.id=id;data.contrast=opt.contrast;
    const wood=craft(), fittings=craft(), shell=craft(), mat=craft(), floor=craft();
    const coating=opt.contrast?(kayak?0xffeb12:motor?0xffffff:0xff4128):canoe?vermilion:kayak?ochre:enamel;
    const sides=[-1,1], N=42;
    // Sample the old dimensions as a continuous loft. A second inner skin
    // turns over the gunwale and meets the watertight cockpit sole.
    const path=new T.CatmullRomCurve3(stations.map(st=>new V(st.hw,st.y0,st.z)));
    const sheer=new T.CatmullRomCurve3(stations.map(st=>new V(st.hw,st.y1,st.z)));
    const rows=Array.from({length:N+1},(_,i)=>{
      const {x:w,y:bottom,z}=path.getPoint(i/N);
      const top=sheer.getPoint(i/N).y+(kayak?.103:0);
      const sole=Math.max(kayak?.388:motor?1.13:.545,bottom+(kayak?.073:.112));
      const foot=(sole-bottom)/(top-bottom);
      return {w,bottom,z,top,sole,foot};
    });
    // The plants at the waterline follow the same outline as the gunwales.
    data.hullRows=rows;
    const section=u=>rows[Math.round(u*N)];
    const beam=(s,f)=>s.w*(.08+.92*Math.sqrt(f)*(1.16-.16*f));
    const skin=(s,f)=>Math.min(motor?.134:kayak?.046:.07,beam(s,f)*.51);
    for(const side of sides){
      const vertex=(s,f,inside=false)=>[side*(beam(s,f)-(inside?skin(s,f):0)),s.bottom+(s.top-s.bottom)*f,s.z];
      const band=(a,b,c,segments)=>shell.face(c,surface(N,segments,(u,v)=>vertex(section(u),a+(b-a)*v)));
      band(0,.34,motor?navy:canoe?0x7c261c:charcoal,7);
      band(.34,.42,motor?vermilion:coating,2);
      band(.42,.79,coating,4);
      band(.79,.83,motor?navy:enamel,1);
      band(.83,1,coating,2);
      shell.face(canoe?0xaf7547:kayak?charcoal:0xcfbea7,surface(N,6,(u,v)=>{
        const s=section(u);return vertex(s,s.foot+(1-s.foot)*v,true);
      }));
      shell.face(canoe?oak:charcoal,surface(N,1,(u,v)=>{
        const s=section(u);return [side*(s.w-v*skin(s,1)),s.top,s.z];
      }));
      const rail=rows.map(s=>[side*(s.w-skin(s,1)*.48),s.top,s.z]);
      (canoe?wood:mat).pole(canoe?oak:charcoal,motor?.073:kayak?.026:.046,rail);
      if(motor) fittings.pole(steel,.022,rows.map(s=>[side*(s.w+.014),s.top-.12,s.z]));
      for(const i of [0,N]){
        const s=rows[i];
        shell.face(coating,surface(1,14,(u,v)=>[side*u*beam(s,v),s.bottom+(s.top-s.bottom)*v,s.z]));
      }
    }
    shell.face(charcoal,surface(N,1,(u,v)=>{
      const s=section(u);return [(2*v-1)*beam(s,0),s.bottom,s.z];
    }));
    floor.face(canoe?cedar:kayak?charcoal:0xb8aa91,surface(N,2,(u,v)=>{
      const s=section(u);return [(2*v-1)*(beam(s,s.foot)-.01),s.sole,s.z];
    }));
    // Solid taffrail and terminal caps are cut to the actual beam.
    function deck(a,b,col,hump=.035) {
      shell.face(col,surface(b-a,12,(u,v)=>{
        const s=rows[a+Math.round((b-a)*u)];
        return [(v*2-1)*s.w,s.top+.004+hump*sin(v*PI),s.z];
      }));
    }
    if(canoe){
      deck(0,5,vermilion);deck(N-5,N,vermilion);
      for(const side of sides){
        wood.box(oak,0,.89,side*1.30,1.748,.06,.14);
        for(const s of sides) {
          wood.box(cedar,s*.813,.925,side*1.3,.088,.185,.12);
          fittings.pin(brass,s*.813,1.022,side*1.3,.022,.025);
        }
        // Split ash seats with woven webbing and visible hangers.
        const z=side*2.18;
        for(let n=-6;n<=6;n++) wood.box(n%2?0x865431:oak,n*.074,.865,z,.064,.028,.47);
        for(const s of sides){
          wood.box(cedar,0,.89,z+s*.234,1.16,.068,.073);
          wood.box(cedar,s*.49,.89,z,.086,.068,.51);
          fittings.pin(brass,s*.525,.906,z+.22,.026,.05);
          wood.pole(oak,.039,[[s*.51,.85,z],[s*.49,.72,z],[s*.433,.576,z]]);
        }
      }
      for(let j=-6;j<=6;j++){
        const len=5.87-.067*j*j;
        wood.box(j%3?0xde995c:0xb5763e,j*.101,.568,0,.096,.041,len-.24);
      }
      for(let i=-4;i<=4;i++) {
        const z=i*.48, reach=.822-.054*Math.abs(i);
        wood.pole(0x916039,.024,[[-reach,.68,z],[-reach*.89,.59,z],[0,.59,z],[reach*.89,.59,z],[reach,.68,z]]);
      }
      // A coiled painter and a weather-sealed survey bag.
      for(let i=0;i<4;i++)wood.rim(0xe5cca1,-.18,.62+i*.03,-.92,.24,.02,PI/2);
      mat.round(0x31594c,.09,.754,-1.83,.77,.34,.46,.09);
      mat.round(0xb17736,.09,.944,-1.81,.8,.075,.49,.035);
      for(const x of [-.14,.32]) {
        mat.box(charcoal,x,.965,-1.81,.06,.05,.51);
        mat.box(charcoal,x,.804,-1.576,.06,.33,.04);
        fittings.box(brass,x,.86,-1.55,.085,.075,.03);
      }
    }
    if(kayak){
      // Curved cockpit cut-out. Side decks taper around the coaming.
      const i0=13,i1=27, z0=rows[i0].z, z1=rows[i1].z;
      deck(0,i0,ochre,.018);deck(i1,N,ochre,.018);
      const rim=(z)=>.367*Math.sqrt(Math.max(0,1-((z-(z0+z1)*.5)/((z0-z1)*.5))**2));
      for(const side of sides){
        shell.face(ochre,surface(i1-i0,7,(u,v)=>{
          const row=rows[i0+Math.round((i1-i0)*u)], x=rim(row.z)*(1-v)+row.w*v;
          return [side*x,row.top+.004+.018*cos(PI*.5*x/row.w),row.z];
        }));
        mat.face(charcoal,surface(i1-i0,1,(u,v)=>{
          const row=rows[i0+Math.round((i1-i0)*u)];
          return [side*rim(row.z),row.top+.06-v*.24,row.z];
        }));
        mat.pole(navy,.033,rows.slice(i0,i1+1).map(row=>[side*rim(row.z),row.top+.05,row.z]));
      }
      mat.round(0x2c4c50,0,.427,.31,.60,.066,.72,.03);
      mat.round(0x2c4c50,0,.626,.677,.575,.43,.131,.064,.17);
      for(const s of sides){
        mat.pole(0x58706b,.03,[[s*.21,.5,.65],[s*.20,.747,.692],[s*.127,.801,.708]]);
        // Elastic deck lines and deck eyes on each end.
        for(const sign of sides) {
          mat.pole(charcoal,.011,[[s*.31,.609,sign*1.05],[-s*.24,.615,sign*1.37],
            [s*.17,.616,sign*1.70],[-s*.092,.62,sign*1.99]]);
          for(const [x,z] of [[.31,1.05],[.24,1.37],[.17,1.70],[.092,1.99]])
            fittings.pin(steel,s*x,.604,sign*z,.026,.044);
        }
      }
      for(const z of [-1.37,1.37]){
        mat.pin(charcoal,0,.596,z,.212,.044);
        mat.rim(0x425552,0,.623,z,.16,.013,PI/2);
        mat.box(0x3b504e,0,.627,z,.17,.024,.04);
      }
      for(const z of [-2.31,2.31])mat.pole(charcoal,.019,[[0,.604,z-.078],[0,.678,z],[0,.604,z+.074]]);
    }

    if(motor){
      deck(N-10,N,coating);
      mat.box(navy,0,1.59,3.79,3.69,.93,.13);
      mat.box(0x2b3b3a,0,2.051,3.816,4.58,.12,.16);
      // Reinforced foredeck hatch and paired rails.
      mat.round(0xc3b9a4,0,2.405,-2.85,1.39,.084,.847,.041,.19);
      fittings.round(steel,0,2.44,-2.81,.21,.064,.10,.026,.19);
      for(const s of sides){
        fittings.pole(steel,.038,rows.slice(N-14,N-1).map(row=>[s*(row.w-.08),row.top+.239,row.z]));
        for(const idx of [N-14,N-7,N-2]){
          const row=rows[idx];fittings.pin(steel,s*(row.w-.08),row.top+.12,row.z,.035,.242);
        }
        fittings.pin(s>0?0x37845a:0xbc2828,s*1.17,2.52,-2.98,.071,.083);
        // Side locker, soft fender and double horn cleat.
        mat.round(0xb2b7aa,s*1.48,1.33,1.30,.42,.42,3.4,.08);
        for(const z of [-.62,3]){
          const row=rows.reduce((a,b)=>Math.abs(z-a.z)<Math.abs(z-b.z)?a:b);
          const x=s*(row.w-.08);
          fittings.round(steel,x,row.top+.069,z,.11,.081,.37,.031);
          fittings.pin(steel,x,row.top+.042,z,.042,.126);
        }
        fittings.pole(0x827766,.017,[[s*2.19,2.14,3],[s*2.42,2.02,3],[s*2.43,1.68,3]]);
        mat.round(enamel,s*2.403,1.46,3,.233,.63,.232,.109);
        mat.pin(navy,s*2.403,1.672,3,.114,.069);
      }
      // Two padded benches with stitched pleats and low backs.
      for(const z of [1.41,2.91]) {
        mat.round(0xb5ab9a,0,1.395,z,2.49,.55,.81,.1);
        mat.round(navy,0,1.724,z,2.64,.225,.883,.10);
        mat.round(enamel,0,1.84,z,2.609,.112,.851,.05);
        mat.round(navy,0,2.058,z+.392,2.62,.55,.197,.083,.095);
        for(let j=-6;j<=6;j++){
          mat.round(enamel,j*.189,2.042,z+.278,.186,.43,.082,.039,.095);
        }
        mat.box(vermilion,0,2.13,z+.226,2.448,.065,.02,.095);
      }
      // Angled dash kept low enough to preserve a clear waterline.
      shell.round(0xd4c9b5,0,1.664,-1.46,1.81,1.113,.634,.118);
      shell.round(navy,0,2.18,-1.444,2.028,.419,.71,.112);
      shell.round(0x23363a,0,2.387,-1.418,2.09,.093,.777,.043);
      fittings.pin(steel,0,2.198,-.947,.096,.48,PI*.5);
      const hub=data.wheel=group(root,'Helm',0,2.27,-.723);
      hub.rotation.x=-.34;
      const wheel=craft();
      wheel.rim(charcoal,0,0,0,.364,.036);
      for(let j=0;j<3;j++) {
        const a=tau*j/3;
        wheel.box(steel,.174*sin(a),-.174*cos(a),.006,.072,.327,.033,0,0,a);
      }
      wheel.pin(steel,0,0,.012,.094,.083,PI/2);
      wheel.pin(navy,0,0,.064,.065,.03,PI/2);
      wheel.rim(brass,0,0,.083,.045,.011);
      wheel.ellipse(vermilion,0,.364,.046,.053,.053,.047);
      wheel.draw(hub,metal);
      for(const s of sides){
        fittings.pin(steel,.586*s,2.21,-1.067,.151,.093,PI/2);
        mat.pin(0xeae4ce,.586*s,2.21,-1.014,.13,.016,PI/2);
        for(let tick=-4;tick<=4;tick++){
          const a=tick*.55;
          mat.box(charcoal,.586*s+.102*sin(a),2.21+.102*cos(a),-1.001,.012,.033,.009,0,0,-a);
        }
        const needle=group(root,s>0?'Fuel':'Hull',s*.586,2.21,-.985), line=craft();
        line.box(vermilion,0,.05,0,.015,.133,.015);
        line.pin(charcoal,0,0,0,.022,.019,PI/2);
        line.draw(needle,rubber);
        data[s>0?'fuel':'wear']=needle;
      }
      mat.round(0x32403b,1.073,1.819,-1.105,.212,.412,.32,.04);
      fittings.pole(steel,.033,[[1.111,1.956,-1.07],[1.12,2.112,-.971],[1.124,2.174,-.881]]);
      mat.ellipse(0x9f3624,1.124,2.182,-.88,.072,.081,.080);
      const engine=data.motor=group(root,'Outboard',0,1.56,4.39), drive=craft();
      fittings.box(steel,0,1.877,4.041,.572,.34,.59);
      drive.round(navy,0,-.723,0,.338,1.67,.475,.109);
      drive.round(charcoal,0,-.012,0,.934,.28,.89,.112);
      drive.round(vermilion,0,.537,0,1.006,.945,.948,.222);
      drive.round(navy,0,.424,.016,1.018,.27,.956,.12);
      drive.box(enamel,0,.437,.499,.628,.044,.017);
      drive.ellipse(navy,0,-1.46,.066,.219,.187,.479);
      drive.round(navy,0,-1.182,.113,.635,.047,.741,.021);
      drive.draw(engine,paint);
      const screw=data.prop=group(engine,'Propeller',0,-1.462,.516), blade=craft();
      blade.pin(steel,0,0,0,.112,.23,PI/2);
      for(let j=0;j<3;j++){
        const a=j*tau/3;
        blade.ellipse(steel,.235*sin(a),-.235*cos(a),0,.137,.188,.035,.49,.22,a);
      }
      blade.draw(screw,metal);
      if(opt.sonar) installSonar(root);
    } else {
      data.paddle=paddle(root,kayak);
      for(const s of sides) {
        const x=kayak?-.397:-.455, z=s*(kayak?1.04:1.30),h=kayak?.588:.923;
        mat.pole(charcoal,.017,[[x-.064,h,z],[x-.047,h+.081,z],[x+.047,h+.081,z],[x+.064,h,z]]);
      }
    }
    shell.draw(root,paint);wood.draw(root,grain());
    fittings.draw(root,metal);mat.draw(root,rubber);
    floor.draw(root,canoe?grain():rubber).name='Dry cockpit sole';
    data.spray=spray(root);
    cache.set(key,root);reset(root);return root;
  }

  function paddle(root,kayak){
    const handle=group(root,kayak?'Double paddle':'Ash paddle'), blade=craft(), shaft=craft();
    const sides=kayak?[-1,1]:[1];
    shaft.pin(kayak?charcoal:oak,0,0,0,kayak?.024:.043,2.70,0,0,PI/2);
    if(!kayak)shaft.round(cedar,-1.33,0,0,.094,.32,.095,.039);
    for(const s of sides) {
      const len=kayak?.63:1.17;
      const edge=(u,v,sign)=>{
        const profile=.047+.126*sin(PI*u*.93)**.76;
        const offset=kayak?.034*u*u:0;
        return [s*(1.09+u*len),profile*(v*2-1)+offset,
          (sign*(.018+.025*sin(v*PI))+.045*(v-.5)**2)*(1-.68*u)];
      };
      for(const sign of [-1,1]){
        blade.face(kayak?ochre:oak,surface(14,8,(u,v)=>edge(u,v,sign)));
        blade.face(charcoal,surface(14,1,(u,v)=>edge(u,sign>0?1:0,2*v-1)));
      }
      blade.face(kayak?navy:cedar,surface(12,2,(u,v)=>edge(.11+u*.75,.456+.088*v,1.14)));
      blade.face(charcoal,surface(6,1,(u,v)=>edge(1,u,v*2-1)));
      shaft.pin(kayak?0xd1dad6:0x613f22,s*1.075,0,0,kayak?.043:.051,.102,0,0,PI/2);
    }
    shaft.draw(handle,kayak?metal:grain());blade.draw(handle,kayak?paint:grain());
    return handle;
  }

  // The head unit is installed only when the acoustic sonar is owned.
  // Its short depth strip uses chart samples from the actual hull position.
  function installSonar(root) {
    const d=root.userData, unit=group(root,'Acoustic sonar',-.775,2.604,-1.45), box=craft();
    box.round(charcoal,0,0,0,.67,.431,.167,.077);
    box.box(charcoal,0,-.226,0,.198,.221,.127);
    box.box(0x516263,0,-.316,0,.417,.051,.203);
    for(let j=-1;j<=1;j++)box.pin(j===1?0xde8035:steel,.253,.091*j,.085,.026,.024,PI/2);
    box.draw(unit,paint);
    const panel=document.createElement('canvas');
    panel.width=256;panel.height=152;
    const tex=new T.CanvasTexture(panel);tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=false;
    tex.minFilter=T.LinearFilter;
    const scope=new T.Mesh(new T.PlaneGeometry(.480,.285),new T.MeshBasicMaterial({map:tex,toneMapped:false}));
    scope.position.set(-.038,.003,.085);unit.add(scope);
    const c=panel.getContext('2d'),samples=new Float32Array(64);
    d.drawDepth=(ft,init)=>{
      if(init)samples.fill(ft);else{samples.copyWithin(0,1);samples[63]=ft;}
      c.fillStyle='#072733';c.fillRect(0,0,256,152);
      c.fillStyle='#0e4a57';for(let i=0;i<256;i+=32)c.fillRect(i,0,2,152);
      c.fillStyle='#62e4bc';
      for(let i=0;i<64;i++){
        const y=64+Math.min(samples[i]*.5,82);
        c.fillRect(i*4,y,4,152-y);
      }
      c.fillStyle='#fbf1c7';c.font='bold 42px sans-serif';
      c.fillText(Math.round(ft)+' ft',12,49);tex.needsUpdate=true;
    };
    d.drawDepth(0,true);
    const sensor=craft();
    sensor.pole(charcoal,.026,[[-2.24,2.114,2.4],[-2.37,2.093,2.4],[-2.429,1.16,2.4],[-2.439,.417,2.4]]);
    sensor.ellipse(steel,-2.439,.354,2.4,.091,.13,.099);
    sensor.draw(root,metal);
  }
  // A bounded pool of faceted foam flecks, in addition to the water shader's
  // directional wake. The bow divides the flow and the paddles leave eddies.
  function spray(root){
    const g=new T.BufferGeometry(), positions=new T.Float32BufferAttribute(new Float32Array(48*9),3);
    positions.setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',positions);
    const m=new T.Mesh(g,new T.MeshBasicMaterial({color:0xeafffb,transparent:true,opacity:.64,
      depthWrite:false,side:T.DoubleSide}));
    // Retain the last few tenths of a second of each paddle stroke. Water
    // displaced by the blade stays behind as the hull slides past it.
    if(root.userData.paddle)m.userData.splashes=new Float32Array(48*5);
    m.name='Bow spray';m.visible=false;m.frustumCulled=false;root.add(m);return m;
  }
  const tip=new V(),start=new V(),local=new V(),inverse=new T.Matrix4();
  // The sound and spray use the same waterline. Keep the contact test
  // independent of quality, high contrast, and whether spray is drawn.
  function paddleContact(root,kayak){
    const d=root.userData;
    // Find the cut through the actual blade, including heel, pitch and
    // heave. The feather on either end of a double paddle curves upward.
    const side=kayak&&d.paddle.rotation.z>0?-1:1;
    d.paddle.updateMatrix();
    start.copy(d.paddle.position).applyMatrix4(root.matrix);
    tip.set(side*(kayak?1.72:2.26),kayak?.034:0,0)
      .applyMatrix4(d.paddle.matrix).applyMatrix4(root.matrix);
    // A small dry margin prevents a rocking hull from retriggering
    // the catch while the blade is skimming the surface.
    const wet=start.y>0 && tip.y<(d.wetSide===side?.018:0) ? side : 0;
    if(d.wetSide!==wet){
      if(d.wetSide)RT.audio?.paddle?.(d.wetSide,false);
      if(wet)RT.audio?.paddle?.(wet,true);
      d.wetSide=wet;
    }
  }
  function paddleSpray(root,dt){
    const d=root.userData,foam=d.spray,f=foam.userData,pool=f.splashes;
    const points=foam.geometry.attributes.position;
    const frame=root.matrix.elements,side=d.wetSide;
    inverse.copy(root.matrix).invert();
    if(side && tip.y<0){
      const depth=clamp(-tip.y/.17);
      start.lerp(tip,start.y/(start.y-tip.y));
      f.budget+=135*dt*depth*d.power;
      while(f.budget>=1){
        f.budget--;
        const j=f.cursor,i=5*j;
        const offset=.08*sin(17*j),speed=side*(.55+.48*cos(31*j))*depth;
        pool[i]=start.x+frame[8]*offset;pool[i+1]=start.z+frame[10]*offset;
        pool[i+2]=.31;
        pool[i+3]=frame[0]*speed;pool[i+4]=frame[2]*speed;
        f.cursor=(j+1)%48;
      }
    }
    let any=false;
    for(let j=0;j<48;j++){
      const i=5*j, k=3*j;
      if(pool[i+2]<=0)continue;
      const life=pool[i+2]=Math.max(0,pool[i+2]-dt);
      const age=.31-life, t=age/.31;
      const radius=(.014+.009*sin(21*j))*(1-t);
      const height=.006+(.08+.065*cos(44*j))*4*t*(1-t);
      local.set(pool[i]+age*pool[i+3],height,pool[i+1]+age*pool[i+4]).applyMatrix4(inverse);
      const {x,y,z}=local;
      points.setXYZ(k,x-radius,y,z);
      points.setXYZ(k+1,x+radius,y,z);
      points.setXYZ(k+2,x,y+radius,z+2.6*radius);
      if(life>0)any=true;
    }
    foam.visible=any;
    if(any)points.needsUpdate=true;
  }
  function reset(root) {
    const d=root.userData;
    root.rotation.set(0,0,0);root.position.set(0,0,0);root.visible=true;
    d.age=0;d.wetSide=0;d.hasLast=false;d.wasOn=false;d.power=0;d.scope=0;d.spray.visible=false;
    d.spray.geometry.attributes.position.array.fill(0);
    d.spray.userData.splashes?.fill(0);
    d.spray.userData.budget=d.spray.userData.cursor=0;
    d.spray.geometry.boundingBox=null;d.spray.geometry.boundingSphere=null;
    if(d.wheel)d.wheel.rotation.z=0;
    if(d.motor){d.motor.rotation.y=0;d.prop.rotation.z=0;}
    d.drawDepth?.(0,true);
    if(d.paddle) stow(d);
    gauges(d);
  }
  function stow(d) {
    const kayak=d.id==='kayak';
    // The kayak shaft rides beside the coaming, clear of the seat back.
    d.paddle.position.set(kayak?-.397:-.455,kayak?.646:.983,0);
    d.paddle.rotation.set(PI/2,PI/2,0,'YXZ');
  }
  function gauges(d){
    if(!d.wheel)return;
    const e=RT.economy?.status?.();
    if(!e)return;
    d.wear.rotation.z=2.13*(2*e.wear-1);
    d.fuel.rotation.z=2.13*(1-2*e.fuel);
  }
  function update(root,dt,r,chart){
    const d=root.userData;
    if(!d.id || !dt || !r)return;
    const still=RT.v2?.reduced?.(),motor=d.id==='motorboat',kayak=d.id==='kayak';
    const x=root.position.x,z=root.position.z;
    const step=d.hasLast?Math.hypot(x-d.x,z-d.z):0;
    const driving=r.state==='steer'||r.state==='leaving'||r.state==='arrive';
    const power=driving && step<4?clamp(step/dt/(motor?22:kayak?12.5:8.5)):0;
    d.x=x;d.z=z;d.hasLast=true;d.power+=(power-d.power)*(1-Math.exp(-10*dt));
    RT.audio?.boatMotion?.(d.id,driving?d.power:0,r.yaw||0);
    // Advance the stroke even with a stowed paddle in reduced motion.
    if(!still||!motor)d.age+=dt*(.29+.71*d.power);
    const phase=d.age*(kayak?3.4:4.28), stroke=sin(phase);
    if(motor){
      d.motor.rotation.y=still?0:-.42*(r.yaw||0);
      if(!still)d.prop.rotation.z=(d.prop.rotation.z+dt*d.power*41)%tau;
      if((d.scope-=dt)<=0){
        gauges(d);
        if(d.drawDepth)d.drawDepth(chart.depthAt(x,z),!d.wasOn);
        d.wasOn=true;
        d.scope=.22;
      }
    } else if(!driving){
      d.wetSide=0;
      stow(d);
    } else {
      // Stay outside the camera's near plane and below the horizon.
      const p=d.paddle;
      if(kayak){
        // Slide the lower hand outward so the shaft clears the gunwale.
        p.position.set(.14*stroke,.914,-.042);
        p.rotation.set(0,.315*cos(phase),-.613*stroke,'YXZ');
      }else{
        // Catch forward, pull aft through the water, recover in the air.
        p.position.set(1.18,1.192-.097*stroke,1.8-.464*cos(phase));
        p.rotation.set(0,.757+.045*cos(phase),-.319-.23*stroke,'YXZ');
      }
      if(d.power>.15){
        root.updateMatrix();
        paddleContact(root,kayak);
      }else d.wetSide=0;
      if(still)stow(d);
    }
    const foam=d.spray;
    if(still||!driving||d.power<=.15||RT.v2?.quality?.()==='low'||d.contrast){
      if(foam.visible){
        foam.userData.splashes?.fill(0);
        foam.geometry.attributes.position.array.fill(0);
        foam.visible=false;
      }
      return;
    }
    if(!motor)return paddleSpray(root,dt);
    root.updateMatrix();
    foam.visible=true;
    const frame=root.matrix.elements;
    const points=foam.geometry.attributes.position;
    for(let i=0;i<48;i++){
      const a=(d.age*1.66+i*.618)%1;
      const px=(i%2?1:-1)*(1.4+.96*a);
      const pz=-2.34+a*5.44;
      const height=(.18+.10*sin(44*i))*d.power*sin(PI*a);
      const py=(height+.03-frame[13]-frame[1]*px-frame[9]*pz)/frame[5];
      const width=.01+.047*(1-a);
      points.setXYZ(i*3,px-width,py,pz);
      points.setXYZ(i*3+1,px+width,py,pz);
      points.setXYZ(i*3+2,px,py+width*.56,pz+.21);
    }
    points.needsUpdate=true;
  }
  return {build,update};
})(THREE);
