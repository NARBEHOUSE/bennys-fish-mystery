/* The same five meshes float at the reeds, ride in the net and appear in
   the catch viewer. The outer group's origin is the resting waterline. */
RT.debris=(()=>{
  'use strict';
  const T=THREE, pi=Math.PI, {sin,cos}=Math;
  const types=[
    {id:'can',name:'Rusty can',length:.29},
    {id:'bag',name:'Plastic bag',length:.51},
    {id:'bottle',name:'Plastic bottle',length:.39},
    {id:'cup',name:'Paper cup',length:.27},
    {id:'carton',name:'Juice carton',length:.33}
  ];
  const cache=new Map(), coats=new Map();
  const cream=0xfff1cf, teal=0x138d95, red=0xcb3d24, gold=0xffae2d;
  function surface(color,rough=.54){
    const key=color+'/'+rough;
    if(!coats.has(key))coats.set(key,new T.MeshStandardMaterial({
      color,roughness:rough,side:T.DoubleSide
    }));
    return coats.get(key);
  }
  function make(id) {
    const object=new T.Group(), form=new T.Group();
    object.add(form);
    function add(geo,mat,x=0,y=0,z=0){
      const m=new T.Mesh(geo,typeof mat==='number'?surface(mat):mat);
      m.position.set(x,y,z);form.add(m);return m;
    }
    const turn=(profile,mat,n=28)=>add(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),n),mat);
    const rim=(r,t,y,mat)=>{const ring=add(new T.TorusGeometry(r,t,6,28),mat,0,y);ring.rotation.x=pi/2;};
    const band=(r,y,h,mat)=>add(new T.CylinderGeometry(r,r,h,28,1,true),mat,0,y);
    const box=(w,h,d,mat,y=0,z=0)=>add(new T.BoxGeometry(w,h,d),mat,0,y,z);
    // Small printed sunset on a folded orange carton.
    function print(z){
      add(new T.CircleGeometry(.117,26),cream,0,-.02,z);
      add(new T.CircleGeometry(.09,24),gold,0,-.02,z+.002);
      box(.46,.043,.006,teal,-.089,z+.007);
      box(.46,.017,.006,cream,-.135,z+.007);
    }
    if(id==='bag'){
      // A wet film with soft diagonal folds, a slightly open mouth and
      // flattened handles. Vary the thickness across the folded edges.
      const vertices=[],faces=[],colors=[],uCount=40,vCount=26;
      const base=new T.Color(0xe8f2ea);
      for(let j=0;j<=vCount;j++){
        const v=j/vCount;
        for(let i=0;i<uCount;i++){
          const a=i*pi*2/uCount,x=Math.sign(cos(a))*Math.pow(Math.abs(cos(a)),.54);
          const puff=Math.pow(sin(pi*v),.68), crease=sin(x*19+3*v)+.6*sin(x*39-6*v);
          const h=(.015+.071*puff+.009*crease+.015*v)*sin(a);
          const z=.026*sin(x*7+v*3)+.014*sin(v*15+x*9)+.018*crease*(.25+.75*v);
          vertices.push(x*(.305+.048*puff-.03*v+.013*sin(14*v+2*a))+.035*sin(v*6),
            h+z,v*.68-.48+.04*x*v+.036*sin(x*7)*v*v);
          const lum=.86+.074*crease+.055*sin(v*17+.14*a);
          colors.push(base.r*lum,base.g*lum,base.b*lum);
          const k=j*uCount+i,l=j*uCount+(i+1)%uCount;
          if(j)faces.push(k-uCount,l-uCount,k,l-uCount,l,k);
          // Join corresponding folds along the heat seal at the foot.
          if(!j&&i<uCount/2){
            const a=(uCount-i)%uCount,b=uCount-i-1;
            if(i)faces.push(i,a,i+1);
            if(i+1!==b)faces.push(i+1,a,b);
          }
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      g.setIndex(faces);g.computeVertexNormals();
      add(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.32}));
      for(const s of [-1,1]){
        const handle=new T.CatmullRomCurve3([
          new T.Vector3(s*.25,.006,.12),new T.Vector3(s*.28,.05,.29),
          new T.Vector3(s*.20,.066,.45),new T.Vector3(s*.10,.073,.39),new T.Vector3(s*.115,.016,.133)
        ]);
        const m=add(new T.TubeGeometry(handle,24,.04,8,false),surface(0xd4e5e3,.39));
        m.scale.y=.54;
      }
      form.rotation.set(.11,.27,.05);
    }else if(id==='bottle'){
      const plastic=surface(0x9bd7dc,.16);
      turn([[0,-.423],[.078,-.443],[.12,-.437],[.14,-.399],[.14,-.29],[.129,-.24],
        [.126,-.21],[.126,.12],[.141,.16],[.14,.232],[.132,.268],[.084,.327],
        [.065,.356],[.064,.433],[0,.433]],plastic);
      for(const y of [-.353,-.30,.159,.213])rim(.139,.0075,y,plastic);
      band(.13,-.05,.285,teal);band(.131,-.059,.086,cream);
      for(const y of [-.19,.09])band(.131,y,.018,0x164467);
      rim(.069,.009,.383,plastic);
      add(new T.CylinderGeometry(.074,.075,.076,24),red,0,.44);
      rim(.074,.004,.413,cream);
      form.rotation.set(.22,-.37,-1.32,'YXZ');
    }else if(id==='cup'){
      turn([[0,-.45],[.249,-.45],[.265,-.44],[.368,.43],[.36,.44],[.243,-.416],[0,-.416]],cream);
      const sleeve=(lo,hi,ink,layer)=>{
        const radius=y=>.265+(y+.44)*.103/.87+layer;
        turn([[radius(lo),lo],[radius(hi),hi]],ink);
      };
      sleeve(-.372,.321,red,.002);
      rim(.365,.024,.44,cream);rim(.257,.009,-.439,cream);
      sleeve(.037,.108,gold,.004);
      sleeve(-.052,-.027,cream,.004);
      form.rotation.set(.16,-.41,-1.04,'YXZ');
    }else if(id==='carton'){
      box(.468,.72,.421,0xf27327,-.087);
      box(.473,.082,.425,teal,-.395);
      box(.472,.046,.424,cream,.205);
      for(const s of [-1,1]){
        const flap=box(.473,.256,.014,cream,.344,.105*s);
        flap.rotation.x=-s*1.0;
        const end=add(new T.BufferGeometry(),gold,s*.231,.272,0);
        end.geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,-.21,0,.147,0,0,0,.21],3));
        end.geometry.computeVertexNormals();
      }
      box(.476,.065,.023,teal,.444);
      print(.213);
      form.rotation.set(-1.22,.4,-.7,'YXZ');
    }else{
      form.add(RT.catches.item('tincan',1));
      form.rotation.set(.16,-.34,-1.18,'YXZ');
    }
    // Recenter after tilting. Some catches are authored about a hanging
    // point at the lid instead of the center of the floating body.
    const b=new T.Box3().setFromObject(form,true),size=b.getSize(new T.Vector3());
    form.position.copy(b.getCenter(new T.Vector3())).negate();
    form.position.y+=size.y*(id==='can'?-.04:.09);
    object.scale.setScalar(1/Math.max(size.x,size.y,size.z));
    object.traverse(node=>{
      if(node.geometry)node.geometry.userData.sceneryShared=true;
      for(const mat of node.material?[].concat(node.material):[])mat.userData.sceneryShared=true;
    });
    return object;
  }
  function create(id,length){
    const info=types.find(t=>t.id===id)||types[0];
    if(!cache.has(info.id))cache.set(info.id,make(info.id));
    const copy=cache.get(info.id).clone();
    copy.scale.multiplyScalar(length||info.length);
    copy.name=info.name;copy.userData.variant=info.id;
    return copy;
  }
  const viewAngle=id=>id==='carton'?1.5:.62;
  return {types,create,viewAngle};
})();
