/* Persistent choices affect presentation and motor access independently. */
RT.v2 = (() => {
  const castTimes=[6,8,10,12,4];
  const defaults={castSeconds:castTimes[0],steady:false,motion:false,bites:false,drag:false,toggle:false,warning:false,aim:false,
    effects:0.8,ambience:0.65,dialogue:1};
  const settings={...defaults};
  const data=RT.util.load('options',{});
  for(const k of Object.keys(defaults)){
    const v=data?.[k];
    if(k==='castSeconds'){
      if(castTimes.includes(v))settings[k]=v;
    }else if(typeof v===typeof defaults[k] && (typeof v==='boolean' || v>=0 && v<=1)) settings[k]=v;
  }
  const media=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced=()=>!!(media?.matches||settings.motion);
  const steady=()=>settings.steady||reduced();
  const contrast=()=>document.body?.getAttribute?.('data-theme')==='contrast';
  const quality=()=>window.NarbeGraphics?.openGame('fishmystery-v2').get().mode||'standard';
  const voice={speaking:false,level:0};
  function motionStyle(){
    if(document.body?.dataset)document.body.dataset.motion=reduced()?'still':'full';
  }
  function cycle(key) {
    if(!Object.hasOwn(defaults,key))return;
    let v=settings[key];
    if(key==='castSeconds')v=castTimes[(castTimes.indexOf(v)+1)%castTimes.length];
    else if(typeof v==='boolean') v=!v;
    else v=v>=1?0:Math.min(1,Math.floor(v*4+1)/4);
    settings[key]=v;
    RT.util.save('options',settings);
    motionStyle();
    if(key==='motion')RT.scene?.repaint();
  }
  media?.addEventListener?.('change',()=>{motionStyle();RT.scene?.repaint()});
  motionStyle();
  return {settings,cycle,voice,quality,contrast,steady,reduced};
})();
