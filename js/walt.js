/* Walt – procedural character, coordinates in half-portrait pixels above the soles. */
window.RT = window.RT || {};
RT.walt = (function (T) {
  'use strict';

  const V = T.Vector3, sin = Math.sin, cos = Math.cos, PI = Math.PI;
  const clamp = t => Math.max(0, Math.min(1, t));
  const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const gauss = x => Math.exp(-x * x);
  const cream = 0xe5d6b9, pine = 0x365e4b, brass = 0xd7a95a, skin = 0xb77d5e;
  const plaid = 'flannel', white = 0xffffff;
  let rig = null, material;

  // One atlas for the whole skeleton. The portrait supplies only facial albedo.
  // UVs wrap onto the sculpt up to the temples. The rest is vertex-painted.
  function makeCloth() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.fillStyle = '#c48769';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#eee1cc';
    ctx.fillRect(0, 195, 512, 94);
    ctx.fillStyle = '#a79e8a';
    ctx.fillRect(512, 0, 512, 1024);
    for (let i = 0; i < 1024; i += 84) {
      for (const [p, w, col] of [[0, 32, '#fff2d890'], [3, 3, '#65473245'],
        [26, 2, '#75473166'], [42, 17, '#34485987'], [48, 3, '#18273889'],
        [63, 3, '#88381bba'], [72, 2, '#fffce2bb']]) {
        ctx.fillStyle = col;
        ctx.fillRect(512 + i + p, 0, w, 1024);
        ctx.fillRect(512, i + p, 512, w);
      }
    }
    ctx.fillStyle = '#34271f24';
    for (let i = 0; i < 1024; i += 4) {
      ctx.fillRect(512, i, 512, 1);
      ctx.fillRect(512 + i, 0, 1, 1024);
    }
    // Cotton, canvas and exposed skin share a mottled patch of the atlas.
    // A seeded weave keeps detail identical on every shop visit.
    let noise=8937;
    const random=()=>((noise=(noise*1664525+1013904223)>>>0)/4294967296);
    for(let i=0;i<24000;i++) {
      const x=512*random(), y=512+512*random();
      ctx.fillStyle=i%3?'#5340350c':'#260e050e';
      ctx.fillRect(x,y,1.1+random(),1.2);
    }
    for(let i=0;i<1024;i+=2){
      ctx.fillStyle=i%6?'#86775e16':'#291f1614';
      ctx.fillRect(0,512+i*.5,512,.8);
    }
    const atlas = new T.CanvasTexture(canvas);
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = 4;
    const photo = new Image();
    photo.onload = () => {
      ctx.globalAlpha = 0.71;
      ctx.drawImage(photo, 0, 0);
      atlas.needsUpdate = true;
    };
    photo.onerror=()=>{
      // The eyes, mouth, jaw and skin are meshes. Supply a painted beard and
      // brow creases if the old portrait atlas is absent.
      ctx.save();
      for(const s of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(s,1);
        for(const [ink,x,y,cx,cy,ex,ey,w] of [
          ['#654337',13,120,34,107,57,117,6],['#d9cbb2',14,116,32,103,55,115,4],
          ['#9f614c',20,138,38,143,54,134,2],['#965a42',9,165,27,162,30,182,2],
          ['#a6957d',0,181,22,181,41,203,14],['#e0d4ba',2,178,29,177,39,206,10],
          ['#e8d8ba',35,211,48,197,65,149,15],['#cabb9e',6,215,25,222,44,201,3]]){
          ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(cx,cy,ex,ey);
          ctx.lineWidth=w;ctx.strokeStyle=ink;ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();atlas.needsUpdate=true;
    };
    photo.src = 'images/npc/walt.png';
    return new T.MeshStandardMaterial({ map: atlas, vertexColors: true,
      roughness: 0.87, metalness: 0, side: T.DoubleSide });
  }

  // Build a single indexed mesh per moving part. Each ring specification is
  // [height, width radius, depth radius, z-center, x-center, fold strength].
  function surface(nx, ny, sample) {
    const xyz = [], uv = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const [x, y, z, u = 80, v = 840] = sample(i / nx, j / ny, j);
      xyz.push(x, y, z);
      uv.push(u / 1024, 1 - v / 1024);
      const k = j * (nx + 1) + i;
      if (i && j) idx.push(k - nx - 2, k - nx - 1, k, k - nx - 2, k, k - 1);
    }
    const g = new T.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  function joint(parent, name, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.position.set(x, y, z); g.name = name;
    parent.add(g);
    return g;
  }
  class Part {
    constructor() { this.xyz = []; this.rgb = []; this.n = []; this.uv = []; this.index = []; }
    add(geo, color) {
      const { position, normal, uv } = geo.attributes;
      const idx = geo.index, base = this.xyz.length / 3;
      const col = new T.Color(color === plaid || color === 'skinMap' ? white : color);
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        this.xyz.push(x, y, z);
        this.n.push(normal.getX(i), normal.getY(i), normal.getZ(i));
        const cloth=color===plaid || color===0xe7decc || color===0x947556;
        const exposed=color===skin || color===0xa76952;
        const fleck=cloth || exposed || color===pine;
        let tone=1;
        if(fleck) {
          // A broad reflected sky from the open shop door and softer
          // occlusion along cuffs and folds. It moves with the mesh.
          tone=(1+.135*normal.getZ(i)-.12*normal.getX(i))*
            (1+.037*sin(x*.25+y*.043+z*.04)+.05*cos(y*.051+z*.23));
          if(color===skin && y< -41) tone*=1-.30*gauss((y+44)/19);
          if(color===0xa76952) tone*=1-.43*gauss((y-286)/22);
          if(color===0xe7decc) tone*=.80+.23*gauss(x/35);
          if(color===0x947556) tone*=1-.26*gauss((y-358)/28);
        }
        this.rgb.push(col.r*tone, col.g*tone, col.b*tone);
        if (color === plaid) this.uv.push((768 + x * 1.8 + z * 0.65) / 1024, (320 + y * 1.8) / 1024);
        else if (color === 'skinMap') this.uv.push(uv.getX(i), uv.getY(i));
        else if(fleck) this.uv.push((256+x*1.5+z*.42)/1024,(162+y*.76+z*.22)/1024);
        else this.uv.push(0.2, 0.2);
      }
      for (let i = 0; i < (idx ? idx.count : position.count); i++) this.index.push(base + (idx ? idx.getX(i) : i));
      geo.dispose();
    }
    ring(col, rows, n = 22) {
      this.add(surface(n, rows.length - 1, (u, v, j) => {
        const [y, w, d, z = 0, x = 0, fold = 0] = rows[j], a = u * 2 * PI;
        const wrinkle = fold * (sin(a * 8 + y * 0.03) + 0.5 * sin(a * 13 - y * 0.05));
        return [x + (w + wrinkle) * sin(a), y, z + (d + wrinkle) * cos(a)];
      }), col);
    }
    oval(c, x, y, z, w, h, d, tilt = 0) {
      this.add(new T.SphereGeometry(1, 12, 9).scale(w, h, d).rotateZ(tilt).translate(x, y, z), c);
    }
    box(c, x, y, z, w, h, d, tilt = 0) {
      this.add(new T.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z), c);
    }
    cord(c, r, pts) {
      const path = new T.CatmullRomCurve3(pts.map(p => new V(...p)));
      this.add(new T.TubeGeometry(path, pts.length * 2, r, 6, false), c);
    }
    bake(parent, name) {
      const g = new T.BufferGeometry();
      g.setIndex(this.index);
      for (const [attr, arr, n] of [['position', this.xyz, 3], ['normal', this.n, 3],
           ['color', this.rgb, 3], ['uv', this.uv, 2]]) g.setAttribute(attr, new T.Float32BufferAttribute(arr, n));
      const mesh = new T.Mesh(g, material);
      mesh.name = name;
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    }
  }

  function cap(p) {
    p.ring(pine, [[38,82,100,-4],[44,90,110,-4],[55,91,111,-5],[75,86,106,-8],
      [97,73,93,-10],[115,51,66,-11],[127,17,26,-12],[129,0,0,-12]], 42);
    p.oval(0x273e32, 0,129,-12, 9,4,9);
    for (let i = 0; i < 6; i++) {
      const a = i * PI / 3;
      p.cord(0x283f34, 1.15, [[44,90,110,-4],[75,86,106,-8],[97,74,94,-10],
        [115,52,68,-11],[130,4,6,-12]].map(([y,w,d,z]) => [w * sin(a), y, z + d * cos(a)]));
    }
    // Curved bill with a contrasting binding, underlining and stitched rim.
    function bill(u, v, dy = 0) {
      const a = (u - 0.5) * 2.66, c = cos(a);
      return [(85 + v * 9) * sin(a), 35 + 21 * c - v * 11 + dy, (90 + 76 * v) * c];
    }
    for (const [h, col] of [[-5,0x1a3024],[0,0x365a42]]) p.add(surface(36, 4, (u,v) => bill(u,v,h)), col);
    for (const [h,v,c,r] of [[-2.5,1,0x243a2e,3],[0.2,0.92,0xc1b593,0.7]]) {
      p.cord(c, r, Array.from({length:20}, (_, i) => bill(i / 19,v,h)));
    }
    p.oval(0x24382d,0,80,97,31,17,6);
    // Fish embroidered on the front panel.
    p.oval(brass,2,80,103,16,7,2,0.14);
    p.oval(0x263627,10,82,105,1.3,1.3,1.2);
    for (const s of [-1,1]) p.cord(brass,2,[[-20,80+s*6,102],[-15,79+s*2,103],[-10,79,104]]);
  }

  // Cross-sections in portrait space. Skull, ramus, malar pads and bridge
  // keep their depth when he turns. The two lip loops separate on speech.
  function faceAt(u, row) {
    const widths = [[14,6,7,-15],[39,58,79,-15],[69,78,102,-9],[101,82,104,-9],
      [133,81,97,-10],[158,80,89,-2],[178,76,80,7],[199,71,71,14],
      [218,65,64,23],[233,58,52,35],[246,43,42,47],[254,24,23,62],[257,0,1,66]];
    let i = 1;
    while (i < widths.length - 1 && row > widths[i][0]) i++;
    const a = widths[i-1], b = widths[i], m = clamp((row-a[0])/(b[0]-a[0]));
    const interp = j => a[j] + (b[j]-a[j])*m;
    const theta = (u-0.5)*2*PI, c = cos(theta);
    const x = interp(1) * sin(theta), X = Math.abs(x);
    let z = interp(3) + interp(2)*c;
    if (c > 0) {
      const lump = (cx,cy,w,h) => gauss((X-cx)/w) * gauss((row-cy)/h);
      z += ease(c*2) * (12*lump(39,150,26,20) + 6*lump(38,112,27,10)
        - 7*lump(33,128,20,10) + 17*lump(0,146,12,33)
        + 19*lump(0,162,14,12) + 18*lump(15,166,8,8)
        + 9*lump(18,188,22,12) + 4*lump(12,223,46,25));
    }
    const beardWidth=1-.20*ease((row-180)/30)-.52*ease((row-214)/36);
    return [x,128-row,z,256 + x*beardWidth,Math.max(67,Math.min(248,row))];
  }
  function sculpt(head) {
    const p = new Part(), eyes = [], lid = [], shell = new Part();
    // A front loop at the UV seam avoids duplicating the face at the nape.
    const face = surface(72, 81, (u, v, j) => faceAt(u,257 - j*3));
    const pos = face.attributes.position, uv = face.attributes.uv;
    const jaw = [], brows = [], round = [];
    for (let i=0; i<pos.count; i++) {
      const x = Math.abs(pos.getX(i)), row = 128 - pos.getY(i), z = pos.getZ(i);
      if (z < 25 && row>176) uv.setXY(i,(256 + Math.sign(pos.getX(i))*46)/1024,1-221/1024);
      else if (z < -1) uv.setXY(i,(256 + Math.sign(pos.getX(i))*77)/1024,1-Math.min(192,Math.max(86,row))/1024);
      const smile=4.2*gauss((x-34)/13)*gauss((row-196)/12)*ease(z/60);
      pos.setY(i,pos.getY(i)+smile);
      const weight = ease((row - 194) / 4) * ease((z - 15)/50);
      jaw.push(0,-15*weight,-3.5*weight);
      const lip=ease(z/65)*gauss((row-195)/9)*gauss(x/31);
      round.push(-pos.getX(i)*.15*lip,-.8*lip,2.7*lip);
      brows.push(0,4*gauss((x-32)/26)*gauss((row-111)/10)*ease(z/60),0);
    }
    shell.add(face, 'skinMap');
    const mask = shell.bake(head, 'Cheeks, bridge, jaw and brow');
    mask.geometry.morphAttributes.position = [jaw,brows,round].map(arr => new T.Float32BufferAttribute(arr,3));
    mask.geometry.morphTargetsRelative = true;
    mask.updateMorphTargets();

    const lips = joint(head, 'Mouth',0,-69,0);
    const teeth = new Part();
    teeth.add(surface(24,6,(u,v) => {
      const x = (u*2-1);
      return [34*x, (v-0.5)*14*Math.sqrt(1-x*x) + 3*x*x, 97-11*x*x];
    }),0x471f19);
    teeth.add(surface(24,2,(u,v) => {
      const x=(u*2-1);
      return [30*x, (v*3.8+1)*(1-x*x) + x*x, 97.6-8.5*x*x];
    }),0xffecce);
    teeth.bake(lips, 'Smile');
    cap(p);
    // Silver hair follows the back of the skull. There is no rear facial UV.
    const strand = (u,v,displace=0) => {
      const begin = 1.15 + .22*(1-v)**2;
      const a = begin + u*(2*PI-2*begin);
      const t = 0.012*sin(27*a+v*3) + 0.016*cos(16*a-v*3);
      const r = 1.015 + t + displace - .21*(1-v)**3 - .075*v**7;
      const y = -71 + 120*v + 4*cos(a*16)*(1-v);
      return [87*r*sin(a),y,-8+110*r*cos(a)+18*(1-v)**3];
    };
    p.add(surface(98,14,(u,v)=>strand(u,v)),0xaaa498);
    for(let i=0;i<60;i++) {
      const u=i/59;
      p.cord(i%2===0 ? 0xd0cbbf : 0xbdb6a6,1+(i%5)*.18,
        [.94,.68,.4,.18,.03+.04*sin(i*9)].map(v=>strand(u,v,.005)));
    }
    for (const s of [-1,1]) {
      p.oval(skin,83*s,-24,2,16,34,14,-0.22*s);
      p.oval(0x904e38,86*s,-22,12,9,23,6,-0.2*s);
      p.cord(0xd89673,3,[[86*s,-43,16],[95*s,-20,15],[94*s,4,12],[84*s,7,12],[80*s,-2,15]]);
      p.cord(0xca8869,2.7,[[81*s,-36,18],[84*s,-19,19],[90*s,-8,19]]);
      for(let h=0;h<11;h++){
        const a=1.21+h*0.088;
        p.cord(h%2 ? 0xd1cbb8 : 0xf1eada,2,[[84*s*sin(a),31,106*cos(a)],
          [86*s*sin(a),-1,104*cos(a)],[84*s*sin(a+.10),-23,105*cos(a+.1)]]);
      }
      const eye = joint(head,'Blink',s*32,-.6,78);
      eye.rotation.y=s*0.23;
      const globe = new Part();
      globe.add(surface(16,5,(u,v) => {
        const x = (u-0.5)*2;
        return [13*x, (v-.49)*9*(1-x*x), 3-2*x*x];
      }),0xc6a885);
      globe.cord(0x613d2f,1.8,[[-15,0,.3],[-8,3.5,2],[1,5,3],[10,2.6,1],[15,0,.3]]);
      globe.bake(eye,'Lids');
      const iris = new Part();
      iris.oval(0x493828,0,0,3.3,6,4.5,2);
      iris.oval(0x1e1918,0,.4,4.7,3.2,3.4,1);
      iris.oval(white,-1,1.4,5.8,1.1,1.1,.7);
      eyes.push(iris.bake(eye,'Iris'));
      lid.push(eye);
    }
    p.bake(head, 'Cap, ears and hair');
    return { eyes, lid, lips, mask };
  }

  function buildLegs(parent) {
    const p = new Part(), leather = 0x583928, chinos = 0x947556;
    p.ring(chinos, [[330,11,15],[357,59,38],[385,85,47],[422,79,45]]);
    p.cord(0x6e563d,1.25,[[6,406,47],[6,387,48],[0,378,46]]);
    for(const s of [-1,1]) p.cord(0x6e563d,1.4,[[48*s,405,40],[62*s,387,36],[77*s,376,25]]);
    p.ring(leather,[[405,81,46],[426,81,46]]);
    p.box(brass,0,415,48,29,15,5);
    p.box(leather,0,415,51,22,9,2);
    for (const s of [-1,1]) {
      const x = s*50;
      p.ring(chinos,[[49,32,30,0,x],[67,37,31,0,x,2],[80,34,32,0,x,5],
        [88,31,29,0,x,2],[105,36,34,0,x,2],[164,32,32,0,x,1],[192,33,34,2,x,3],
        [205,32,36,6,x,2],[228,34,35,3,x,1],[314,43,44,0,s*43,2],[385,44,44,0,s*41]]);
      p.ring(0x372c25, [[0,28,54,17,x],[5,29,57,18,x],[14,29,57,18,x]]);
      p.ring(leather,[[13,28,55,17,x],[25,27,55,19,x],[33,26,50,18,x],[46,25,37,4,x],[75,26,32,0,x]]);
      for(let i=0;i<4;i++) p.cord(0xb6986b,1.5, [[x-12,35+i*7,56-i*6],[x,33+i*7,60-i*6],[x+12,34+i*7,55-i*6]]);
    }
    p.bake(parent,'Belt, canvas trousers and boots');
  }
  function buildTorso(parent) {
    const p = new Part();
    p.ring(0xa76952, [[231,37,35],[260,34,32],[275,31,29],[285,30,29],[311,28,31,3],[324,29,30,6]]);
    p.ring(0xe7decc, [[67,68,46],[76,73,53],[108,76,57],[169,81,55],[222,83,48],
      [237,72,45],[246,40,38],[249,30,31]]);
    p.cord(0xbbb397,3,[[-37,271,16],[-28,251,36],[0,246,42],[28,251,36],[37,271,16]]);
    const rows = [[-10,95,60,.51],[10,94,60,.48],[84,89,61,.39],[116,91,62,.36],
      [155,94,62,.34],[209,97,58,.33],[233,102,53,.34],[247,94,50,.36],[260,72,45,.48],
      [269,48,43,.78],[271,38,40,1.28]];
    p.add(surface(48,rows.length-1,(u,v,j) => {
      const [y,w,d,gap]=rows[j], a=gap+(2*PI-2*gap)*u;
      const k=sin(12*a+y*.027)+.65*sin(19*a-y*.01);
      return [(w+k)*sin(a),y+k*1.25,(d+1.6*k)*cos(a)];
    }),plaid);
    for (const s of [-1,1]) {
      p.cord(0x988065,2.4,rows.map(([y,w,d,a]) => [s*w*sin(a),y,d*cos(a)+.5]));
      for(let i=0;i<6;i++) if (s===-1) p.oval(0x5d4631,-46+i*2.45,17+i*40,59,3.5,3.5,2);
      p.add(surface(8,7,(u,v) => [s*(37+37*u),140+53*v+9*Math.abs(2*u-1),62-24*u]),plaid);
      p.cord(0x72583c,1.2,[[37*s,194,63],[55*s,179,54],[75*s,192,39]]);
      p.oval(brass,54*s,185,55,3,3,2);
      p.add(surface(7,7,(u,v) => [s*(28+u*39+v*7-26*u*v),238-15*u+36*v+22*u*v,59-15*u-37*v+4*sin(PI*v)]),plaid);
      p.cord(0x78583e,1.3,[[28*s,238,59],[67*s,223,44],[56*s,252,29],[48*s,282,7]]);
    }
    p.box(0x314b4c,53,205,55,5,38,5);
    p.box(brass,53,220,58,6,6,4);
    p.bake(parent,'Flannel, pen and undershirt');
  }

  // The palm, four finger roots and thumb opening are one closed surface.
  // Work in a canonical left hand. Reflect positions AND winding for the right.
  // +Z points to the tips, +Y is the back, the thumb sits on the -X edge.
  function handShape(side, curl, spread, pointing) {
    const xyz=[], color=[], index=[], uv=[];
    function vertex(x,y,z,tone,hex=skin) {
      const i=xyz.length/3, c=new T.Color(hex);
      xyz.push(side*x,y,z);
      color.push(c.r*tone,c.g*tone,c.b*tone);
      uv.push((256+x*2.8+z*.76)/1024,(152+y*.24+z*.12)/1024);
      return i;
    }
    function tri(a,b,c){if(side>0)index.push(a,b,c);else index.push(a,c,b);}
    function bridge(a,b,skip=0) {
      for(let i=skip;i<a.length-skip;i++) {
        const j=(i+1)%a.length;
        tri(a[i],b[i],b[j]); tri(a[i],b[j],a[j]);
      }
    }
    function cap(a,i,flip=false) {
      for(let j=0;j<a.length;j++) {
        const k=(j+1)%a.length;
        if(flip)tri(i,a[j],a[k]);else tri(i,a[k],a[j]);
      }
    }
    // Rows from the back of the wrist to the creases between the fingers.
    // z, thumb-side width, outer width, extensor height, palm depth
    const rows=[
      [-9,5,5,4.8,4.8],[-7,9.2,9.2,8.5,8.5],[-4,10.8,10.6,9.3,9.3],
      [0,11.3,11,9.5,9.4],[3,12.2,11.6,9,9.1],[5,13.3,12.2,8.6,8.9],
      [7,14.1,12.8,8,8.5],[10,14.9,13.7,7.3,8],[13,15.3,14.5,6.8,7.6],
      [16,15.5,15.2,6.4,7.2],[19,15.7,15.5,6.1,6.8],[21,15.9,15.8,5.9,6.4],
      [23,16,16,5.7,5.8],[25,16,16,5.4,5.3],[27,16,16,4.8,4.7]
    ];
    const borders=[-16,-7.65,.82,8.91,16], arc=[-.4,.65,.15,-2.05,-4.35];
    const palm=[], mid=i=>(borders[i]+borders[i+1])/2;
    const idx=(row,p)=>palm[row][(p+96)%96];
    for(let r=0;r<rows.length;r++) {
      const [z0,l,w,h,d]=rows[r], a=[];
      for(let p=0;p<96;p++) {
        const q=p<=48?p:96-p, u=q/24-1, face=p<48?1:-1;
        if(r>4 && r<10 && q<3){ a.push(-1); continue; } // thumb socket
        if(r===rows.length-1 && p>48 && q%12===0){ a.push(a[q]); continue; }
        const i=Math.min(3,Math.floor(q/12)), k=q/12-i;
        const root=borders[i]+(borders[i+1]-borders[i])*k;
        const knuckle=sin(PI*k), rowEase=ease((r-8)/6);
        const xf=u*(1+.22*(1-u*u));
        const x=xf*(xf<0?l:w)*(1-rowEase)+root*rowEase;
        const z=z0+rowEase*(arc[i]+k*(arc[i+1]-arc[i])+.68*knuckle);
        // The pads at the base of the thumb and little finger stand proud of
        // the hollow palm. Each tendon runs up to its own low knuckle ridge.
        const thenar=gauss((x+9.8+.36*(z-12))/7.2)*gauss((z-12)/9.7);
        const outer=gauss((x-10)/5.4)*gauss((z-12)/10);
        const relief=face>0 ? h+.48*knuckle*knuckle*gauss((z-16)/10)
          +.74*knuckle*gauss((z-21)/3.7)
          :d+4.78*thenar+2.3*outer-1.38*gauss(x/7)*gauss((z-14)/9);
        const profile=Math.sqrt(Math.max(0,1-Math.pow(Math.abs(xf),2.1+1.3*rowEase)));
        const web=ease((r-11)/3);
        const fold=face<0 ? gauss((z-21+x*.12)/1.21)*gauss(x/13)
          +gauss((z-15+x*.29)/1.16)*gauss((x-3)/9)
          +gauss((x+3.1+.041*(z-14)**2)/1.3)*gauss((z-10)/8):0;
        const y=face*(relief*profile*(1-web)+(face>0?4.95:4.55)*Math.sqrt(knuckle)*web-.21*fold);
        const tone=.99+.047*sin(x*.23+z*.15)-.095*web*(1-knuckle)
          +.05*(thenar+outer)-.075*gauss((z-2)/1.8)-.16*fold;
        a.push(vertex(x,y,z,tone));
      }
      palm.push(a);
      if(r)bridge(palm[r-1],a,r>=5 && r<=10?3:0);
      else cap(a,vertex(0,0,-11,.95),true);
    }
    const last=palm.length-1;

    // A swept section follows the local bone axis through the two knuckles.
    // Extra rings at the cuticle and tip put the nail on the same surface as
    // the fingertip. Its border, plate and pale free edge share skin vertices.
    const samples=[.06,.14,.26,.322,.36,.392,.421,.455,.515,.583,.615,.64,.661,.69,
      .712,.733,.75,.766,.81,.864,.895,.914,.929,.942,.956,.97,.985,.996];
    const angles=[-PI/2,-1.12,-.78,-.679,-.60,-.32,0,.32,.60,.679,.78,1.12,PI/2];
    const axes=new V(),normal=new V(),width=new V();
    function sweep(id,start,base,length,radius,axis) {
      const thumb=id===4, c=base.clone();
      let prev=0,ring=start;
      for(let r=0;r<samples.length;r++){
        const s=samples[r], b=[];
        axis((prev+s)*.5,axes,width);
        c.addScaledVector(axes,(s-prev)*length);
        axis(s,axes,width);
        normal.crossVectors(axes,width).normalize();
        const taper=1.024-.163*s+.078*gauss((s-.39)/.092)+.066*gauss((s-.64)/.067)
          +.087*gauss((s-.83)/.11)+.076*gauss(s/.155);
        const end=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,s-.87)/.13,2)));
        // One hinge below the thumbnail, with a softer, wider base joint.
        const crease=thumb?.43*gauss((s-.31)/.04)+.8*gauss((s-.622)/.023):
          gauss((s-.392)/.021)+gauss((s-.64)/.016);
        for(let p=0;p<24;p++){
          const a=p<=12?angles[p]:PI/2+(p-12)*PI/12;
          const lateral=sin(a), back=cos(a), front=Math.max(0,back);
          const edge=Math.abs(p-6), sideWall=edge===3 && r>=16 && r<=22;
          const nail=edge<=2 && r>=16 && r<=22, bed=edge<=3 && r>=15 && r<=23;
          const round=edge<=3 ? Math.min(1,(edge/2.2)**2)*(.033*gauss((s-.75)/.05)-.018*gauss((s-.927)/.04)) : 0;
          const pad=back<0?.095*gauss((s-.85)/.1):0;
          const size=radius*end*(1-.036*crease)*(thumb?
            .94+.35*gauss(s/.29)+.072*gauss((s-.61)/.085)+.06*gauss((s-.82)/.11):taper);
          const dx=size*lateral, dy=size*back*(thumb?
            .935+pad*1.45+.21*gauss(s/.23):1.03+pad+.15*gauss(s/.16))
            +(nail?.13-.02*edge:bed?-.015:0)-.16*gauss((s-.935)/.06);
          // Fold a tapered web into the index side of the thumb root.
          const web=thumb?3.25*gauss(s/.225)*Math.max(0,-back)**2:0;
          const dz=round*length+web;
          const v=c.clone().addScaledVector(width,dx).addScaledVector(normal,dy).addScaledVector(axes,dz);
          const gleam=1+.038*front-.035*edge/12;
          let tone=gleam*(1-.12*crease-.12*gauss(s/.18)+.033*gauss((s-.86)/.14));
          let shade=s>.67?0xbb7e61:skin;
          if(bed) {
            shade=nail?(r===22?0xd1a488:r===16?0xc8967e:0xc58a72):0xb5765c;
            tone=gleam*(sideWall?.92:1);
          }
          b.push(vertex(v.x,v.y,v.z,tone,shade));
        }
        bridge(ring,b);ring=b;prev=s;
      }
      c.addScaledVector(axes,(1-prev)*length);
      cap(ring,vertex(c.x,c.y,c.z,1,0xba7d61));
    }
    for(let i=0;i<4;i++) {
      const root=[];
      for(let p=0;p<24;p++)root.push(idx(last,p<=12?12*i+p:p-24-12*i));
      const base=new V(mid(i),0,27+(arc[i]+arc[i+1])/2);
      const flex=i===0 && pointing?0:curl*(.92+i*.045);
      const fan=[-.074,-.01,.046,.13][i]*(1+.85*spread)*(1-flex);
      const rest=(1-spread)*(.87+.07*i)*(i===0 && pointing?.12:1);
      sweep(i,root,base,[25,27.15,25.5,21.45][i],[3.58,3.65,3.47,3.09][i],
        (s,tangent,wide)=>{
          const bend=.055*rest+.84*flex*ease(s/.22)
            +(.17*rest+1.13*flex)*ease((s-.29)/.19)
            +(.116*rest+.57*flex)*ease((s-.57)/.16);
          tangent.set(sin(fan)*cos(bend),-sin(bend),cos(fan)*cos(bend));
          wide.set(cos(fan),0,-sin(fan));
        });
    }
    // Attach the thumb along the radial opening, rotate its nail outwards,
    // then sweep the pad towards the palm as the other fingers close.
    const root=[];
    for(let p=0;p<24;p++){
      const q=(p+3)%24;
      root.push(q<6?idx(10-q,-3):q<12?idx(4,q-9):q<18?idx(q-8,3):idx(10,21-q));
    }
    // The thumb emerges diagonally from the thenar pad. Swing the base
    // away for the wave, oppose it across the palm for a closed hand.
    // Most of the change of direction is at the base and the IP joint.
    sweep(4,root,new V(-13.4,-2.35,11.6),25.9,4.38,(s,tangent,wide)=>{
      const base=ease((s-.055)/.36), tip=ease((s-.525)/.185);
      const fan=.77+.16*spread-(.42+.15*curl)*base-(.19+.41*curl)*tip;
      const dip=.18+.20*curl+.071*base-.085*spread+.055*tip;
      tangent.set(-sin(fan)*cos(dip),-sin(dip),cos(fan)*cos(dip));
      // Keep the thumbnail on the radial edge. Turn the pad toward the
      // other fingers as they close around a find.
      const roll=.08+.38*base+.14*spread-.36*curl;
      wide.set(cos(fan)*sin(roll),cos(roll),sin(fan)*sin(roll));
      wide.addScaledVector(tangent,-wide.dot(tangent)).normalize();
    });
    // Relax the seam where the thumb fans out from the heel of the palm.
    // Reuse the same edge connectivity and weights for every morph pose.
    const seam=new Map(root.map(i=>[i,new Set()]));
    const start=xyz.length/3-1-samples.length*24;
    for(let i=start;i<start+48;i++)seam.set(i,new Set());
    for(let k=0;k<index.length;k+=3) {
      for(let j=0;j<3;j++) {
        const near=seam.get(index[k+j]);
        if(near)near.add(index[k+(j+1)%3]).add(index[k+(j+2)%3]);
      }
    }
    for(let pass=0;pass<3;pass++) {
      const was=xyz.slice();
      seam.forEach((links,i)=>{
        for(let a=0;a<3;a++) {
          let sum=0;
          links.forEach(j=>{sum+=was[j*3+a];});
          xyz[i*3+a]=.46*was[i*3+a]+.54*sum/links.size;
        }
      });
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(index);
    for(const [key,values,n] of [['position',xyz,3],['color',color,3],['uv',uv,2]])
      geo.setAttribute(key,new T.Float32BufferAttribute(values,n));
    geo.computeVertexNormals();
    return geo;
  }
  function buildHand(wrist,side) {
    const g=handShape(side,0,0,false);
    const poses=[[0,1,false],[.24,.24,false],[.48,0,true],[.74,0,true],[1,0,true]];
    const m=g.morphAttributes;
    m.position=[];m.normal=[];
    for(const p of poses) {
      const alt=handShape(side,...p);
      m.position.push(alt.attributes.position);
      m.normal.push(alt.attributes.normal);
      alt.dispose();
    }
    const hand=new T.Mesh(g,material);
    hand.name=side>0?'Left hand':'Right hand';
    hand.castShadow=true;
    wrist.add(hand);
    return hand;
  }
  function flexHand(hand,bend,blend) {
    // Interpolate along the bend arc instead of cutting through a fist.
    const m=hand.morphTargetInfluences, a=rig.action;
    const reading=a==='journal'||(a==='proud'&&hand===rig.arms[0].curl);
    const target=reading?-.4:bend<.04?bend/.04-1:bend>1?4:clamp((bend-.09)/.19);
    const k=hand.userData.flex=(hand.userData.flex||0)*(1-blend)+target*blend;
    for(let i=0;i<m.length;i++) {
      m[i]=i===0?clamp(-k):clamp(1-Math.abs(k-i));
    }
    // Keep the reading hand just above the paper even when he leans in.
    const rest=bend>0 && bend<.1;
    const pitch=reading?(.072-rig.chest.rotation.x)*3.28-.008:rest?.076-3*(rig.chest.rotation.x-.016):0;
    hand.rotation.x+=(pitch-hand.rotation.x)*blend;
  }

  function buildArm(parent, side) {
    const shoulder = joint(parent,'Shoulder',side*92,231,0);
    const elbow = joint(parent,'Elbow');
    const wrist = joint(parent,'Wrist');
    const sleeve = new Part(), forearm = new Part();
    sleeve.ring(plaid,[[-135,25,25],[-129,30,30],[-108,29,28,0,0,2],[-99,26,27,0,0,2],
      [-88,27,29],[-42,31,31],[-3,31,33],[14,26,29],[20,21,23],[26,12,11],[27,.1,.1]]);
    sleeve.bake(shoulder,'Sleeve');
    forearm.ring(plaid,[[-47,27,27],[-30,30,31],[-20,28,28],[0,28,27],[12,25,24],[22,18,18],[27,1,1]]);
    forearm.ring(0xcbb89d,[[-49,18,18],[-47,29,29],[-43,31,32],[-28,31,31],[-25,28,29]]);
    forearm.ring(0x957858,[[-49.5,18,18],[-49,20,20],[-48,21,21]]);
    forearm.ring(skin,[[-126,2,2],[-122,10,10],[-114,13.7,12],[-105,13.5,12.4],[-87,16.4,15.7],[-68,18.8,17.8],[-56,19,19],[-42,19,20]]);
    forearm.bake(elbow,'Rolled cuff and forearm');
    wrist.scale.set(1.21,1.15,1.27);
    const curl=buildHand(wrist,side);
    return {shoulder,elbow,wrist,side,curl,point:new V(side*106,28,135),
      dir:new V(),pole:new V(),down:new V(0,-1,0),turn:0,open:0,pitch:0,yaw:0};
  }
  // Two-bone reach with an outward, downward elbow pole. The wrist target
  // controls hand placement, so gestures stay clear of the counter surface.
  function reach(arm, pose, blend) {
    const { shoulder,elbow,wrist,side,curl,point,dir,pole,down }=arm;
    const [x,y,z,rx,ry,rz,bend]=pose;
    point.x+=(x*side-point.x)*blend; point.y+=(y-point.y)*blend; point.z+=(z-point.z)*blend;
    // Track the directed roll separately. A shortest-path quaternion can
    // turn a palm through the pinky side on a half-turn to hold a find.
    arm.pitch+=(rx-arm.pitch)*blend;
    arm.yaw+=(ry*side-arm.yaw)*blend;
    const turnBlend=1-Math.pow(1-blend,1.5);
    arm.turn+=(rz-arm.turn)*turnBlend;
    arm.open+=(arm.turn-arm.open)*turnBlend;
    dir.subVectors(point,shoulder.position);
    const d=Math.min(242,Math.max(14,dir.length()));
    dir.normalize();
    pole.set(side*.53,-1,-.5);
    pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const projected=(d*d+126*126-117*117)/(2*d);
    elbow.position.copy(shoulder.position).addScaledVector(dir,projected)
      .addScaledVector(pole,Math.sqrt(126*126-projected*projected));
    wrist.position.copy(shoulder.position).addScaledVector(dir,d);
    shoulder.quaternion.setFromUnitVectors(down,dir.subVectors(elbow.position,shoulder.position).normalize());
    elbow.quaternion.setFromUnitVectors(down,dir.subVectors(wrist.position,elbow.position).normalize());
    wrist.rotation.set(arm.pitch,arm.yaw,-side*arm.open,'YXZ');
    flexHand(curl,bend,blend);
  }

  function logbook(parent) {
    const base=joint(parent,'Tag register',22,351,159), leaf=joint(base,'Open cover');
    for (const s of [-1,1]) {
      const p=new Part();
      p.box(0x3f2618,s*32,1,0,65,3,87);
      p.box(cream,s*32,5,0,61,5,80);
      for(let k=0;k<12;k++){
        p.box(k===0?pine:0x8f9486,s*32,7.7,k*6-33,51,.5,k?0.55:3);
        p.box(0x513e2a,s*26,8,k*6-33,9+7*sin(k),.5,.9);
      }
      p.box(0xb06c4d,s*48,7.8,0,1,.4,75);
      p.bake(s===1?base:leaf,'Research notes');
    }
    return {base,leaf};
  }

  function build() {
    material=makeCloth();
    const root = new T.Group();
    root.name='Walt';
    root.scale.setScalar(4.12/768);
    buildLegs(root);
    const chest=joint(root,'Spine',0,350,0);
    buildTorso(chest);
    const head=joint(chest,'Neck',0,287,5);
    const sculptRoot=joint(head,'Head',0,45,5);
    sculptRoot.scale.setScalar(.47);
    const face=sculpt(sculptRoot), arms=[-1,1].map(s=>buildArm(chest,s));
    const journal=logbook(root);
    const tray=joint(arms[0].wrist,'Salvage anchor',0,-9,22);
    tray.scale.set(1/1.21,1/1.15,1/1.27);
    const bench=joint(root,'Workbench',0,349,201);
    return {root,chest,head,face,arms,journal,tray,bench,elapsed:0,t:0,openness:0,stress:0,energy:0,beat:0,nextBeat:0,phrase:0,salvage:new Map()};
  }

  function create() {
    if (!rig) rig=build();
    rig.elapsed=0;
    screen('');
    update(1/60);
    return rig.root;
  }

  // A recovered find can be examined. A released animal is represented by
  // its entry in the field register, as required by the tag-and-release rule.
  function screen(name, meta) {
    if (!rig) return;
    const r=rig;
    r.stress=0;r.nextBeat=r.t;
    // Each card owns its cues and prop. The boat can contain unrelated
    // litter, and the current job may already have advanced on a receipt.
    const item=meta?.inspectId ? {id:meta.inspectId} : null;
    const text=meta?.speech||'';
    const prior=r.action, priorItem=r.itemId;
    const dialogue=['keeper','waltsays','receipt','missiondone','sold','waltgives','grantreveal','finale','secretreveal'].includes(name);
    const lines=meta?.speechSeq || [];
    r.cues=new Set(dialogue && meta?.speaker!=='narrator'
      ? [meta?.speechCue,...lines.filter(x=>!x.narrator).map(x=>x.cue)].filter(Boolean) : []);
    r.action='listen';
    r.itemId=null;
    if(name==='keeper' && !meta?.ready)r.action=meta?.register?'journal':'greet';
    if(name==='receipt'||name==='missiondone'||name==='sold'||name==='finale'){
      r.action=meta?.register?'proud':'explain';
      if(item){r.action='inspect';r.itemId=item.id;}
    }
    if(name==='waltsays' && meta?.speaker!=='narrator') {
      r.action=/look out|shore|trench|over there|middle|off the dock|bay/i.test(text)?'point':'explain';
      if (/barnaby|mystery|propeller|secret|wreck|thirty years|sanctuary/i.test(text)) r.action='clue';
    }
    if(name==='waltgives'||name==='grantreveal')r.action='offer';
    const sameProp=prior===r.action&&priorItem===r.itemId&&['inspect','proud','journal'].includes(prior);
    if(!sameProp)r.elapsed=0;
    r.openness=r.energy=0;
    r.face.mask.morphTargetInfluences[0]=r.face.mask.morphTargetInfluences[2]=0;
    r.face.lips.scale.set(1,.07,r.face.lips.scale.z);
    r.face.lips.position.y=-69;
    if(!sameProp){
      r.tray.visible=r.bench.visible=false;
      r.journal.base.visible=false;
    }
    if (r.action==='inspect') {
      if (!RT.catches || !RT.catches.item || !RT.content?.roster?.items?.some(i=>i.id===item.id)) {
        r.action='journal'; return;
      }
      r.heavy=['tire','lost_anchor','snapped_propeller','gear_assembly','brass_frame','steel_cash_box','warden_lockbox'].includes(item.id);
      if (!r.salvage.has(item.id)) {
        const size=RT.catches.itemLength(item.id)/r.root.scale.x;
        const model=RT.catches.item(item.id,Math.min(size,r.heavy?164:78));
        const bounds=new T.Box3().setFromObject(model);
        const center=bounds.getCenter(new V());
        const pivot=joint(r.heavy?r.bench:r.tray,'Inspection');
        if(r.heavy)pivot.rotation.y=-.21;
        else pivot.rotation.z=PI;
        pivot.add(model);
        model.position.x-=center.x;
        model.position.y-=bounds.min.y;
        model.position.z-=center.z;
        r.salvage.set(item.id,pivot);
      }
      r.salvage.forEach((model,id)=>{ model.visible=id===item.id; });
    }
  }

  function update(dt) {
    if (!rig || !(dt>0)) return;
    const r=rig,{face,arms,journal}=r;
    const still=RT.v2 && RT.v2.reduced && RT.v2.reduced();
    const voice=(RT.v2 && RT.v2.voice)||{};
    const t=r.t+=dt, e=r.elapsed+=dt, a=r.action;
    const blend=still?1:1-Math.exp(-dt*7);
    const voiced=voice.speaking && r.cues.has(voice.cue);
    const speaking=voiced ? clamp(voice.level||0) : 0;
    // An onset after a rest or a stressed syllable can set off a gesture.
    // The eyes lead, the forearm rises, and the wrist follows through.
    r.energy+=(speaking-r.energy)*(1-Math.exp(-dt*4.3));
    if(!still && t>r.nextBeat && speaking>.16 && speaking-r.energy>.08){
      r.phrase++;
      r.beat=t;
      r.nextBeat=t+1.18+.55*(1+sin(r.phrase*2.1));
      r.stress=.55+.45*speaking;
    }
    const phase=t-r.beat;
    const accent=still?0:r.stress*gauss((phase-.43)/.31);
    const settle=still?0:r.stress*gauss((phase-.74)/.35);
    const nod=still?0:sin(t*2.18)*.014+sin(t*1.27)*.012+.085*settle-.052*accent;
    const greet=!still && a==='greet' && e<1.9;
    const pointing=voiced && voice.cue==='q01a2' && voice.progress!=null?voice.progress>.56 && voice.progress<.83:e<2.6;
    const point=a==='point' && (still || pointing);
    const inspect=a==='inspect', book=a==='journal' || a==='proud';
    const looking=(book || inspect) && (still || e<2.35);
    const clue=a==='clue', proud=a==='proud';
    const pulse=still?0:sin(e*4.6);
    // A switch can interrupt mid-syllable. Release the jaw on the first
    // frame of the player's reply, narration or a silent menu.
    if(voiced)r.openness+=(speaking-r.openness)*(1-Math.exp(-dt*25));
    else r.openness=0;
    face.mask.morphTargetInfluences[0]=r.openness;
    const rounded=still?0:r.openness*(.5+.5*sin(11*t+sin(t*5)));
    face.mask.morphTargetInfluences[2]=rounded;
    face.lips.scale.x=1-.23*rounded;
    const brow=clamp((clue?.57:proud?.61:point?.44:.03)+.54*accent+r.energy*.4);
    face.mask.morphTargetInfluences[1]+=(brow-face.mask.morphTargetInfluences[1])*blend;
    face.lips.scale.y=Math.max(.07,r.openness);
    face.lips.position.y=-69-6*r.openness;
    const blink=still?0:gauss(((t+.39*sin(.9*t))%4.2-2.4)/.083);
    const glance=still?0:.82*sin(r.phrase*4)*gauss((phase-.19)/.21)+.43*sin(t*1.5);
    for(let i=0;i<2;i++) {
      face.lid[i].scale.y=1-.98*blink;
      face.eyes[i].position.x+=((point?3.1:glance)-face.eyes[i].position.x)*Math.min(1,blend*2);
      face.eyes[i].position.y+=((looking?-1.4:-.3*settle)-face.eyes[i].position.y)*blend;
    }
    const camera=RT.debug && RT.debug.camera;
    const talking=document.body?.classList?.contains?.('talking');
    const gaze=talking && camera ? Math.atan2(camera.position.x-r.root.position.x,
      Math.max(1,camera.position.z-r.root.position.z)) : 0;
    const pitch=(looking?.308:proud?-.05:clue?.16:.055)+nod+speaking*.024;
    const yaw=point?.43:looking?(inspect?-.16:.1):gaze*.78+nod*.7+sin(r.phrase*4)*.08*accent;
    r.head.rotation.x+=(pitch-r.head.rotation.x)*blend;
    r.head.rotation.y+=(yaw-r.head.rotation.y)*blend;
    r.head.rotation.z+=((clue?.11:greet?-.08:nod)-r.head.rotation.z)*blend;
    r.chest.scale.y=still?1:1+.005*sin(t*1.95);
    r.chest.position.x+=((still?0:3*sin(.78*t)+4*accent)-r.chest.position.x)*blend;
    r.chest.rotation.x+=((looking?.072:clue?.055:.016)-r.chest.rotation.x)*blend;
    r.chest.rotation.y+=((point?.16:looking?0:gaze*.22)-r.chest.rotation.y)*blend;
    journal.base.visible=book;
    // Swing the left cover over the pages, never through the countertop.
    const turn=1-(still?1:ease(e/.78));
    journal.leaf.position.y=16*turn;
    journal.leaf.rotation.z=-Math.PI*turn;
    r.tray.visible=inspect && !r.heavy && (still || e>.4);
    r.bench.visible=inspect && r.heavy;
    // Names are Walt's own sides. Pose angles are pitch, outward yaw and
    // opening the palm with the thumb leading. reach mirrors the last two.
    let right=[105,39.5,128,.34,-.27,0,.08], left=[103,39,132,.31,-.36,.06,.04];
    if(greet) right=[142+12*pulse,239,124,-1.31,-.09,.30+.19*pulse,0];
    if(point) left=[169,193+accent*7,128,-.30,.38,.20,1.13];
    if((a==='explain'||a==='offer'||clue)&&(still||voiced||e<1.8)){
      const offer=a==='offer', extend=offer?1:still?.55:.58+.38*accent-.16*settle;
      // The fingers travel with the forearm, easing open on a stressed word.
      // Offering something uses a little more supination than explaining it.
      left=[87-20*extend,52+73*extend+pulse*4,128+53*extend,
        -.048-.18*extend,-.47-.22*extend,(offer?1.94:clue?1.31:1.48)+.22*extend+.11*settle,
        (offer?.12:clue?.169:.135)-.042*accent+.028*settle];
    }
    if(!still && !inspect && !book && !greet){
      const beat=accent+.23*settle;
      if(!point && (a==='point'||a==='greet'||a==='listen') && beat>.01)
        left=[104-28*beat,39+96*beat,132+36*beat,.31-.62*beat,-.36-.10*accent,.06+1.22*beat,.04+.21*settle];
      if(!point && (r.phrase%3===2 || clue))
        right=[105-36*beat,39.5+69*beat,128+35*beat,.34-.55*beat,-.27-.29*accent,1.03*beat,.08+.16*settle];
    }
    if(inspect && !r.heavy) right=[50,127,166,-.02,0,PI,.14];
    if(inspect && r.heavy) {
      right=[99,63,161,.18,-.21,1.23,.27];
      left=[100,61,162,.16,-.15,1.19,.25];
    }
    if(book) {
      right=[12+34*ease(e/.7),40+3*(1-ease(e/.83)),132,.17,-.08,.08,.02];
      left=[53,38,137,.13,-.19,0,.78];
      if(proud) left=[97-15*accent,122+33*accent,148+13*accent,-.24-.088*accent,-.47,1.68+.16*settle,.16];
    }
    reach(arms[0],right,blend);
    reach(arms[1],left,blend);
  }
  const atBench=()=>!!rig && ['journal','proud','inspect'].includes(rig.action);
  return {create,screen,update,atBench};
})(THREE);
