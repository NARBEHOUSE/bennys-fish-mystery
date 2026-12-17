/*
 * Whispering Lake • freshwater field models.
 * Mouth = origin, nose towards +X. Dimensions here are fractions of fork
 * length. The two shared morph targets bend the spine but pin the jaw.
 * A school fish uses one draw, including its fins, and no texture fetch.
 */
(function () {
  'use strict';
  const T = THREE, pi = Math.PI, tau = pi * 2, sin = Math.sin, cos = Math.cos;
  const still = () => !!(RT.v2 && RT.v2.reduced && RT.v2.reduced());
  const stock = {
    // family, half-depth, half-width, peak girth, dorsal, flank, fin, markings
    minnow:         ['dace', .102,.064,.32, 0x39535a,0xb8d7db,0x84928a,'line'],
    golden_shiner:  ['dace', .145,.066,.39, 0x5d5526,0xf6c948,0xca6e28,'gold'],
    sunfish:        ['pan',  .233,.084,.36, 0x294c39,0xc1993e,0x89703c,'sun'],
    perch:          ['bass', .155,.081,.32, 0x405632,0xeeb543,0xcc6323,'bars'],
    bass:           ['bass', .175,.102,.33, 0x183823,0x9bb650,0x67733a,'stripe'],
    crappie:        ['pan',  .207,.074,.37, 0x243735,0xbac8b3,0x4c5b52,'dots'],
    catfish:        ['cat',  .119,.107,.25, 0x31333e,0x8b8c86,0x62575b,'freckle'],
    pike:           ['pike', .090,.063,.41, 0x263c26,0x718353,0xa96530,'pike'],
    walleye:        ['bass', .131,.083,.31, 0x303321,0xb0a257,0x817440,'saddle'],
    cisco:          ['trout',.136,.065,.32, 0x2c4e66,0xbfd6dd,0x487084,'silver'],
    laketrout:      ['trout',.132,.087,.34, 0x162c2d,0x536c5d,0xa55a32,'spots'],
    barnaby:        ['scute',.114,.098,.31, 0x294455,0x95b5be,0x4b687c,'plate'],
    ghost_perch:    ['bass', .159,.069,.36, 0xb8b4ba,0xfff2dc,0xe9bab5,'rose'],
    chrome_dace:    ['dace', .111,.052,.39, 0x1b435c,0xebffff,0x809dac,'line'],
    bowfin:         ['cod',  .118,.099,.27, 0x283621,0x808648,0x78632c,'eye'],
    white_catfish:  ['cat',  .134,.115,.24, 0x728694,0xe1eced,0xacc7db,'pearl'],
    tiger_muskie:   ['pike', .104,.066,.39, 0x493b28,0xdeab56,0xb4431d,'tiger'],
    burbot:         ['cod',  .095,.097,.26, 0x302c23,0xa08d57,0x6e6441,'mottle'],
    sterlet:        ['scute',.099,.082,.34, 0x282c38,0x8e999d,0x50606d,'plate'],
    american_eel:   ['eel',  .049,.044,.27, 0x172319,0x615d3b,0x544b31,'eel'],
    blue_pike:      ['bass', .122,.072,.31, 0x132f60,0x659dc8,0x486884,'saddle'],
    deepwater_cisco:['trout',.158,.065,.39, 0x223044,0xc7dbdf,0x55738b,'silver']
  };
  const white = new T.Color(0xffefcd), ink = new T.Color(0x0c151d);
  const sat = k => Math.min(1, Math.max(0, k));
  const fishCache = new Map();
  const skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: .31, side: T.DoubleSide, metalness: .035 });
  const schoolSkin = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  // A shallow lip casts a shadow at the trailing edge of each overlapping scale.
  // The atlas fades at the gill and caudal base. Bare skin, fins and eyes skip it.
  let scaleSkin;
  function scaledSkin() {
    if (scaleSkin) return scaleSkin;
    const w=576,h=640,pixels=new Uint8Array(4*w*h);
    for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
      const row=j/16, offset=2*(row%1)-1;
      const arc=(i/16+.5*(Math.floor(row)%2)+.295*offset**2)%1;
      const edge=Math.exp(-132*(arc-.765)**2);
      const amount=sat((i/w-.287)*17)*sat((.987-i/w)*9);
      const value=255-amount*(6+51*edge+11*(1-arc));
      const k=4*(j*w+i);
      pixels[k]=pixels[k+1]=pixels[k+2]=value;
      pixels[k+3]=255;
    }
    const map=new T.DataTexture(pixels,w,h);
    map.minFilter=T.LinearMipmapLinearFilter; map.magFilter=T.LinearFilter;
    map.generateMipmaps=true;map.needsUpdate=true;
    scaleSkin=skin.clone(); scaleSkin.map=map;
    scaleSkin.bumpMap=map; scaleSkin.bumpScale=.0017;
    return scaleSkin;
  }
  function specimen(id, small) {
    const key = id + ':' + small;
    if (fishCache.has(key)) return fishCache.get(key);
    const [family, height, width, apex, back, base, ray, pattern] = stock[id];
    const fish = new T.BufferGeometry(), xyz=[], colors=[], faces=[];
    const dark=new T.Color(back), flank=new T.Color(base), fin=new T.Color(ray);
    const cat=family==='cat', scute=family==='scute', eel=family==='eel', cod=family==='cod';
    const point=family==='pike', pan=family==='pan', bass=family==='bass';
    const sun=pattern==='sun', crappie=pattern==='dots', walleye=pattern==='saddle';
    const large=id==='bass', lakeTrout=id==='laketrout', burbot=id==='burbot';
    const perch=pattern==='bars'||pattern==='rose', whiteCat=id==='white_catfish';
    // Length to the jaw hinge, its drop, resting gape, projection of
    // the lower jaw and radius of the eye, in fractions of fish length.
    const [jaw,drop,gape,lead,eye]=
      large   ? [.174,.072,.027,.012,.0205] :
      sun     ? [.063,.035,.012,.002,.0235] :
      crappie ? [.137,.067,.022,.010,.027] :
      perch   ? [.102,.041,.014,.003,.022] :
      walleye ? [.137,.042,.019,.005,.027] :
      cat     ? [.086,.015,.013,-.004,.012] :
      point   ? [.199,.012,.011,.014,.015] :
      cod     ? [.146,.031,.014,burbot?-.004:.004,.015] :
      eel     ? [.086,.010,.005,.003,.008] :
      scute   ? [.14,.03,0,0,.011] :
      lakeTrout ? [.149,.039,.016,.004,.018] :
      family==='dace' ? [.063,.019,.008,.002,.021] :
      [.081,.028,.011,.006,.022];
    const eyeX=point?.183:scute?.167:cat?.079:eel?.067:sun?.111:large?.119:crappie?.101:.104;
    const eyeH=cat?.26:point?.38:eel?.36:scute?.23:large?.41:sun?.32:.36;
    const end=eel ? .98 : cod ? .901 : .812;
    const snout = scute ? .11 : point ? .245 : cat ? .48 : large ? .17 : .13;
    function body(x) {
      const k=sat((x-apex)/(end-apex));
      let f=x<apex ? snout+(1-snout)*Math.pow(sin(pi*.5*x/apex),point || scute?1.7 : .74)
        : (eel ? 1-.95*k**2.4 : .21+.79*Math.pow(cos(pi*.5*k),cod ? .73 : 1.68));
      const y = (scute ? .036 : point ? .023 : cat ? .012 : -.011)*sin(sat(x/.43)*pi*.5);
      // Flatten the catfish jaw while rounding the corners in plan view.
      const lip = Math.sqrt(1 - (1 - sat(x / .063))**2);
      let widthAt=f;
      if(cat)widthAt=(.53 + .47 * f) * (.16 + .84 * lip) * (1 - .916*k*k);
      if(point)widthAt+=.35*(1-sat(x/.205))*(.42+.58*lip);
      if(large)widthAt+=.18*(1-sat(x/.15))*lip;
      const lift=(large || crappie ? .023 : walleye || lakeTrout ? .012 : sun ? .008 : 0)*sat(1-x/.14);
      const depth=height*f*(cat ? .29+.71*lip:1);
      if(scute)return [depth,width*widthAt,y];
      // Turn the muzzle continuously into the opening. The upper lip is
      // the line attachment at the origin. Pike have a broad, flat bill.
      const round=Math.sqrt(1-(1-sat(x/(cat?.045:point?.03:large?.052:.038)))**2);
      const broad=cat?.27:point?.30:large?.17:cod?.18:.087;
      const span=width*(widthAt+broad*(1-sat(x/(point?.16:.092)))**2);
      const tilt=large||crappie?.007:point?.002:lift*.45;
      return [depth*round*(1-.12*sat(1-x/.105))+(.5*gape+.0025)*(1-round),
        span*round,(y+tilt)*round-.5*gape*(1-round)];
    }
    // A few soft-edged marks in each patch of skin. Use distances along
    // the actual flank so the spots don't stretch into stripes on the belly.
    const cream=new T.Color(0xf5e5a7), cheek=new T.Color(0x477887);
    const amber=new T.Color(0xe28929), olive=new T.Color(0x516744);
    const spotted=crappie||burbot||cat&&!whiteCat||point||lakeTrout;
    function flecks(x,y,sx,sy) {
      const a=x/sx, b=y/sy;
      let hit=0;
      for(let j=Math.floor(b)-1;j<=Math.floor(b)+1;j++)
        for(let i=Math.floor(a)-1;i<=Math.floor(a)+1;i++) {
          let n=Math.imul(i+271,374761393)^Math.imul(j+103,668265263);
          n=Math.imul(n^(n>>>13),1274126177); n^=n>>>16;
          if((n&7)<(cat?4:1))continue;
          const dx=a-i-.1-.8*((n>>>3)&255)/255,dy=b-j-.1-.8*((n>>>11)&255)/255;
          const r=(cat?.13:crappie?.25:.19)+.18*((n>>>19)&255)/255;
          hit=Math.max(hit,sat((r*r-dx*dx-dy*dy)*13+.42));
        }
      return hit;
    }
    function mark(x,h,ry) {
      const c=flank.clone().lerp(dark,sat((h+.08)*1.07)).lerp(white,sat((-h-.18)*1.2));
      const y=h*ry, side=sat((x-.19)*13), grain=sin(x*917.7 + h*137.29)*cos(x*372.34 - h*223.83);
      const mottling=.5*sin(81*x+1.6*sin(h*8+x*19))+.35*cos(x*139+h*6)+.15*grain;
      if(sun) {
        // Walt's sunfish is a bluegill. Follow the curved gill cover with
        // the blue wash, leaving the crown and upper cheek olive-bronze.
        const plate=sat((.235-.067*h*h-x)*36+.5);
        const bars=.5+.5*cos(69*x+.41*sin(h*6+x*35)+.38*mottling);
        c.lerp(olive,.38+.16*h).lerp(ink,.46*bars*side*sat((h+.57)*2));
        c.lerp(amber,sat((-h-.12)*1.65)*sat((.73-x)*3.6));
        c.lerp(cream,sat((-h-.78)*3.7));
        c.lerp(olive,plate*.55).lerp(cheek,plate*sat((.16-h+.17*sin(x*23))*1.6)*.92);
        c.lerp(dark,sat((h-.46)*1.98));
      } else if(perch) {
        if(pattern==='rose')c.lerp(new T.Color(0xe4797c),sat(1-Math.abs(x-.2)*13)*.66);
        else c.lerp(dark,.94*side*sat((sin(x*71+.07*mottling)-.06+.18*h)*3)*
          sat((h+.25+.18*sin(x*46))*3));
      } else if(walleye) {
        const saddle=.46+.4*sin(x*48+1.4*h)+.24*mottling;
        c.lerp(ink,side*sat(h+.44)*sat(saddle)*.72);
        c.lerp(dark,side*sat(1.25-Math.abs(h)*4+.46*mottling)*.32);
      } else if(large || pattern==='line') {
        c.lerp(ink,side*sat(1.06-Math.abs(h-.04)*(large?4.4:6)+mottling*(large?.69:.26))*.82);
      } else if(pattern==='tiger'){
        const stripe=sin(x*94+.87*h+.71*mottling+.38*sin(h*9));
        c.lerp(ink,side*sat((stripe+.04)*3)*sat(h*1.45+.69+mottling*.36)*.87);
      } else if(spotted) {
        const b=crappie||burbot, p=pattern==='pike';
        const spot=flecks(x+(b?.005*mottling:0),y,p?.056:cat?.046:.037,b?.043:cat?.042:.032);
        const strength=sat((h+(b?.64:.5))*2.3)*(burbot?1:side);
        if(b)c.lerp(dark,strength*sat(.3+.58*mottling)*.83);
        if(p||lakeTrout)c.lerp(dark,.24*sat(h+.69)).lerp(p?cream:white,spot*strength*.70);
        else c.lerp(ink,spot*strength*(b?.9:.77));
      } else if(pattern==='eye'){
        const d=Math.hypot((x-.781)*9,(h-.24)*.53);
        if(d<.22)c.copy(d<.159?ink:amber);
      }
      if(!small && !cat && !eel && !scute) {
        c.multiplyScalar(1+side*(.069*mottling+.068*grain));
        const line=id==='golden_shiner'?-.26*sin(x*pi/.81):.23*sin((.78-x)*4.3);
        c.lerp(dark,side*.26*sat(1-Math.abs(h-line)*8));
      }
      // Fine broken pigment and a darker crown above the orbit. Keep the
      // bare cheek reflective with a warm throat below the gill plate.
      if(!small && x<.29){
        const face=sat((.29-x)*17);
        const brow=sat(1-Math.abs(x-eyeX)*11)*sat((h-eyeH+.12)*4);
        c.lerp(dark,face*(.12+.29*brow)).lerp(cream,face*.13*sat(-h*2));
        c.multiplyScalar(1+face*(.093*grain+.073*mottling));
      }
      return small ? c.lerp(ink,.53) : c.multiplyScalar(1.36);
    }
    function vertex(x,y,z,c) {
      const i=xyz.length/3; xyz.push(-x,y,z); colors.push(c.r,c.g,c.b); return i;
    }
    function grid(n,m,fn) {
      const start=xyz.length/3;
      for(let i=0;i<=n;i++) for(let j=0;j<=m;j++) {
        fn(i/n,j/m);
        if(!i || !j)continue;
        const a=start+i*(m+1)+j;
        faces.push(a-m-2,a,a-m-1,a-m-2,a-1,a);
      }
    }
    // Longitude runs towards -X. Wrap dorsal to dorsal with matching normals.
    const segments=small?8:spotted?80:52,extra=scute?0:small?4:8;
    const m=segments+2*extra,n=small?18:spotted?166:126;
    const front=small?4:Math.ceil(jaw*145)+12;
    const mouthShade=new T.Color(0x28191b), gum=new T.Color(0x965e4e);
    const breathe=[];
    // Concentrate stations at the muzzle. Each side of a ring travels
    // over the cheek, into the mouth, out over the lower jaw and down
    // to the throat. The lip folds narrow and meet beneath the eye.
    function station(i){
      return scute ? i/n*end : i<front ? jaw*(i/front)**1.57 :
        jaw+(end-jaw)*(i-front)/(n-front);
    }
    function sectionPoint(i,j){
      const x=station(i),[ry,rz,y]=body(x);
      const s=j<=m/2?1:-1;
      const k=s===1?j:m-j, side=segments/4;
      if(scute){
        const a=k*tau/segments;
        return vertex(x,y+ry*cos(a),s*rz*sin(a),mark(x,cos(a),ry));
      }
      const t=sat(x/jaw),fold=(1-t**1.22), blend=sat((x-jaw)/.07);
      const crest=-drop*t*(.83+.17*t);
      const mid=(crest-.5*gape*fold)*(1-blend)+y*blend;
      const half=.5*gape*fold;
      const lip=(.0024+.23*gape)*(.55+.45*fold)*(1-blend)+.06*ry*blend;
      const u=sat((k-side)/extra);
      let py,shade,offset=0,depth=0,lower=0;
      if(k<side || k>side+extra) {
        const h=cos((k-(k>side?extra:0))*tau/segments);
        lower=h<0?1:0;
        py=y+h*ry+(mid-y+Math.sign(h)*(half+lip))*(1-Math.abs(h));
      }else{
        // The inner return is a recessed, dark oral cavity. Both sides
        // meet at the lip, without a flat end cap across the front.
        const b=2*u-1, edge=Math.abs(b);
        lower=sat(b*1.24+.5);
        const relief=sat(fold*4);
        py=mid-(half*Math.sign(b)*Math.min(1,edge*2)+
          lip*(b*(1-relief)+Math.sign(b)*sat((edge-.5)*2)*relief));
        depth=relief*(1-sat(edge*2))**1.35;
        offset=(.0009+.17*gape)*sin(pi*edge)*relief*sat(x/.013);
        const c=mark(x,Math.min(1,Math.max(-1,(py-y)/ry)),ry);
        if(edge<.51)shade=c.lerp(edge<.26?mouthShade:gum,relief*(edge<.26?.99:.74));
        else shade=c.lerp(b>0?white:cream,relief*(edge<.8?.44:.09));
      }
      const h=Math.min(1,Math.max(-1,(py-y)/ry));
      const z=rz*Math.sqrt(1-h*h);
      const at=vertex(x-lead*lower*(1-t)**3+depth*gape*.98,
        y+h*ry,s*(z*(1-depth*.34)+offset),shade||mark(x,h,ry));
      if(!small && lower && x<jaw)breathe.push(at, -gape*.3*fold*lower,0);
    }
    grid(n,m,(u,v)=>sectionPoint(Math.round(u*n),Math.round(v*m)));
    for(const edge of scute?[0,n]:[n]){
      const k=vertex(edge?end:0,body(edge?end:0)[2],0,edge?fin:dark), a=edge*(m+1);
      for(let i=0;i<m;i++)faces.push(k,a+i+(edge?1:0),a+i+(edge?0:1));
    }
    // Fins are cambered membranes with a separate ray at each ridge.
    function sail(x0,x1,h,lean,rays,side=0,sign=1,baseY=1,spiny=false) {
      const N=small?5:rays*3,rows=small?1:7;
      // Pin a survey marker to the dorsal membrane itself. The next
      // complete ray supplies the heading as the fish flexes.
      if(!small&&!side&&sign>0&&!fish.userData.tagPin&&(!burbot||x0>.3)){
        const at=xyz.length/3+Math.round(rays*.42)*3*(rows+1)+5;
        fish.userData.tagPin={at,aft:at+3*(rows+1)};
      }
      grid(N,rows,(u,v)=>{
        const x=x0+(x1-x0)*u,[ry,rz,y]=body(x);
        const rib=cos(u*tau*rays);
        const edge=Math.pow(sin(pi*u),spiny?.37:.54)*(spiny?.88+.12*rib:.98+.035*rib)*(1.24-.48*u);
        const c=fin.clone();
        if((perch&&pattern!=='rose'||lakeTrout)&&sign===1&&!side)c.lerp(dark,.72);
        if(side && sun)c.lerp(flank,.53);
        if((spiny&&(perch&&pattern!=='rose'||walleye))||sun&&x0>.46&&sign===1&&!side) {
          const spot=Math.hypot((u-.79)*3.6,(v-(sun?.37:.53))*1.9);
          c.lerp(ink,sat((.6-spot)*4)*.96);
        }
        if(sign<0 && (walleye||lakeTrout))c.lerp(white,sat(1-u*5)*v);
        if(!small&&(crappie||point||burbot))c.lerp(crappie?cream:dark,.71*flecks(x,v*.08,.033,.031));
        c.lerp(white,(.086+.088*rib)*v).multiplyScalar(.74+.25*v+.23*rib);
        const reach=side&&sun?.092:.052;
        vertex(x+v*lean*edge,y+sign*(ry*baseY*.87+h*v*edge),side*(rz*.87+edge*v*reach)+.005*edge*sin(v*pi),c);
      });
    }
    if (eel || cod) {
      if(burbot)sail(.223,.343,.039,.049,8);
      sail(burbot?.342:eel?.32:.235,end,.047,.065,36);
      sail(burbot?.393:eel?.47:.55,end,.035,.065,26,0,-1);
    } else if(bass || pan) {
      const split=large?.482:walleye?.452:.475;
      sail(crappie?.34:.242,split,large?.085:sun?.084:.101,.035,crappie?8:perch||walleye?13:10,0,1,1,true);
      sail(split-(pan?.033:0),.687,large?.1:.086,.059,crappie?16:12);
    } else sail(point || scute ? .585:id==='golden_shiner'?.446:.338,point || scute ? .735:.552,cat ? .101:.09,.078,9);
    if(!eel && !cod) sail(pan ? .41:cat ? whiteCat?.51:.417:point?.59:.559,.725,pan ? .078:.064,.053,10,0,-1);
    if(cat || family==='trout') sail(.648,.716,.032,.018,4);
    for(const s of [-1,1]){
      const base=sun?.25:eyeX+.103;
      sail(base,base+(eel?.051:.104),sun?.036:eel?.019:.05,sun?.16:eel?.043:.104,8,s,-1,.18);
      if(!eel)sail(burbot?.16:point?.437:.33,burbot?.223:point?.52:.397,.068,.062,6,s,-1,.79);
    }
    if(!eel) grid(small?6:34,small?1:5,(u,v)=>{
      const k=u*2-1, fork=whiteCat?.063:cat||family==='trout'?.108:
        point||family==='dace'?.091:walleye?.077:pan||perch?.051:.027;
      const hl=cod?.06:pan?.139:bass||cat?.126:.115;
      let edge=cod ? 0.933+.067*Math.sqrt(1-k*k):1-fork*(1-k*k)-.024*k**14;
      if(scute) edge=.898+.102*k*k +.029*k-.024*k**14;
      const c=fin.clone().multiplyScalar(1+.29*cos(u*tau*17)).lerp(white,v**10*.37);
      if(walleye)c.lerp(white,sat((-k-.52)*4)*sat((v-.56)*4));
      if(!small&&(crappie||point||burbot))c.lerp(crappie?cream:dark,.73*flecks(v*.19,k*.13,.038,.034));
      vertex(.78+(edge-.78)*v,body(end)[2]+k*(height*.19+(hl-height*.19)*v)*(scute?1+.27*k:1),.01*sin(u*pi)*v,c);
    });
    // Build small ellipsoids and curved strips into the same indexed surface.
    function oval(x,y,z,a,b,d,c) {
      grid(12,8,(u,v)=>vertex(x+a*cos(u*tau)*sin(v*pi),y+b*cos(v*pi),z+d*sin(u*tau)*sin(v*pi),c));
    }
    function skinAt(x,h,s,offset=0){
      const [ry,rz,y]=body(x); return [x,y+ry*h,s*(rz*Math.sqrt(1-h*h)+offset)];
    }
    function stroke(a,b,r,c) {
      grid(5,4,(u,v)=>vertex(a[0]+(b[0]-a[0])*v+r*cos(u*tau),a[1]+(b[1]-a[1])*v+r*sin(u*tau),
        a[2]+(b[2]-a[2])*v+r*cos(u*tau+1.1),c));
    }
    // A recessed orbit, radial iris and convex cornea conform to the
    // slope of the skull. Reflective eyes get a pale lower crescent.
    const iris=new T.Color(pattern==='rose'?0xca7570:walleye?0xe7deb1:cat?0x998763:
      lakeTrout||crappie?0xc0b998:point?0xc18a34:sun?0xa96b2e:0xceb066);
    const pupil=new T.Color(walleye?0x293e39:pattern==='rose'?0x4f232d:0x071116);
    const eyeY=skinAt(eyeX,eyeH,1)[1];
    for(const s of [-1,1]){
      const rings=small?[0,.76,1.1]:[0,.45,.67,.686,.74,.89,.974,1.02,1.1,1.21,1.39];
      grid(small?7:48,rings.length-1,(u,v)=>{
        const a=tau*u,i=Math.round(v*(rings.length-1)),r=rings[i];
        const x=eyeX+eye*r*cos(a), py=eyeY+eye*r*sin(a)*.905;
        const [ry,rz,cy]=body(x),h=Math.max(-.99,Math.min(.99,(py-cy)/ry));
        const z=rz*Math.sqrt(1-h*h);
        const fleck=.19*sin(27*a)+.14*cos(19*a+.4)+.1*sin(41*a);
        const col=small?(i===2?iris:ink):
          i<=2?pupil.clone().multiplyScalar(.94-.29*sin(a)*r):
          i<=6?iris.clone().multiplyScalar(Math.max(.03,(i===3?.18:i===6?.30:.68)+fleck-.36*sin(a))):
          i<=8?dark.clone().lerp(ink,.74):mark(x,h,ry).lerp(dark,i===9?.46:.05);
        if(!small && i<=2)col.lerp(walleye?cream:new T.Color(0x97ccda),
          sat((sin(a)-.15)*r)*(walleye?.42:.12));
        const dome=small?.27*(1-v):[.46,.423,.37,.356,.336,.26,.17,.092,.053,.113,-.035][i];
        vertex(x,py,s*(z+dome*eye),col);
      });
      if(small)continue;
      const ex=eyeX-eye*.25,ey=eyeY+.28*eye;
      const [a,w,y]=body(ex);
      oval(ex,ey,s*(w*Math.sqrt(1-((ey-y)/a)**2)+.425*eye),eye*.14,eye*.071,eye*.042,new T.Color(0xdaf5ff));

      // Broad operculum, smaller preopercle and the tucked dark slit
      // behind the moving free edge. The throat continues underneath.
      const rear=eel?.164:scute?.225:point?.287:cat?.212:sun?.238:large?.268:.243;
      const gillDepth=eel?.018:cat?.048:point?.042:pan?.074:.062;
      function cover(u){
        return rear-gillDepth*(.47*(1-u)**4+.41*(2*u-1)**2+.84*u**5);
      }
      for(const inner of (eel?[0]:[0,1])){
        grid(34,7,(u,v)=>{
          const k=Math.round(v*7),f=sin(pi*u);
          const h=eel?.33-.79*u:.72-1.51*u-(inner?.07:0);
          const span=eel?.013:inner?.035:.062;
          const x=cover(u)-(inner?gillDepth*.62:0)+span*[-.98,-.62,-.28,-.12,-.05,0,.045,.135][k]*f;
          const [ry]=body(x),c=mark(x,h,ry);
          const weight=f*(eel?.32:inner?.46:1);
          if(k===5||k===6)c.lerp(dark.clone().lerp(ink,.76),weight*(k===5?.82:.57));
          if(k<5){
            c.lerp(sun?cheek:cream,weight*[0,.06,.14,.32,.21][k]);
            c.multiplyScalar(1+weight*(.09*sin(97*u+v*3)+.065*cos(u*160)));
          }
          const lift=[-.001,.0021,.0041,.0052,.0043,.0021,.0007,-.001][k]*weight;
          const at=vertex(...skinAt(x,h,s,lift),c);
          if(!inner)breathe.push(at,0,s*.0027*f*sin(pi*v));
        });
      }
      if(!scute&&!eel){
        // Bony upper jaw tapers forward and fans out at its hinge.
        const span=large?.023:point?.006:sun?.009:crappie||walleye?.016:.010;
        grid(28,6,(u,v)=>{
          const x=jaw*(.16+.91*u)+v*.009*u;
          const [ry,,cy]=body(x);
          const lipY=-drop*(x/jaw)*(.83+.17*x/jaw);
          const h=Math.max(-.88,Math.min(.86,(lipY-cy+.002+span*(v-.14)*(.28+u*u))/ry));
          const edge=sin(pi*u)**.38;
          const c=mark(x,h,ry).lerp(cream,edge*(v<.7?.30:.11));
          if(v>.93)c.lerp(dark,edge*.65);
          vertex(...skinAt(x,h,s,edge*(.001+.0047*sin(pi*v))*Math.min(1,height/.128)),c);
        });
      }
      // Paired nares forward of the eye, each with a light raised rim.
      for(let j=0;j<2;j++){
        const x=eyeX*(point?.47:.43)+j*eyeX*.132; // Nares sit between snout and orbit.
        const p=skinAt(x,cat?.62+.11*j:eyeH+.084+.079*j,s,.0006);
        const size=eye*(cat?.18:point?.235:.128)*(j?.75:1);
        oval(...p,size*1.46,size*1.12,size*.65,mark(x,.45,body(x)[0]).lerp(cream,.23));
        oval(p[0],p[1]+size*.22,p[2]+s*size*.35,size*1.15,size*.72,size*.57,dark.clone().lerp(ink,.75));
      }
      if(point){
        // Pores in the lower jaw continue back from the tip of the bill.
        const count=id==='pike'?5:7;
        for(let j=0;j<count;j++){
          const x=.022+j*.128/count;
          const p=skinAt(x,-.77,s,.0006);
          oval(...p,.0018,.0011,.0013,dark);
        }
      }
      if(sun){
        // Black, flattened ear flap follows the trailing gill margin.
        grid(18,8,(u,v)=>{
          const x=.207+.061*u,h=.232-.042*u+(v-.5)*.204*Math.sqrt(1-(u*2-1)**2);
          const at=vertex(...skinAt(x,h,s,.0063+.002*sin(pi*u)),ink.clone().lerp(dark,v*.20));
          breathe.push(at,0,s*.0027);
        });
      }
      // Paired nasal, maxillary and two chin barbels per side on catfish.
      // Sturgeons have four under the rostrum. Burbot has one on the chin.
      function barbel(start,dx,dy,dz,r,arc=.007){
        const [ax,ay,az]=start;
        const pt=u=>[ax+dx*u,ay+dy*u*u+arc*sin(u*pi),az+s*dz*sin(u*1.85)];
        for(let j=0;j<12;j++)stroke(pt(j/12),pt((j+1)/12),r*(1-.68*j/12),whiteCat?white:dark);
      }
      if(cat){
        barbel(skinAt(eyeX*.562,.73,s),.021,.038,.046,.0032,.012);
        barbel(skinAt(.067,-.19,s),whiteCat?.154:.223,-.086,.105,.0046);
        barbel(skinAt(.053,-.81,s),.074,-.079,.038,.0036);
        barbel(skinAt(.031,-.96,s),.038,-.058,.014,.0032);
      }
      if(scute){
        barbel(skinAt(.088,-.97,s),.014,-.071,.003,.0024);
        barbel(skinAt(.086,-.74,s),.021,-.076,.013,.0026);
      }
      if(burbot && s===1)barbel(skinAt(.04,-1,s),.026,-.099,0,.0046);
      if(scute)for(let i=0;i<21;i++){
        const px=.25+i*.024, color=flank.clone().lerp(white,.34);
        oval(...skinAt(px,.12,s,.002),.016,.009,.007,color);
        if(s===1 && i%2===0)oval(px,body(px)[2]+body(px)[0],0,.025,.012,.011,color);
      }
    }
    if(scute){
      // Sterlet lips form an oval beneath the rostrum, behind the four
      // barbels. Bring the underside of the upper lip to the line pivot.
      const front=.113;
      const floor=(x,z)=>{
        const [ry,rz,cy]=body(x);
        return cy-ry*Math.sqrt(Math.max(0,1-(z/rz)**2));
      };
      grid(small?10:42,6,(u,v)=>{
        const j=Math.round(v*6),r=[0,.57,.65,.8,.93,1,1.16][j];
        const z=.025*r*sin(u*tau),x=front+.017*(.8+r*cos(u*tau));
        const c=[mouthShade,ink,gum,cream,flank,dark,flank][j];
        vertex(x,floor(x,z)-[.002,.003,.007,.009,.006,.003,-.002][j],z,c);
      });
      const hookY=floor(front,0)-.009;
      for(let i=0;i<xyz.length;i+=3){xyz[i]+=front;xyz[i+1]-=hookY}
    }
    fish.setIndex(faces);
    fish.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    fish.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(!small && !cat && !scute && !eel) {
      const uv=new Float32Array(2*xyz.length/3);
      for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
        const k=(i*(m+1)+j)*2;
        uv[k]=station(i)/end;
        const index=j<=m/2?j:m-j;
        const a=(index-Math.min(extra,Math.max(0,index-segments/4)))/segments;
        uv[k+1]=j<=m/2?a:1-a;
      }
      fish.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    fish.computeVertexNormals();
    const normals=fish.attributes.normal, tmp=new T.Vector3();
    for(let i=0;i<=n;i++) {
      const a=i*(m+1); tmp.fromBufferAttribute(normals,a).add(new T.Vector3().fromBufferAttribute(normals,a+m)).normalize();
      normals.setXYZ(a,tmp.x,tmp.y,tmp.z); normals.setXYZ(a+m,tmp.x,tmp.y,tmp.z);
    }
    // Smooth the centre seam across the paired halves of the lips.
    if(!scute)for(let i=1;i<m/2;i++){
      tmp.fromBufferAttribute(normals,i);
      tmp.z=0;tmp.normalize();
      normals.setXYZ(i,tmp.x,tmp.y,0);
      normals.setXYZ(m-i,tmp.x,tmp.y,0);
    }
    fish.morphTargetsRelative=true;
    fish.morphAttributes.position=[0,pi/2].map(phase=>{
      const delta=new Float32Array(xyz.length);
      for(let i=0;i<xyz.length;i+=3) {
        const x=Math.max(0,-xyz[i]-.075)/(scute?.812:.925);
        const wave=(eel?10:4.8)*x+phase;
        delta[i+2]=Math.sin(wave)*x*x*(eel ? 0.195:.13);
        delta[i]=xyz[i+2]*Math.cos(wave)*x*x*.31;
      }
      return new T.BufferAttribute(delta,3);
    });
    if(!small && breathe.length){
      const delta=new Float32Array(xyz.length);
      for(let k=0;k<breathe.length;k+=3){
        const at=breathe[k]*3;
        delta[at+1]=breathe[k+1];delta[at+2]=breathe[k+2];
      }
      fish.morphAttributes.position.push(new T.BufferAttribute(delta,3));
    }
    fish.computeBoundingSphere();
    fishCache.set(key,fish);
    return fish;
  }
  // Old Whisper. A separate high-detail sculpt for the sanctuary close-ups.
  // x measures distance behind the jaw. Negative stations carry the rostrum.
  // All animation is relative to this same mouth, including the facial rig.
  function elder(){
    const key='barnaby:false';
    if(fishCache.has(key))return fishCache.get(key);
    const geo=new T.BufferGeometry(), pos=[], cols=[], ix=[];
    const morph=Array.from({length:5},()=>[]);
    const C=k=>new T.Color(k),mix=(a,b,t)=>C(a).lerp(C(b),sat(t));
    const V=T.Vector3;
    function grid(nx,ny,sample){
      const start=pos.length/3;
      for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
        const [[x,y,z],color,breath=[0,0,0],paddle=[0,0,0],glance=[0,0,0]]=sample(i/nx,j/ny);
        pos.push(-x,y,z);
        const c=C(color);
        cols.push(c.r,c.g,c.b);
        const bend=sat((x-.124)/.85);
        for(let k=0;k<2;k++){
          const a=x*5.8+k*pi/2;
          morph[k].push(z*cos(a)*bend*.51,.009*bend*bend*cos(a),.149*bend*bend*sin(a));
        }
        morph[2].push(...breath); morph[3].push(...paddle); morph[4].push(...glance);
        if(i&&j){
          const n=start+j*(nx+1)+i;
          ix.push(n-nx-2,n-1,n,n-nx-2,n,n-nx-1);
        }
      }
    }
    function oval([x,y,z],w,h,d,c,look){
      const dot=w<.002;
      grid(dot?7:20,dot?4:12,(u,v)=>[[x+w*cos(u*tau)*sin(v*pi),y+h*cos(v*pi),z+d*sin(u*tau)*sin(v*pi)],c,undefined,undefined,look]);
    }
    function ridge(path,width,color,n=20,motion=()=>[]){
      const curve=new T.CatmullRomCurve3(Array.from({length:n+1},(_,i)=>new V(...path(i/n))));
      const frame=curve.computeFrenetFrames(n,false);
      grid(n,8,(u,v)=>{
        const k=Math.round(n*u),r=typeof width==='number'?width:width(u);
        const p=curve.points[k].clone().addScaledVector(frame.normals[k],cos(tau*v)*r)
          .addScaledVector(frame.binormals[k],sin(tau*v)*r);
        return [p.toArray(),typeof color==='function'?color(u):color,...motion(u)];
      });
    }
    // station, keel height, crown, half breadth
    const stations=[[-.075,.015,.015,.001],[-.07,.011,.022,.022],[-.043,.009,.036,.039],
      [-.01,.004,.049,.046],[.025,-.008,.067,.053],[.08,-.021,.096,.063],
      [.145,-.043,.127,.079],[.218,-.055,.144,.091],[.31,-.06,.145,.092],
      [.405,-.052,.135,.082],[.514,-.033,.118,.063],[.635,-.005,.094,.045],
      [.731,.018,.079,.03],[.792,.028,.085,.018],[.841,.067,.072,.001]];
    function section(x){
      let i=1;
      while(i<stations.length-1&&stations[i][0]<x)i++;
      const a=stations[i-1],b=stations[i],p=stations[Math.max(0,i-2)],q=stations[Math.min(i+1,stations.length-1)];
      const d=b[0]-a[0],u=sat((x-a[0])/d);
      return [1,2,3].map(k=>a[k]+(b[k]-a[k])*u*u*(3-2*u)+u*(1-u)*d*
        ((1-u)*(b[k]-p[k])/(b[0]-p[0])-u*(q[k]-a[k])/(q[0]-a[0])));
    }
    function onSkin(x,a,off=0){
      const [lo,hi,w]=section(x);
      return [x,(lo+hi)*.5+((hi-lo)*.5+off)*cos(a),(w+off)*sin(a)];
    }
    const sea=0x25485a, deep=0x142e3b, ash=0x637f87, milk=0xe7debf, pearl=0xb8c6bf;
    const ripple=(x,a)=>sin(57*x+cos(a*8))*sin(a*13-51*x+sin(x*94))*sin(a*21+132*x);
    grid(210,90,(u,v)=>{
      const x=-.075+.916*u,a=v*tau,h=cos(a),noise=ripple(x,a),f=sin(x*528+a*5)*cos(a*76+230*x);
      const light=sat(.48-h*.99+noise*.14);
      const c=mix(0x173649,0x7fa4a6,light).lerp(C(0xe2d7ba),sat(-h-.04));
      c.lerp(C(0xa3b7c4),sat((.23-Math.abs(h-.025))*3.2));
      c.lerp(C(0x34535a),sat((noise+.25*f-.24)*2.2)*.74*sat(h+.85));
      c.multiplyScalar(.97+.066*f+.055*noise+.075*cos(19*a+sin(53*x)));
      const puff=sat((x-.09)*18)*sat((.205-x)*26);
      return [onSkin(x,a,.0009*noise),c,[0,0,.0035*sin(a)*puff]];
    });
    // Five rows of keeled shields. Shorter ones follow the lower seam.
    for(const [angle,n,radius] of [[0,13,.019],[1.4,30,.0115],[-1.4,30,.0115],[2.31,16,.007],[-2.31,16,.007]]){
      const top=!angle,low=Math.abs(angle)>2;
      for(let j=0;j<n;j++){
        const u=j/(n-1),x=(low?.3:top?.134:.165)+u*(top?.445:low?.287:.588);
        const w=radius*(.91+.15*sin(j*7.1)-.47*u**3),a=angle+.034*sin(tau*u);
        const range=section(x)[2];
        grid(8,6,(p,q)=>{
          const k=2*q-1, tip=Math.sqrt(Math.max(0,sin(p*pi)))*(1.26-.56*p);
          const h=tip*(1-Math.abs(k))*(.66+.36*p);
          const scale=onSkin(x+w*(p*2.24-.92-.53*Math.abs(k)*tip),a+w/range*k*tip,
            w*(h*(top?.88:.54)-.086));
          const c=mix(low?0x69898b:0x395562,top?0xe9e1bb:0xd3d7c7,.17+.47*h+.48*Math.pow(p,3)+.22*k);
          return [scale,c];
        });
      }
    }
    // Swept pectoral, pelvic, anal and dorsal fins. Ribs continue to a fine rim.
    function blade(base,edge,rays,s,beat=0){
      // The elder's surface uses transverse rows, with the dorsal first
      // among the unpaired fins.
      if(!s&&!geo.userData.tagPin){
        const at=pos.length/3+7*(rays*4+1)+4*Math.round(.42*rays);
        geo.userData.tagPin={at,aft:at+4};
      }
      grid(rays*4,10,(u,v)=>{
        const a=base(u),b=edge(u),rib=cos(tau*u*rays);
        const p=a.map((k,i)=>k+(b[i]-k)*v);
        p[2]+=(s||1)*(.011*sin(v*pi)*sin(u*pi)+.0019*rib*v);
        const c=mix(0x193948,0x779b9d,.14+.58*v+.18*rib+.071*sin(37*u+24*v));
        c.lerp(C(0xc3bb8b),Math.pow(v,9)*.78);
        return [p,c,undefined,[0,beat*v*v*.026,s*beat*sin(pi*v*.64)*.016]];
      });
    }
    for(const s of [-1,1]){
      blade(u=>onSkin(.132+.077*u,(1.91+.47*u)*s,-.003),
        u=>[.339-.059*u+.011*sin(pi*u),-.035-.054*u,s*(.194-.089*u+.008*sin(u*pi))],15,s,1);
      blade(u=>onSkin(.488+.071*u,2.43*s,-.004),u=>[.617-.023*u,-.054+.021*u,s*(.093-.059*u)],11,s,.65);
      // Soft operculum with a dark undercut. The free edge expands on a breath.
      for(const [index,c] of [[0,deep],[1,pearl]]){
        ridge(u=>onSkin(.117+.036*sin(pi*u)-.007*index,.79*s+1.62*s*u,.002),
          u=>.0003+.0038*sin(pi*u),u=>mix(c,ash,u*.57),28,u=>[[0,0,s*.004*sin(pi*u)]]);
      }
      // Four sensory barbels rise from beneath the snout, clear of the cord.
      for(let k=0;k<2;k++){
        const x=-.031+.011*k,z=s*(.017+.017*k);
        ridge(u=>[x+.051*u*u,.008-(.068+.023*k)*u+.013*u**4,z+s*.031*u],
          u=>.0038*(1-.86*u),u=>mix(0x54493e,0xe1cbb0,u),20,
          u=>[[.007*u*u,0,.008*s*u*u],[0,.009*u**3,s*.013*u*u*(k?1:-1)]]);
      }
    }
    blade(u=>onSkin(.561+.146*u,0,-.003),
      u=>[.663+.094*u-.012*sin(u*pi),.184-.106*(.47*u+.53*Math.sqrt(u))+.003*sin(u*pi),0],19,0);
    blade(u=>onSkin(.619+.113*u,pi,-.002),
      u=>[.719+.044*u,-.056+.076*u,0],14,0);
    // The upper lobe continues the spine. The trailing margin is concave.
    blade(u=>[.74+.047*u,.021+.062*u,0],
      u=>[.882-.063*sin(pi*u)+.043*u**2,-.039+.196*u**1.54,.003*sin(7*u)],30,0);
    ridge(u=>[.706+.219*u,.069+.086*u**1.55,0],u=>.012*(1-u)+.0004,
      u=>mix(0x243e48,0x749692,u));
    // The elder's short, ventral mouth surrounds the bell cord. Keep
    // the upper lip at the origin while the gill plates pulse aft of it.
    grid(52,7,(u,v)=>{
      const k=Math.round(v*7),r=[0,.51,.59,.7,.82,.91,1,1.16][k];
      const z=.037*r*sin(tau*u), x=.014+.017*r*cos(tau*u);
      const [lo,hi,w]=section(x);
      const underside=lo+(hi-lo)*.5*(1-Math.sqrt(Math.max(0,1-(z/w)**2)));
      const y=underside-[.001,.002,.004,.006,.007,.005,.003,-.002][k];
      return [[x,y,z],[deep,deep,0x513c39,ash,milk,pearl,ash,sea][k]];
    });
    for(const s of [-1,1]){
      for(let n=0;n<2;n++){
        const x=.014+.013*n,p=onSkin(x,1.29*s,.001);
        oval(p,.0057,.0038,.0022,ash);
        p[2]+=s*.0014;oval(p,.0044,.0024,.0019,deep);
      }
      // A raised orbital rim, flecked amber iris, mobile pupil and two glints.
      const [x,y,z]=onSkin(.072,1.29*s,.002);
      oval([x,y,z-s*.006],.031,.024,.01,0x476772);
      oval([x,y,z],.024,.018,.007,deep);
      oval([x,y,z+s*.003],.019,.015,.008,0x101e22);
      grid(64,4,(u,v)=>{
        const a=u*tau,r=.007+.0066*v;
        const c=mix(0x72401a,0xffd071,.47+.21*sin(a*26)+.21*cos(a*9)-.25*sin(a));
        return [[x+r*cos(a),y+r*sin(a),z+s*(.0127-.0042*v*v)],c];
      });
      const look=[.0023,.0011,0];
      oval([x-.0006,y,z+s*.012],.0084,.009,.004,0x091520,look);
      oval([x+.003,y+.005,z+s*.0157],.0029,.0028,.0011,0xfaffff,look);
      oval([x-.004,y-.003,z+s*.0157],.0013,.0011,.0006,0xb3e6ed,look);
      for(const k of [-1,1]){
        ridge(u=>[x+.024*cos(pi*u),y+k*.0154*sin(pi*u)-.002*cos(pi*u),z+s*(.001+.007*sin(pi*u))],
          u=>.001+.0035*sin(pi*u),k>0?ash:0x8a9c93,22,
          u=>[undefined,undefined,k>0?[0,-.0028*sin(pi*u),0]:undefined]);
      }
      // Fine cheek folds and a series of sensory pores on the lateral line.
      for(let j=0;j<3;j++){
        ridge(u=>onSkin(.078+.041*u, s*(1.61+.085*j+.11*sin(u*pi)),.0014),
          u=>.0013*sin(u*pi),j===1?pearl:ash,11);
      }
      for(let j=0;j<47;j++){
        const p=onSkin(.176+.012*j+.0015*sin(j*2.1),s*(1.65-.039*cos(j*.19)),.0004);
        oval(p,.0012,.0008,.0011,0x42616b);
      }
    }
    // Old pale scars lie across the armor on one flank only.
    for(let j=0;j<3;j++){
      const path=u=>onSkin(.316+.021*j+.061*u+.002*sin(u*19+j*.6),.66+.16*j+u*(1.51-.29*j),.0025);
      ridge(path,u=>.0003+.0023*sin(u*pi),0x807761,21);
      ridge(u=>{const p=path(u);p[0]-=.0022;p[2]+=.001;return p;},
        u=>.0024*sin(u*pi),0xe8d6ad,21);
    }
    geo.setIndex(ix);
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));
    geo.computeVertexNormals();
    geo.morphTargetsRelative=true;
    geo.morphAttributes.position=morph.map(a=>new T.Float32BufferAttribute(a,3));
    geo.computeBoundingSphere();fishCache.set(key,geo);
    return geo;
  }
  function fish(id,length=1,small=false){
    if(!stock[id])id='minnow';
    const model=id==='barnaby'&&!small?elder():specimen(id,small);
    const root=new T.Group(), mesh=new T.Mesh(model,small?schoolSkin:model.attributes.uv?scaledSkin():skin);
    mesh.name='fish • '+id; mesh.castShadow=!small;
    root.scale.setScalar(length); root.add(mesh);
    root.userData={id, rate:({eel:5,pan:8,cat:5,pike:4,dace:10,scute:3})[stock[id][0]]||6};
    return root;
  }
  function swim(g,t,power=1) {
    const m=g.children[0].morphTargetInfluences;
    const phase=t*g.userData.rate;
    m[0]=sin(phase)*power; m[1]=cos(phase)*power;
    if(m.length===3)m[2]=(.5+.5*sin(t*(2.5+.22*g.userData.rate)))*power;
    if(m.length===5){
      m[2]=sin(2.62*t)*power;
      m[3]=sin(2.25*t+.3)*power;
      m[4]=sin(.97*t+.8*sin(1.51*t))*power;
    }
  }
  function ringBell(bell,swing){
    const clapper=bell?.getObjectByName('Clapper');
    if(clapper)clapper.rotation.z=Math.max(-.42,Math.min(.42,swing));
  }
  // Salvage in model units. A shared procedural salt / tarnish map breaks up
  // highlights. Hardware lives in templates and clones share it across trips.
  const templates=new Map(), metals=new Map();
  const brass=0xd7a346, old=0x9c632c, gold=0xffc957, iron=0x657580, rust=0x99422a,
    steel=0xa6bfca, ivory=0xf5dfac, teal=0x2d7774, black=0x17232a, red=0xca4326;
  let oxide;
  function patina(){
    if(oxide)return oxide;
    const size=128, data=new Uint8Array(size*size*4);
    let seed=6714;
    for(let i=0;i<size*size;i++) {
      const x=i%size*tau/size, y=Math.floor(i/size)*tau/size;
      seed=(seed*16807)%2147483647;
      const k=sin(x*4+sin(y*2))*cos(y*5+cos(x*3))+sin(17*x)*cos(12*y)*.41+seed/2147483647*.42;
      const spot=sat((k-.66)*1.5), v=240-21*seed/2147483647;
      data.set([v-99*spot,v-66*spot,v-77*spot,255],i*4);
    }
    oxide=new T.DataTexture(data,size,size);
    oxide.wrapS=oxide.wrapT=T.RepeatWrapping; oxide.generateMipmaps=true;
    oxide.minFilter=T.LinearMipMapLinearFilter; oxide.magFilter=T.LinearFilter; oxide.needsUpdate=true;
    return oxide;
  }
  function coat(color,finish) {
    if(!finish)finish=[brass,old,iron,rust,steel].includes(color)?'wet':color===gold?'bright':'matte';
    const key=color+' '+finish;
    if(!metals.has(key)){
      const wet=finish==='wet', bright=finish==='bright', glass=finish==='glass';
      metals.set(key,new T.MeshStandardMaterial({
        color,roughness: wet ? .38:bright ? .19:glass ? .12:.67,metalness:wet ? .32:bright ? .46:0,
        emissive:color,emissiveIntensity:glass?0:.075,
        map:wet?patina():null, bumpMap:wet?patina():null,bumpScale:.009,
        transparent:glass,opacity:glass ? 0.46:1,depthWrite:!glass,side:glass?T.DoubleSide:T.FrontSide
      }));
    }
    return metals.get(key);
  }
  // Keep engraved and braided details in a handful of shared draw calls.
  // The independent clapper stays outside these static, material-matched sets.
  function joinBellDetails(group) {
    const batches=new Map(),v=new T.Vector3(),normal=new T.Matrix3();
    for(const o of group.children)if(o.isMesh){
      if(!batches.has(o.material))batches.set(o.material,[]);
      batches.get(o.material).push(o);
    }
    for(const [material,list] of batches){
      if(list.length<2)continue;
      const xyz=[],n=[],uv=[],idx=[];
      for(const m of list){
        m.updateMatrix();
        normal.getNormalMatrix(m.matrix);
        const geo=m.geometry,attrs=geo.attributes,start=xyz.length/3;
        for(let i=0;i<attrs.position.count;i++){
          v.fromBufferAttribute(attrs.position,i).applyMatrix4(m.matrix);
          xyz.push(v.x,v.y,v.z);
          v.fromBufferAttribute(attrs.normal,i).applyNormalMatrix(normal);
          n.push(v.x,v.y,v.z);
          uv.push(attrs.uv.getX(i),attrs.uv.getY(i));
        }
        for(const k of geo.index.array)idx.push(k+start);
        group.remove(m);
      }
      const geometry=new T.BufferGeometry();
      geometry.setIndex(idx);
      geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      geometry.setAttribute('normal',new T.Float32BufferAttribute(n,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      const packed=new T.Mesh(geometry,material);
      packed.castShadow=true;group.add(packed);
    }
  }
  // Wet steel with islands of blistered paint, iron oxide and pitting.
  // Tile a fixed set of finishes. Never consume a roll from the catch table.
  const scrapSkins=new Map();
  function scrapSkin(paint,wear){
    if(scrapSkins.has(paint))return scrapSkins.get(paint);
    const n=192,data=new Uint8Array(n*n*4),rgb=[paint>>16,paint>>8&255,paint&255];
    const scale=[111,50,29],bloom=[210,103,47];
    let seed=paint;
    const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const layers=[4,9,19,37,93].map(k=>{
      const grid=Float32Array.from({length:k*k},next);
      return (u,v)=>{
        const x=u*k,y=v*k,a=Math.floor(x),b=Math.floor(y);
        const ix=(a+1)%k,iy=(b+1)%k;
        const f=x-a,g=y-b,s=f*f*(3-2*f),t=g*g*(3-2*g);
        return ((1-s)*grid[b*k+a]+s*grid[b*k+ix])*(1-t)+
          ((1-s)*grid[iy*k+a]+s*grid[iy*k+ix])*t;
      };
    });
    for(let i=0;i<n*n;i++){
      const u=i%n/n,v=Math.floor(i/n)/n;
      const grain=next(),fleck=next();
      const w=.44*layers[0](u,v)+.24*layers[1](u,v)+.15*layers[2](u,v)+
        .09*layers[3](u,v)+.08*layers[4](u,v)+.058*(grain-.5);
      const oxide=sat((w+wear-.57)*30),rim=sat(1-Math.abs(.63-w-wear)*12);
      const shade=(.88+.24*grain+.023*sin(v*tau*71+sin(u*tau)))*(fleck<.018?.45:1);
      for(let c=0;c<3;c++){
        const rust=scale[c]+(bloom[c]-scale[c])*rim;
        data[i*4+c]=Math.min(255,shade*(rgb[c]*(1-oxide)+rust*oxide));
      }
      data[i*4+3]=255;
    }
    const map=new T.DataTexture(data,n,n);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=true;
    map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
    const skin=new T.MeshStandardMaterial({map,emissive:0x0b0f10,bumpMap:map,bumpScale:.0019,
      metalness:.39,roughness:.49,side:T.DoubleSide});
    scrapSkins.set(paint,skin);
    return skin;
  }
  function scrap(group,id){
    const V=T.Vector3;
    const cold=scrapSkin(0xa5b6b9,.012),dark=scrapSkin(0x55656b,.127);
    function part(geo,skin){
      if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i));
      const m=new T.Mesh(geo,skin);
      m.castShadow=true;group.add(m);return m;
    }
    function strip(path,d,skin,holes=[]){
      const shape=new T.Shape(path.map(([x,y])=>new T.Vector2(x,y)));
      for(const [x,y,r] of holes){
        const hole=new T.Path();hole.absarc(x,y,r,0,tau,true);shape.holes.push(hole);
      }
      const edge=Math.min(.004,d*.25);
      const g=new T.ExtrudeGeometry(shape,{depth:d-2*edge,bevelThickness:edge,bevelSize:edge,
        bevelSegments:1,curveSegments:9});
      return part(g.translate(0,0,-d/2+edge),skin);
    }
    function wire(points,r,skin){
      const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
      return part(new T.TubeGeometry(path,points.length*5,r,8),skin);
    }
    if(id==='scrap_metal'){
      // Three loose offcuts snagged together at one end. Angle stock,
      // a snapped flat bar and a scrap of ribbed reinforcing rod.
      const rear=strip([[-.11,.36],[.09,.373],[.09,-.28],[.06,-.27],[.037,-.306],
        [.011,-.285],[-.02,-.341],[-.11,-.328]],.043,dark);
      rear.position.set(.162,.058,-.053);rear.rotation.z=.369;
      const lip=part(new T.BoxGeometry(.034,.685,.104),dark);
      lip.position.set(.245,.114,-.001);lip.rotation.z=.369;
      const rod=[[-.074,.428,-.008],[-.119,.227,-.027],[-.177,.111,-.014],
        [-.293,.055,.028],[-.417,-.177,.094]];
      const rib=wire(rod,.037,dark);
      const curve=rib.geometry.parameters.path;
      for(let j=0;j<16;j++){
        const t=.035+.059*j,band=part(new T.TorusGeometry(.037,.006,5,13),dark);
        curve.getPointAt(t,band.position);
        band.quaternion.setFromUnitVectors(new V(0,0,1),curve.getTangentAt(t));
        band.rotateY(.34);
      }
      const front=strip([[-.087,.43],[-.04,.446],[.009,.432],[.085,.437],
        [.085,-.354],[.071,-.417],[.046,-.404],[.013,-.452],[-.026,-.423],
        [-.071,-.473],[-.087,-.387]],.061,cold);
      front.position.set(-.018,-.002,.017);front.rotation.z=.061;
      const burr=strip([[-.011,.406],[.007,.389],[.004,-.34],[-.01,-.387]],.004,coat(steel));
      burr.position.set(.061,.002,.048);burr.rotation.z=.061;
      wire([[-.25,-.26,-.019],[-.23,-.024,-.027],[-.188,.147,-.058],[-.145,.23,.012],
        [-.109,.258,.078],[-.016,.161,.071],[.132,.096,.13],[.257,.162,.093],
        [.333,.113,.047],[.376,-.007,.033]],.011,coat(rust));
    }else if(id==='scrap_wire'){
      // Kinked fence wire intertwined with cut, partly stripped cable.
      // The highest strand is steel. The copper ends hang free.
      wire([[-.43,-.18,.08],[-.3,-.034,.07],[-.34,.211,-.034],[-.18,.31,-.04],
        [-.016,.411,.003],[.104,.359,.046],[.281,.02,.058],[.156,-.168,.071],
        [-.144,-.217,.048],[-.311,-.103,-.036],[-.193,.134,-.104],[.091,.269,-.022],
        [.189,.153,.097],[.101,.049,.078],[.245,-.249,.041],[.434,-.288,-.03]],.019,cold);
      wire([[-.19,-.47,-.011],[-.271,-.232,.018],[-.173,.111,.067],[-.035,.267,-.003],
        [.109,.188,-.126],[.221,.033,-.107],[.354,-.08,-.024],[.282,-.233,.012],
        [.02,-.309,.035],[-.11,-.162,.128],[-.08,.1,.098],[.12,.309,-.024],
        [.306,.315,-.034],[.408,.198,.028]],.014,coat(rust));
      const copper=coat(0xe79552,'wet');
      const cable=[[-.29,-.271,.135],[-.216,-.182,.123],[.105,-.041,.124],
        [.306,.176,.027],[.203,.316,-.045],[-.033,.314,-.09],[-.13,.123,-.024],
        [-.029,.013,.001],[.091,-.119,-.051],[.117,-.382,-.014]];
      wire(cable,.032,coat(0x1e3537));
      wire([[-.35,.263,.041],[-.246,.156,.13],[-.102,.239,.112],[.147,.181,.067],
        [.252,-.04,-.078],[.009,-.153,-.139],[-.212,-.089,-.08],[-.249,.123,-.019],
        [-.128,.181,.096],[.042,.074,.195],[.113,-.164,.097],[.231,-.283,.108]],.021,coat(0x398985,'wet'));
      for(const [x,y,z,dx,dy] of [[-.29,-.271,.135,-.107,-.114],[.117,-.382,-.014,.012,-.13],
        [.231,-.283,.108,.099,-.104],[-.35,.263,.041,-.078,.074]]){
        for(let j=-1;j<=1;j++){
          const bend=.032*j;
          wire([[x-.05*dx,y-.05*dy,z+.009*j],[x+.36*dx+.009*j,y+.41*dy,z+.009*j],
            [x+.72*dx+bend,y+.79*dy,z+.013*j],[x+dx+bend,y+dy+.018*j,z-bend]],.0067,copper);
        }
      }
    }else if(id==='scrap_sheet'){
      // Torn galvanized panel. The two folds run right through the
      // thickness, so the ragged edges read from either side as it turns.
      const sheet=strip([[-.411,.243],[-.262,.337],[-.249,.303],[-.201,.37],
        [-.117,.342],[-.063,.446],[.117,.401],[.263,.321],[.4,.309],[.439,.128],
        [.351,.098],[.412,.069],[.337,.031],[.292,-.091],[.376,-.21],
        [.264,-.234],[.228,-.305],[.188,-.29],[.134,-.394],[.074,-.288],
        [.014,-.415],[-.134,-.441],[-.222,-.362],[-.194,-.267],
        [-.298,-.32],[-.363,-.134],[-.325,.066],[-.408,.018]],.023,
        scrapSkin(0x70a4a0,.075),[[-.082,.274,.052],[.255,.212,.034],[-.184,-.173,.088]]);
      // Subdivide the extruded faces before bending. The same deformation
      // reaches the pierced rim, rear and bevel at shared edge coordinates.
      const {position:p,uv,normal}=sheet.geometry.attributes;
      const xyz=[],tex=[],normals=[],index=[],n=5;
      const form=(x,y,z)=>{
        const curl=Math.max(0,x-.188+.21*y),fold=Math.min(0,y+.21+.4*x);
        return new V(x-.42*curl,y-.33*fold,z+.83*curl+.73*fold+
          .043*sin(12*x-2.3*y)+.012*cos(y*13+x*2));
      };
      const X=new V(),Y=new V(),Z=new V(),axis=new V();
      for(let i=0;i<p.count;i+=3){
        const rows=[];
        for(let j=0;j<=n;j++){
          rows.push(xyz.length/3);
          for(let k=0;k<=n-j;k++){
            const u=j/n,v=k/n;
            const sample=(attr,d)=>attr[d](i)*(1-u-v)+attr[d](i+1)*u+attr[d](i+2)*v;
            const x=sample(p,'getX'),y=sample(p,'getY'),z=sample(p,'getZ');
            const at=form(x,y,z);
            X.copy(form(x+.0001,y,z)).sub(at).multiplyScalar(10000);
            Y.copy(form(x,y+.0001,z)).sub(at).multiplyScalar(10000);
            Z.crossVectors(X,Y);
            const dx=normal.getX(i),dy=normal.getY(i),dz=normal.getZ(i);
            axis.set(dx*Y.y-dy*X.y,dy*X.x-dx*Y.x,0).addScaledVector(Z,dz).normalize();
            xyz.push(...at.toArray());normals.push(...axis.toArray());
            tex.push(sample(uv,'getX'),sample(uv,'getY'));
            if(j){
              const a=rows[j-1]+k,b=rows[j]+k;
              index.push(a,b,a+1);
              if(k<n-j)index.push(a+1,b,b+1);
            }
          }
        }
      }
      const bent=new T.BufferGeometry();
      bent.setIndex(index);
      bent.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      bent.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
      bent.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
      sheet.geometry.dispose();
      sheet.geometry=bent;
    }else{
      // The crushed pipe is a continuous shell. Match the inner and outer
      // rims at each torn lip and leave both ends open.
      const curve=new T.CatmullRomCurve3([[.12,.401,.039],[.063,.202,-.018],
        [-.022,.044,-.013],[-.092,-.127,-.02],[-.097,-.256,.053],
        [-.058,-.318,.171],[.005,-.335,.28]].map(p=>new V(...p)));
      const slices=28,sides=48,f=curve.computeFrenetFrames(slices,false);
      const rings=[[],[]];
      for(let i=0;i<=slices;i++){
        const t=i/slices,at=curve.getPointAt(t),crease=Math.exp(-((t-.68)**2)*160);
        for(let k=0;k<=sides;k++){
          const a=tau*k/sides;
          const torn=(.018*sin(7*a)+.027*cos(3*a)+.011*sin(19*a)+.048*sin(a))*
            (t**13-(1-t)**9);
          const dent=1-.22*crease-.071*cos(a*3+12*t)*crease+.019*sin(9*a+17*t);
          for(let face=0;face<2;face++){
            const r=(.134-.018*face)*dent;
            rings[face].push(at.clone().addScaledVector(f.normals[i],r*cos(a)*(1+.29*crease))
              .addScaledVector(f.binormals[i],r*sin(a)*(1-.37*crease-.51*(1-t)**7))
              .addScaledVector(f.tangents[i],torn));
          }
        }
      }
      function sweep(n,get,skin){
        const xyz=[],uv=[],index=[];
        for(let i=0;i<=n;i++)for(let k=0;k<=sides;k++){
          const j=xyz.length/3;
          xyz.push(...get(i,k).toArray());uv.push(k/sides,i/n);
          if(i&&k)index.push(j-sides-2,j-sides-1,j,j-sides-2,j,j-1);
        }
        const geo=new T.BufferGeometry();geo.setIndex(index);
        geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
        geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        geo.computeVertexNormals();part(geo,skin);
      }
      sweep(slices,(i,k)=>rings[0][i*(sides+1)+k],cold);
      sweep(slices,(i,k)=>rings[1][(slices-i)*(sides+1)+k],dark);
      for(const i of [0,slices])sweep(1,(s,k)=>rings[i?s:1-s][i*(sides+1)+k],dark);
    }
    joinBellDetails(group);
  }
  function buildItem(id) {
    const group=new T.Group(); group.name=id;
    function put(geometry,c,x=0,y=0,z=0,style) {
      const obj=new T.Mesh(geometry,coat(c,style)); obj.position.set(x,y,z);
      obj.castShadow=style!=='glass'; group.add(obj); return obj;
    }
    function slab(x,y,z,w,h,d,c,r=.015,style){
      if(!r)return put(new T.BoxGeometry(w,h,d),c,x,y,z,style);
      const b=Math.min(r*.35,d*.22), a=w/2-b,e=h/2-b;
      r=Math.min(r,a,e);
      const shape=new T.Shape();
      shape.moveTo(-a+r,-e); shape.lineTo(a-r,-e); shape.quadraticCurveTo(a,-e,a,-e+r);
      shape.lineTo(a,e-r); shape.quadraticCurveTo(a,e,a-r,e); shape.lineTo(-a+r,e);
      shape.quadraticCurveTo(-a,e,-a,e-r); shape.lineTo(-a,-e+r); shape.quadraticCurveTo(-a,-e,-a+r,-e);
      const geo=new T.ExtrudeGeometry(shape,{depth:d-2*b,bevelSegments:2,bevelSize:b,bevelThickness:b,curveSegments:4});
      geo.translate(0,0,-d/2+b); return put(geo,c,x,y,z,style);
    }
    function ring(x,y,z,r,d,c,style){
      return put(new T.TorusGeometry(r,d,12,40),c,x,y,z,style);
    }
    function cyl(x,y,z,r,h,c,r2=r,style){
      return put(new T.CylinderGeometry(r,r2,h,36),c,x,y,z,style);
    }
    function disc(x,y,z,r,h,c,style){
      const o=cyl(x,y,z,r,h,c,r,style); o.rotation.x=pi/2;return o;
    }
    function bead(x,y,z,r,c) {return put(new T.SphereGeometry(r,14,10),c,x,y,z);}
    function turn(x,y,z,points,c,style){
      const profile=points.map(p=>new T.Vector2(...p));
      return put(new T.LatheGeometry(profile,44),c,x,y,z,style);
    }
    function cord(points,r,c){
      const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
      return put(new T.TubeGeometry(curve,points.length*4,r,7),c);
    }
    function loop(x,y,z,r,c){ring(x,y,z,r,r*.26,c);}
    function gear(x,y,z,r,n) {
      ring(x,y,z,r*.82,r*.117,brass); disc(x,y,z,r*.28,.09,old);
      for(let i=0;i<n;i++){
        const a=tau*i/n;
        slab(x+r*.96*sin(a),y+r*.96*cos(a),z,r*2.8/n,r*.205,.096,brass,.007).rotation.z=-a;
        if(i%3===0)slab(x+r*.5*sin(a),y+r*.5*cos(a),z,r*.131,r*.68,.06,old).rotation.z=-a;
      }
      disc(x,y,z+.06,.034,.05,steel);
    }
    // Small inlaid details for the two watch faces, the Warden's seal and
    // the open locket. Bake all of the marks on a face into one indexed mesh.
    // This keeps the numerals legible without a font, image request or canvas.
    function inlay(name,x,y,z,r,draw) {
      const pos=[],rgb=[],ix=[];
      let layer=0;
      function poly(c,points) {
        const start=pos.length/3, color=new T.Color(c);
        for(const [u,v] of points){pos.push(u,v,layer*.003);rgb.push(color.r,color.g,color.b);}
        const faces=T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]);
        for(const face of faces)ix.push(start+face[0],start+face[1],start+face[2]);
      }
      function oval(c,x,y,w,h=w,n=32){
        poly(c,Array.from({length:n},(_,i)=>[x+w*cos(i*tau/n),y+h*sin(i*tau/n)]));
      }
      function stroke(c,w,points) {
        for(let i=1;i<points.length;i++){
          const [a,b]=points[i-1],[x,y]=points[i],d=Math.hypot(x-a,y-b);
          if(!d)continue;
          const u=(y-b)*w/(2*d),v=(a-x)*w/(2*d);
          poly(c,[[a-u,b-v],[a+u,b+v],[x+u,y+v],[x-u,y-v]]);
          if(i>1)oval(c,a,b,w/2,w/2,7);
        }
      }
      // Single-stroke enamel numerals. Coordinates in tenths of a cap height.
      const glyphs={
        0:[[3,10],[5,9],[6,7],[6,3],[5,1],[3,0],[1,1],[0,3],[0,7],[1,9],[3,10]],
        1:[[1,8],[3,10],[3,0]],2:[[0,8],[1,10],[4,10],[6,8],[6,6],[0,0],[6,0]],
        3:[[0,9],[2,10],[5,10],[6,8],[5,6],[3,5],[5,5],[6,3],[5,1],[3,0],[0,1]],
        4:[[5,0],[5,10],[0,3],[7,3]],5:[[6,10],[1,10],[0,5],[3,6],[5,5],[6,3],[5,1],[3,0],[0,1]],
        6:[[5,10],[2,9],[0,6],[0,2],[2,0],[4,0],[6,2],[6,4],[4,6],[2,6],[0,4]],
        7:[[0,10],[6,10],[2,0]],8:[[3,5],[0,7],[0,9],[3,10],[6,9],[6,7],[3,5],[0,4],[0,1],[3,0],[6,1],[6,4],[3,5]],
        9:[[1,0],[4,1],[6,4],[6,8],[4,10],[2,10],[0,8],[0,6],[2,4],[4,4],[6,6]],
        L:[[0,10],[0,0],[6,0]],A:[[0,0],[3,10],[6,0],[5,3],[1,3]],
        K:[[0,10],[0,0],[0,4],[6,10],[2,6],[6,0]],E:[[6,10],[0,10],[0,5],[5,5],[0,5],[0,0],[6,0]],
        W:[[0,10],[1,0],[3,5],[5,0],[6,10]],R:[[0,0],[0,10],[4,10],[6,8],[6,6],[4,5],[0,5],[2,5],[6,0]],
        D:[[0,0],[0,10],[3,10],[6,8],[6,2],[3,0],[0,0]],N:[[0,0],[0,10],[6,0],[6,10]]
      };
      function text(c,s,x,y,h,w=.13) {
        for(let i=0;i<s.length;i++)if(glyphs[s[i]]){
          const dx=x+(i-(s.length-1)*.5)*h*.865;
          stroke(c,w*h,glyphs[s[i]].map(([u,v])=>[dx+(u-3)*h*.1,y+(v-5)*h*.1]));
          if(s[i]==='1')stroke(c,w*h,[[dx-.23*h,y-.5*h],[dx+.23*h,y-.5*h]]);
        }
      }
      draw({poly,oval,stroke,text,next:()=>{layer++;}});
      const geo=new T.BufferGeometry();
      geo.setIndex(ix);
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      geo.computeVertexNormals();
      const o=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.58,side:T.DoubleSide}));
      o.scale.setScalar(r);o.position.set(x,y,z);o.name=name;group.add(o);
      return o;
    }
    function dial(r,z,compass) {
      if(!compass){
        const rail=id==='railroad_watch';
        // A screw back, rolled bezel and shallow convex crystal, with the
        // hour hand a third of the way from four to five at 4:20.
        disc(0,0,z,r,.132,rail?brass:steel);
        ring(0,0,z+.056,.956*r,.029,rail?old:iron);
        disc(0,0,z+.066,.928*r,.027,0xe7d8b5);
        ring(0,0,z+.083,.923*r,.013,rail?gold:steel);
        inlay('Twenty past four',0,0,z+.080,r,({poly,oval,stroke,text,next})=>{
          const ink=0x161f28;
          oval(0xf8efcf,0,0,.898,.898,80);next();
          for(let i=0;i<60;i++){
            const a=i*tau/60, major=i%5===0;
            const point=t=>[sin(a)*t,cos(a)*t];
            stroke(ink,major?.024:.012,[point(major?.763:.81),point(.867)]);
            if(major&&(!rail||i!==30)){
              text(i===0?0x9e3022:ink,String(i/5||12),...point(.628),.165);
            }
          }
          if(rail){
            oval(old,0,-.503,.159);next();oval(0xfdf0cf,0,-.503,.142);next();
            for(let i=0;i<12;i++){
              const a=i*tau/12;
              stroke(ink,.012,[[.11*cos(a),-.503+.11*sin(a)],[.135*cos(a),-.503+.135*sin(a)]]);
            }
            stroke(red,.017,[[0,-.503],[-.067,-.584]]);
            oval(brass,0,-.503,.022);
          }
          next();
          for(const [hour,len,width,c] of [[4+1/3,.49,.049,ink],[4,.792,.024,0x9a3624]]){
            const a=tau*hour/12;
            poly(c,[[-.13,0],[0,width*.55],[len*.76,width],[len,0],[len*.76,-width],[0,-width*.55]]
              .map(([d,w])=>[d*sin(a)+w*cos(a),d*cos(a)-w*sin(a)]));
            next();
          }
          oval(ink,0,0,.061);next();oval(gold,0,0,.036);
        });
        const glass=put(new T.SphereGeometry(.908*r,48,10,0,tau,0,pi/2),0xf2f9fe,0,0,z+.096,'glass');
        glass.material=glass.material.clone();glass.material.opacity=.14;glass.material.side=T.FrontSide;
        glass.scale.y=.072;glass.rotation.x=pi/2;
        if(!rail){
          const crown=cyl(r+.02,0,0,.039,.074,steel);
          crown.rotation.z=pi/2;
          for(let j=0;j<4;j++)ring(r+.012*j,0,0,.039,.004,iron).rotation.y=pi/2;
        }
        return;
      }
      disc(0,0,z,r,.17,brass);
      disc(0,0,z+.09,r*.91,.04,compass?black:ivory);
      ring(0,0,z+.12,r*.953,.031,old);
      for(let i=0;i<48;i++){
        if(compass&&i%12===0)continue; // leave room for the four cardinal letters
        const major=i%4===0, a=tau*i/48;
        slab(r*.777*sin(a),r*.777*cos(a),z+.121,major ? 0.021:.009,r*(major ? 0.175:.063),.016,compass?ivory:black,0).rotation.z=-a;
      }
      if(compass) {
        for(let i=0;i<8;i++){
          const a=tau*i/8;
          const ray=cyl(r*.33*sin(a),r*.33*cos(a),z+.141,.003,r*(i%2 ? 0.35:.61),i===0?red:ivory,r*.12);
          ray.scale.z=.22;ray.rotation.z=-a;
        }
      }
      bead(0,0,z+.16,.034,brass);
      const glass=put(new T.SphereGeometry(r*.906,32,15),0xbedffc,0,0,z+.17,'glass');glass.scale.z=.093;
    }
    switch(id) {
      case 'tire': {
        const tire=turn(0,0,0,[[.28,-.145],[.31,-.17],[.433,-.16],[.482,-.112],[.485,.112],[.433,.16],[.31,.17],[.28,.145],[.28,.112],[.308,.105],[.334,.12],[.433,.116],[.448,.077],[.448,-.077],[.433,-.116],[.334,-.12],[.308,-.105],[.28,-.112],[.28,-.145]],0x38414a);
        tire.rotation.x=pi/2;
        for(const s of [-1,1]){
          ring(0,0,.16*s,.35,.011,0x10151a);ring(0,0,.157*s,.421,.008,0x333434);
          for(let i=0;i<34;i++){
            const a=tau*i/34;
            const tread=slab(.484*sin(a),.484*cos(a),s*.061,.073,.037,.11,i%7?0x303334:0x493e34,0);
            tread.rotation.order='ZXY';tread.rotation.z=-a;tread.rotation.y=s*.32;
          }
        }break;
      }
      case 'boot': {
        // The missing left boot. Horizontal sections of a single last
        // run from the heel counter over the instep to the turned-up toe.
        // Each row is height, heel, toe and half width.
        const rows=[
          [.091,-.476,.484,.176],[.112,-.48,.482,.177],[.151,-.477,.475,.175],
          [.186,-.472,.462,.171],[.212,-.468,.435,.166],[.229,-.464,.38,.161],
          [.241,-.461,.304,.156],[.25,-.457,.207,.149],[.267,-.453,.151,.143],
          [.291,-.45,.103,.139],[.322,-.44,.062,.135],[.35,-.434,.023,.133],
          [.375,-.438,.004,.137],[.397,-.433,-.019,.13],[.418,-.425,-.03,.131],
          [.449,-.43,-.04,.136],[.492,-.434,-.047,.14],[.538,-.435,-.05,.142],
          [.583,-.437,-.049,.145],[.627,-.44,-.045,.15],[.657,-.442,-.043,.15]
        ];
        const last=rows.length-1, ease=T.MathUtils.smoothstep;
        const arch=x=>.021*Math.exp(-(((x+.11)/.115)**2))+.047*ease(x,.235,.51);
        function upper(a,h,out=0){
          const i=Math.min(last-1,Math.floor(h)),d=h-i;
          const [y,back,front,w]=rows[i].map((p,j)=>p+d*(rows[i+1][j]-p));
          const c=cos(a),s=sin(a),x=back+(front-back)*(.5+c*.5);
          const foot=1-ease(y,.19,.35),cuff=ease(y,.49,.657);
          const waist=Math.exp(-(((x+.128)/.161)**2));
          const width=w*(1-foot*((s>0?.35:.245)*waist+.092*ease(-x,.16,.37)));
          const z=Math.sign(s)*Math.abs(s)**(.94-.23*foot)*width+.021*ease(x,.19,.47);
          const crease=.0036*sin(87*y+4*c+2*s)*ease(y,.165,.33)*(1-cuff);
          // The opening falls away at the Achilles. The uppermost steel
          // eyelet just meets the rim, with no pull strap above the boot.
          return new T.Vector3(x+c*(out+crease),y+arch(x)*foot-
            cuff*(.052*ease(1-c,.14,1.86)+.008*(1-s)+.005*cos(4*a)),z+s*(out+crease));
        }
        const xyz=[],uv=[],colors=[],indices=[];
        const dye=new T.Color(),scuff=new T.Color(0xe6b579),silt=new T.Color(0x574538);
        function surface(rings,point,count=80){
          for(let j=0;j<=rings;j++)for(let i=0;i<=count;i++){
            const a=tau*i/count-pi;
            const [p,c,leather]=point(a,j);
            const {x,y,z}=p;
            dye.setHex(c);
            if(leather){
              const grain=sin(124*x+43*z+sin(y*97))*cos(y*134-63*z);
              const spot=sin(35*y+9*x+26*z)+.5*cos(43*x-13*y+grain)+.29*grain;
              dye.lerp(scuff,sat((spot-.63)*.49)*(.23+.46*ease(x,.13,.45)))
                .lerp(silt,.58*(1-ease(y+grain*.014,.09,.19)))
                .multiplyScalar(1+.09*grain+.083*spot);
            }
            const k=xyz.length/3;
            xyz.push(x,y,z);colors.push(dye.r,dye.g,dye.b);uv.push(3*i/count,y*2+z*.15);
            if(i&&j)indices.push(k-count-2,k-1,k, k-count-2,k,k-count-1);
          }
        }
        const upperTan=0xab6336, welt=0x804327, rubber=0x2e2925, lining=0x271a17;
        surface(last*2,(a,j)=>{
          const p=upper(a,j/2),top=p.y>.275,front=Math.abs(a);
          const c=top&&front<.39?0x693822:top&&front<.91?0x99502b:
            p.x>.223?0x985431:p.x<-.317&&p.y<.29?welt:upperTan;
          return [p,c,true];
        });
        // Fold the leather back inside the collar and down to a dark footbed.
        surface(13,(a,j)=>{
          const p=upper(a,last-Math.max(0,j-3),j===0?0:j===1?-.009:-.024);
          if(j===1)p.y+=.003;
          if(j===3)p.y-=.018;
          if(j===13)p.set(-.21,.236,0);
          return [p,j<=1?0x945d40:j<7?lining:0x100e0d];
        });
        // Padded collar, open at the tongue.
        surface(5,(a,j)=>{
          const p=upper(a,[17,17.14,17.44,19.26,19.56,19.63][j]);
          const r=-.004+[0,.012,.018,.02,.012,0][j]*ease(Math.abs(a),.82,1.07);
          p.x+=cos(a)*r;p.z+=sin(a)*r;
          return [p,0x493329];
        });
        // The welt follows the last. Give the sole a rolled rubber edge,
        // a raised arch, a block heel, and opposing chevrons cut into the tread.
        const layers=[[0,.055,rubber],[.98,.05,rubber],[1.026,.052,0x191819],
          [1.035,.066,0x302e2d],[1.035,.083,0x493e31],[1.031,.088,0x161511],
          [1.033,.095,welt],[1.033,.105,0xbd8150],[1.022,.114,welt],[.976,.113,welt]];
        surface(layers.length-1,(a,j)=>{
          const [k,y,c]=layers[j],p=upper(a,0);
          p.x*=k;p.z*=k;p.y=y+arch(p.x);
          return [p,c];
        });
        surface(5,(a,j)=>{
          const x=-.334+.149*cos(a),z=.139*sin(a);
          const k=[0,.91,.97,1,1,.95][j];
          return [new T.Vector3(-.334+(x+.334)*k,[.012,.012,.018,.03,.064,.071][j],k*z),
            j===3?0x433829:rubber];
        },40);
        for(let j=0;j<10;j++){
          const x=-.419+j*.094;
          if(j===3||j===4)continue;
          const w=[.083,.123,.08,0,0,.117,.15,.16,.151,.11][j];
          for(const side of [-1,1]){
            const lug=slab(x,j<3?.01:.039+arch(x),side*w*.53,.057,.038,w*.94,0x211e1d,0);
            lug.rotation.y=-side*.31;lug.rotation.z=x>.29?(x-.28)*2.12:0;
          }
        }
        // Thread the leather panels and welt, including the curved toe seam.
        const seam=0x60361f,thread=0xe3b579;
        function stitch(a,b,r=.0027){
          const d=b.clone().sub(a);
          const m=put(new T.CylinderGeometry(r,r,d.length(),5),thread);
          m.position.lerpVectors(a,b,.5);
          m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
        }
        function panel(at,n){
          cord(Array.from({length:n+1},(_,j)=>at(j/n).toArray()),.0039,seam);
          for(let j=0;j<n;j++){
            const a=at(j/n),b=at((j+.58)/n);
            const offset=new T.Vector3(a.y-b.y,b.x-a.x,0).normalize().multiplyScalar(.006);
            stitch(a.add(offset),b.add(offset),.0022);
          }
        }
        function weltAt(a){
          const p=upper(a,0);p.x*=1.027;p.z*=1.029;p.y=.11+arch(p.x);return p;
        }
        for(let i=0;i<74;i++)stitch(weltAt(tau*i/74),weltAt(tau*(i+.58)/74));
        for(const s of [-1,1]){
          panel(t=>upper(s*(.93+.39*t*t),19.2-17.8*t,.004),26);
          panel(t=>upper(s*(2.49-.68*t),11-9.7*t,.005),14);
          panel(t=>{
            const h=1.35+5.51*sin(t*pi/2);
            const toe=upper(0,h).x,heel=upper(pi,h).x;
            const x=.22+.037*sin(t*pi);
            const a=Math.acos(Math.min(1,2*(x-heel)/(toe-heel)-1));
            return upper(s*a,h,.005);
          },18);
        }
        // Pierced metal rims seat against the actual sloping instep.
        // The upper pair are unlaced, as on a boot being pulled off.
        const levels=[8.25,9.9,11.8,14.2,16.55,18.13,19.58];
        const eyeAt=(j,s)=>upper(s*(.56+.035*cos(j)),levels[j],.007);
        const axis=new T.Vector3(0,0,1);
        for(let j=0;j<levels.length;j++)for(const s of [-1,1]){
          const p=eyeAt(j,s),a=s*(.56+.035*cos(j));
          const across=upper(a+.01,levels[j]).sub(upper(a-.01,levels[j]));
          const normal=upper(a,levels[j]+.05).sub(upper(a,levels[j]-.05)).cross(across).normalize();
          const inlet=put(new T.CylinderGeometry(.015,.015,.014,14),0x291711);
          inlet.position.copy(p).addScaledVector(normal,-.003);
          inlet.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),normal);
          const eye=put(new T.TorusGeometry(.0155,.0048,7,20),steel);
          eye.position.copy(p).addScaledVector(normal,.002);
          eye.quaternion.setFromUnitVectors(axis,normal);
          if(j>4)continue;
          const q=eyeAt(j+1,-s);
          const lace=Array.from({length:7},(_,i)=>{
            const t=i/6, h=levels[j]*(1-t)+levels[j+1]*t;
            if(!i)return p.toArray();
            if(i===6)return q.toArray();
            return upper(s*.56*(1-2*t),h,.009+(s>0?.012:0)*sin(pi*t)).toArray();
          });
          cord(lace,.0076,0xd9ac6f);
        }
        joinBellDetails(group);
        const geo=new T.BufferGeometry();
        geo.setIndex(indices);
        for(const [name,data,stride] of [['position',xyz,3],['color',colors,3],['uv',uv,2]])
          geo.setAttribute(name,new T.Float32BufferAttribute(data,stride));
        geo.computeVertexNormals();
        const hide=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.61,
          map:patina(),bumpMap:patina(),bumpScale:.0026,side:T.DoubleSide}));
        hide.castShadow=true;group.add(hide);
        break;
      }
      case 'phone': {
        // Branches meet at a single corner impact, with isolated splinters
        // between the longer cracks. Keep the fractures on the glass.
        const hit=[.118,-.173];
        const cracks=[
          [hit,[.105,-.097],[.057,-.014],[.064,.036],[-.054,.211],[-.081,.271],[-.192,.425]],
          [hit,[.051,-.119],[-.078,-.079],[-.119,-.022],[-.229,.012]],
          [hit,[.032,-.196],[-.018,-.187],[-.152,-.243],[-.229,-.231]],
          [hit,[.034,-.241],[.014,-.325],[-.061,-.436]],
          [hit,[.137,-.251],[.19,-.316],[.192,-.417]],
          [hit,[.183,-.161],[.23,-.111]],[hit,[.182,-.034],[.183,.022],[.23,.082]],
          [[.064,.036],[.102,.163],[.081,.224],[.126,.308]],
          [[.014,-.325],[-.104,-.334],[-.142,-.372]],
          [[.105,-.097],[.051,-.119],[.032,-.196],[.044,-.232],[.137,-.251],[.183,-.161]]
        ];
        cracks.forEach((points,i)=>cord(points.map(([x,y])=>[x,y,.06]),i<5?.0027:.0016,steel));
        for(let i=0;i<3;i++){
          const x=.148-(i%2)*.127,y=.372-(i>>1)*.127;
          disc(x,y,-.073,.056,.019,steel);disc(x,y,-.085,.048,.013,black);
          disc(x,y,-.092,.029,.005,0x284356,'bright');
          bead(x-.011,y+.011,-.095,.006,steel).scale.z=.42;
        }
        disc(.021,.245,-.072,.019,.01,ivory);
        slab(-.01,.418,.067,.072,.006,.003,iron,0);
        disc(.047,.418,.067,.008,.003,0x386071,'bright');
        for(const y of [.127,.252])slab(-.266,y,0,.008,.085,.034,steel,0);
        slab(.265,.173,0,.01,.15,.031,steel,0);
        joinBellDetails(group);
        slab(0,0,0,.53,1,.085,iron,.077);
        slab(.084,.308,-.05,.265,.265,.039,black,.045);
        slab(0,0,.041,.507,.966,.024,black,.069);
        slab(0,0,.052,.462,.877,.014,0x244151,.042,'bright');
        slab(0,.418,.062,.15,.029,.009,black,.015);
        break;
      }
      case 'wallet': {
        // Wet receipts folded behind one expired card. The visible ink is
        // too faded to identify the owner.
        for(let i=0;i<3;i++)for(const s of [-1,1]){
          const a=s*.13,x=s*.177,y=.167-i*.024;
          slab(x-y*sin(a),.232+y*cos(a),s<0?.096:.109,i===1?.227:.289,.006,.004,0x958873,0).rotation.z=a;
        }
        for(const s of [-1,1]){
          slab(-.26+s*.021,.254,.148,.004,.073,.004,old,0);
          for(let j=0;j<2;j++)slab(-.26+s*.037,.24+j*.027,.148,.027,.004,.004,old,0);
        }
        for(let i=0;i<12;i++)slab(-.308+.044*i+.028*Math.floor(i/4),.179,.137,.026,.012,.006,ivory,0);
        for(let i=0;i<17;i++)slab(-.376+i*.047,-.288,.18,.029,.007,.007,ivory,0);
        for(const s of [-1,1])for(let i=0;i<8;i++)
          slab(.407*s,-.254+i*.048,.18,.007,.028,.007,ivory,0);
        disc(.266,-.02,.225,.044,.026,brass);
        disc(.266,-.02,.24,.032,.008,old);
        joinBellDetails(group);
        slab(0,0,0,.94,.692,.149,0x4b261b,.059);
        for(const s of [-1,1])slab(s*.177,.232,s<0?.085:.098,.402,.404,.02,s<0?0xd2c6a8:ivory,.007).rotation.z=s*.13;
        slab(0,.153,.118,.834,.377,.035,teal,.029);
        slab(-.26,.254,.142,.105,.077,.013,brass);
        slab(0,-.09,.146,.884,.46,.066,0x813b24,.052);
        slab(.334,-.02,.191,.257,.194,.059,0x44281e,.052);
        break;
      }
      case 'floating_litter': {
        cyl(0,0,0,.319,.802,teal);
        for(const s of [-1,1]){
          cyl(0,s*.414,0,.313,.03,iron);
          ring(0,s*.427,0,.298,.021,steel).rotation.x=pi/2;
        }
        for(let i=0;i<6;i++)ring(0,-.266+i*.105,0,.317,.009,ivory).rotation.x=pi/2;
        ring(0,.443,.064,.081,.021,steel).rotateX(pi/2).scale.x=.6;
        break;
      }
      case 'tincan': {
        // A single sheet runs from the underside up the ribbed barrel,
        // curls over the mouth, then returns down the inside to the floor.
        const wall=[[0,-.392],[.24,-.392],[.272,-.403],[.285,-.414],[.303,-.414],
          [.315,-.406],[.318,-.392],[.312,-.38],[.305,-.368],[.305,-.323]];
        for(let i=0;i<6;i++){
          const y=(i-2.5)*.102;
          wall.push([.305,y-.035],[.305,y-.018],[.314,y-.008],[.315,y+.004],
            [.312,y+.012],[.305,y+.022],[.305,y+.038]);
        }
        wall.push([.305,.338],[.305,.371],[.312,.383],[.32,.391],[.322,.402],
          [.316,.415],[.304,.42],[.293,.416],[.287,.407],[.288,.396],[.295,.386]);
        const inner=wall.length;
        wall.push([.295,.351],[.295,.26],[.295,.16],[.295,.06],[.295,-.1],[.295,-.32],
          [.295,-.363],[.283,-.38],[.253,-.38],[.224,-.375],[0,-.375]);
        const metal=coat(0xffffff,'wet').clone();
        metal.vertexColors=true;metal.emissive.setHex(0x281710);metal.roughness=.51;
        const tin=new T.Color(0xb5afa1),oxide=new T.Color(0xc65424),dark=new T.Color(0x59271c);
        const shade=new T.Color(),open=1.71,tilt=.45;
        function sheet(profile,lid){
          const geo=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),64);
          const p=geo.attributes.position,colors=[];
          for(let i=0;i<p.count;i++){
            const x=p.getX(i),y=p.getY(i),z=p.getZ(i),row=i%profile.length;
            const seam=lid?profile[row][0]>.273:Math.abs(y)>.378;
            const stain=sin(15*x+21*y+3*cos(17*z))+.75*cos(43*z-19*y)+.42*sin(59*x+83*y+29*z);
            const wear=(lid?(seam?.46:.08):seam?.16:.85)+.42*stain;
            shade.copy(tin).lerp(oxide,sat(wear)).lerp(dark,sat(wear-.73));
            if(!lid&&row>=inner)shade.multiplyScalar(.09+.42*sat((y+.32)/.69));
            colors.push(shade.r,shade.g,shade.b);
          }
          geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
          // The far edge of the cut disc is still part of the back seam.
          // Its free edge is the high point pinned to the hook or pole.
          if(lid)geo.rotateX(-open).translate(0,.408+.291*sin(open),-.299+.291*cos(open)).rotateY(.21);
          geo.rotateX(tilt);
          const mesh=new T.Mesh(geo,metal);mesh.castShadow=true;
          mesh.name=lid?'Peeled lid':'Hollow tin';group.add(mesh);
        }
        sheet(wall,false);
        sheet([[0,-.005],[.07,-.005],[.14,-.005],[.2,-.005],[.236,-.005],[.246,-.008],
          [.253,-.008],[.263,-.005],[.285,-.005],[.291,-.002],[.291,.003],[.285,.006],
          [.264,.006],[.252,.003],[.245,.003],[.235,.006],[.14,.006],[0,.006]],true);
        break;
      }
      case 'weeds':
        for(let i=0;i<11;i++) {
          const a=tau*i/11, l=.51+.27*sin(i*36)**2;
          const pts=Array.from({length:12},(_,j)=>[sin(a)*j*.03+.055*sin(i+1.02*j),-j*l/11,cos(a)*j*.03]);
          cord(pts,.012,i%3?0x456233:0x8b882d);
          for(let j=2;j<11;j+=2)bead(...pts[j],.043,0x689637).scale.set(.62,1.89,.27);
        }break;
      case 'lost_anchor': {
        // One forging from neck to crown. The inner and outer sweeps meet
        // under each palm, leaving daylight between the arms and the shank.
        const outline=new T.Shape();
        outline.moveTo(-.029,.328);outline.lineTo(.029,.328);
        outline.lineTo(.039,-.247);
        outline.bezierCurveTo(.051,-.419,.213,-.339,.297,-.194);
        outline.lineTo(.234,-.202);outline.lineTo(.36,-.033);
        outline.lineTo(.401,-.214);outline.lineTo(.352,-.196);
        outline.bezierCurveTo(.247,-.418,.109,-.42,0,-.492);
        outline.bezierCurveTo(-.109,-.42,-.247,-.418,-.352,-.196);
        outline.lineTo(-.401,-.214);outline.lineTo(-.36,-.033);
        outline.lineTo(-.234,-.202);outline.lineTo(-.297,-.194);
        outline.bezierCurveTo(-.213,-.339,-.051,-.419,-.039,-.247);
        outline.lineTo(-.029,.328);
        const forge=new T.ExtrudeGeometry(outline,{depth:.034,bevelSize:.008,bevelThickness:.018,
          bevelSegments:4,curveSegments:18}).translate(0,0,-.017);
        // Thin the flukes toward the cutting edges and widen the heel.
        const pos=forge.attributes.position;
        for(let i=0;i<pos.count;i++){
          const x=Math.abs(pos.getX(i)),y=pos.getY(i);
          const blade=sat((x-.21)*6)*sat((y+.31)*7);
          pos.setZ(i,pos.getZ(i)*(1+.48*sat((-y-.25)*5)*sat(1-x*4)-.8*blade));
        }
        forge.computeVertexNormals();
        // Index the bevelled blank as well as the turned fittings so the
        // weathered iron can share one draw call and a continuous finish.
        forge.setIndex(Array.from({length:pos.count},(_,i)=>i));
        put(forge,iron);
        ring(0,.414,0,.07,.022,iron);
        turn(0,0,0,[[0,.298],[.039,.298],[.045,.304],[.045,.335],
          [.037,.343],[.015,.35],[0,.35]],iron);
        const stock=[[0,-.278],[.022,-.278],[.032,-.272],[.035,-.261],
          [.035,-.241],[.025,-.23],[.031,-.067],[.041,-.051],[.043,-.035]];
        turn(0,.204,0,stock.concat(stock.slice().reverse().map(([r,h])=>[r,-h])),iron).rotation.z=pi/2;
        for(const s of [-1,1]){
          // Stop collars, and the upset ends of the transverse pin.
          cyl(.225*s,.204,0,.029,.012,old).rotation.z=pi/2;
          cyl(0,.204+s*.054,0,.051,.014,old);
          disc(0,.204,s*.045,.024,.015,iron);
          bead(0,.204,s*.051,.016,steel).scale.z=.42;
        }
        joinBellDetails(group);
        // Salt-and-pepper pits, dark scale and ragged patches of iron oxide.
        // Project in casting space, including across the sides of the bevels.
        const side=256,pixels=new Uint8Array(side*side*4),noise=new Float32Array(side*side);
        let seed=2611;
        for(let i=0;i<noise.length;i++){
          seed=seed*16807%2147483647;
          noise[i]=seed/2147483647*2-1;
        }
        function patch(x,y,w){
          const a=x-x%w,b=y-y%w,c=(a+w)%side,d=(b+w)%side;
          let u=(x-a)/w,v=(y-b)/w;
          u*=u*(3-2*u);v*=v*(3-2*v);
          return (1-v)*((1-u)*noise[a+b*side]+u*noise[c+b*side])+
            v*((1-u)*noise[a+d*side]+u*noise[c+d*side]);
        }
        for(let i=0;i<noise.length;i++){
          const x=i%side,y=Math.floor(i/side);
          const oxide=.82*patch(x,y,64)+.71*patch(x,y,32)+.52*patch(x,y,16)+
            .39*patch(x,y,8)+.33*patch(x,y,4)+.25*patch(x,y,2)+noise[i]*.22;
          const stain=sat((oxide-.33)*2.3),light=1+noise[i]*.14+.13*patch(y,x,16);
          const bloom=32*sat((oxide-.86)*3);
          pixels.set([(103+29*stain+bloom)*light,(121-52*stain+bloom)*light,
            (127-85*stain+.4*bloom)*light,255],i*4);
        }
        const map=new T.DataTexture(pixels,side,side);
        map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
        map.generateMipmaps=true;map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;
        map.needsUpdate=true;
        const casting=group.children.find(o=>o.material===coat(iron));
        casting.name='Forged anchor';
        const {position,normal,uv}=casting.geometry.attributes;
        const wear=[];
        for(let i=0;i<position.count;i++){
          const z=position.getZ(i);
          uv.setXY(i,position.getX(i)+.56*z+.5,position.getY(i)-.68*z+.47);
          const edge=1+.58*(1-Math.abs(normal.getZ(i)));
          wear.push(edge,edge,edge);
        }
        casting.geometry.setAttribute('color',new T.Float32BufferAttribute(wear,3));
        casting.material=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.0015,
          vertexColors:true,roughness:.43,metalness:.31,emissive:0x050708});
        break;
      }
      case 'ring': {
        // A plain wedding band. The rounded outer edge and rolled inner
        // shoulders catch light across the width of the gold.
        const band=turn(0,0,0,[[.337,0],[.338,-.081],[.342,-.105],[.353,-.119],
          [.373,-.12],[.39,-.116],[.404,-.099],[.414,-.056],[.418,0],
          [.414,.056],[.404,.099],[.39,.116],[.373,.12],[.353,.119],
          [.342,.105],[.338,.081],[.337,0]],gold);
        band.geometry.rotateX(pi/2-.44);
        break;
      }
      case 'watch':
        for(const s of [-1,1]){
          slab(0,s*.388,0,.216,.39,.052,0x5c301c,.037);
          for(let i=0;i<4;i++)disc(0,s*(.317+i*.061),.03,.014,.013,black);
          cyl(0,s*.262,0,.037,.269,steel).rotation.z=pi/2;
        }
        dial(.286,0);break;
      case 'railroad_watch':
        dial(.355,0);
        cyl(0,.383,0,.076,.094,brass);loop(0,.521,0,.118,gold);break;
      case 'brass_compass': {
        dial(.339,0,true);
        // Enamel cardinal points sit under the glass. A two-tone pointer
        // rides above the card on a brass pin, red end north.
        const mark=(x,y,...paths)=>{
          for(const points of paths)for(let i=2;i<points.length;i+=2){
            const a=points[i-2],b=points[i-1],c=points[i],d=points[i+1];
            slab(x+.01*(a+c),y+.01*(b+d),.135,
              .02*Math.hypot(c-a,d-b)+.005,.006,.006,ivory,0).rotation.z=Math.atan2(d-b,c-a);
          }
        };
        mark(0,.259,[-.73,-1,-.73,1,.73,-1,.73,1]);
        mark(.26,0,[.72,1,-.72,1,-.72,-1,.72,-1],[-.72,0,.48,0]);
        mark(0,-.259,[.7,1,-.7,1,-.7,0,.7,0,.7,-1,-.7,-1]);
        mark(-.26,0,[-1,1,-.54,-1,0,.21,.54,-1,1,1]);
        for(const s of [-1,1]){
          const needle=put(new T.ConeGeometry(.027,.228,4),s>0?red:steel,0,s*.112,.166);
          needle.scale.z=.22;if(s<0)needle.rotation.z=pi;
          cyl(s*.399,0,0,.053,.153,old).rotation.z=pi/2;
          disc(s*.446,0,.044,.036,.018,brass);
          slab(s*.446,0,.054,.044,.006,.004,old,0).rotation.z=s*.6;
        }
        ring(0,0,0,.446,.04,brass);
        ring(0,0,.03,.446,.009,old);
        turn(0,0,0,[[0,-.547],[.247,-.547],[.256,-.539],[.257,-.518],
          [.23,-.502],[.158,-.484],[.132,-.445],[.13,-.418],[0,-.418]],brass);
        ring(0,-.515,0,.247,.009,old).rotation.x=pi/2;
        joinBellDetails(group);
        break;
      }
      case 'snapped_propeller': {
        // Mac's prop is a bronze casting. Sweep and twist the foils as they
        // broaden away from the hub. One blade ends in an uneven fracture.
        const bronze=0xc48d47;
        for(let j=0;j<3;j++){
          const short=j===1, n=26, m=40, xyz=[],uv=[],ix=[];
          for(let i=0;i<=n;i++)for(let k=0;k<m;k++){
            const a=k*tau/m,v=cos(a);
            const cut=.481+.073*v+.027*sin(13*v)+.018*cos(29*v);
            const u=i/n*(short?cut:1),rounded=Math.sqrt(Math.max(0,1-u**4));
            const w=.061+.148*sin(u*pi*.69)**1.36;
            const twist=.784-.391*u;
            const across=w*rounded*v,camber=.035*(1-v*v)*sin(u*pi);
            const x=-.011+.158*u*u+across*cos(twist);
            const z=.034*u+camber-across*sin(twist)+.024*rounded*(1-.38*u)*sin(a);
            xyz.push(x,.077+.397*u,z);uv.push(v*.45+.5,u);
            if(i){
              const p=i*m+k,q=i*m+(k+1)%m;
              ix.push(p-m,p,q,q,q-m,p-m);
            }
          }
          if(short)for(let k=1;k<m-1;k++)ix.push(n*m,n*m+k+1,n*m+k);
          const g=new T.BufferGeometry();
          g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
          g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
          g.setIndex(ix);g.computeVertexNormals();
          const blade=put(g,bronze,0,0,0,'wet');
          blade.rotation.z=-tau*j/3;
          if(short){
            // The worn edge catches the light along the front of the break.
            const scar=[];
            for(let k=0;k<=m/2;k+=2)scar.push(xyz.slice((n*m+k)*3,(n*m+k)*3+3));
            cord(scar,.0046,0xedbd72).rotation.z=blade.rotation.z;
          }
        }
        const hub=turn(0,0,0,[[.068,-.156],[.146,-.156],[.155,-.148],[.141,-.036],
          [.138,.084],[.126,.148],[.119,.155],[.071,.155],[.068,.138],[.068,-.156]],bronze,'wet');
        hub.rotation.x=pi/2;
        ring(0,0,.154,.099,.014,brass);
        ring(0,0,-.148,.145,.013,old);
        disc(0,0,.019,.072,.024,0x342b21);
        // Bent drive pin and a splintered root wedged through the bore.
        cord([[-.133,.015,.082],[-.057,.018,.098],[.032,.042,.103],[.124,.055,.105]],.019,iron);
        const bark=0x573522;
        const root=[[.008,.009,.057],[.011,-.026,.165],[.041,-.075,.2],
          [.136,-.117,.177],[.173,-.213,.172],[.212,-.239,.136]];
        cord(root,.037,bark);
        cord([[.074,-.087,.192],[.121,-.036,.213],[.19,-.024,.194]],.018,bark);
        cord([[.011,-.024,.196],[.044,-.074,.235],[.142,-.124,.21],[.161,-.189,.203]],.005,0xa77541);
        cord([[.034,-.046,.214],[.093,-.104,.227],[.128,-.142,.206]],.004,0x332114);
        bead(.212,-.239,.136,.036,0xab7f4b).scale.set(.97,.84,.79);
        bead(.19,-.024,.194,.017,0xb78a50);
        joinBellDetails(group);
        break;
      }
      case 'brass_frame':
        for(const s of [-1,1]){
          slab(.428*s,0,0,.091,.719,.141,brass);
          slab(0,.312*s,0,.931,.089,.146,brass);
          slab(.47*s,-.294,0,.189,.149,.186,old);
          for(const k of [-1,1])disc(.43*s,.312*k,.095,.029,.044,steel);
        }
        break;
      case 'gear_assembly':
        slab(0,0,-.059,.929,.174,.104,iron);gear(-.181,.038,0,.273,18);gear(.257,-.054,.027,.174,12);break;
      case 'sound_comb':
        slab(0,-.25,0,.97,.197,.147,brass);
        for(let i=0;i<15;i++){
          const h=.278+.026*i;
          slab(-.422+i*.06,-.167+h*.5,0,.038,h,.067,steel,.005);
        }
        for(const s of [-1,1])disc(s*.401,-.25,.097,.041,.061,old);
        break;
      case 'warden_lockbox':
      case 'steel_cash_box': {
        const w=id==='warden_lockbox',c=w?teal:iron;
        slab(0,-.085,0,.943,.512,.491,c,.055);
        const lid=slab(0,.19,w?0:-.051,.968,.13,.53,w?old:steel,.035);
        if(!w){lid.rotation.x=-.282;lid.position.y+=.081;}
        for(const s of [-1,1]){
          slab(s*.326,-.056,0,.07,.585,.521,w?brass:rust);
          for(const k of [-1,1])disc(s*.327,k*.146,.27,.024,.021,iron);
        }
        cord([[-.181,.245,0],[-.149,.377,0],[.149,.377,0],[.181,.245,0]],.032,iron);
        slab(0,.053,.28,.219,.192,.057,brass);
        disc(0,.063,.317,.034,.02,black);slab(0,.032,.314,.032,.065,.02,black);
        if(w){
          // Walt reads the stamping on the lid. Repeat it on the front so
          // the date is also legible from the low, head-on landing camera.
          const stamp=({oval,poly,stroke,text,next})=>{
            const ink=0x203d36;
            oval(ink,0,0,.983,.983,56);next();
            oval(0xf7ca73,0,0,.931,.931,56);next();
            text(ink,'LAKE WARDEN',0,.419,.147,.165);
            text(ink,'1994',-.008,-.017,.473,.131);
            stroke(ink,.029,[[-.621,.272],[.621,.272]]);
            poly(ink,[[-.448,-.464],[-.242,-.345],[.048,-.344],[.287,-.454],
              [.423,-.381],[.401,-.49],[.423,-.592],[.272,-.525],[.054,-.606],[-.221,-.602]]);
            next();oval(gold,-.222,-.445,.04);
            stroke(ink,.026,Array.from({length:21},(_,i)=>[(i-10)*.04,-.712+.033*sin(i*.89)]));
          };
          disc(0,-.186,.264,.137,.055,old);
          ring(0,-.186,.292,.128,.008,brass);
          inlay('Warden seal',0,-.186,.292,.125,stamp);
          const lidSeal=inlay('Stamped lid',0,.256,0,.151,stamp);
          lidSeal.rotation.x=-pi/2;
          const lip=ring(0,.255,0,.15,.007,brass);
          lip.rotation.x=pi/2;
        }
        break;
      }
      case 'skeleton_key':
      case 'winding_key': {
        const winding=id==='winding_key';
        const metal=winding?brass:0x786e60, edge=winding?0xffcf73:0xb2a695;
        const recess=winding?0x825422:0x453c32;
        // Solid stock with bevels on both faces. The cut-outs go all the
        // way through so the bow and the bit read from either side.
        function cut(shape,thickness,bevel,color){
          const g=new T.ExtrudeGeometry(shape,{depth:thickness-2*bevel,bevelThickness:bevel,
            bevelSize:bevel,bevelSegments:2,curveSegments:14});
          g.translate(0,0,bevel-thickness/2);
          g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
          return put(g,color,0,0,0,'wet');
        }
        const bow=new T.Shape();
        if(winding){
          // Three pierced lobes and a steel bridge at the crown, where
          // the magnet picks the key up. Keep the stem on the pull axis.
          bow.moveTo(0,.481);
          for(const s of [1,-1]){
            const half=[
              [0,.481, .066,.481, .107,.422, .089,.365],
              [.089,.365, .157,.403, .227,.35, .215,.282],
              [.215,.282, .205,.222, .156,.19, .099,.206],
              [.099,.206, .049,.218, .064,.156, 0,.156]
            ];
            if(s<0)half.reverse();
            for(const p of half){
              const a=s===1?p.slice(2):[p[4],p[5],p[2],p[3],p[0],p[1]];
              bow.bezierCurveTo(s*a[0],a[1],s*a[2],a[3],s*a[4],a[5]);
            }
          }
          for(const [x,y,r] of [[0,.39,.06],[-.126,.291,.057],[.126,.291,.057]]){
            const hole=new T.Path();
            hole.absarc(x,y,r,0,tau,true);
            bow.holes.push(hole);
            for(const s of [-1,1])ring(x,y,s*.022,r+.011,.0036,edge,'wet');
          }
          for(const side of [-1,1]){
            disc(0,.278,side*.023,.031,.007,recess,'wet');
            ring(0,.278,side*.028,.024,.004,edge,'wet');
            bead(0,.278,side*.025,.016,brass).scale.z=.61;
          }
          // A curved steel keeper wraps the upper edge of the bow.
          cut(new T.Shape([[-.032,.46],[0,.466],[.032,.46],[.035,.479],[0,.486],[-.035,.479]]
            .map(p=>new T.Vector2(...p))),.054,.003,iron);
        }else{
          // Scalloped oval bow with a single generous opening.
          const oval=(path,rx,ry)=>{
            for(let i=0;i<72;i++){
              const a=tau*i/72, k=1+.092*cos(a*4);
              const x=rx*k*sin(a),y=.355+ry*k*cos(a);
              if(i)path.lineTo(x,y);else path.moveTo(x,y);
            }
            path.closePath();
          };
          oval(bow,.165,.122);
          const hole=new T.Path();oval(hole,.128,.084);bow.holes.push(hole);
        }
        cut(bow,.046,.006,metal);
        // Turned shoulders, fine recessed grooves and a long tapered shank.
        const neck=winding?.181:.241;
        turn(0,neck,0,[[0,-.115],[.033,-.115],[.048,-.103],[.048,-.092],
          [.039,-.085],[.04,-.073],[.058,-.059],[.058,-.04],[.047,-.033],
          [.044,-.02],[.035,.009],[0,.011]],metal,'wet');
        for(const [dy,r,c] of [[-.084,.041,recess],[-.061,.056,edge],[-.035,.047,recess],[-.103,.047,edge]])
          ring(0,neck+dy,0,r,.0038,c,'wet').rotation.x=pi/2;
        turn(0,0,0,[[0,-.446],[.035,-.446],[.035,-.423],[.032,-.404],
          [.032,-.234],[.029,-.211],[.029,neck-.146],[.035,neck-.106],[0,neck-.106]],metal,'wet');
        // A side bit with deep, open wards. The winding spindle projects
        // beyond it, leaving the socket clear to engage the sonar shaft.
        const teeth=winding?
          [[.02,-.235],[.073,-.235],[.073,-.266],[.106,-.266],[.106,-.235],
           [.156,-.235],[.156,-.281],[.103,-.281],[.103,-.321],[.139,-.321],
           [.139,-.35],[.089,-.35],[.089,-.388],[.159,-.388],[.159,-.419],
           [.02,-.419]]:
          [[.019,-.248],[.081,-.248],[.081,-.285],[.117,-.285],[.117,-.248],
           [.179,-.248],[.179,-.302],[.122,-.302],[.122,-.335],[.154,-.335],
           [.154,-.372],[.096,-.372],[.096,-.412],[.181,-.412],[.181,-.45],
           [.065,-.45],[.065,-.431],[.019,-.431]];
        cut(new T.Shape(teeth.map(p=>new T.Vector2(...p))),.04,.0045,metal);
        ring(0,-.22,0,.033,.004,edge,'wet').rotation.x=pi/2;
        if(winding){
          const end=new T.Shape();
          end.absarc(0,0,.04,0,tau);
          end.holes.push(new T.Path([[-1,-1],[-1,1],[1,1],[1,-1]].map(([x,y])=>new T.Vector2(x*.024,y*.024))));
          const socket=cut(end,.074,.003,metal);
          socket.rotation.x=pi/2;
          socket.position.y=-.463;
          cyl(0,-.436,0,.034,.024,recess);
          ring(0,-.475,0,.042,.0027,recess,'wet').rotation.x=pi/2;
          ring(0,-.49,0,.041,.003,edge,'wet').rotation.x=pi/2;
        }else{
          turn(0,0,0,[[0,-.457],[.017,-.457],[.017,-.486],[.021,-.493],
            [.029,-.493],[.034,-.487],[.034,-.431],[0,-.431]],metal,'wet');
        }
        joinBellDetails(group);
        break;
      }
      case 'warden_bell': {
        // Open bronze casting with a separate lip, sound bow, waist and yoke.
        // The dark inside continues around the rolled hem. Lake deposits gather
        // at seams while the contact edges wear down to pale polished brass.
        const verdigris=0x285951,pale=0xe0bd77, green=0x5a9885,brown=0x6a401c;
        const outer=[[.451,-.323],[.45,-.302],[.437,-.282],[.401,-.265],
          [.375,-.232],[.352,-.183],[.326,-.109],[.304,.018],[.292,.122],
          [.286,.169],[.266,.192],[.196,.234],[.13,.254],[.071,.262],[0,.264]];
        const profile=[[0,.22],[.131,.214],[.229,.16],[.244,.112],[.267,-.041],
          [.296,-.169],[.339,-.258],[.4,-.326],[.426,-.335],...outer];
        const casting=new T.LatheGeometry(profile.map(row=>new T.Vector2(...row)),128);
        const colors=[],p=casting.attributes.position;
        for(let i=0;i<p.count;i++){
          const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(x,z),j=i%profile.length;
          const marks=sin(7*a+sin(y*21))*cos(5*a+y*31)+sin(21*a-13*y)*.39+sin(a*51+y*57)*.23;
          const oxide=sat(.34+.69*marks+.23*sin(y*50)+(y>.135?.29:0));
          const c=j<8?new T.Color(0x503d29):new T.Color(0xc28d42)
            .lerp(new T.Color(brown),sat(marks+.18)).lerp(new T.Color(green),oxide*.87);
          colors.push(c.r,c.g,c.b);
        }
        casting.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        const shell=new T.Mesh(casting,new T.MeshStandardMaterial({vertexColors:true,map:patina(),
          bumpMap:patina(),bumpScale:.0018,metalness:.42,roughness:.42,side:T.DoubleSide}));
        group.add(shell);
        for(const [h,r,w,c] of [[-.31,.447,.012,pale],[-.272,.409,.008,verdigris],
          [-.245,.388,.012,old],[-.214,.368,.006,brass],[.112,.293,.008,old],
          [.13,.293,.009,pale],[.161,.287,.007,verdigris],[.214,.231,.009,brass],
          [.258,.111,.016,old]])ring(0,h,0,r,w,c,'wet').rotation.x=pi/2;
        // Incised wave bands, a leaping fish, and the year from Walt's journal.
        function relief(x,y,d=.005) {
          const i=outer.findIndex(row=>row[1]>=y),[a,b]=outer[i-1],[c,e]=outer[i];
          const r=a+(c-a)*(y-b)/(e-b)+d;
          return [r*sin(x),y,r*cos(x)];
        }
        for(const side of [0,pi]){
          function line(points,width,c,offset=.006) {
            cord(points.map(([x,y])=>relief(side+x,y,offset)),width,c);
          }
          for(let j=0;j<2;j++){
            const wave=Array.from({length:67},(_,i)=>{
              const x=pi*(i/66-.5);
              return [x,-.186+.012*sin(x*14)+j*.011];
            });
            line(wave,.006,j?verdigris:pale);
          }
          line([[-.31,.043],[-.17,.077],[.03,.078],[.24,.053],[.34,.074],[.32,.034],[.35,.012],[.23,.024],[.01,.006],[-.18,.013],[-.31,.043]],.009,verdigris);
          line([[-.29,.043],[-.146,.063],[.02,.067],[.205,.043]],.007,pale,.012);
          bead(...relief(side-.16,.044,.013),.009,black);
          const digits=[[[.21,.75],[.53,1],[.53,0]],[[.75,.63],[.64,.99],[.13,.92],[.12,.56],[.72,.57],[.47,.09],[.11,0]],
            [[.75,.63],[.64,.99],[.13,.92],[.12,.56],[.72,.57],[.47,.09],[.11,0]],
            [[.82,.31],[0,.31],[.61,.99],[.61,0]]];
          for(let i=0;i<4;i++)line(digits[i].map(([u,v])=>[.275*(i-1.94+u),-.135+v*.093]),.009,0x163e3b);
          for(const s of [-1,1]){
            line([[.64*s,-.138],[.766*s,-.093],[.81*s,-.02],[.75*s,.077]],.006,pale);
            for(let i=0;i<3;i++){
              const x=(.736+.067*Math.sin(i*1.31))*s,y=-.093+.056*i;
              line([[x,y],[x+.084*s,y+.011],[x+.13*s,y+.032]],.009,verdigris);
              line([[x,y],[x-.063*s,y+.014],[x-.095*s,y+.039]],.007,pale);
            }
          }
        }
        // A loose braided loop passes over the ring and into the fish's mouth.
        cyl(0,.27,0,.069,.049,old,.108);
        ring(0,.347,0,.075,.023,old).scale.y=1.14;
        const hemp=[0x74543a,0x493b29,0xb79358];
        for(let i=0;i<3;i++){
          const path=[];
          for(let j=0;j<=74;j++){
            const a=tau*j/74,k=a*15+i*tau/3;
            // Twist the bottom of the rope through the eye in depth.
            const d=sat((-cos(a)-.37)*2.5);
            const x=.092*sin(a)*(1-.46*cos(a))*(1-.87*d);
            path.push([x+.009*sin(k),.557+.161*cos(a)+.009*cos(k),.051*sin(a+.19)+.004*sin(k)+.094*d*sin(a)]);
          }
          cord(path,.012,hemp[i]);
        }
        for(let i=0;i<4;i++)ring(.095,.513+i*.012,.049,.023,.006,hemp[i%3]).rotation.x=pi/2;
        for(let i=0;i<7;i++){
          const d=.015*sin(i*3.54);
          cord([[.095,.53,.048],[.135+d,.489,.063+d],[.158,.448+d,.05],[.143+d,.406+d,.07+d]],.003,hemp[i%3]);
        }
        const clapper=new T.Group();
        clapper.name='Clapper';clapper.position.y=.201;group.add(clapper);
        const stem=cyl(0,-.285,0,.021,.582,iron,.029);
        const weight=bead(0,-.578,0,.089,old);
        weight.scale.set(1,1.24,1);
        const tip=cyl(0,-.688,0,.031,.061,pale,.018);
        const collar=ring(0,-.576,0,.087,.009,brass);
        collar.rotation.x=pi/2;
        clapper.add(stem,weight,tip,collar);
        joinBellDetails(group);
        break;
      }
      case 'silver_locket': {
        // An opened oval case with the hinge at the visitor's left. A disc
        // is turned onto its side, so its local Z is the long axis here.
        const tarnish=0x33434a, edge=0xaabcd0, lining=0x756141;
        const lid=new T.Group();
        lid.name='Hinged silver cover';
        for(const cover of [false,true]){
          const start=group.children.length,x=cover?-.317:0;
          disc(x,0,0,.302,.068,tarnish,'wet').scale.z=1.232;
          ring(x,0,.019,.284,.02,edge,'bright').scale.y=1.23;
          ring(x,0,-.021,.282,.019,iron).scale.y=1.23;
          disc(x,0,.033,.266,.014,cover?iron:lining).scale.z=1.226;
          ring(x,0,.042,.248,.01,cover?steel:old).scale.y=1.227;
          if(cover){
            const leaf=inlay('Engraved inner cover',x,0,.041,.231,({poly,oval,stroke,next})=>{
              oval(0x344950,0,0,1,1,60);next();
              for(let i=0;i<8;i++){
                const a=tau*i/8;
                const at=(r,b)=>[r*sin(a+b),r*cos(a+b)];
                const petals=[at(.127,0),at(.33,-.258),at(.522,-.207),at(.775,0),at(.522,.207),at(.33,.258)];
                stroke(0xbcc8c2,.035,[...petals,petals[0]]);
                poly(0x819892,[at(.262,0),at(.422,-.134),at(.633,0),at(.422,.134)]);
                oval(0xdcdac6,...at(.861,pi/8),.032);
              }
              oval(brass,0,0,.194);next();oval(0x4ca196,0,0,.141);
            });
            leaf.scale.y*=1.225;
            bead(x,0,-.053,.079,teal).scale.z=.53;
            ring(x,0,-.041,.076,.011,steel);
            lid.add(...group.children.slice(start));
          }
        }
        lid.position.set(-.317,0,.008);lid.rotation.y=.36;group.add(lid);
        for(let j=0;j<5;j++)cyl(-.316,-.094+j*.047,.004,.026,.045,j%2?iron:steel);
        cyl(0,.376,0,.048,.048,iron);
        loop(0,.442,0,.069,steel);
        // A tiny original sepia profile, safely behind the crystal. Give the
        // sitter no name or backstory the family has yet to tell Walt.
        const photo=inlay('Portrait under glass',0,0,.041,.237,({oval,poly,stroke,next})=>{
          const shade=0x503328,hair=0x3f2c24,silk=0xe6d2ab;
          oval(0xb89165,0,0,1,1,72);next();
          oval(0xd4b78a,-.064,.041,.87,.878,68);next();
          oval(0xa88867,.14,.055,.6,.689,54);next();
          // A high bun, soft waves and the outline of the cheek and nose.
          oval(hair,.116,.309,.474,.411,48);
          oval(hair,.517,.297,.214,.239);
          oval(0x644534,.547,.356,.145,.146);next();
          poly(0xb58059,[[-.142,-.12],[.224,.036],[.279,-.32],[.538,-.522],
            [-.21,-.642],[-.027,-.316]]);
          poly(0xf3d4a0,[[-.317,.442],[-.367,.302],[-.338,.213],[-.457,.064],
            [-.351,.039],[-.367,-.031],[-.335,-.052],[-.348,-.087],[-.322,-.161],
            [-.244,-.184],[-.016,-.142],[.239,.025],[.326,.304],[.043,.569]]);
          next();
          oval(0xe1ac78,.182,.146,.094,.118);
          stroke(0x815136,.02,[[.141,.117],[.181,.2],[.213,.163]]);
          stroke(shade,.033,[[-.326,.286],[-.224,.31],[-.111,.282]]);
          poly(hair,[[-.34,.222],[-.143,.235],[-.26,.18]]);
          oval(hair,-.268,.207,.026);
          poly(0x985039,[[-.383,-.039],[-.234,-.042],[-.346,-.076]]);
          stroke(0x96573b,.016,[[-.361,.039],[-.301,.053]]);
          poly(hair,[[-.383,.327],[-.301,.527],[-.064,.652],[.348,.58],
            [.562,.317],[.416,.022],[.259,-.083],[.277,.22],[.13,.247],
            [.016,.368],[-.093,.489],[-.208,.415]]);
          next();
          for(let i=0;i<3;i++){
            const s=i*.042;
            stroke(0x906846,.016,[[-.109+s,.578],[.082+s,.49],[.266+s,.317],[.426+s,.266]]);
          }
          oval(silk,.182,.01,.036);
          poly(0x413632,[[-.581,-.715],[-.501,-.527],[-.147,-.385],[.284,-.324],
            [.627,-.474],[.746,-.585],[.522,-.788],[.269,-.891],[0,-.938],[-.259,-.886]]);
          next();
          poly(silk,[[-.124,-.302],[.284,-.223],[.381,-.356],[.031,-.569],[-.169,-.419]]);
          stroke(0x89714b,.028,[[-.145,-.373],[.036,-.455],[.329,-.305]]);
          oval(0x996337,.04,-.549,.061);next();oval(silk,.04,-.544,.033);
        });
        photo.scale.y*=1.228;
        const glass=put(new T.SphereGeometry(.241,48,10,0,tau,0,pi/2),0xfaf1da,0,0,.055,'glass');
        glass.material=glass.material.clone();glass.material.opacity=.11;glass.material.side=T.FrontSide;
        glass.rotation.x=pi/2;glass.scale.set(1,.091,1.228);
        break;
      }
      case 'brass_harmonica':
        slab(0,0,0,1,.244,.303,old,.051);
        for(const s of [-1,1])slab(0,.109*s,0,.992,.095,.331,brass,.042);
        for(let i=0;i<10;i++)slab(-.409+i*.091,0,.154,.071,.088,.016,black,.011);
        break;
      case 'gold_bracelet': {
        // Each oval threads the next in a perpendicular plane. The top
        // link carries the weight, with the broken ends hanging below.
        for(let i=-13;i<=13;i++){
          const a=i*(pi-.54)/13;
          const link=put(new T.TorusGeometry(.043,.0105,8,24),gold,.33*sin(a),.414*cos(a));
          link.scale.x=1.36;
          link.rotation.set(i%2?1.13:-.43,0,Math.atan2(-.414*sin(a),.33*cos(a)),'ZXY');
        }
        for(const s of [-1,1])ring(s*.107,-.393,0,.037,.0095,gold);
        // Spring ring welded to the left eye, with the sliding bolt
        // missing. The short thicker sleeve and its thumb bead stay on it.
        const x=-.033,y=-.43;
        put(new T.TorusGeometry(.058,.011,10,40,4.82),gold,x,y).rotation.z=1.04;
        put(new T.TorusGeometry(.058,.014,10,16,.92),0xe6a139,x,y,0,'bright').rotation.z=1.06;
        cyl(x,y+.073,0,.007,.026,gold);
        bead(x,y+.088,0,.011,gold).scale.x=1.22;
        joinBellDetails(group);
        break;
      }
      case 'dog_tags':
        for(let i=0;i<32;i++){
          const a=tau*i/32;
          bead(.172*sin(a),.25+.27*cos(a),0,.027,steel);
        }
        for(const s of [-1,1]){
          slab(s*.127,-.195,s*.041,.267,.481,.04,steel,.082).rotation.z=s*.423;
          disc(s*.057,-.062,s*.041+.026,.024,.015,black);
          for(let i=0;i<4;i++)slab(s*(.119+i*.018),-.146-i*.047,s*.041+.022,.144,.015,.007,iron,0).rotation.z=s*.423;
        }break;
      case 'ships_lantern': {
        // Pressed brass reservoir with rolled foot, soldered seam and a
        // screw filler on the near shoulder, clear of the wire cage.
        const band=(y,r,d,c)=>{ring(0,y,0,r,d,c).rotation.x=pi/2};
        turn(0,0,0,[[0,-.437],[.188,-.437],[.227,-.448],[.251,-.446],[.26,-.428],
          [.257,-.407],[.238,-.39],[.236,-.33],[.241,-.311],[.241,-.283],
          [.231,-.263],[.206,-.246],[.118,-.229],[.102,-.219],[0,-.219]],brass);
        band(-.424,.251,.012,old);band(-.39,.236,.006,old);band(-.308,.24,.009,old);
        cyl(.071,-.245,.184,.032,.061,old).rotation.x=.49;
        cyl(.071,-.215,.2,.043,.024,brass).rotation.x=.49;
        cyl(.071,-.203,.206,.035,.009,old).rotation.x=.49;
        // Air holes in the gallery, a flattened wick tube and the woven,
        // charred end of the unlit wick. No flame inside a recovered lamp.
        turn(0,0,0,[[.097,-.224],[.101,-.209],[.089,-.2],[.088,-.172],
          [.068,-.159],[.054,-.141],[0,-.141]],old);
        band(-.207,.097,.007,brass);band(-.17,.084,.006,brass);
        for(let i=0;i<16;i++){
          const a=tau*i/16;
          const vent=bead(.088*sin(a),-.187,.088*cos(a),.007,black);
          vent.scale.set(1,1.4,.16);vent.rotation.y=a;
        }
        cyl(0,-.135,0,.049,.022,brass).scale.z=.47;
        cyl(0,-.094,0,.036,.069,0xbda178).scale.z=.38;
        for(let i=-3;i<=3;i++){
          const y=-.064+.003*sin(2*i);
          cyl(i*.009,y,0,.005,.018,0x302720).scale.z=1.48;
        }
        // The globe is an unbroken, open-necked piece of blown glass.
        const glass=turn(0,0,0,[[.128,-.227],[.131,-.213],[.139,-.188],
          [.165,-.149],[.176,-.12],[.18,-.081],[.174,-.043],[.158,.005],
          [.134,.064],[.126,.109],[.126,.143]],0x9ad9d9,'glass');
        glass.material=glass.material.clone();
        Object.assign(glass.material,{opacity:.205,roughness:.13,metalness:.06});
        glass.castShadow=false;glass.name='Glass globe';
        band(-.221,.13,.01,brass);band(.123,.129,.008,old);
        for(const s of [-1,1]){
          cord([[s*.188,-.257,0],[s*.219,-.21,0],[s*.239,-.106,0],
            [s*.235,.06,0],[s*.188,.144,0]],.016,old);
          for(const k of [-1,1]){
            const x=s*.151,z=k*.123;
            cyl(x,-.057,z,.0085,.4,brass);
            cyl(x,-.242,z,.016,.045,old);cyl(x,.12,z,.015,.03,old);
          }
        }
        band(.016,.197,.006,brass);
        // Vented chimney, rain hat and carrying ring.
        turn(0,0,0,[[0,.115],[.207,.115],[.226,.12],[.227,.132],[.215,.143],
          [.169,.16],[.114,.203],[.11,.218],[0,.218]],brass);
        band(.125,.224,.008,old);band(.207,.113,.006,old);
        cyl(0,.249,0,.093,.07,0x332821);
        for(let i=0;i<18;i++){
          const a=tau*i/18;
          cyl(.101*sin(a),.25,.101*cos(a),.009,.075,brass);
        }
        turn(0,0,0,[[0,.28],[.132,.28],[.141,.286],[.14,.298],[.092,.32],
          [.063,.337],[.05,.343],[0,.343]],brass);
        band(.288,.137,.006,old);
        cyl(0,.352,0,.04,.038,old);
        ring(0,.457,0,.102,.012,brass);
        joinBellDetails(group);
        break;
      }
      case 'service_revolver':
        // The Warden's report describes the find as bagged for the sheriff.
        slab(0,0,0,.719,.89,.208,0x967653,.092);
        slab(0,.413,0,.771,.114,.215,red);
        slab(0,.037,.114,.542,.379,.018,ivory);
        for(let i=0;i<4;i++)slab(-.042,.103-i*.067,.128,.34,.019,.01,iron,0);
        disc(.123,-.149,.146,.105,.028,red);break;
      case 'scrap_metal': case 'scrap_wire': case 'scrap_sheet': case 'scrap_tube':
        scrap(group,id);break;
      default:throw new Error('Unknown recovery '+id);
    }
    const bounds=new T.Box3().setFromObject(group,true), extent=bounds.getSize(new T.Vector3());
    // The attachment is measured at the highest vertex of the actual object.
    // A small off-center pull is more convincing on a damaged propeller.
    const center=bounds.getCenter(new T.Vector3());
    let nearest=Infinity,anchor=new T.Vector3(center.x,bounds.max.y,center.z);
    const v=new T.Vector3();
    group.traverse(o=>{
      if(!o.isMesh)return;
      const p=o.geometry.attributes.position;
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
        const d=Math.hypot(v.x-center.x,v.z-center.z)+80*(bounds.max.y-v.y);
        if(d<nearest){nearest=d;anchor.copy(v);}
      }
    });
    const model=new T.Group(); model.add(group); group.position.copy(anchor).negate();
    model.scale.setScalar(1/Math.max(extent.x,extent.y,extent.z));
    return model;
  }
  function item(id,maxSize=1){
    if(!templates.has(id)) templates.set(id,buildItem(id));
    const model=templates.get(id).clone();
    model.scale.multiplyScalar(maxSize);
    model.userData.id=id;
    return model;
  }
  // Eight slots settle toward the bottom of the curved mesh as the
  // hoop clears the surface. The ring has a .417 radius at z = 0.
  function net(head) {
    const netFish=[];
    for(let i=0;i<8;i++) {
      const slot=new T.Group(), a=i*2.39996323;
      const r=i===0 ? .041 : .176, z=i===0?-.582:-.479+(i%3)*.052;
      const length=.232+(i%3)*.016;
      const silver=fish('minnow',length), goldFish=fish('golden_shiner',length*1.1);
      silver.position.x=length*.5;goldFish.position.x=length*.55;
      slot.add(silver,goldFish);
      slot.rotation.order='ZYX'; slot.rotation.z=a+pi/2+(i%2)*pi;
      slot.position.set(cos(a)*r,sin(a)*r,z);
      slot.userData={a,z};slot.visible=false;head.add(slot);netFish.push(slot);
    }
    // Deepest axis position inside the tapered mesh for each model with
    // its full rocking motion, leaving a little clearance for the cords.
    const seats={can:.60,bag:.55,bottle:.60,cup:.62,carton:.61};
    const netLitter=RT.debris.types.map(type=>{
      const slot=new T.Group();
      slot.userData={id:'floating_litter',variant:type.id,length:type.length,depth:seats[type.id]};
      slot.visible=false;head.add(slot);
      return slot;
    });
    return {netFish,netLitter};
  }
  // Young fish swim in a shallow patch fixed to this fishing spot. There
  // are enough of each species for any legal haul. Only the rolled fish
  // converge on the actual hoop. No extra random draws affect the catch.
  function shallows(contrast) {
    const root=new T.Group(), school=[], scratch=new T.Vector3(), aim=new T.Vector3();
    root.name='Shore nursery';
    const inks=[0x112b33,0x63400b].map((color,i)=>{
      const m=schoolSkin.clone();
      m.color.setHex(contrast?0x090f19:0xffffff);
      m.emissive.setHex(contrast?(i?0xffc043:0x80deff):color);
      return m;
    });
    // Offset ranks keep the fish readable, even when they turn together.
    const places=[
      [-.11,.28],[-.55,-.13],[.43,.39],[-.57,.64],[.7,-.13],[-1.03,.18],[.07,1.02],[-1.35,.81],
      [.07,-.28],[.41,.04],[-.41,.22],[1.12,.3],[-.92,1.04],[.88,.93],[1.48,.71],[.33,1.52],
      [-1.91,.63],[-2.42,1.22],[-1.82,1.6],[-2.94,.92]
    ];
    places.forEach(([x,z],i)=>{
      const gold=i>=8&&i<16, len=(gold ? .323 : .291)+.044*sin(5.7*i+.5);
      const holder=new T.Group(),body=fish(gold?'golden_shiner':'minnow',1,true);
      body.position.x=.5;
      body.children[0].material=inks[+gold];
      holder.add(body);root.add(holder);
      school.push({holder,body,gold,x,z,len,phase:i*2.4,index:-1});
    });
    let haul=null,start=0,lastTime=0;
    const ease=v=>{const f=sat(v);return f*f*(3-2*f)};
    // Floating objects are independent of the swimming fish. Keep the
    // waterline until the hoop has submerged, then match the moving slot
    // in both position and rotation before switching to its copy in the net.
    let litter=null;
    const slotQ=new T.Quaternion();
    function updateLitter(data,field,hand,phase,inverse) {
      if(!field){
        if(litter)litter.visible=false;
        return;
      }
      if(!litter){
        litter=new T.Group();
        litter.name='Floating litter';
        for(const type of RT.debris.types){
          const piece=new T.Group();
          piece.userData.variant=type.id;
          const model=RT.debris.create(type.id,type.length);
          // A broken, fine meniscus gives each piece a point of contact
          // even against the bright reflections under the far trees.
          const rim=new T.Mesh(new T.RingGeometry(.946,1,36,1,.36,4.9),
            new T.MeshBasicMaterial({color:contrast?0xffed9a:0xc9eeee,transparent:true,depthWrite:false}));
          rim.rotation.x=-pi/2;
          rim.userData.radius=type.length*.65;
          piece.add(model,rim);litter.add(piece);
        }
        root.add(litter);
      }
      litter.visible=true;
      const haul=phase>=0&&data.haul?.kind==='litter'?data.haul:null;
      const t=field.time;
      for(const piece of litter.children){
        const id=piece.userData.variant, selected=haul && id===(haul.variant||'can');
        const p=selected&&haul.water || field.pieces.find(v=>v.id===id);
        piece.visible=!!p&&!(selected&&data.litter>0);
        if(!piece.visible)continue;
        const [model,rim]=piece.children;
        const entry=selected?ease((phase-.36)/.14):0;
        piece.position.set(hand*p.x,0,-p.reach);
        model.position.set(0,p.y,0);
        model.rotation.set(p.lean,p.yaw,p.lean*.53,'YXZ');
        rim.position.y=.012;
        rim.rotation.z=p.yaw;
        const radius=rim.userData.radius*(1+.077*sin(t*2.42+p.reach));
        rim.scale.set(radius,radius*.88,1);
        rim.material.opacity=(contrast?.72:.37)*(1-entry);
        if(entry>0){
          const slot=data.netLitter.find(s=>s.userData.variant===id);
          aim.copy(slot.position).applyMatrix4(data.head.matrixWorld).applyMatrix4(inverse).sub(piece.position);
          model.position.lerp(aim,entry);
          slotQ.copy(headQ).invert().multiply(slot.quaternion);
          model.quaternion.slerp(slotQ,entry);
        }
      }
    }
    function update(data,t,phase,hand,landing,water,depthAt,field){
      const calm=still(),time=calm?0:t, head=data.head;
      const dt=t-lastTime;lastTime=t;
      const active=phase>=0, h=active||landing?data.haul:null;
      if(h!==haul){
        haul=h;start=t;
        for(const f of school)f.index=-1;
        if(h?.kind==='fish'){
          let m=0,g=0;
          for(const f of school){
            if(f.gold && g<h.shiners)f.index=h.minnows+g++;
            if(!f.gold && m<h.minnows)f.index=m++;
          }
        }
      }
      head.updateWorldMatrix(true,false);
      head.getWorldPosition(water);
      const elapsed=active?phase*1.25:h?t-start:0;
      const hd=root.rotation.y,cc=cos(hd),ss=sin(hd);
      root.updateWorldMatrix(true,false);
      const inverse=inverseRoot.copy(root.matrixWorld).invert();
      if(active)head.getWorldQuaternion(headQ).invert().multiply(root.quaternion);
      updateLitter(data,field,hand,phase,inverse);
      const flee=calm?0:ease((elapsed-.23)/.54)*(1-ease((elapsed-.9)/1.4));
      for(let i=0;i<school.length;i++){
        const f=school[i], {holder,body,gold,x,z,len,index,phase:a}=f;
        const chosen=index>=0;
        const progress=chosen&&active?phase-(index%3)*.022:0;
        const entry=ease((progress-.28)/.19),sink=ease((progress-.435)/.11);
        const tracked=holder.visible&&f.hand===hand;
        f.hand=hand;
        holder.visible=!chosen||(!landing && sink<1);
        if(chosen&&(active||landing)){
          const slot=data.netFish[index],caught=slot.children[+gold];
          if(holder.visible)slot.visible=false;
          // The captured model takes over at the same heading and centre.
          // Let it settle in the pouch only after the swimmer disappears.
          const settle=landing?1:ease((progress-.545)/.16);
          if(sink===1&&settle<1){
            // Freeze the contact pose in slot coordinates on the handoff
            // frame. A lifting hoop cannot reverse the chosen turn.
            if(tracked)holder.quaternion.premultiply(headQ)
              .premultiply(caught.quaternion.copy(slot.quaternion).invert());
            caught.quaternion.copy(holder.quaternion).slerp(identity,settle);
            caught.position.set(.5*caught.scale.x,0,0).applyQuaternion(caught.quaternion);
          }else if(caught.quaternion.w!==1){
            caught.quaternion.identity();
            caught.position.set(.5*caught.scale.x,0,0);
          }
        }
        if(!holder.visible)continue;
        const bank=(i%3)-1,schoolTime=time*.95+z*.58+x*.21;
        const direction=x<-.28?-1:1;
        const escape=chosen?0:flee;
        const dx=.38*sin(schoolTime)+.085*cos(time*1.7+a);
        const dz=.2*cos(schoolTime)+.082*sin(time*1.12+a);
        // A short dart away from the net, with deeper trailing fish.
        const side=(.53+x+dx+direction*escape*(.66+.5*Math.abs(sin(a))))*hand;
        const reach=3.17+z+dz+escape*(.36+.26*cos(a));
        const depth=.119+.036*bank+.051*z+.026*sin(time*2.1+a)+escape*.085;
        const w=holder.position,px=w.x,py=w.y,pz=w.z;
        w.set(side,-depth,-reach);
        if(!chosen && depthAt(root.position.x+cc*side-ss*reach,root.position.z-ss*side-cc*reach)<.46){holder.visible=false;continue}
        const speed=calm?0:.81+escape*.57+entry*.48;
        if(entry>0){
          const slot=data.netFish[index];
          aim.set(slot.position.x*.83,slot.position.y*.83,.18).applyMatrix4(head.matrixWorld).applyMatrix4(inverse);
          w.lerp(aim,entry);
          if(sink>0){
            scratch.copy(slot.position).applyMatrix4(head.matrixWorld).applyMatrix4(inverse);
            w.lerp(scratch,sink);
          }
        }
        // Round abrupt reversals with a short turn, slowing until the
        // destination is in front again. Steer the path itself so the fish
        // never slides tail-first while the head catches up.
        if(tracked&&dt===0)w.set(px,py,pz);
        else if(tracked&&dt>0&&dt<.12){
          scratch.set(w.x-px,w.y-py,w.z-pz);
          const stride=scratch.length();
          if(stride>1e-8){
            aim.set(1,0,0).applyQuaternion(holder.quaternion);
            const along=aim.dot(scratch),turn=Math.min(1.25,dt*(entry>0?29:15));
            const step=Math.min(stride,dt*(entry>0?10:4));
            if(along<stride*cos(turn)){
              scratch.addScaledVector(aim,-along);
              if(scratch.lengthSq()<1e-18)scratch.set(-aim.z,0,aim.x);
              scratch.normalize().multiplyScalar(sin(turn)).addScaledVector(aim,cos(turn));
              const advance=Math.min(step,Math.max(0,along)+dt*.22);
              w.set(px,py,pz).addScaledVector(scratch,advance);
            }else if(stride>step)w.set(px,py,pz).addScaledVector(scratch,step/stride);
          }
        }
        // The nose is local +X. Positive yaw turns it toward -Z. Follow
        // the final displacement, including the return dart and moving hoop.
        // Use the ellipse tangent on the first frame, never a hidden pose.
        const vx=tracked?w.x-px:hand*(.38*.95*cos(schoolTime)-.085*1.7*sin(time*1.7+a));
        const vy=tracked?w.y-py:-.026*2.1*cos(time*2.1+a);
        const vz=tracked?w.z-pz:.2*.95*sin(schoolTime)-.082*1.12*cos(time*1.12+a);
        const flat=Math.sqrt(vx*vx+vz*vz);
        if(flat+Math.abs(vy)>1e-8){
          const yaw=flat>1e-8?Math.atan2(-vz,vx):holder.rotation.y;
          holder.rotation.set(.28+.37*sin(time*2.3+a),yaw,Math.atan2(vy,flat),'YZX');
        }
        const size=index>=0?data.netFish[index].children[+gold].scale.x:len;
        holder.scale.setScalar(len+(size-len)*entry);
        swim(body,time*(1.6+.18*cos(a))+a,speed);
      }
    }
    const inverseRoot=new T.Matrix4(),identity=new T.Quaternion(),headQ=new T.Quaternion();
    return {root,update};
  }

  function updateNet(data) {
    const haul=data.haul||{}, t=still()?0:data.t||0;
    for(let i=0;i<data.netFish.length;i++) {
      const slot=data.netFish[i];
      slot.visible=i<data.fish;
      if(!slot.visible)continue;
      const shiner=i>=(haul.minnows??data.fish);
      const {a,z}=slot.userData;
      slot.children[0].visible=!shiner;slot.children[1].visible=shiner;
      slot.rotation.y=.212*sin(t*7+a);
      slot.rotation.x=.51+.21*cos(t*4+a);
      slot.position.z=z+.012*sin(t*9+a)+.16*(data.dip||0);
      swim(slot.children[+shiner],t*1.38+a,.85);
    }
    const variant=haul.variant||'can';
    for(const slot of data.netLitter){
      const {variant:id,length,depth}=slot.userData;
      slot.visible=data.litter>0 && id===variant;
      if(id!==variant)continue;
      if(slot.visible&&!slot.children.length)slot.add(RT.debris.create(id,length));
      const k=data.scoopPhase>=0?sat((data.scoopPhase-.5)/.3):1;
      const settle=k*k*(3-2*k);
      slot.position.set(0,0,.105-settle*(.105+depth));
      slot.rotation.set(pi/2+.065*sin(t*2.5),.062*cos(t*1.76),haul.water?.yaw||.36,'ZXY');
    }
  }

  // The hook and line pin the jaw until the clip appears. A single group
  // follows the line through lift, inspection, dipping and swimming free.
  // Longest dimension in inches. The inspection camera can bring a small
  // find close without changing the size of the magnet or watch in the lake.
  const inches={floating_litter:5,tincan:4.7,weeds:12,boot:12.5,wallet:4.5,phone:6.3,
    tire:24,scrap_metal:10,lost_anchor:17,ring:.91,watch:4,snapped_propeller:13,
    brass_frame:15,gear_assembly:9.4,sound_comb:8.6,warden_lockbox:17,winding_key:4.5,
    warden_bell:10,silver_locket:2,brass_harmonica:4.1,gold_bracelet:3.1,railroad_watch:2.66,
    skeleton_key:3.8,brass_compass:3,steel_cash_box:14,dog_tags:5.5,ships_lantern:14};
  const tagGeometry=new T.CapsuleGeometry(.013,.06,4,8).scale(1,1,.31).translate(0,.03,.008);
  const tagInk=new T.MeshStandardMaterial({color:0xff802a,emissive:0xc8480b,roughness:.36});
  const tagEye=new T.CylinderGeometry(.009,.009,.029,12).rotateX(pi/2);
  const tagStripe=new T.BoxGeometry(.026,.007,.009).translate(0,.051,.008);
  const tagAft=new T.Vector3();
  const dropGeometry=new T.SphereGeometry(1,6,4);
  const dropFilm=new T.MeshPhongMaterial({color:0xb2edff,emissive:0x679ca8,shininess:125,
    specular:0xffffff,opacity:.74,transparent:true,depthWrite:false});
  function drips(root,span) {
    for (let j=0;j<6;j++) {
      const drop=new T.Mesh(dropGeometry,dropFilm);
      drop.userData.offset=span*(j%3-1)*.093;
      root.add(drop);
    }
  }
  function itemLength(id){
    return inches[id]?inches[id]*(RT.game?.CFG?.UNITS_PER_IN||.0488):.573;
  }
  // A soft reflection from the water keeps the side facing the viewer
  // readable against the bright sky. Leave swimmers and gallery lights alone.
  const liftSkins=new WeakMap();
  function liftSkin(base){
    if(!liftSkins.has(base)){
      const surface=base.clone();
      surface.onBeforeCompile=shader=>{
        const end='#include <lights_fragment_end>';
        shader.fragmentShader=shader.fragmentShader.replace(end,end+
          '\nreflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.24,.29,.30) * max(0.,normal.z);');
      };
      liftSkins.set(base,surface);
    }
    return liftSkins.get(base);
  }
  function landed(o,length,src) {
    const live=o.type==='fish';
    const variant=o.id==='scrap_metal' && src ? src.split('/').pop().split('.')[0] : o.id;
    if(!live)length=itemLength(o.id);
    const specimen=live?fish(o.id,length):item(variant,length);
    if(live)specimen.children[0].material=liftSkin(specimen.children[0].material);
    const root=new T.Group();root.name='Landed • '+o.id;
    root.add(specimen); root.userData={live,length};
    if(live&&o.tagged&&!o.released) {
      const tag=new T.Group();tag.name='Survey tag';
      tag.add(new T.Mesh(tagGeometry,tagInk),new T.Mesh(tagEye,coat(steel)),
        new T.Mesh(tagStripe,coat(black)));
      // Limit the real size of the clip on trophy fish.
      tag.scale.setScalar(Math.min(1,.9/length));
      tag.visible=false;specimen.add(tag);
    }
    drips(root,root.userData.length);
    return root;
  }
  const pickupOrientation=new T.Quaternion();
  function display(model,cam,t,time,elapsed=t*1.6) {
    const alive=model.userData.live, k=still()?0:1;
    const specimen=model.children[0];
    const release=alive?k*sat((t-.805)/.195):0;
    const mass=Math.max(.1,model.userData.length);
    model.rotation.y=Math.atan2(cam.x-model.position.x,cam.z-model.position.z);
    specimen.rotation.x=0;
    specimen.rotation.y=(alive ? .19:.39)+sin(time*3)*.32*k;
    // The mouth is the pivot. Let the body settle under it as the lift slows.
    // Keep the little tail beats independent of the swing about the hook.
    const sway=alive && k ? .075*Math.exp(-1.9*elapsed)*sin(7*elapsed)+.009*sin(5*time) : 0;
    specimen.rotation.z=alive
      ? (pi/2+sway)*(1-release)-.475*release
      : .061*sin(time*2.3/Math.sqrt(mass))*k;
    // A drop narrows as it accelerates. Keep these out of the reduced-motion path.
    for(let j=1;j<model.children.length;j++) {
      const drop=model.children[j], age=(elapsed*2.65625+j*.374)%1;
      drop.visible=k>0 && t>.18 && t<.78 && age<.892 && (!alive||elapsed<1.22+.11*j);
      if(!drop.visible)continue;
      const r=(.004+.004*(1-age))*Math.min(1,mass*2);
      drop.scale.set(r,r*(1+2.38*age),r);
      drop.position.set(drop.userData.offset,-mass*.64-age*age*.83,.022*sin(j*5.1));
    }
    if(alive) {
      swim(specimen,time*1.4,k*(.235+.67*(1-t)+release));
      const [mesh,tag]=specimen.children;
      // On the first lift frame the old fish and the tagged model share
      // an identical pose. Straighten the body as the head leaves the water.
      const pickup=model.userData.pickup;
      if(pickup){
        const f=sat(t/.22),lift=f*f*(3-2*f);
        specimen.scale.setScalar(pickup.size+(mass-pickup.size)*lift);
        if(lift<1){
          pickupOrientation.copy(model.quaternion).invert().multiply(pickup.rotation);
          specimen.quaternion.slerp(pickupOrientation,1-lift);
          const morph=mesh.morphTargetInfluences;
          for(let j=0;j<morph.length;j++)morph[j]=pickup.stroke[j]+(morph[j]-pickup.stroke[j])*lift;
        }
      }
      if(tag){
        tag.visible=t>.485;
        if(tag.visible){
          const {at,aft}=mesh.geometry.userData.tagPin;
          mesh.getVertexPosition(at,tag.position);
          mesh.getVertexPosition(aft,tagAft).sub(tag.position);
          const yaw=Math.atan2(tagAft.z,-tagAft.x);
          tag.rotation.set(0,yaw,.59+.56*release+.13*k*sin(time*8),'YXZ');
        }
      }
      if(release>0) {
        model.translateX(release*release*1.31);
        model.translateZ(-release*.814);
        // Dive far enough for the tail to clear the surface before the card.
        model.position.y-=mass*.65*release*release;
      }
    }
    return release;
  }
  RT.catches={fish,item,itemLength,swim,ringBell,net,shallows,updateNet,landed,display};
}());
