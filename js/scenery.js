/* Whispering Lake • palisades and water. Authored for Three r155, Y up, in chart units. */
RT.scenery = (function (T, A, U) {
  'use strict';
  const TAU = Math.PI * 2;
  const tier = () => RT.v2?.quality?.() || 'standard';
  const reduced = () => !!RT.v2?.reduced?.();
  const contrast = () => !!RT.v2?.contrast?.();

  // One repeatable texture stores smooth cloud density, small-scale wave slopes and
  // mottling for the beach. Each octave wraps at an exact power of two.
  let field, grain;
  function textures() {
    if (field) return;
    const n = 512, mask = n - 1, r = U.rng(7331);
    const buf = new Uint8Array(n * n * 4);
    const h = new Float32Array(n*n);
    const src = new Float32Array(n*n).map(() => r.next());
    const smooth = x => x*x*(3-2*x);
    function noise(x, y, period) {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = smooth(x-ix), fy = smooth(y-iy);
      const a = ix & (period-1), b = (ix+1) & (period-1);
      const c = (iy & (period-1))*n, d = ((iy+1) & (period-1))*n;
      return (1-fy)*((1-fx)*src[a+c]+fx*src[b+c])+fy*((1-fx)*src[a+d]+fx*src[b+d]);
    }
    for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
      const i=y*n+x;
      let sum=0;
      for (let f=8, a=.42; f<=n; f*=2, a*=.59) {
        const val=noise(x*f/n,y*f/n,f);
        sum+=a*val;
        if (f>=32 && f<=128) h[i]+=val*32/f;
      }
      buf[4*i+2]=Math.min(255,255*sum);
      buf[4*i+3]=255;
    }
    const wood = new Uint8Array(n*n*4);
    for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
      const i=y*n+x;
      buf[4*i]=U.clamp(128+(h[i]-h[(x+1 & mask)+y*n])*580,0,255);
      buf[4*i+1]=U.clamp(128+(h[i]-h[x+(y+1 & mask)*n])*580,0,255);
      const wav=noise(x/128,y/128,4);
      const v=y/8+wav*2.2+1.4*Math.cos(x/82+y/170);
      const streaks=noise(x/64,v,64);
      const c=U.clamp(155+90*streaks+Math.sin(v*3.14)*15+r.range(-35,32),38,255);
      wood.set([c,c,c,255],4*i);
    }
    function tx(data) {
      const t=new T.DataTexture(data,n,n);
      t.wrapS=t.wrapT=T.RepeatWrapping;
      t.magFilter=T.LinearFilter;
      t.minFilter=T.LinearMipMapLinearFilter;
      t.generateMipmaps=true;
      t.needsUpdate=true;
      return t;
    }
    field=tx(buf); grain=tx(wood); grain.anisotropy=4;
    field.userData.sceneryShared=grain.userData.sceneryShared=true;
  }

  // The air and water share a sky model, including the same low, warm sun.
  const air = `
    uniform sampler2D noiseMap;
    uniform vec3 sunDir;
    uniform vec3 haze;
    uniform float gloom, seconds, detail, flatMode;
    vec3 atmosphere(vec3 d, float clouds) {
      float up=max(0., d.y);
      float lit=max(0.,dot(d,sunDir));
      vec3 sky=mix(vec3(.87,.82,.66),vec3(.102,.36,.60),sqrt(smoothstep(0.,.57,up)));
      sky=mix(sky,vec3(.035,.118,.3),smoothstep(.42,1.,up));
      sky+=vec3(.5,.32,.12)*pow(lit,9.);
      if(clouds>.5 && flatMode<.5){
        vec2 uv=d.xz/(up+.19)*.19+vec2(.36+seconds*.00058,.03);
        float f=texture2D(noiseMap,uv).b;
        float g=texture2D(noiseMap,uv*3.61+vec2(0.,seconds*.0007)).b;
        float mass=smoothstep(.472,.606,.79*f+.21*g);
        float rim=texture2D(noiseMap,uv+sunDir.xz*.024).b;
        sky=mix(sky,mix(vec3(.45,.54,.65),vec3(1.52,1.32,1.09),clamp(.48+2.*(f-rim)+.7*lit,0.,1.)),mass*smoothstep(.015,.17,up));
      }
      sky+=vec3(1.,.68,.28)*(pow(lit,150.)*.65+smoothstep(.99969,.99985,lit)*6.);
      return mix(sky,haze,gloom*.91);
    }
  `;
  const finish = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  `;
  // A retrieve follows a straight path. Store the age of the disturbed
  // bottom along that path so a stop can settle in place, even in bursts.
  // The lake shader spreads the sediment across the path in world space.
  function makeSilt(shared) {
    const count=256, lifetime=3.15;
    const stamps=new Float32Array(count), pixels=new Uint8Array(count*4);
    const map=new T.DataTexture(pixels,count,1);
    map.minFilter=map.magFilter=T.LinearFilter;
    map.needsUpdate=true;
    const path=new T.Vector4(), span=new T.Vector4();
    shared.siltMap={value:map};
    shared.siltPath={value:path};
    shared.siltSpan={value:span};
    let cast, travel=0, age=0, expires=0;
    function reset(){
      cast=null;travel=age=expires=0;
      span.set(0,0,0,0);
      stamps.fill(0);pixels.fill(0);
    }
    function step(dt,l,moving) {
      if(dt<=0)return;
      age+=dt;
      const d=l?.drag;
      if(d && d!==cast){
        reset();
        cast=d;
        const dist=Math.hypot(l.x-d.x,l.z-d.z)||1;
        path.set(d.x,d.z,(l.x-d.x)/dist,(l.z-d.z)/dist);
        span.x=1/Math.max(d.distance,12);
      }
      if(d){
        const end=d.distance*d.progress;
        // The magnet stops scraping as the rod lifts it clear of the bed.
        const left=(1-d.progress)*d.duration;
        if(end>travel && l.depthFt>0 && left>.32){
          const first=Math.floor(travel*span.x*(count-1));
          const last=Math.min(count-1,Math.ceil(end*span.x*(count-1)));
          const strength=U.smoothstep(U.clamp((left-.32)/.62,0,1));
          for(let i=first;i<=last;i++){
            stamps[i]=age+lifetime;
            pixels[i*4+1]=Math.round(strength*255);
          }
          span.y=end;
          expires=age+lifetime;
        }
        travel=end;
      }
      if(!span.y)return;
      if(age>=expires){span.y=0;return}
      span.z=+moving;
      span.w=Math.max(0,span.y-15);
      for(let i=0;i<count;i++)pixels[4*i]=Math.max(0,Math.round((stamps[i]-age)*255/lifetime));
      map.needsUpdate=true;
    }
    return {step,reset,dispose:()=>map.dispose()};
  }

  function lightWater(scene, sunVector, flat) {
    textures();
    const shared={};
    function entry(name,value) {shared[name]={value};}
    entry('noiseMap',field); entry('sunDir',sunVector.clone().normalize());
    entry('haze',scene.fog.color); entry('gloom',0); entry('seconds',0);
    entry('detail',1); entry('flatMode',+flat); entry('fogSpan',new T.Vector2());
    entry('trail',new T.Vector4()); entry('floatPos',new T.Vector4());
    entry('speed',0); entry('fishing',0); entry('mirror',null); entry('project',new T.Matrix4());
    entry('hasMirror',0);
    entry('rushTarget',new T.Vector4()); entry('rushMotion',new T.Vector4()); entry('rushAge',0);
    entry('rushWater',new T.Vector4()); // depth haze, surface disturbance, thrash, departure
    const silt=makeSilt(shared);
    const skyMat=new T.ShaderMaterial({
      uniforms:shared,side:T.BackSide,depthWrite:false,
      vertexShader:`
        varying vec3 ray;
        void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader:air+`
        varying vec3 ray;
        void main(){
          gl_FragColor=vec4(atmosphere(normalize(ray),1.),1.);
          ${finish}
        }
      `
    });
    const waterMat=new T.ShaderMaterial({
      uniforms:shared,transparent:true,depthWrite:false,vertexColors:true,
      vertexShader:`
        varying vec3 tint, world;
        varying float deep;
        void main(){
          world=position; tint=color; deep=uv.x;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:air+`
        varying vec3 tint, world;
        varying float deep;
        uniform vec2 fogSpan;
        uniform vec4 trail;
        uniform vec4 floatPos;
        uniform float speed, hasMirror, fishing;
        uniform sampler2D mirror;
        uniform mat4 project;
        uniform sampler2D siltMap;
        uniform vec4 siltPath, siltSpan;
        uniform vec4 rushTarget, rushMotion, rushWater;
        uniform float rushAge;
        // Soft profile beneath the surface. Keep the pattern in water space
        // so a fast pass never paints over the boat, the rod or dry land.
        void passingShadow(vec2 p,vec2 chop,inout vec3 col,inout float alpha){
          if(rushTarget.z<=0.)return;
          vec2 offset=(p-rushTarget.xy)/rushTarget.z;
          vec2 axis=rushMotion.xy;
          vec2 q=vec2(dot(offset,axis),dot(offset,vec2(-axis.y,axis.x)));
          if(abs(q.y)>1.85 || abs(q.x)>2.55)return;
          // Limit the perspective correction so the nearer fin never
          // stretches all the way to the boat on a long cast.
          vec2 eye=rushTarget.xy-cameraPosition.xz;
          float range=max(.1,length(eye));
          float sight=cameraPosition.y/range;
          float distant=1.-smoothstep(.06,.16,sight);
          float perspective=1.+dot(p-rushTarget.xy,eye)/(range*range);
          q/=mix(1.,max(.4,perspective),distant);
          q.y*=mix(clamp(sight*1.8,.50,1.),.215,distant);
          vec2 flow=texture2D(noiseMap,p*.29+seconds*vec2(.05,-.18)).rg-.5;
          vec2 warped=q+chop*.14+flow*.023;
          float s=rushMotion.z-warped.x;
          float tail=smoothstep(.21,.93,s);
          // The impact whips the tail sideways. The head turns first,
          // into open water, and the rest follows the same curved path.
          float away=sign(dot(eye,vec2(-axis.y,axis.x)));
          float kick=rushWater.z, drive=rushWater.w;
          float bend=(.068*tail+kick*(.032+.093*tail))*sin(rushMotion.w-5.25*clamp(s,0.,.91));
          float turn=away*drive*(.016+.105*clamp(warped.x,0.,1.));
          float y=warped.y-.058*warped.x-bend-turn;
          float a=abs(y);
          // Rounded shoulders taper into a moving tail. Blur the fins
          // into the surrounding water as they pass below the surface.
          float width=.143*sqrt(max(0.,1.-pow(max(0.,1.-s*5.2),2.)));
          width*=1.-.79*smoothstep(.22,.88,s);
          float body=max(max(-s,s-.89),a-width);
          float fin=length(vec2((s-.228-.86*a)*1.75,(a-.114)*1.24))-.124;
          float rear=length(vec2((s-.55-.64*a)*1.52,(a-.063)*1.11))-.082;
          float fan=max(max(.777-s+1.19*a,s-.897-.67*a),a-.146);
          float edge=min(min(body,fan),min(fin,rear));
          float veil=rushTarget.w;
          float blur=.046+.077*(1.-veil)+.017*tail+.119*rushWater.x;
          float core=1.-smoothstep(-blur,blur,edge);
          float deep=1.-smoothstep(-.052,.153,edge);
          float dark=veil*(.58*core+.42*deep)*(1.-.66*rushWater.x);
          // Keep some sky reflection and moving caustics over the shape.
          vec3 shade=vec3(.003,.016,.020)+col*clamp(.105+.14*flow.y+.44*chop.x,.045,.24);
          col=mix(col,shade,dark);
          alpha=max(alpha,.88*dark);
          if(flatMode>.5 || rushAge< -1.5)return;

          // A bow wave trails the shoulders, then broken ripples spread
          // independently from where the line parted.
          float bow=abs(length(vec2((s-.135)*.88,y))-.163);
          float seam=abs(a-(.147+.114*max(0.,s-.19)));
          float ridge=1.-smoothstep(.003,.044,mix(bow,seam,smoothstep(.12,.23,s)));
          float foam=ridge*(1.-smoothstep(.21,.78,s))*veil*veil*.38;
          if(rushAge>-.065){
            float t=max(0.,rushAge+.065);
            float radius=length(q+flow*.024+chop*.07);
            float front=radius-.51*pow(t,.78);
            float boil=1.-smoothstep(.003,.034,abs(front));
            float ring=1.-smoothstep(.0,.023,abs(front+.061));
            float froth=(1.-smoothstep(.0,.16,radius))*(1.-smoothstep(.13,.65,t));
            foam+=(.53*boil+.28*ring+froth)*smoothstep(0.,.1,t)*(1.-smoothstep(.14,1.21,t));
            // The wake outlives the body. Two short, turbulent strokes
            // shear the water on either side of the departing tail.
            vec2 wake=q-vec2(.19,.045*away);
            float lag=t-.23-.33*clamp(q.x,-.3,.82);
            float churn=smoothstep(0.,.17,lag)*(1.-smoothstep(.19,.87,lag));
            float trail=length(vec2(wake.x*.49,wake.y-.14*wake.x)+flow*.056);
            float roll=(1.-smoothstep(.06,.28,trail))*churn;
            float bubbles=clamp(.29+flow.y*1.9+chop.x*4.,0.,1.);
            foam+=roll*bubbles*.9;
            col=mix(col,vec3(.16,.34,.33),roll*(.17+.22*bubbles)*(1.-.78*rushWater.x));
          }
          foam=clamp(foam*(.5+flow.x*1.3+chop.y*2.7)*rushWater.y,0.,.82);
          col=mix(col,vec3(.76,.91,.89),foam);
          alpha=max(alpha,foam);
        }
        // The red channel measures how recently the magnet passed this
        // patch. The green channel tapers the plume during the final lift.
        void sediment(vec2 p, float dst, vec2 chop, inout vec3 col, inout float alpha) {
          if(siltSpan.y<=0.)return;
          vec2 off=p-siltPath.xy;
          float s=dot(off,siltPath.zw);
          float side=dot(off,vec2(-siltPath.w,siltPath.z));
          if(s<siltSpan.w-3. || s>siltSpan.y+1.4 || abs(side)>3.2)return;
          vec2 uv=p*.115;
          vec2 eddy=texture2D(noiseMap,uv*.69+seconds*.006).rg-.5;
          vec2 curl=texture2D(noiseMap,uv*1.47+eddy*.083-seconds*.009).rg-.5;
          vec2 drift=eddy*.7+curl*.43+chop*.45;
          float along=s+drift.x*.42;
          float at=clamp(along,0.,siltSpan.y);
          vec2 patchAge=texture2D(siltMap,vec2((.5+at*siltSpan.x*255.)/256.,.5)).rg;
          if(patchAge.x<=.002)return;
          float age=1.-patchAge.x;
          float spread=sqrt(age)*siltSpan.z;
          float swirls=texture2D(noiseMap,uv*1.8+drift*.154+vec2(.06,-.08)*spread).b;
          float grain=texture2D(noiseMap,uv*4.7-drift*.27).b;
          float fleck=clamp(.64*swirls+.36*grain,0.,1.);
          float width=(.57+.96*spread+.39*fleck)*(1.+.58*smoothstep(12.,42.,dst));
          float crossFlow=side+drift.y*(.5+.79*spread)+.16*sin(at*2.4+eddy.x*2.);
          float dist=length(vec2(crossFlow,(along-at)*.86))/width;
          float plume=(1.-smoothstep(.04,1.12,dist+.44*(.47-fleck)))
            *smoothstep(0.,.86,patchAge.x)*patchAge.y;
          plume*=smoothstep(0.,.42,siltSpan.y)*(.74+.38*fleck);
          // Dark organic sediment in the shallows, paler silt in the bay.
          // A dense streak rolls outward into lighter suspended grains.
          float pale=smoothstep(4.,14.,deep);
          float core=1.-smoothstep(.06,.57,dist+.17*(swirls-.5));
          float density=clamp(.38+1.7*(fleck-.48)+.22*spread-.26*core,0.,1.);
          vec3 mud=mix(vec3(.047,.025,.009),vec3(.27,.152,.05),density);
          vec3 clay=mix(mud,mix(vec3(.113,.069,.032),vec3(.49,.327,.14),density),pale);
          clay*=1.-.35*gloom;
          // Leave some reflected light and surface waves above the cloud.
          col=mix(col,clay,.90*plume);
          alpha=mix(alpha,.94,plume);
        }
        void main(){
          vec2 p=world.xz;
          vec3 view=cameraPosition-world;
          float dst=length(view);
          view/=max(.00001,dst);
          vec2 a=texture2D(noiseMap,p*vec2(.029,.047)+seconds*vec2(.009,.017)).rg-.5;
          vec2 b=texture2D(noiseMap,p.yx*vec2(.074,.034)-seconds*vec2(.011,.009)).rg-.5;
          vec2 slope=(a+b.yx*.66)*.181;
          if(detail>.5) slope+=(texture2D(noiseMap,p*vec2(.13,.19)-seconds*.021).rg-.5)*.072;
          vec2 dr=p-trail.xy;
          float aft=-dot(dr,trail.zw);
          float across=abs(dot(dr,vec2(-trail.w,trail.z)));
          float wave=across-.32*aft-1.28;
          float bow=exp(-.9*wave*wave)*speed*smoothstep(-4.,-.3,aft)*(1.-smoothstep(3.,22.,aft));
          slope+=bow*vec2(sin(wave*5.),cos(wave*4.))*.26;
          vec2 toward=p-floatPos.xy;
          float at=length(toward);
          // Disturb the reflection at the float's actual water contact.
          // Widen the ripples slightly along a grazing sightline so they
          // still cover a pixel when fishing at the end of a long line.
          float trough=0., crest=0.;
          if(floatPos.z>0. && at<32.*floatPos.z){
            vec2 axis=normalize(cameraPosition.xz-floatPos.xy);
            vec2 local=vec2(dot(toward,vec2(-axis.y,axis.x)),dot(toward,axis));
            local.y*=clamp(abs(view.y)*4.,.14,1.);
            float d=length(local)/floatPos.z;
            float phase=d*3.25-seconds*5.+a.y*.8+dot(local,b)*.34;
            float envelope=(1.-smoothstep(.9,4.1+floatPos.w*1.7,d))*(.6+floatPos.w);
            float wave=sin(phase)*envelope*(.79+.21*cos(1.6*local.x+.8*seconds));
            slope+=toward/max(at,.01)*wave*.126;
            trough=(1.-smoothstep(.6,1.52,d))*.58+max(0.,-wave)*.32;
            crest=max(0.,wave)*(.22+.19*b.x);
          }
          slope*=1.-flatMode;
          vec3 N=normalize(vec3(slope.x,1.,slope.y));
          float face=max(0.,dot(N,view));
          vec3 r=reflect(-view,N);
          vec3 reflected=atmosphere(vec3(r.x,abs(r.y),r.z),0.);
          float fres=.15+.76*pow(1.-face,3.45);
          if(hasMirror>.5) {
            vec4 q=project*vec4(world,1.);
            // At grazing angles a ripple must not sample above the waterline.
            vec2 uv=q.xy/q.w*.5+.5+slope*.15*smoothstep(0.,.075,view.y);
            vec2 edge=min(uv,1.-uv);
            float coverage=smoothstep(0.,.042,min(edge.x,edge.y))*step(0.,q.w);
            reflected=mix(reflected,texture2D(mirror,clamp(uv,.001,.999)).rgb,.89*coverage);
          }
          float glint=pow(max(0.,dot(r,sunDir)),450.)*(1.-gloom);
          vec3 body=tint*(.95+slope.y*1.4);
          vec3 col=mix(body,reflected,fres*(1.-flatMode));
          col+=vec3(1.92,1.42,.75)*glint*(1.-flatMode);
          col=mix(col,vec3(.76,.84,.75),bow*(.45+b.y));
          col=mix(col,haze,smoothstep(fogSpan.x,fogSpan.y,dst));
          float alpha=.59+.18*smoothstep(0.,15.,deep)+.18*(1.-face);
          // Let fish silhouettes and markings through below a working rod.
          float clear=fishing*(1.-smoothstep(21.,58.,dst));
          alpha=mix(alpha,.32,clear);
          col=mix(col,body,.27*clear);
          passingShadow(p,slope,col,alpha);
          col*=1.-min(.74,trough);
          col=mix(col,vec3(.89,.96,.88),crest);
          alpha+=.46*(trough+crest);
          sediment(p,dst,slope,col,alpha);
          gl_FragColor=vec4(col,clamp(alpha,.36,.975));
          ${finish}
        }
      `
    });
    let target, tick=0, fresh=false, previous;
    const camera=new T.PerspectiveCamera();
    const direction=new T.Vector3(), up=new T.Vector3();
    const lastRotation=new T.Quaternion(), lastLens=new T.Matrix4();
    const turnLimit=Math.cos(T.MathUtils.degToRad(2)/2);
    const last=new T.Vector2(), delta=new T.Vector2();
    function reflect(renderer, scene, source) {
      const u=shared;
      if (!u.detail.value || u.flatMode.value || source.position.y<.1 || source===camera) {
        fresh=false; u.hasMirror.value=0; return;
      }
      // Reproject the prior view between updates. Avoid the cost of a second
      // shadow pass, and never draw a reflection of a reflection.
      const width=u.detail.value>1 ? 768 : 432;
      if (fresh && target.width===width && lastLens.equals(source.projectionMatrix) &&
          Math.abs(lastRotation.dot(source.quaternion))>turnLimit &&
          ++tick < (u.detail.value>1 ? 2 : 5)) return;
      tick=0;
      lastLens.copy(source.projectionMatrix);
      lastRotation.copy(source.quaternion);
      if(!target) target=new T.WebGLRenderTarget(width,width*9/16);
      else if(target.width!==width) target.setSize(width,width*9/16);
      const old=renderer.getRenderTarget(), shadows=renderer.shadowMap.autoUpdate;
      source.getWorldDirection(direction);
      up.set(0,1,0).applyQuaternion(source.quaternion);
      camera.position.copy(source.position); camera.position.y*=-1;
      direction.y*=-1; up.y*=-1; camera.up.copy(up);
      camera.lookAt(direction.add(camera.position));
      // Leave room beyond the viewport for ripple distortion and camera
      // travel between refreshes. Project the water with this same lens.
      camera.projectionMatrix.copy(source.projectionMatrix);
      camera.projectionMatrix.elements[0]*=.82;
      camera.projectionMatrix.elements[5]*=.82;
      camera.updateMatrixWorld();
      u.project.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      // Clip to the real waterline in reflected camera space. Without this
      // plane the submerged half of every piling reflects up into the air.
      const plane=reflect.plane||(reflect.plane=new T.Plane());
      plane.setComponents(0,1,0,-.016).applyMatrix4(camera.matrixWorldInverse);
      const clip=reflect.clip||(reflect.clip=new T.Vector4());
      clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      const projection=camera.projectionMatrix.elements;
      const q=reflect.corner||(reflect.corner=new T.Vector4());
      q.set((Math.sign(clip.x)+projection[8])/projection[0],(Math.sign(clip.y)+projection[9])/projection[5],
        -1,(1+projection[10])/projection[14]);
      clip.multiplyScalar(2/clip.dot(q));
      projection[2]=clip.x;projection[6]=clip.y;projection[10]=clip.z+1;projection[14]=clip.w;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      this.visible=false;
      try {
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(target);
        // The transparent net can leave depth writes disabled. WebGL honors
        // that mask during clear, so old silhouettes would cut into the lake.
        renderer.state.buffers.depth.setMask(true);
        if (!renderer.autoClear || !renderer.autoClearDepth) renderer.clearDepth();
        renderer.render(scene,camera);
        u.mirror.value=target.texture;
        u.hasMirror.value=1; fresh=true;
      } finally {
        renderer.setRenderTarget(old);
        renderer.shadowMap.autoUpdate=shadows;
        this.visible=true;
      }
    }
    function step(dt, focus, bobber, gloom, still, dredge, rush) {
      const u=shared, q=tier();
      u.detail.value=q==='high'?2:q==='low'?0:1;
      u.flatMode.value=+(flat||contrast());
      u.gloom.value=gloom;
      u.fogSpan.value.set(scene.fog.near,scene.fog.far);
      const moving=!(still||reduced()||u.flatMode.value);
      if(moving) u.seconds.value+=dt;
      silt.step(dt,dredge,moving);
      if(rush){
        // Age zero is the crack of the line. The snout passes the rig
        // first, then the shoulders and a last flick as it dives away.
        const t=rush.age, smooth=T.MathUtils.smoothstep;
        const calm=still||reduced();
        const rise=smooth(t,-.92,-.08), dive=1-smooth(t,.35,calm?1.1:.74);
        const haze=smooth(rush.depthFt,2,19);
        const kick=calm?0:smooth(t,-.05,.08)*(1-smooth(t,.26,.54));
        const drive=calm?0:smooth(t,.08,.34);
        // Keep the mouth at the hook through the break, then go from
        // less than one body length per second to almost three.
        const travel=calm ? .42 : .055+(t<0 ? 1.13*t+.14*t*t : .72*t+2.18*Math.max(0,t-.13)*drive);
        const phase=calm ? 0 : 7*t+16*Math.min(.5,Math.max(0,t));
        u.rushAge.value=calm?-2:t; // No moving wake in reduced motion.
        u.rushTarget.value.set(rush.x,rush.z,rush.span,rise*dive);
        u.rushMotion.value.set(rush.fx,rush.fz,travel,phase);
        u.rushWater.value.set(haze,rush.surface,kick,drive);
      }else u.rushTarget.value.z=0;
      const fp=u.floatPos.value;
      // Clear the surface for close, shallow takes. Deep tackle and
      // hooked fish emerge gradually as the line comes back up.
      // Ease out the clear patch when the float goes under instead of
      // changing the reflection across the whole lake on the break frame.
      const clarity=rush ? 1-T.MathUtils.smoothstep(rush.age,.07,1.28) : bobber?.visible?1:0;
      u.fishing.value=clarity*(1-T.MathUtils.smoothstep(rush?.depthFt||bobber?.userData?.workingDepth||0,3,10));
      if(moving && bobber?.visible && bobber.userData?.surfaceRadius && !(rush && rush.age>-.14))
        fp.set(bobber.position.x,bobber.position.z,bobber.userData.surfaceRadius,bobber.userData.ripple);
      else fp.z=0;
      let wake=0;
      if(focus) {
        delta.set(focus.x,focus.z).sub(last);
        const length=delta.length();
        if(moving && previous && length>0 && length<5 && dt>0) {
          delta.normalize();
          u.trail.value.set(focus.x,focus.z,delta.x,delta.y);
          wake=U.clamp(length/dt/21,0,1);
        }
        last.set(focus.x,focus.z);previous=true;
      }
      u.speed.value=moving?U.damp(u.speed.value,wake,4,dt):0;
    }
    return {skyMat,waterMat,step,reflect,
      reset(){
        // No stale wake or mirrored camera after a jump from title to dock.
        fresh=false;previous=false;shared.speed.value=shared.hasMirror.value=0;
        shared.rushTarget.value.z=0;
        silt.reset();
      },
      dispose(){silt.dispose();target?.dispose();skyMat.dispose();waterMat.dispose();}
    };
  }

  // Three independently ridged, concentric mountain ranges. The far range
  // receives granite scree and wind-scoured snow over its upper saddles.
  function ranges() {
    const r=U.rng(937);
    const p=[],c=[],ix=[];
    const segments=640, rows=7;
    for(let band=0;band<3;band++) {
      const radius=2100-band*460, start=p.length/3;
      for(let i=0;i<=segments;i++) {
        const angle=i*TAU/segments;
        const ridge=Math.abs(Math.sin(4*angle+band*5)+.46*Math.sin(13*angle+band)+.28*Math.sin(24*angle)+.112*Math.sin(55*angle+band));
        const rise=radius*(.272-.101*band)*(.39+ridge*.49+r.range(-.044,.044));
        for(let j=0;j<=rows;j++) {
          const t=j/rows;
          const f=angle+.061*Math.sin(9*angle+band)*t*t;
          const rad=radius*(1-.28*t+.04*Math.sin(56*f)+r.range(-.016,.016));
          const y=rise*(1-t)-t*74+(j?r.range(-16,16):0);
          p.push(Math.cos(f)*rad,y,Math.sin(f)*rad);
          const color=new T.Color([0x98b3c5,0x718d9a,0x446464][band]);
          if(!band) color.lerp(new T.Color(0xffefd5),U.clamp((y+r.range(-112,112)-402)/97,0,1));
          color.multiplyScalar(.85+r.next()*.13+.10*Math.sin(47*f)).toArray(c,c.length);
          if(i&&j) {
            const k=start+(rows+1)*i+j;
            ix.push(k,k-1,k-rows-1,k-1,k-rows-2,k-rows-1);
          }
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
    geo.setIndex(ix);
    // Faces must point into the ring for diffuse light. Back faces are
    // handled by the material as the folds turn in toward the viewer.
    geo.computeVertexNormals();
    const mat=new T.MeshLambertMaterial({vertexColors:true,fog:false,side:T.DoubleSide,emissive:0xa2bdc9,emissiveIntensity:.15});
    const fogLevel={value:0};
    mat.onBeforeCompile=s=>{
      s.uniforms.ridgeNoise={value:field};
      s.uniforms.fogLevel=fogLevel;
      s.vertexShader='varying vec3 ridge;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n ridge=position;');
      s.fragmentShader='uniform sampler2D ridgeNoise; uniform float fogLevel; varying vec3 ridge;\n'+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 rock=vec2(atan(ridge.z,ridge.x)*3.18309886,ridge.y*.0018);
        float scar=texture2D(ridgeNoise,rock*.5).b;
        rock.x+=.2*scar+.05*rock.y;
        float crag=texture2D(ridgeNoise,rock).b;
        float dust=texture2D(ridgeNoise,rock*3.51).b;
        float scree=texture2D(ridgeNoise,rock*7.01).b;
        float snow=smoothstep(417.,445.,ridge.y+347.*(crag-.55)+75.*(scar-.5)+91.*(dust-.5));
        diffuseColor.rgb*=.51+.33*dust+.44*crag+.27*scree;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.92,.84)*(.7+.6*dust),snow);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.55,.57),.52*(1.-smoothstep(0.,112.,ridge.y)));`)
        .replace('#include <opaque_fragment>',`
          outgoingLight=mix(outgoingLight,vec3(.237,.329,.394),.96*fogLevel);
          #include <opaque_fragment>`);
    };
    const m=new T.Mesh(geo,mat);
    m.name='Three Sisters • glacial divide';
    m.userData.weather=k=>{fogLevel.value=k;};
    return m;
  }

  // Batch immutable joinery, foliage and fixtures by material. Object-level
  // groups retain their real pick geometry and existing interaction anchors.
  const cube=new T.BoxGeometry(), peg=new T.CylinderGeometry(1,1,1,12), stone=new T.IcosahedronGeometry(1,1);
  const base=new T.MeshStandardMaterial({vertexColors:true,roughness:.88});
  const patina=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.46});
  const timber=new T.MeshStandardMaterial({vertexColors:true,roughness:.78});
  const foliage=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const lantern=new T.MeshBasicMaterial({vertexColors:true});
  const needles=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  needles.onBeforeCompile=s=>{
    s.uniforms.varyBranch={value:field};
    s.vertexShader='varying vec2 branch;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n branch=uv;');
    s.fragmentShader='uniform sampler2D varyBranch;varying vec2 branch;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float frond=texture2D(varyBranch,branch*vec2(.56,.28)).b;
      float sprig=texture2D(varyBranch,branch*vec2(1.58,.84)).b;
      if(branch.y<.37 && (frond+sprig)*.49<.55-.43*branch.y)discard;
      diffuseColor.rgb*=.23+frond+.69*sprig;`);
  };
  const stalk=new T.CylinderGeometry(.88,1,1,5,1,true);
  const plume=new T.IcosahedronGeometry(1,1);
  const grove=new T.MeshLambertMaterial({vertexColors:true});
  grove.onBeforeCompile=s=>{
    s.uniforms.leaves={value:field};
    s.vertexShader='varying vec3 cluster;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n cluster=position;');
    s.fragmentShader='uniform sampler2D leaves;varying vec3 cluster;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 sampleAt=vec2(cluster.x+cluster.z*.36,cluster.y+cluster.z*.82);
      float spray=texture2D(leaves,sampleAt*.53).b;
      float leaf=texture2D(leaves,sampleAt*1.31).b;
      if(spray*.6+leaf*.4<.332)discard;
      diffuseColor.rgb*=.1+spray+.72*leaf;`);
  };
  const xyz=new T.Vector3(), norm=new T.Vector3(), mx=new T.Matrix4(), normal=new T.Matrix3(), scratch=new T.Object3D();
  const tint=new T.Color();
  class Bundle {
    constructor(){this.p=[];this.n=[];this.c=[];this.i=[];this.uv=[];}
    add(g,col,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      scratch.position.set(x,y,z);scratch.rotation.set(rx,ry,rz);scratch.scale.set(w,h,d);scratch.updateMatrix();
      mx.copy(scratch.matrix);normal.getNormalMatrix(mx);
      const offset=this.p.length/3;
      const {position,normal:N,uv}=g.attributes;
      tint.set(col);
      for(let i=0;i<position.count;i++) {
        xyz.fromBufferAttribute(position,i).applyMatrix4(mx).toArray(this.p,this.p.length);
        norm.fromBufferAttribute(N,i).applyNormalMatrix(normal).toArray(this.n,this.n.length);
        tint.toArray(this.c,this.c.length);
        this.uv.push((uv?uv.getX(i):0)+x*.3,(uv?uv.getY(i):0)+z*.32);
      }
      const count=g.index?g.index.count:position.count;
      for(let i=0;i<count;i++)this.i.push(offset+(g.index?g.index.getX(i):i));
    }
    box(...args) {this.add(cube,...args);}
    pin(col,x,y,z,rad,len,rx=0,ry=0,rz=0){this.add(peg,col,x,y,z,rad,len,rad,rx,ry,rz);}
    geometry(){
      const g=new T.BufferGeometry();
      for(const [name,arr,size] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['uv',this.uv,2]])
        g.setAttribute(name,new T.Float32BufferAttribute(arr,size));
      g.setIndex(this.i);
      return g;
    }
    draw(parent,mat=base,cast=true) {
      if(!this.i.length)return;
      const m=new T.Mesh(this.geometry(),mat);
      m.castShadow=cast;m.receiveShadow=true;
      parent.add(m);return m;
    }
  }

  // Fir boughs droop from the central leader in irregular skirts. The two
  // lower cuts leave a visible trunk and shadow under the canopy.
  function fir(r, near) {
    const b=new Bundle(), sides=near?16:7, layers=near?7:3;
    b.add(stalk,0x674632,0,5,0,.29,12,.29);
    if(near) {
      for(let i=1;i<b.uv.length;i+=2)b.uv[i]=.67;
      for(let i=0;i<5;i++){
        const a=i*1.257;
        b.add(stalk,0x563b2a,.53*Math.sin(a),.12,.53*Math.cos(a),.14,1.39,.14,-1.29,a);
      }
      // Lobed, arching branch fans. Each has a central fold and a second
      // row of new growth below. Their ragged tips use a cutout mask.
      for(let j=0;j<62;j++) {
        const a=j*2.39996, growth=j/62;
        const y=5.1+growth*12.6+r.range(-.32,.32), span=(4.9-growth*4.05)*r.range(.74,1.02);
        const cos=Math.cos(a),sin=Math.sin(a),i=b.p.length/3;
        const col=new T.Color(r.pick([0x376247,0x41654b,0x52775a])).multiplyScalar(.75+growth*.63);
        for(const [distance,width,down] of [[0,0,0],[.76,-.44,1.96],[1,0,1.46],[.76,.44,2.12],[.53,0,.29]]){
          b.p.push(span*(distance*cos+width*sin),y-down*(1.3-.4*growth),span*(distance*sin-width*cos));
          b.n.push(cos*.73-width*sin,.72,sin*.73+width*cos);
          b.uv.push(width+.5,1-distance);
          col.clone().multiplyScalar(.38+distance*.62).toArray(b.c,b.c.length);
        }
        b.i.push(i,i+1,i+4,i+1,i+2,i+4,i+2,i+3,i+4,i+3,i,i+4);
      }
      b.add(new T.ConeGeometry(1.44,4.32,8),0x53815e,0,16.15,0,1,1,1);
      return b.geometry();
    }
    for(let j=0;j<layers;j++) {
      const h=j/layers, start=b.p.length/3;
      const y=3+h*14.1, radius=(1-h)*4.1+.5;
      const origin=r.next()*TAU;
      const col=new T.Color(0x365b42).multiplyScalar(.68+.9*h);
      for(let k=0;k<sides;k++) {
        const a=origin+k*TAU/sides;
        const cut=r.range(.55,1.12)*(k%2?.82:1), x=radius*Math.sin(a)*cut,z=radius*Math.cos(a)*cut;
        b.p.push(x,y+r.range(-.74,.6),z,x*.66,y+1.61,z*.66,x*.07,y+5.92,z*.07);
        for(let q=0;q<3;q++) {
          b.n.push(Math.sin(a),.44,Math.cos(a));
          b.uv.push(k/sides,q/2);
          col.clone().multiplyScalar(r.range(.73,1.31)*(q===0?.83:1)).toArray(b.c,b.c.length);
        }
        const u=start+3*k,v=start+3*((k+1)%sides);
        b.i.push(u,v,u+1,u+1,v,v+1,u+1,v+1,u+2,u+2,v+1,v+2);
      }
    }
    return b.geometry();
  }
  function stand(r, kind) {
    const b=new Bundle();
    if(kind==='oak') {
      b.add(stalk,0x5a4233,0,3.5,0,.42,8,.42);
      for(let i=0;i<6;i++) {
        const a=i*2.4, t=i*.68;
        b.add(plume,i%3?0x697f42:0x7e9244,t*Math.cos(a),11.4-.89*t,t*Math.sin(a),2.42,2.98,2.56,0,a,.42);
      }
    } else if(kind==='sedge') {
      for(let j=0;j<20;j++) {
        const a=j*2.4, rad=r.next()*1.12, h=r.range(.7,2.6);
        const x=Math.cos(a)*rad,z=Math.sin(a)*rad;
        const q=b.p.length/3;
        b.p.push(x-.085,-.4,z,x+.085,-.4,z,x*.94,h*.58,z*1.22,x*1.58,h,z*1.54);
        b.n.push(0,0,1,0,0,1,0,0,1,0,.67,.73);b.uv.push(0,0,1,0,.5,.6,.51,1);
        b.c.push(.04,.09,.035,.06,.095,.03,.18,.29,.064,.53,.56,.11);
        b.i.push(q,q+1,q+2,q+2,q+1,q+3);
      }
      for(let j=-1;j<=1;j++) {
        const y=2.03+r.range(-.36,.36);
        b.add(stalk,0x657237,j*.57,y*.46,0,.026,y*1.31,.026);
        b.add(stalk,0x693622,j*.57,y,0,.067,.37,.067);
      }
    } else {
      b.add(stone,0x928d80,0,.12,0,1,.76,1.29,.17,.52);
      b.add(stone,0x736e5c,.75,0,.64,.8,.64,.79,.18,.45);
    }
    return b.geometry();
  }

  // Plants yield to the hull, including the bow and stern, on every
  // approach. Sample the distance to the loft, leaving room for heel,
  // fenders and the trailing outboard. No physics or steering changes.
  function boatHull(boat,r){
    const {hullRows:rows,id}=boat.userData;
    if(!rows)return null;
    const motor=id==='motorboat', kayak=id==='kayak';
    return {x:r.x,z:r.z,c:Math.cos(r.head),s:Math.sin(r.head),rows,motor,
      margin:motor?.46:kayak?.22:.30,drop:motor?1.46:kayak?.79:.90};
  }
  function sameHull(a,b){
    return a&&b&&a.rows===b.rows&&a.x===b.x&&a.z===b.z&&a.c===b.c&&a.s===b.s;
  }
  function pressure(h,dx,dz,radius){
    if(dx*dx+dz*dz>(9+radius)**2)return 0;
    const x=Math.abs(dx*h.c+dz*h.s), z=dz*h.c-dx*h.s;
    const rows=h.rows, bow=rows[rows.length-1], stern=rows[0];
    let gap2=Infinity;
    if(z>stern.z&&x<stern.w)gap2=(z-stern.z)**2;
    if(z<bow.z&&x<bow.w)gap2=(z-bow.z)**2;
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j],u=b.w-a.w,v=b.z-a.z;
      const px=x-a.w,pz=z-a.z;
      if(z<=a.z&&z>=b.z&&px<=u*pz/v)return 1;
      const t=U.clamp((px*u+pz*v)/(u*u+v*v),0,1);
      gap2=Math.min(gap2,(px-u*t)**2+(pz-v*t)**2);
    }
    let gap=Math.sqrt(gap2);
    if(h.motor)gap=Math.min(gap,Math.hypot(Math.max(0,x-.75),Math.max(0,z-5.2,3.8-z)));
    return 1-U.smoothstep(U.clamp((gap-radius-h.margin)/2.3,0,1));
  }

  // Keep each leaf together with its blossom, stem and seed head inside
  // a single batched draw. Only the bed in contact needs a private mesh.
  const pressed=new WeakMap();
  function registerBed(root,mesh,plants){
    root.userData.weedbed=true;
    mesh.geometry.userData.plants=plants;
  }
  function liftBed(root){
    const state=pressed.get(root);
    if(!state)return;
    state.mesh.geometry.dispose();
    state.mesh.geometry=state.original;
    pressed.delete(root);
  }
  function brushBed(root,hull){
    const reach=12*root.scale.x+10;
    if(!hull||(root.position.x-hull.x)**2+(root.position.z-hull.z)**2>reach*reach){
      liftBed(root);return;
    }
    const state=pressed.get(root);
    if(sameHull(state?.hull,hull))return;
    const mesh=root.children[0],original=state?.original||mesh.geometry;
    mesh.updateWorldMatrix(true,false);
    const e=mesh.matrixWorld.elements,scale=Math.hypot(e[0],e[2]);
    const rest=original.attributes.position.array,normals=original.attributes.normal.array;
    let pos,n;
    for(const plant of original.userData.plants){
      const {x,z,radius,start,end}=plant;
      const dx=e[0]*x+e[8]*z+e[12]-hull.x,dz=e[2]*x+e[10]*z+e[14]-hull.z;
      const k=pressure(hull,dx,dz,scale*radius);
      if(k<=0)continue;
      if(!pos){
        if(mesh.geometry===original){
          pressed.set(root,{mesh,original,hull});
          mesh.geometry=original.clone();
          mesh.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
          mesh.geometry.attributes.normal.setUsage(T.DynamicDrawUsage);
        }else state.hull=hull;
        pos=mesh.geometry.attributes.position;
        n=mesh.geometry.attributes.normal;
        pos.array.set(rest);
        n.array.set(normals);
      }
      // Work in world units along the outward direction in this bed's
      // rotated frame. A leaf and its flower ride the bow wave together.
      const len=Math.hypot(dx,dz);
      const ux=len?(e[0]*dx+e[2]*dz)/(scale*len):1;
      const uz=len?(e[8]*dx+e[10]*dz)/(scale*len):0;
      const bend=Math.sin(1.5*k),fold=1-Math.cos(1.5*k);
      for(let i=start;i<end;i+=3){
        const y=rest[i+1];
        let out=.22*k;
        pos.array[i+1]-=hull.drop*k*k;
        // Only reeds rise above the flowers. Rotate their tips and normals
        // rather than flattening the seed heads or relighting distant pads.
        if(y>.3){
          const along=((rest[i]-x)*ux+(rest[i+2]-z)*uz)*scale;
          out+=y*bend-along*fold;
          pos.array[i+1]-=y*fold+along*bend;
          const face=(normals[i]*ux+normals[i+2]*uz)/scale;
          const turn=(normals[i+1]*bend-face*fold)*scale;
          n.array[i]+=ux*turn;
          n.array[i+1]-=normals[i+1]*fold+face*bend;
          n.array[i+2]+=uz*turn;
        }
        pos.array[i]+=ux*out/scale;
        pos.array[i+2]+=uz*out/scale;
      }
    }
    if(!pos){liftBed(root);return;}
    pos.needsUpdate=n.needsUpdate=true;
  }

  // A whole clump of bank grass is one instance. Fold its vertical axis
  // instead of modifying geometry shared by every clump on the lake.
  function brushSedge(m,hull){
    const rest=m.userData.upright,live=m.instanceMatrix.array;
    const was=m.userData.bent;
    if(sameHull(was,hull))return;
    if(was)live.set(rest);
    let bent=false;
    const {center,radius}=m.boundingSphere;
    if(hull&&(center.x-hull.x)**2+(center.z-hull.z)**2<(radius+13)**2){
      for(let i=0;i<rest.length;i+=16){
        const dx=rest[i+12]-hull.x,dz=rest[i+14]-hull.z;
        const scale=Math.hypot(rest[i],rest[i+2]);
        const k=pressure(hull,dx,dz,1.8*scale);
        if(k<=0)continue;
        const lean=.44*k*rest[i+5]/Math.max(1,Math.hypot(dx,dz));
        live[i+4]=dx*lean;
        live[i+5]=rest[i+5]*(1-.92*k);
        live[i+6]=dz*lean;
        live[i+13]=U.lerp(rest[i+13],-hull.drop-.22*rest[i+5],k);
        bent=true;
      }
    }
    if(was||bent)m.instanceMatrix.needsUpdate=true;
    m.userData.bent=bent?hull:null;
  }

  // Draw coastal groves in sectors, so frustum and visibility tests do
  // not submit the island when the camera is in the southern bay.
  function forest(L,groundAt,seed) {
    const r=U.rng(seed),root=new T.Group(), zones=new Map();
    const geo={pine:fir(r,false),spruce:fir(r,true),oak:stand(r,'oak'),sedge:stand(r,'sedge'),rock:stand(r,'rock')};
    const shrub=new Bundle();
    for(let i=0;i<6;i++){
      const a=i*2.39996, h=1.37-(i/6)*.89;
      const x=Math.cos(a)*(1.5-h),z=Math.sin(a)*(1.5-h);
      shrub.add(plume,r.pick([0x4e793a,0x678047,0x829845]),x,h*.81,z,.74,h*.76,.83,0,a,.58);
    }
    geo.shrub=shrub.geometry();
    function put(kind,x,z,scale) {
      const width=kind==='rock'||kind==='sedge'?142:360;
      const key=kind+':'+Math.floor(x/width)+':'+Math.floor(z/width);
      if(!zones.has(key))zones.set(key,{kind,matrices:[],colors:[]});
      const area=zones.get(key);
      scratch.position.set(x,groundAt(x,z)-.04,z);
      scratch.rotation.set(0,r.next()*TAU,0);
      scratch.scale.set(scale,scale*r.range(.83,1.33),scale);
      scratch.updateMatrix();area.matrices.push(scratch.matrix.clone());
      area.colors.push(new T.Color(kind==='oak'&&r.chance(.35)?0xffa87a:0xffffff).multiplyScalar(r.range(.69,1.4)));
    }
    for(const ring of [L.shore,L.island]) if(ring) {
      ring.forEach(([x,z],i)=>{
        const [x1,z1]=ring[(i+1)%ring.length];
        const len=Math.hypot(x1-x,z1-z)||1;
        let nx=(z1-z)/len,nz=(x-x1)/len;
        if(L.inWater(x+nx*7,z+nz*7)) {nx*=-1;nz*=-1;}
        for(let j=0;j<len;j+=5.6) {
          const u=x+(x1-x)*j/len,v=z+(z1-z)*j/len;
          const near=Math.hypot(u-L.dock.x,v-L.dock.z)<130;
          const yard=near&&Math.abs(u-L.dock.x)<28;
          for(let k=0;k<4;k++) {
            let setback=r.range(0,10)+k*k*9;
            if(yard)setback+=Math.abs(u-L.dock.x)<14?36:23;
            const xx=u+nx*setback, zz=v+nz*setback;
            if(L.inWater(xx,zz))continue;
            const kind=!k&&!yard ? (r.chance(.5)?'rock':'sedge')
              : (near&&k<3?'spruce':k<3&&r.chance(.18)?'oak':'pine');
            put(kind,xx,zz,kind==='rock'?r.range(.54,2.4):r.range(.6,near?1.32:1.71));
            if(k===1 && r.chance(.52)) put('shrub',xx-nx*3,zz-nz*3,r.range(.5,1.44));
          }
        }
      });
    }
    const d=L.dock;
    let shore=d.z-90;
    for(let j=0;j<260&&L.inWater(d.x,shore+1);j++)shore++;
    for(let j=0;j<72;j++) {
      const x=d.x+(j%2?-1:1)*r.range(8,38);
      const z=shore+r.range(0,4);
      put(j%3?'sedge':'rock',x,z,r.range(.34,.89));
    }
    for(let j=0;j<14;j++) put('sedge',d.x-40+r.range(-1.5,3),shore-4+r.range(-1.8,1.1),r.range(.74,1.39));
    for(let j=0;j<124;j++){
      const x=d.x+r.range(-62,62);
      const z=shore+r.range(18,42);
      const clearing=Math.abs(x-d.x)<6&&z<shore+26;
      put('shrub',x,clearing?z+12:z,r.range(.47,1.65));
    }
    for(let j=0;j<54;j++){
      const x=d.x+r.range(-90,90),z=shore+r.range(48,94);
      put('oak',x,z,r.range(.9,1.82));
    }
    for(const {kind,matrices,colors} of zones.values()) {
      const mat=kind==='spruce'?needles:kind==='shrub'||kind==='oak'?grove:foliage;
      const m=new T.InstancedMesh(geo[kind],mat,matrices.length);
      m.name='Shore • '+kind;
      matrices.forEach((mat,i)=>{m.setMatrixAt(i,mat);m.setColorAt(i,colors[i]);});
      if(kind==='sedge'){
        m.userData.sedge=true;
        m.userData.upright=m.instanceMatrix.array.slice();
        m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      }
      m.userData.total=m.count;
      m.userData.detail=kind==='rock'||kind==='sedge'||kind==='shrub';
      m.userData.pine=kind==='pine';
      m.castShadow=kind==='spruce'||kind==='oak';
      m.receiveShadow=true;
      m.computeBoundingSphere();
      root.add(m);
    }
    root.userData.dispose=()=>Object.values(geo).forEach(element=>element.dispose());
    root.userData.restore=()=>{
      for(const m of root.children)if(m.userData.bent)brushSedge(m,null);
    };
    root.userData.update=(camera,far,hull)=>{
      const q=tier(), low=q==='low',high=q==='high';
      for(const m of root.children){
        if(m.userData.sedge)brushSedge(m,hull);
        const radius=m.boundingSphere.radius;
        const dist=m.boundingSphere.center.distanceTo(camera)-radius;
        m.visible=dist<(m.userData.detail?(low?95:214):Math.min(far,low?595:1170));
        if(m.userData.pine){
          const fine=!low&&dist<(high?360:128);
          m.geometry=fine?geo.spruce:geo.pine;
          m.material=fine?needles:foliage;
        }
        const fraction=low?.43:high?1:.79;
        m.count=Math.max(1,Math.floor(m.userData.total*fraction*(dist>510?.31:dist>250?.49:1)));
      }
    };
    return root;
  }

  const CEDAR=0x9d623a, BRASS=0xc18c51, IVORY=0xf5dfa8, SAGE=0x245651, IRON=0x374445;
  const GOLD=0xeeb85a, CLAY=0xb3482a, WALNUT=0x603925;
  const templates=new Map();
  function model(name,build) {
    if(!templates.has(name)){
      textures(); timber.map=grain;
      const mesh=new T.Group(), w=new Bundle(),m=new Bundle(),light=new Bundle();
      build(w,m,light,mesh);
      w.draw(mesh,timber);m.draw(mesh,patina);light.draw(mesh,lantern,false);
      mesh.name=name;
      mesh.traverse(node=>{
        for(const component of [node,node.geometry,node.material,node.material?.map]){
          if(component?.userData)component.userData.sceneryShared=true;
        }
      });
      templates.set(name,mesh);
    }
    return templates.get(name).clone();
  }
  function label(g,title,x,y,z,width,height,subtitle='') {
    const cv=document.createElement('canvas');
    cv.width=768;cv.height=224;
    const c=cv.getContext('2d');
    c.fillStyle='#123f40';c.fillRect(0,0,768,224);
    c.strokeStyle='#dca558';c.lineWidth=8;c.strokeRect(9,9,750,206);
    c.fillStyle='#fff0bf';c.font='bold '+(subtitle?'92':'99')+'px Georgia';c.textAlign='center';
    c.fillText(title,384,subtitle?114:148,706);
    if(subtitle){c.font='bold 43px Segoe UI';c.fillStyle='#e6bd76';c.fillText(subtitle,384,186,685);}
    const t=new T.CanvasTexture(cv); t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
    const board=new T.Mesh(new T.BoxGeometry(width,height,.12),new T.MeshStandardMaterial({map:t,roughness:.74}));
    board.position.set(x,y,z);board.receiveShadow=true;g.add(board);
    return board;
  }
  function tackleShop() {
    return model('Walt’s • tackle & research',(w,m,l,g)=>{
      // Cedar clapboard siding, returned ends, recessed porch and standing-seam roof.
      const r=U.rng(86);
      w.box(WALNUT,0,2.3,-1,8.6,4.6,6.8);
      for(let i=0;i<15;i++){
        const y=.15+i*.302;
        const col=new T.Color(0xb15b37).multiplyScalar(r.range(.76,1.16));
        w.box(col,0,y,2.42,8.66,.33,.12,-.15);
        for(const side of [-1,1]) w.box(col,side*4.33,y,-1,.13,.33,6.95,0,0,.17*side);
      }
      for(const z of [2.42,-4.41]){
        for(let i=0;i<12;i++)w.box(CEDAR,0,4.66+i*.2,z,8.58-i*.734,.211,.17);
      }
      // Service door, lintel, ridge vent and flue masonry on the land side.
      w.box(IVORY,1.55,1.84,-4.44,1.81,3.68,.18);
      w.box(SAGE,1.55,1.79,-4.57,1.63,3.54,.14);
      for(let i=0;i<4;i++)w.box(0x35756b,1.55,.38+i*.79,-4.68,1.29,.64,.08);
      m.pin(BRASS,2.17,1.55,-4.78,.101,.141,Math.PI/2);
      w.box(IVORY,0,5.37,-4.53,1.56,.81,.13);
      for(let i=0;i<3;i++)w.box(SAGE,0,5.16+i*.22,-4.61,1.42,.13,.11,.22);
      for(let i=0;i<13;i++)w.box(WALNUT,2.6,5.88+i*.175,-2,1.048,.028,1.247);
      for(const side of [-1,1]){
        w.box(IVORY,side*4.24,2.3,2.48,.23,4.6,.24);
        w.box(IVORY,side*4.3,2.3,-4.37,.24,4.6,.24);
        w.box(WALNUT,side*4.41,.25,-1,.23,.39,6.88);
        w.box(IVORY,side*4.44,2.4,-1,.14,2.38,3.14);
        w.box(SAGE,side*4.53,2.4,-1,.05,2.18,2.97);
        for(let u=0;u<4;u++)for(let v=0;v<3;v++)l.box(u===1?0xffce78:0xffdfa2,side*4.57,1.71+v*.69,-2.08+u*.72,.041,.6,.609);
        w.box(CEDAR,side*4.6,1.11,-1,.49,.14,3.47);
        const angle=-.5*side;
        w.box(SAGE,side*2.38,5.91,-.69,5.57,.21,8.61,0,0,angle);
        for(const z of [3.66,-4.97])w.box(IVORY,side*2.38,5.89,z,5.58,.31,.22,0,0,angle);
        for(let i=0;i<=16;i++)w.box(0x3b766c,side*2.38,6.043,-4.92+i*.532,5.51,.058,.065,0,0,angle);
        // Transom windows and flower boxes
        const x=side*2.61;
        w.box(IVORY,x,2.09,2.57,2.25,2.14,.14);
        w.box(0x103338,x,2.09,2.66,2.06,1.93,.065);
        for(let i=0;i<3;i++)for(let j=0;j<2;j++) l.box(i===0?0xf9d18d:0xffb960,x+(i-1)*.676,1.63+j*.94,2.714,.57,.82,.032);
        w.box(IVORY,x,.97,2.77,2.44,.09,.42);
        w.box(SAGE,x,.77,2.81,2.09,.41,.34);
        for(let j=0;j<9;j++)w.add(stone,r.pick([0x466b3e,0xcb5441,0xe4ac4a]),x+(j-4)*.216,1.02,2.92,.14,r.range(.11,.27),.19);
        w.box(CEDAR,side*4,1.86,3.93,.23,3.92,.23);
        w.box(IVORY,side*3.64,3.53,3.93,.13,1.07,.13,0,0,-side*.73);
        w.box(WALNUT,side*3.72,-.43,3.88,.36,.91,.36);
      }
      w.box(IVORY,0,1.83,2.61,2.03,3.72,.18);
      w.box(SAGE,0,1.75,2.72,1.69,3.5,.18);
      l.box(0xffcc80,0,2.61,2.82,1.33,1.32,.05);
      w.box(SAGE,0,2.61,2.87,.06,1.32,.04);
      w.box(SAGE,0,2.61,2.87,1.33,.06,.04);
      m.pin(BRASS,.65,1.54,2.88,.095,.12,Math.PI*.5);
      w.box(0x315b52,0,4.13,3.4,9.26,.22,2.37,.207);
      w.box(IVORY,0,3.9,4.59,9.28,.23,.17);
      for(let i=0;i<6;i++)w.box(CEDAR,0,.015,2.63+i*.36,8.86,.19,.343);
      w.box(IRON,0,.06,0,8.9,.2,5.08);
      w.box(0x855640,2.6,6.57,-2,1.01,3,1.22);
      w.box(WALNUT,2.6,8.06,-2,1.24,.22,1.4);
      label(g,"WALT’S",0,5.29,2.79,4.57,1.48,"T A C K L E   •   R E S E A R C H");
      ring(w,m,-3.95,1.87,4.09);
    });
  }
  function ring(w,m,x,y,z){
    w.add(new T.TorusGeometry(.5,.14,9,36),CLAY,x,y,z,1,1,1);
    const band=new T.TorusGeometry(.5,.152,8,5,.32);
    for(let j=0;j<4;j++)w.add(band,IVORY,x,y,z,1,1,1,0,0,.58+Math.PI*j/2);
    m.add(new T.TorusGeometry(.69,.027,6,28),BRASS,x,y,z,1,1,1);
  }
  function jetty(len) {
    return model('Pier • '+len,(w,m)=>{
      const r=U.rng(171);
      const n=Math.round(len/.64), dz=len/n;
      for(let j=0;j<n;j++) {
        const z=-dz*j;
        w.box(new T.Color(0xab7750).multiplyScalar(r.range(.7,1.13)),0,0,z,4.65,.21,dz-.034,0,r.range(-.003,.003));
        for(const side of [-1,1])m.pin(IRON,1.84*side,.103,z,.04,.018);
      }
      for(const side of [-1,1]){
        const x=side*2.16;
        w.box(WALNUT,1.84*side,-.29,-len*.5,.32,.38,len);
        for(let z=-2;z>-len;z-=4.64){
          const y=z<-len+6?0:.57;
          w.pin(WALNUT,x,-2.42+y,z,.205,5);
          if(y) {
            m.pin(IRON,x,.67,z,.223,.135);
            w.pin(IVORY,x,.76,z,.223,.052);
            const loop=new T.TorusGeometry(.201,.034,5,12);
            for(let j=0;j<3;j++)w.add(loop,0xc4a47c,x,.29+j*.071,z,1,1,1,1.57);
          }
        }
        for(const z of [-4,-len+1.1]){
          m.box(IRON,x,.13,z,.22,.07,.64);
          m.pin(BRASS,x,.215,z,.064,.19);
          m.pin(IRON,x,.288,z,.064,.52,Math.PI*.5);
        }
      }
    });
  }
  function barrel() {
    return model('Oak cask',(w,m)=>{
      w.add(new T.LatheGeometry([[0,0],[.406,0],[.455,.27],[.484,.64],[.455,1.02],[.406,1.29],[0,1.29]].map(p=>new T.Vector2(...p)),24),CEDAR,0,0,0,1,1,1);
      for (let j=0;j<16;j++){
        const a=j*TAU/16;
        for(const s of [-1,1])w.box(WALNUT,.448*Math.sin(a),.643+s*.316,.448*Math.cos(a),.021,.63,.022,s*-.105,a);
      }
      for(const y of [.1,.38,.92,1.19])m.pin(IRON,0,y,0,(y<.2||y>1)?.444:.487,.071);
      w.pin(WALNUT,0,1.303,.21,.073,.039);
    });
  }
  function benchSeat(){
    return model('Park bench',(w,m)=>{
      for(const x of [-1.08,1.08]){
        m.box(IRON,x,.068,0,.13,.997,.62);
        m.box(IRON,x,1,-.34,.13,.83,.11,-.17);
      }
      for(let j=0;j<3;j++){
        w.box(CEDAR,0,.61,-.22+.241*j,2.81,.13,.21);
        w.box(SAGE,0,.83+.19*j,-.259-.036*j,2.81,.155,.106,-.17);
      }
    });
  }
  function crate(size=1){
    const g=model('Survey crate',(w,m)=>{
      w.box(WALNUT,0,.42,0,.964,.84,.964);
      for(let j=0;j<5;j++)w.box(CEDAR,0,.42,(j-2)*.198,1,.83,.18);
      for(const side of [-1,1]){
        for(let j=0;j<4;j++)w.box(CEDAR,0,.1+j*.206,.49*side,1,.18,.045);
        w.box(0xab7747,0,.41,.52*side,.12,1.13,.044,0,0,.876);
        for(const y of [.05,.79])m.box(IRON,side*.41,y,0,.092,.12,1.098);
      }
    });
    g.scale.setScalar(size);return g;
  }
  function lamp(){
    return model('Dock lantern',(w,m,l)=>{
      w.pin(WALNUT,0,1.18,0,.134,3.27);
      m.pin(IRON,0,2.77,0,.36,.16);
      l.pin(0xffcd73,0,3.22,0,.25,.74);
      for(let i=0;i<6;i++)m.pin(IRON,.26*Math.sin(i*TAU/6),3.21,.26*Math.cos(i*TAU/6),.024,.86);
      m.add(new T.CylinderGeometry(.075,.44,.36,6),SAGE,0,3.76,0,1,1,1);
      m.pin(BRASS,0,3.94,0,.068,.166);
    });
  }
  function signBoard(text) {
    // Both gameplay placements turn to face the lake. The interactive group
    // is rotated a quarter-turn at placement; use its origin for ray picking.
    const g=model('Wayfinder • '+text,(w,m,l,o)=>{
      w.box(WALNUT,0,1.57,0,.32,4.13,.34);
      w.box(CEDAR,0,3.5,0,4,1.49,.22);
      const b=label(o,text,0,3.5,.168,3.87,1.31);b.name='Painted sign';
      w.box(SAGE,0,4.278,0,4.36,.16,.59);
      for(const side of [-1,1])m.pin(BRASS,1.79*side,3.5,.234,.045,.038,Math.PI/2);
    });
    g.userData.board=g.getObjectByName('Painted sign');
    return g;
  }
  function dryingRack(){
    // A research station tags and releases. Dry the mesh nets here.
    return model('Net drying rack',(w,m)=>{
      for(const x of [-1.84,1.84]) w.pin(WALNUT,x,1.1,0,.092,3.0);
      w.box(CEDAR,0,2.48,0,3.96,.16,.16);
      for(let j=0;j<3;j++){
        const x=(j-1)*1.12;
        w.pin(CEDAR,x,1.96,.13,.055,1.04);
        m.add(new T.TorusGeometry(.45,.049,8,20),BRASS,x,1.01,.13,1,1,1);
        for(let i=-3;i<=3;i++) {
          const t=i*.121;
          const len=2*Math.sqrt(.455*.455-t*t);
          w.pin(IVORY,x+t,1.01,.13,.011,len);
          w.pin(IVORY,x,1.01+t,.13,.011,len,0,0,Math.PI/2);
        }
      }
    });
  }
  // One cached group per habitat and size class. A shoal never allocates
  // textures or material programs, even after a long trip.
  const oarLeaf=new T.CylinderGeometry(.4,.38,.031,14,1,false,.2,5.72);
  // Rings above and below the surface let the shaft bend at the waterline.
  // The last section stays in line with the seed head as it folds over.
  const reedStem=new T.CylinderGeometry(1,1,1,8,5,true);
  const shoalTint=new Map();
  function biomePatch({biome,seed,radius,colors}) {
    const variant=(seed>>>0)%4;
    const swamp=biome==='weedbed',rocky=biome==='rockyshore',shallow=biome==='shallows';
    const g=model('Habitat • '+biome+' '+variant,(w,m,l,root)=>{
      const r=U.rng(731+variant);
      const group=new Bundle(),plants=[];
      if(rocky||shallow) {
        for(let i=0;i<3;i++){
          const angle=2.08*i+r.range(-.8,.8);
          const x=Math.cos(angle)*8,z=Math.sin(angle)*8;
          for(let j=0;j<5;j++) {
            const size=rocky?r.range(.44,1.41):r.range(.13,.53);
            group.add(stone,r.pick([0x716a53,0x433b31,0x898168,0xb09e76]),
              x+r.range(-1.45,1.45),rocky?-.43:-2.19,z+r.range(-1.3,1.3),size,size*.78,size*1.14,r.range(-.4,.4),r.next()*TAU);
          }
        }
      } else if(swamp) {
        for(let j=0;j<25;j++) {
          const start=group.p.length;
          const x=r.range(5.2,9.31)*r.sign(), z=r.range(-5.8,5.8);
          const f=r.range(.61,1.41);
          group.add(oarLeaf,r.pick([0x4c7945,0x779346,0x3f692a]),x,.032+j*.001,z,f,1,f,0,r.next()*TAU);
          if(j%5===0) {
            group.add(reedStem,0x808b46,x,-.26,z,.026,2.86,.026);
            group.pin(WALNUT,x,1.04,z,.078,.32);
          }
          plants.push({x,z,radius:.4*f,start,end:group.p.length});
        }
      } else {
        for(let j=0;j<5;j++) {
          const x=r.range(5.7,9.1)*r.sign(),z=r.range(-5.7,5.7);
          w.add(stalk,CEDAR,x,-.02,z,.136,r.range(1.67,3.81),.136,0,r.next()*TAU,1.55);
          w.add(stalk,WALNUT,x,.03,z,.072,.87,.072,.18,r.next()*TAU,.88);
        }
      }
      const mesh=group.draw(root,base,false);
      if(swamp)registerBed(root,mesh,plants);
      if(!shoalTint.has(biome)){
        const c=new T.Color(colors?.biome||0x225e59);
        const material=new T.ShaderMaterial({
          transparent:true,depthWrite:false,
          uniforms:{shade:{value:c},noiseMap:{value:field}},
          vertexShader:`varying vec2 sampleAt;
            void main(){sampleAt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader:`
            varying vec2 sampleAt;
            uniform vec3 shade;
            uniform sampler2D noiseMap;
            void main(){
              float d=length(2.*sampleAt-1.);
              float wave=texture2D(noiseMap,sampleAt*.62).b;
              float blend=.12*(1.-smoothstep(.31,1.,d+.48*(wave-.5)));
              gl_FragColor=vec4(shade,blend);
              ${finish}
            }`
        });
        shoalTint.set(biome,material);
      }
      const stain=new T.Mesh(new T.PlaneGeometry(22,22),shoalTint.get(biome));
      stain.rotation.x=-Math.PI/2;stain.position.y=.023;stain.renderOrder=-1;
      root.add(stain);
    });
    const scale=U.clamp((radius||12)/11,.49,2.21);
    g.scale.set(scale,1,scale);
    g.rotation.y=((seed>>>3)%61)/10;
    return g;
  }
  const originalShop=A.shopInterior;
  function shopInterior(colors) {
    const g=originalShop(colors);
    // Keep the surrounding walls from clipping the small directional
    // light's shadow-frustum across the floor and Walt's shoulders.
    for(const child of g.children)if(child.isMesh)child.castShadow=false;
    g.add(model('Workshop details',(w,m,l,o)=>{
      // A small exterior beyond the open casement. All miniature trees
      // have real volume, so parallax changes through the conversation.
      const outdoors=new Bundle(),r=U.rng(851);
      const conifer=fir(r,true);
      for(let i=0;i<19;i++){
        const s=r.range(.22,.54);
        outdoors.add(conifer,0x98b69d,r.range(15,22),0,-24+i*1.31,s,s,s,0,r.next()*TAU);
      }
      outdoors.add(stone,0x859caa,30,-5,-18,9,16,21,.06,.28);
      outdoors.box(0xa6be71,18,-.48,-15,20,.68,40);
      outdoors.box(0x3c9795,10,-.13,-13,3,.035,30);
      outdoors.draw(o,base,false);
      for(let i=0;i<4;i++){
        const y=.44+i*.31;
        w.box(i%2?WALNUT:SAGE,-7.56,y,-5.941,1.11,.249,.06);
      }
      w.box(IVORY,-7.56,2.36,-5.946,1.04,1.27,.058);
      l.box(0xffdd9f,-7.56,2.36,-5.905,.88,1.112,.06);
      w.box(SAGE,-7.56,2.36,-5.869,.077,1.12,.078);
      w.box(SAGE,-7.56,2.36,-5.869,.88,.074,.078);
      for(let j=0;j<22;j++)w.box(j%3?CEDAR:0x915230,0,.002,-6.24+j*.59,16.78,.007,.567);
      for(let j=0;j<16;j++)w.box(j%3?0xb98450:0xc5905c,0,.167+j*.317,-6.32,16.72,.292,.062);
      for(const x of [-8.28,-.05,7.57])w.box(WALNUT,x,2.55,-6.14,.247,5.12,.28);
      for(const side of [-1,1]){
        w.box(WALNUT,8.27*side,.225,0,.136,.48,13);
        for(let j=0;j<13;j++)w.box(CEDAR,8.305*side,.721,-5.913+j*.993,.09,1.284,.975);
        w.box(SAGE,8.189*side,1.371,0,.196,.12,13);
        for(let j=0;j<5;j++)w.box(WALNUT,8.157*side,4.57,-4.87+j*2.4,.19,.9,.25);
      }
      for(const x of [-5.17,4.96]){
        m.pin(IRON,x,4.52,-2.61,.026,.99);
        m.add(new T.CylinderGeometry(.12,.59,.36,20),SAGE,x,4.07,-2.61,1,1,1);
        l.pin(0xffda85,x,3.86,-2.61,.494,.06);
        l.add(stone,0xffe394,x,3.79,-2.61,.14,.17,.14);
      }
      w.box(0xbe8151,0,1.835,-3.1,8.61,.066,2.02);
      m.box(BRASS,0,1.717,-2.079,8.61,.049,.059);
      for(const x of [-2.71,0,2.71]){
        w.box(SAGE,x,.815,-2.129,2.13,.866,.091);
        for(const y of [.428,1.2])m.box(BRASS,x,y,-2.073,2.018,.038,.034);
      }
      for(let j=0;j<6;j++){
        const x=2.9+(j%3)*1.5, y=2.64+Math.floor(j/3)*1.3;
        m.box(IRON,x,y+.039,-5.482,1.217,.042,.042);
        m.box(BRASS,x,y,-5.441,.17,.19,.064);
        m.box(IRON,x,y+.416,-5.92,.52,.105,.142);
      }
      m.box(IRON,-2.6,2.21,-2.69,.87,.33,.04);
      l.box(0xa9ce9e,-2.6,2.22,-2.662,.74,.24,.04);
      w.pin(WALNUT,2.7,2.531,-3.1,.36,.079);
      const bulb=new T.SphereGeometry(1,10,6);
      for(let j=0;j<14;j++){
        const a=j*2.4;
        w.add(bulb,[CLAY,IVORY,SAGE,GOLD][j%4],2.7+.213*Math.sin(a),1.948+j*.03,-3.1+.211*Math.cos(a),.077,.08,.074);
      }
      // Brass-lipped curio cases recessed beneath the counter.
      for(const x of [-2.71,0,2.71]){
        w.box(WALNUT,x,.372,-1.938,2.176,.079,.61);
        m.box(BRASS,x,.41,-1.649,2.19,.103,.059);
        for(const side of [-1,1])w.box(WALNUT,x+side*1.06,.827,-1.94,.075,.9,.58);
      }
    }));
    const save=RT.game?.getSave?.(),items=save?.items||[];
    if(RT.catches?.item) {
      const exhibit=(id,x,span,z=-1.84)=>{
        if(!items.includes(id))return;
        const model=RT.catches.item(id,span);
        const box=new T.Box3().setFromObject(model);
        const height=box.max.y-box.min.y,thick=box.max.z-box.min.z;
        model.scale.multiplyScalar(Math.min(1,.735/height,.482/thick));
        box.setFromObject(model);
        model.position.set(x-(box.max.x+box.min.x)*.5,.416-box.min.y,z-(box.max.z+box.min.z)*.5);
        g.add(model);
      };
      if(!save?.tools?.includes('acoustic_sonar')){
        exhibit('brass_frame',-2.71,1.38,-1.937);
        exhibit('gear_assembly',-2.71,.68,-1.72);
        exhibit('sound_comb',2.24,.87);
        exhibit('winding_key',3.13,.69);
      }
      exhibit('warden_lockbox',0,1.18);
      exhibit('warden_bell',-2.71,.81);
    }
    return g;
  }
  Object.assign(A,{tackleShop,jetty,barrel,benchSeat,crate,dockLamp:lamp,signBoard,dryingRack,shopInterior,biomePatch});
  function textureBed(mat){
    textures();
    mat.onBeforeCompile=s=>{
      s.uniforms.grit={value:field};
      s.vertexShader='varying vec2 bankUV;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n bankUV=uv;');
      s.fragmentShader='uniform sampler2D grit; varying vec2 bankUV;\n'+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float grains=texture2D(grit,bankUV*.53).b+.43*texture2D(grit,bankUV*2.7).r;
        diffuseColor.rgb*=.55+grains*.64;`);
    };
  }

  function timbers(seed,span) {
    const r=U.rng(seed),g=new T.Group(),b=new Bundle();
    g.name='Log jam';
    // Mark the exact edge of the navigable pass with splintered standing
    // timber. Its bark ends at the same x coordinate used by the hull.
    for(const side of [-1,1]) {
      const x=side*(span/2-.7);
      b.pin(WALNUT,x,0,0,.7,4.12);
      b.pin(0xc28955,x,2.066,0,.612,.054);
      b.pin(0x85643b,x-side*2.43,.44,1,.48,4.69,0,.3,1.54);
    }
    // Keep both ends inside this arm of the barrier. Dark waterlogged bark,
    // pale broken ends and stripped branches lie across one another.
    for(let i=0;i<span/4.6;i++) {
      const length=r.range(8,Math.min(span-1,24));
      const x=(span-length-1)*(r.next()-.5),z=r.range(-8,8);
      const rad=r.range(.37,.87),y=r.range(-.72,.24);
      const yaw=r.range(-1.1,1.1),pitch=Math.PI/2+r.range(-.15,.15);
      b.pin(r.pick([0x67432b,0x835f3c,0x624331]),x,y,z,rad,length,0,yaw,pitch);
      for(const side of [-1,1]){
        const off=side*.5*length;
        b.pin(0xc99253,x-off*Math.cos(yaw)*Math.sin(pitch),y+off*Math.cos(pitch),
          z+off*Math.sin(yaw)*Math.sin(pitch),rad*.78,.027,0,yaw,pitch);
      }
      b.pin(WALNUT,x,y+.64,z,rad*.25,r.range(1.98,3.6),0,yaw,r.range(-.73,.73));
    }
    b.draw(g,timber);
    return g;
  }

  function places(L,groundAt){
    const root=new T.Group(),r=U.rng(142);
    const pad=new T.CylinderGeometry(.51,.48,.035,15,1,false,0,5.92);
    const petals=new T.SphereGeometry(1,6,4);
    function habitat(name,x,z,kind,n) {
      const parent=new T.Group(),w=new Bundle(),m=new Bundle(),l=new Bundle();
      const plants=[];
      parent.name=name;parent.position.set(x,0,z);
      if(kind==='pads'||kind==='reeds'){
        for(let j=0;j<n;j++){
          const start=w.p.length;
          const u=r.range(-5,5),v=r.range(-3,3);
          w.add(pad,r.pick([0x7d993d,0x436b3f,0x508154]),u,.046+j*.0006,v,.78,1,.87,0,r.next()*TAU);
          if(j%4===0){
            for(let k=0;k<7;k++){
              const a=k/7*TAU;
              w.add(petals,0xffdad4,u+Math.sin(a)*.102,.127,v+Math.cos(a)*.102,.074,.117,.071,.63,a);
            }
            w.add(petals,GOLD,u,.191,v,.081,.071,.081);
          }
          if(kind==='reeds'&&j%2===0){
            w.add(reedStem,0x8f8a36,u,-.71,v,.048,5.14,.048);
            w.pin(0x67321e,u,1.78,v,.088,.5);
          }
          plants.push({x:u,z:v,radius:.45,start,end:w.p.length});
        }
      }else{
        // Numbered sounding floats are set back from the centre of the
        // research zone. They are navigation references, never scan targets.
        const color=kind==='ledges'?GOLD:kind==='fog'?0xfaf6d7:CLAY;
        for(let j=0;j<n;j++){
          const u=(j-(n-1)/2)*6.6;
          w.add(new T.CylinderGeometry(.38,.71,.77,12),color,u,.16,0,1,1,1);
          m.pin(IRON,u,.91,0,.12,1.09);
          w.pin(IVORY,u,1.29,0,.138,.27);
          l.pin(color,u,1.64,0,.17,.31);
          m.add(new T.TorusGeometry(.132,.03,6,12),IRON,u,1.91,0,1,1,1);
        }
      }
      const mesh=w.draw(parent,base,false);
      if(plants.length)registerBed(parent,mesh,plants);
      m.draw(parent,patina,false);l.draw(parent,lantern,false);
      root.add(parent);
    }
    const visited=new Set();
    for(const place of L.doc.places||[]){
      const key=place.x+' '+place.z;
      if(visited.has(key)||place.feature)continue;
      visited.add(key);
      const {label,x,z}=place;
      const type=/reed/.test(label)?'reeds':/weed/.test(label)?'pads':/fog|trench/.test(label)?'fog':/scrap/.test(label)?'scrap':'ledges';
      habitat(label,x+14,z-4,type,type==='pads'||type==='reeds'?44:type==='fog'?1:2);
    }
    for(const b of L.barriers||[])for(const s of [-1,1])habitat('Passage',b.gapX+s*(b.gapHalf+1),b.z+15,s<0?'scrap':'ledges',1);
    if(L.island?.length){
      const [x,z]=L.island[0], p=L.island[Math.floor(L.island.length*.5)];
      const cx=U.lerp(x,p[0],.17),cz=U.lerp(z,p[1],.17);
      const beacon=new T.Group(), w=new Bundle(),m=new Bundle(),l=new Bundle();
      beacon.name='Island weather station';beacon.position.set(cx,groundAt(cx,cz),cz);
      for(let j=0;j<5;j++) {
        const rad=5-j*.46;
        w.add(new T.CylinderGeometry(rad-.46,rad,6,24),j%2?CLAY:IVORY,0,2.83+j*6,0,1,1,1);
        w.box(IRON,0,3+j*6,rad-.23,1,1.8,.21,-.085);
      }
      m.pin(IRON,0,30,0,4,.61);m.pin(IRON,0,31.69,0,3.97,.19);
      for(let j=0;j<14;j++)m.pin(IRON,3.77*Math.sin(j*TAU/14),31,3.77*Math.cos(j*TAU/14),.088,1.53);
      l.pin(0xffda82,0,33.45,0,2.34,3.78);
      m.add(new T.ConeGeometry(3.61,3.41,16),CLAY,0,36.96,0,1,1,1);
      m.pin(BRASS,0,39,0,.194,2.1);
      w.draw(beacon,timber);m.draw(beacon,patina);l.draw(beacon,lantern,false);root.add(beacon);
    }
    let shore=L.dock.z-90;
    for(let i=0;i<260&&L.inWater(L.dock.x,shore+1);i++)shore++;
    habitat('Lily cove',L.dock.x-33,shore-8,'pads',35);
    habitat('Marsh margin',L.dock.x-37,shore-4,'reeds',41);
    root.userData.restore=()=>root.children.forEach(liftBed);
    root.userData.update=(camera,far,hull)=>{
      for(const child of root.children){
        child.visible=child.position.distanceTo(camera)<Math.min(far,child.name==='Island weather station'?1100:280);
        if(child.userData.weedbed)brushBed(child,hull);
      }
    };
    return root;
  }
  return {lightWater,ranges,forest,tier,contrast,textureBed,timbers,places,Bundle,boatHull,brushBed,liftBed};
})(THREE,RT.art,RT.util);
