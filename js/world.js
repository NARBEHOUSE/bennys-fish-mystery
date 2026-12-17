/** Whispering Lake. Chart owns navigation, shorelines, depths and barriers.
 * Y=0 is the shared hull / line / net contact plane. Surface normals, ripples,
 * light and boat wakes move in the shader without moving the contact plane. */
RT.world = (function(T,A,V,U){
  'use strict';
  const FT=.61, CELL=18, BANK_OUT=300;
  const warm=new T.Color(0xb1c2c6), grey=new T.Color(0x859da7);
  const SUN=new T.Vector3(285,227,-309);
  const scenes=new WeakMap();
  const smooth=t=>U.smoothstep(U.clamp(t,0,1));

  // One chart evaluation per lattice vertex, shared by the bed and lake.
  // Refine both axes around the jetty and town shoreline where objects touch.
  function lattice(L,groundAt,flat,C){
    const e=L.extent;
    function axis(lo,hi,center,range){
      const arr=[];
      for(let x=lo-BANK_OUT;x<hi+BANK_OUT;x+=CELL)if(Math.abs(x-center)>range)arr.push(x);
      for(let x=center-range;x<=center+range;x+=3)arr.push(x);
      return arr.sort((a,b)=>a-b);
    }
    const X=axis(e.minX,e.maxX,L.dock.x,60),Z=axis(e.minZ,e.maxZ,L.dock.z+54,32);
    const pos=[],col=[],wpos=[],wcol=[],uv=[],wuv=[],idx=[],wet=[];
    const shallow=new T.Color(flat?C.waterShallow||0x3dafb8:0x308d84);
    const med=new T.Color(flat?C.waterMid||0x195869:0x155e68);
    const deep=new T.Color(flat?C.waterDeep||0x082234:0x092d43);
    const sand=new T.Color(0xd1b078),grass=new T.Color(0x727936),mud=new T.Color(0x594228);
    const color=new T.Color(),bed=new T.Color();
    for(let j=0;j<Z.length;j++)for(let i=0;i<X.length;i++){
      const x=X[i],z=Z[j];
      const ft=L.depthAt(x,z);
      const y=ft?-ft*FT:groundAt(x,z);
      const fleck=.5+.28*Math.sin(.29*x+.055*z)+.22*Math.sin(.13*z-.2*x);
      pos.push(x,y,z);wpos.push(x,0,z);
      uv.push(x/21,z/21);wuv.push(ft,0);
      color.copy(shallow).lerp(med,smooth(ft/16)).lerp(deep,smooth((ft-13)/29));
      color.toArray(wcol,wcol.length);
      if(y<0)bed.copy(sand).lerp(color,smooth(ft/7));
      else bed.copy(sand).lerp(grass,smooth((y-.7+fleck*.16)/.51)).lerp(mud,.42*smooth((y-3)/8));
      bed.multiplyScalar(.66+fleck*.39).toArray(col,col.length);
    }
    // Insert exact chart crossings on all wet/dry edges. Interpolating
    // between bed and bank heights would otherwise move the apparent shore
    // several units inland, especially over the dredged mooring.
    const edges=new Map();
    function crossing(a,b) {
      const key=Math.min(a,b)*X.length*Z.length+Math.max(a,b);
      if(edges.has(key))return edges.get(key);
      const first=pos[3*a+1]<0;
      let lo=0,hi=1,x,z;
      for(let k=0;k<12;k++){
        const t=(lo+hi)*.5;
        x=U.lerp(pos[3*a],pos[3*b],t);
        z=U.lerp(pos[3*a+2],pos[3*b+2],t);
        if(L.inWater(x,z)===first)lo=t;else hi=t;
      }
      const vertex=pos.length/3;
      pos.push(x,0,z);wpos.push(x,0,z);
      uv.push(x/21,z/21);wuv.push(0,0);
      shallow.toArray(wcol,wcol.length);
      color.copy(sand).multiplyScalar(.63).toArray(col,col.length);
      edges.set(key,vertex);
      return vertex;
    }
    function face(a,b,c) {
      const total=+(pos[3*a+1]<0)+(pos[3*b+1]<0)+(pos[3*c+1]<0);
      if(total===0){idx.push(a,b,c);return;}
      if(total===3){idx.push(a,b,c);wet.push(a,b,c);return;}
      const firstWet=total===1;
      // Rotate the triangle until its isolated corner comes first. This
      // preserves the original face winding on both sides of the seam.
      if((pos[3*b+1]<0)===firstWet)[a,b,c]=[b,c,a];
      else if((pos[3*c+1]<0)===firstWet)[a,b,c]=[c,a,b];
      const ab=crossing(a,b),ac=crossing(a,c);
      idx.push(a,ab,ac,ab,b,c,ab,c,ac);
      if(firstWet)wet.push(a,ab,ac);else wet.push(ab,b,c,ab,c,ac);
    }
    for(let j=1;j<Z.length;j++)for(let i=1;i<X.length;i++){
      const v=j*X.length+i,a=v-X.length-1,b=a+1,c=v-1;
      face(a,c,b);face(b,c,v);
    }
    function mesh(p,c,t,faces) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('color',new T.Float32BufferAttribute(c,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(t,2));
      g.setIndex(faces);
      return g;
    }
    const soil=mesh(pos,col,uv,idx);
    soil.computeVertexNormals();
    return {soil,water:mesh(wpos,wcol,wuv,wet)};
  }

  function buildLake(scene,cfg={}){
    const L=cfg.chart;
    if(!L)throw Error('buildLake needs a chart');
    const flat=!!cfg.flat,C=cfg.colors||{},seed=cfg.seed||1;
    const previous=scenes.get(scene);
    if(previous && previous.doc===L.doc && previous.flat===flat && previous.seed===seed) {
      previous.resume(cfg.reducedMotion);return previous.lake;
    }
    previous?.destroy();
    const group=new T.Group();
    group.name='Whispering Lake';
    const fog=new T.Fog(warm,120,1280);
    scene.fog=fog;
    const sun=new T.DirectionalLight(0xffdfaa,2.07);
    sun.castShadow=true;
    const shadow=sun.shadow;
    shadow.mapSize.set(1024,1024);
    Object.assign(shadow.camera,{near:150,far:850,left:-42,right:42,top:42,bottom:-42});
    shadow.camera.updateProjectionMatrix();
    shadow.bias=-.00018;shadow.normalBias=.033;
    const hemi=new T.HemisphereLight(0xe3f5ff,0x907763,1.12);
    group.add(sun,sun.target,hemi);
    const stage=V.lightWater(scene,SUN,flat);
    const sky=new T.Mesh(new T.SphereGeometry(2850,40,20),stage.skyMat);
    sky.renderOrder=-3; sky.name='Clouds';
    const hills=V.ranges();
    sky.add(hills);group.add(sky);
    function groundAt(x,z) {
      const depth=L.depthAt(x,z);
      if(depth>0)return -depth*FT;
      const d=Math.min(BANK_OUT,L.toShore(x,z));
      const roll=Math.sin(x*.023+z*.035)*7.5+Math.cos(z*.016-x*.012)*6.6;
      return 1.11*smooth(d/16)+smooth(d/BANK_OUT)*(50+roll)+smooth((d-18)/72)*(5+Math.sin(.11*x+.08*z)*3);
    }
    const grid=lattice(L,groundAt,flat,C);
    const mud=new T.MeshStandardMaterial({vertexColors:true,roughness:.98});
    V.textureBed(mud);
    const bed=new T.Mesh(grid.soil,mud);
    bed.name='Charted bed'; bed.receiveShadow=true;
    const water=new T.Mesh(grid.water,stage.waterMat);
    water.name='Whispering Lake • reflection';water.renderOrder=-2;
    water.onBeforeRender=stage.reflect;
    group.add(bed,water);
    const trees=V.forest(L,groundAt,seed);
    group.add(trees);
    const landmarks=V.places(L,groundAt);
    group.add(landmarks);
    for(const b of L.barriers||[]) {
      if(b.kind !== 'logjam')continue;
      for(const [start,end] of [[b.fromX,b.gapX-b.gapHalf],[b.gapX+b.gapHalf,b.toX]]){
        const span=end-start;
        if(span<12)continue;
        const jam=V.timbers(Math.round(b.z+end),span);
        jam.position.set((start+end)/2,0,b.z);
        group.add(jam);
      }
    }
    // The same building and gangway seen when steering home from the water.
    const dock=new T.Group();dock.name='townDock';
    const x=L.dock.x;
    let z=L.dock.z-90;
    for(let i=0;i<260&&L.inWater(x,z+1);i++)z++;
    const jet=A.jetty(31,C);
    jet.position.set(x,Math.max(.55,groundAt(x,z+9)+.35),z+9.5);
    const shop=A.tackleShop(C);
    shop.position.set(x,groundAt(x,z+15)+.04,z+12);shop.rotation.y=Math.PI;
    // Only the interactive dock carries a main-menu sign. Out on the
    // water visitors can steer by the bench and the front porch.
    const bench=A.benchSeat(C);
    bench.position.set(x-10,groundAt(x-10,z+13)+.04,z+10);bench.rotation.y=Math.PI-.06;
    const cask=A.barrel(C);
    cask.position.set(x-5,groundAt(x-5,z+6)+.04,z+5.5);
    const lamp=A.dockLamp(C);
    lamp.position.set(x+5.5,groundAt(x+5.5,z+7.5),z+4.5);
    dock.add(jet,shop,bench,cask,lamp);group.add(dock);
    let gloom=0,still=!!cfg.reducedMotion;
    function setGloom(k) {
      gloom=U.clamp(k||0,0,1);
      fog.near=120-80*gloom;
      fog.far=1280-975*gloom;
      fog.color.copy(warm).lerp(grey,gloom);
      hills.userData.weather(gloom);
      sun.intensity=2.07*(1-.48*gloom);
      hemi.intensity=1.12*(1+.29*gloom);
    }
    function update(dt,camera,focus,bobber,hull,dredge,rush) {
      if(camera) {
        sky.position.copy(camera);
        trees.userData.update(camera,fog.far,hull);
        landmarks.userData.update(camera,fog.far,hull);
      }
      if(focus) {
        sun.target.position.copy(focus);
        sun.position.copy(focus).add(SUN);
      }
      stage.step(dt,focus,bobber,gloom,still,dredge,rush);
    }
    function resume(reduced=cfg.reducedMotion){
      still=!!reduced;stage.reset();
      setGloom(0);scene.add(group);scene.fog=fog;dock.visible=true;
      sun.position.copy(SUN);
    }
    // The Hub revisits one lake for every cast, shop trip and menu. Keep one
    // bounded instance per scene and release its private GPU data on rebuild.
    function dispose(){
      trees.userData.restore();landmarks.userData.restore();
      scene.remove(group);if(scene.fog===fog)scene.fog=null;
    }
    function destroy(){
      dispose();stage.dispose();shadow.dispose();mud.dispose();hills.material.dispose();
      for(const m of [bed,sky,water,hills])m.geometry.dispose();
      trees.userData.dispose();
      trees.children.forEach(m=>m.dispose());
      const shared=new Set();
      for(const root of [landmarks,...group.children.filter(o=>o.name==='Log jam')])root.traverse(o=>{
        if(o.isInstancedMesh)o.dispose();
        if(o.geometry)shared.add(o.geometry);
      });
      shared.forEach(g=>g.dispose());
      scenes.delete(scene);
    }
    const lake={group,sun,chart:L,groundAt,FT,update,dispose,setGloom,surfaceAt:()=>0,
      showTownDock:on=>{dock.visible=!!on;},
      depthAt:L.depthAt,inWater:L.inWater,stageAt:L.stageAt,toShore:L.toShore,
      fromDock:L.fromDock,reachable:L.reachable,stage:L.stage,dock:L.dock,extent:L.extent};
    scenes.set(scene,{lake,doc:L.doc,flat,seed,resume,destroy});
    resume();return lake;
  }
  return {buildLake,FT,CELL};
})(THREE,RT.art,RT.scenery,RT.util);
