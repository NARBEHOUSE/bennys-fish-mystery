/* A second view in the same renderer. No renderer, context or texture per catch.
   The specimen photographs and chapter performances never modify game state. */
RT.gallery=(()=>{
  const T=THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.05,32);
  camera.position.z=6;
  const sun=new T.DirectionalLight(0xffe1a8,2.8),rim=new T.DirectionalLight(0xb3faff,3.2);
  sun.position.set(-4,5,4);rim.position.set(4,1,-4);
  const hemisphere=new T.HemisphereLight(0xe0f8ff,0xa8c1bb,1.8);
  scene.add(sun,rim,hemisphere);
  const field=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{clock:{value:0},mist:{value:1},trench:{value:0},gleam:{value:0},echo:{value:0},aspect:{value:1}},depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:`
      varying vec2 v;
      uniform float clock,mist,trench,gleam,echo,aspect;
      void main(){
        vec2 p=v;
        float x=p.x-.23*p.y;
        float r=sin(40.*x+clock*.58+sin(x*16.+clock*.21)*2.);
        float ripple=pow(.5+.5*sin(x*127.+r+clock*.46),4.);
        float rays=(r*.055+ripple*.035+.07*sin(x*21.-clock*.2))*p.y;
        float tide=pow(p.y,7.)*(.6+.2*sin(x*67.+p.y*103.+clock)+.2*sin(x*37.-p.y*135.));
        float light=1.-length((p-vec2(.63,.9))*vec2(.86,.79));
        vec3 c=mix(vec3(.015,.055,.095),vec3(.063,.40,.43),light*light+.18*p.y);
        c+=vec3(.64,1.,.89)*(rays*.44+tide*.21);
        c+=vec3(.12,.19,.15)*pow(max(0.,light),4.);
        for(int i=1;i<=3;i++){
          vec2 q=p*vec2(54.,32.)/float(i)+vec2(clock*.045,-clock*.14)/float(i);
          float seed=fract(sin(dot(floor(q),vec2(23.32,73.4)))*3287.);
          float f=length(fract(q)-vec2(.1+.8*seed,.55+.27*sin(seed*45.)));
          c+=smoothstep(.05,.0,f)*.22*step(.94,seed);
        }
        if(trench>.5){
          vec2 d=vec2((p.x-.64)*aspect,p.y-1.14);
          float beam=atan(d.x,-d.y);
          float wav=beam+.008*sin(12.*beam+clock*.35)+.006*sin(25.*beam-clock*.23);
          float sha=pow(.5+.5*sin(33.*wav+sin(wav*9.+clock*.24)*1.8),2.);
          float high=pow(.5+.5*sin(98.*wav+1.3*sin(wav*23.+clock*.17)),3.);
          float cone=exp(-dot(d,d)*1.38)*(.51+.6*gleam);
          vec2 r=vec2(p.x*aspect,1./(.06+max(0.,1.-p.y)));
          float ripples=sin(18.*r.x+3.5*r.y+sin(r.y*2.+clock*.5))+sin(r.y*6.-clock+sin(r.x*28.+clock*.61));
          vec3 water=mix(vec3(.004,.031,.062),vec3(.026,.24,.29),p.y);
          water+=cone*vec3(.22,.47,.44)*(.51+sha*.41+.24*high);
          water+=vec3(.62,.81,.69)*pow(p.y,15.)*(.48+.24*ripples)*(.5+.7*gleam);
          vec2 sonar=vec2(aspect*(p.x-.5),p.y-1.17);
          float radius=length(sonar);
          float arc=exp(-158.*abs(fract(radius*.92-clock/2.4)-.48));
          water+=echo*vec3(.21,.75,.62)*arc*exp(-.93*radius);
          c=mix(water,c,.07)*(.86+.15*gleam);
        }
        gl_FragColor=vec4(c*mist,1.);
      }`}));
  field.frustumCulled=false;field.renderOrder=-10;scene.add(field);
  const mount=new T.Group();scene.add(mount);
  let subject,batch=[],time=0,story='',line=0,paused=false,flank=false;
  function clear(){
    RT.trench.close();mount.clear();batch=[];subject=null;time=0;story='';paused=false;
    document.body.classList.remove('specimen','cinema');
  }
  function center(item,span){
    const bounds=new T.Box3().setFromObject(item),size=bounds.getSize(new T.Vector3());
    const k=span/Math.max(size.x,size.y*1.32,size.z);
    const offset=bounds.getCenter(new T.Vector3()).multiplyScalar(-k);
    item.scale.multiplyScalar(k);item.position.copy(offset);mount.add(item);
  }
  function inspect(o,art){
    clear();
    if(!o || o.gearMiss || o.netMiss || o.type==='snap')return;
    flank=o.type==='fish'||!!o.netHaul;
    if(o.netHaul){
      const h=o.haul||{},n=(h.minnow||0)+(h.shiner||0);
      for(let i=0;i<n;i++){
        const m=RT.catches.fish(i<(h.minnow||0)?'minnow':'golden_shiner',1.02);
        m.position.set((i%3-1)*1.26+.39,1-Math.floor(i/3)*.9,(i%2)*.28);
        batch.push(m);mount.add(m);
      }
      subject=batch[0];
    }else if(flank&&RT.content.roster.fish.some(f=>f.id===o.id)){
      subject=RT.catches.fish(o.id,1);center(subject,3.38);
    }else if(o.litter&&o.variant){
      subject=RT.debris.create(o.variant,1);
      // Tip the pieces toward the camera to show the upper surface.
      subject.rotation.x=RT.debris.viewAngle(o.variant);
      center(subject,3.15);
    }else if(RT.content.roster.items.some(x=>x.id===o.id)){
      const variant=String(art||'').split('/').pop().split('.')[0];
      const id=o.id==='scrap_metal' && /^scrap_(sheet|tube|wire)$/.test(variant)?variant:o.id;
      subject=RT.catches.item(id,1);center(subject,3.6);
    }
    if(subject)document.body.classList.add('specimen');
  }
  function chapter(kind){
    clear();story=kind;line=0;
    subject=RT.trench.open({scene,sun,rim,field,hemisphere},kind);
    document.body.classList.add('cinema');
  }
  function draw(renderer,dt,aspect){
    if(!subject)return false;
    const still=RT.v2.reduced();
    if(!story&&(aspect<1.2||window.innerWidth<760))return false;
    if(!still&&!paused)time+=dt;
    if(camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
    const t=time;
    field.material.uniforms.clock.value=t;
    field.material.uniforms.mist.value=RT.v2.contrast()?.34:1;
    if(story){
      field.material.uniforms.aspect.value=aspect;
      RT.trench.update(t,line,dt,aspect,paused);
    }else{
      mount.scale.setScalar(Math.min(1,aspect*.5));
      mount.position.set(-aspect*1.04,.03+Math.sin(t*1.2)*.05,0);
      mount.rotation.set(flank?-.06:.08,flank?.22*Math.cos(t*.76):.47*Math.cos(t*.78),.025*Math.sin(t*.87));
      if(batch.length)batch.forEach((m,i)=>RT.catches.swim(m,t+i*.32,still?0:.53));
      else if(flank)RT.catches.swim(subject,t,still?0:.64);
    }
    renderer.render(scene,camera);return true;
  }
  return {inspect,clear,draw,chapter,beat(i){line=i},pause(on){paused=on}};
})();
