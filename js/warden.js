/* Search by listening to the sonar. All decisions use the float's actual
   water and the equipped tackle. The journal never gives away a name. */
RT.warden=(()=>{
  const waters={shoreline:'Shoreline · under 10 ft',bay:'Bay · 10–35 ft',dropoff:'Drop-off · 35–75 ft',trench:'Trench · 75 ft and deeper'};
  const leads=[
    ['ghost_perch','A pale flash under the pilings'],
    ['chrome_dace','A ribbon of light in the reeds'],
    ['bowfin','A gulp of air beside the lilies'],
    ['white_catfish','Pale whiskers in the silt'],
    ['tiger_muskie','A barred flank in the weeds'],
    ['burbot','A mottled shape under the ledge'],
    ['sterlet','Tiny plates like Barnaby’s'],
    ['american_eel','A silver thread in a crack'],
    ['blue_pike','A blue gleam in the dark'],
    ['deepwater_cisco','A school below the cold layer'],
    ['silver_locket','A clasp caught on a root'],
    ['brass_harmonica','Ten green slots in a row'],
    ['gold_bracelet','A broken chain in the mud'],
    ['railroad_watch','A dial under cloudy glass'],
    ['skeleton_key','Iron teeth in the shallows'],
    ['brass_compass','A needle that still moves'],
    ['steel_cash_box','The corner of a sprung lid'],
    ['dog_tags','Two small echoes side by side'],
    ['ships_lantern','A glint of old curved glass'],
    ['service_revolver','A faint signal under the wreck']
  ];
  const R=RT.content.roster;
  const signals=leads.map(([id,hint])=>{
    const item=[...R.fish,...R.items].find(entry=>entry.id===id);
    if(!item)return null;
    const fish=!!item.mystery, data=item.mystery||item.relic;
    if(!data)return null;
    const gear=fish?R.baits.find(b=>b.id===data.baitId)?.name:'Heavy Magnet';
    return {id,hint,fish,gear,item,water:data.biomeId,place:waters[data.biomeId],bait:data.baitId};
  }).filter(Boolean);
  const found=(s,x)=>(x.fish?s.mysteryFish:s.relics)?.includes(x.id);
  const tracked=s=>signals.find(x=>x.id===s.tracking&&!found(s,x));
  const count=(s,x)=>Math.min(2,Math.max(0,s.soundings?.[x.id]||0));
  const label=(s,x)=>x.gear+' · '+x.place+' · '+(count(s,x)===2?'Signal locked':count(s,x)+' of 2 echoes');
  function listen(s,water,rod,bait,tool){
    if(!s.solved||!rod||rod.isNet)return null;
    const matching=x=>!found(s,x)&&x.water===water&&(x.fish?
      !tool&&x.bait===bait&&rod.reachFt>=x.item.depthFt[0]:tool==='heavy_magnet');
    const pinned=tracked(s);
    const hit=pinned&&matching(pinned)?pinned:signals.find(matching);
    if(!hit)return null;
    const n=count(s,hit);
    (s.soundings||={})[hit.id]=Math.min(2,n+1);
    const lock=n===2;
    return {id:hit.id,fish:hit.fish,lock,
      message:lock?'Strong signal. '+(hit.fish?'Wait for the bite.':'Reel in the magnet.'):
        hit.hint+'. Echo '+(n+1)+' of 2. '+(n?'Next cast here will lock on.':'Cast here again.')};
  }
  // Each collection has two short lists. A clue always returns to the
  // page it came from, and the log remembers who opened it.
  function menus({go,equip}){
    const G=RT.game, save=()=>G.getSave();
    const title=fish=>fish?'Rare fish':'Lost items';
    const phrase=x=>found(save(),x)?x.item.name:x.hint;
    const back=(page,text)=>({id:'back',label:'Back to '+text,action:()=>go(page,{restore:true})});
    let fish=true,page=0,entry;
    function open(wantFish){
      fish=wantFish;
      const matches=signals.filter(x=>x.fish===fish);
      const next=matches.find(x=>!found(save(),x));
      page=matches.indexOf(next)>=5?1:0;
      go('signals');
    }
    function journal(){
      const s=save(), all=signals.filter(x=>x.fish===fish);
      const have=all.filter(x=>found(s,x)).length;
      const items=all.slice(page*5,page*5+5).map(x=>({
        id:x.id,label:phrase(x),value:found(s,x)?'Logged':tracked(s)===x?'Tracking':x.gear,
        speech:phrase(x)+'. '+(found(s,x)?'Logged.':label(s,x)),
        action(){entry=x;go('discovery')}
      }));
      items.push({id:'page',label:page?'Previous page':'Next page',action(){page=1-page;go('signals')}},
        back('missions','Mission Log'));
      const sub=have+' / '+all.length+' logged · Page '+(page+1)+' of 2';
      return {title:title(fish),sub,items,
        speech:title(fish)+'. '+have+' of '+all.length+' logged. Page '+(page+1)+' of 2.'};
    }
    function discovery(){
      const x=entry,s=save(),done=found(s,x),pin=tracked(s)===x;
      if(done)RT.gallery.inspect({id:x.id,type:x.fish?'fish':'valuable'});
      const name=phrase(x),place=done?x.place:label(s,x);
      const note=done?x.item.note:count(s,x)===2?
        'Cast here again with '+x.gear+'. '+(x.fish?'Wait for the bite and reel in the fish.':'Reel the magnet all the way back.'):
        'Use '+x.gear+' in this water. Two matching casts narrow the search. The next one locks on. You may find it sooner.';
      const items=[];
      if(!done){
        const access=G.kitAccess();
        const canPack=access.ok && !access.recast && s.rods.includes('pro_rod') &&
          (x.fish?s.baits.includes(x.bait):s.tools.includes('heavy_magnet'));
        if(canPack)items.push({label:'Track and equip '+x.gear,action(){
          if(equip(x)){s.tracking=x.id;G.saveTracking();go('missions',{restore:true})}
        }});
        items.push({label:pin?'Stop tracking':'Track this clue',action(){
          s.tracking=pin?'':x.id;G.saveTracking();go('missions',{restore:true});
        }});
      }
      items.push(back('signals',title(fish)));
      return {title:name,sub:place,stats:'<p class="guideNote">'+note+'</p>',speech:name+'. '+place+'. '+note,items};
    }
    return {open,screens:{signals:journal,discovery}};
  }
  return {signals,found,tracked,label,listen,menus};
})();
