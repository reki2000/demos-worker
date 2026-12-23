'use strict';
const $=id=>document.getElementById(id),canvas=$('game'),ctx=canvas.getContext('2d',{alpha:false});
const CHAPTERS=['Small Workshop','Town Packing Plant','Automated Factory','Giant Logistics Hub','Global Enterprise'];
const SUBLEVELS=['Opening','Equipment Upgrades','Scaling Up','Efficiency','Mastery'];
const SAVE_KEY='shift-walk-factory-v2';
const MAP_SCALE=2,SPEED_K=MAP_SCALE/1.4,MAP_W=19*MAP_SCALE,MAP_D=16*MAP_SCALE;let terrain=false;
const S={stage:0,flow:0,money:0,total:0,sold:0,stageSold:0,gear:0,quality:0,workers:0,stock:24,raw:0,parts:0,packIn:0,products:0,scrap:0,heat:0,packHeat:0,procProgress:0,secondProgress:0,packProgress:0,time:0,orderCount:0,orderIndex:0,orderTimer:0,orderUrgent:false,chain:0,chainTimer:0,power:0,powerCooldown:0,refillCooldown:0,exports:0,cleaned:0,orders:0,paused:false,sound:false};
const player={id:0,x:4.9*MAP_SCALE,z:5.0*MAP_SCALE,cargo:null,count:0,premium:false,actionTime:0,zone:null,bought:null,paintTime:0,slow:0,moving:false,dir:1};
const actors=[player],spills=[],particles=[],cashFloats=[];
const chapter=()=>Math.floor(S.stage/5),level=()=>S.stage%5;
const unitPrice=()=>Math.round(14*Math.pow(1.6,chapter())*(1+.07*level())*(1+.12*S.quality));
const capacity=()=>Math.min(8,2+Math.floor(S.gear/2)+Math.floor(chapter()/2));
const staffLimit=()=>Math.min(6,2+chapter());
const bufferCap=()=>12+chapter()*4;
const stockCap=()=>30+chapter()*8;
const machineTime=()=>Math.max(.9,1.9/(1+.055*S.gear))/(S.power>0?1.35:1);
const packTime=()=>Math.max(.75,1.3/(1+.045*S.gear))/(S.power>0?1.25:1);
const expansionCost=()=>Math.round(14*Math.pow(1.6,chapter())*(18+level()*7+chapter()*8));
const expansionGoal=()=>10+level()*4+chapter()*5;
const upgradeCost=id=>{const b=14*Math.pow(1.6,chapter());return Math.round(id==='gear'?b*(5+S.gear*3.5):id==='quality'?b*(7+S.quality*4):b*(10+S.workers*9)*(1+S.workers*.18))};
const maxUpgrade=()=>Math.min(10,3+chapter()*2);
const orderGoal=()=>S.orderUrgent?6+chapter()*2:8+chapter()*3;
const orderBonus=()=>unitPrice()*(S.orderUrgent?6+chapter()*2:4+chapter());
const fmt=n=>'$'+Math.floor(n).toLocaleString('en-US');
const stations=[
 {id:'source',name:'Material Yard',x:2.6,z:2.8,color:'#ffae35',icon:'🪵',type:'source'},
 {id:'proc',name:'Processor',x:7.2,z:2.8,color:'#19d4ca',icon:'⚙️',type:'proc'},
 {id:'pack',name:'Packing Bench',x:11.8,z:2.8,color:'#548eff',icon:'📦',type:'pack'},
 {id:'supply',name:'Restock',x:2.6,z:6.4,color:'#44d590',icon:'🚚',type:'utility'},
 {id:'scrap',name:'Scrap Bin',x:2.6,z:10.0,color:'#b5aa8e',icon:'♻',type:'scrap'},
 {id:'recycle',name:'Recycler',x:7.2,z:10.0,color:'#65b799',icon:'♻',type:'recycle'},
 {id:'cool',name:'Cooling',x:7.2,z:6.4,color:'#57c5e8',icon:'❄',type:'utility'},
 {id:'power',name:'Power Boost',x:11.8,z:6.4,color:'#ffb920',icon:'ϟ',type:'utility'},
 {id:'delivery',name:'Delivery',x:11.8,z:13.4,color:'#fd654f',icon:'¥',type:'delivery'},
 {id:'gear',name:'Gear Bench',x:2.6,z:13.4,color:'#b5de76',icon:'🔧',type:'upgrade'},
 {id:'workers',name:'Hiring Desk',x:7.2,z:13.4,color:'#91c6ed',icon:'👷',type:'upgrade'},
 {id:'quality',name:'Quality Lab',x:11.8,z:10.0,color:'#c2a5ee',icon:'◆',type:'upgrade'},
 {id:'expand',name:'Expansion Gate',x:16.4,z:10.0,color:'#bafa66',icon:'↗',type:'upgrade'},
 {id:'proc2',name:'2nd Processor',x:16.4,z:2.8,color:'#19d4ca',icon:'⚙️',type:'proc',unlock:1},
 {id:'paint',name:'Paint Booth',x:16.4,z:6.4,color:'#e4a7c4',icon:'🎨',type:'paint',unlock:2},
 {id:'export',name:'Export Truck',x:16.4,z:13.4,color:'#c6aa71',icon:'🌐',type:'export',unlock:4}
];
for(const st of stations){st.x*=MAP_SCALE;st.z*=MAP_SCALE}
let lastGrowth='',camReset=true,width=900,height=600,tile=24,camX=0,camY=0,drag=null,keys=new Set(),toastTimer,celebrateTimer,audioCtx,saveTimer=0,uiTimer=0,last=performance.now(),accumulator=0,rafId,helpWasPaused=false;
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2400)}
function sound(type){if(!S.sound)return;try{audioCtx??=new(window.AudioContext||window.webkitAudioContext)();audioCtx.resume();const notes=({pickup:[523,784],load:[330,165],perfect:[659,988,1318,1568],miss:[147]})[type]||(type==='expand'?[523,659,784,1047]:type==='cash'?[783,1046]:[440,587]);notes.forEach((f,i)=>{const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.connect(g);g.connect(audioCtx.destination);o.type=type==="load"?"triangle":"sine";o.frequency.value=f;const t=audioCtx.currentTime+i*.07;g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.001,t+.15);o.start(t);o.stop(t+.16)})}catch{}}
function burst(x,z,n=20,colors=['#ffda6b','#bafa66'],large=false){for(let i=0;i<n&&particles.length<400;i++)particles.push({x,z,h:.6,vx:(Math.random()-.5)*(large?7:3),vz:(Math.random()-.5)*(large?7:3),vh:3+Math.random()*6,life:large?2.8:1.5,age:0,color:colors[i%colors.length],size:large?.12:.075})}
function earn(amount,x,z,label){amount=Math.max(0,Math.round(amount));S.money+=amount;S.total+=amount;if(label?.startsWith("Order"))label='ORDER  +'+fmt(amount);cashFloats.push({x,z,text:label||'+'+fmt(amount),age:0});burst(x,z,18);sound('cash')}
function createWorker(id){return {id,x:(7.5+Math.random()*.6)*MAP_SCALE,z:14.8*MAP_SCALE,cargo:null,count:0,premium:false,actionTime:0,zone:null,bought:null,paintTime:0,slow:0,moving:false,dir:1,target:null,wait:0,path:[],planAt:0}}
function save(){try{const state={...S,paused:false,sound:false,procProgress:0,secondProgress:0,packProgress:0};localStorage.setItem(SAVE_KEY,JSON.stringify({version:2,layout:4,state,player:{x:player.x,z:player.z,cargo:player.cargo,count:player.count,premium:player.premium},actors:actors.slice(1).map(a=>({x:a.x,z:a.z,cargo:a.cargo,count:a.count,premium:a.premium}))}));$('save-status').textContent='Saved on this device · No purchases, no ads'}catch{$('save-status').textContent='Saving unavailable · progress resets when you close this page'}}
function load(){try{const data=JSON.parse(localStorage.getItem(SAVE_KEY));if(data?.version!==2)return;const t=data.state;if(!Number.isInteger(t.stage)||t.stage<0||t.stage>24)return;for(const k of Object.keys(S))if(typeof S[k]==='number'&&Number.isFinite(t[k]))S[k]=Math.max(0,t[k]);S.flow=Math.min(2,Math.floor(S.flow));S.stage=Math.min(24,Math.floor(S.stage));S.gear=Math.min(10,Math.floor(S.gear));S.quality=Math.min(10,Math.floor(S.quality));S.workers=Math.min(staffLimit(),Math.floor(S.workers));S.stock=Math.min(stockCap(),S.stock);S.raw=Math.min(bufferCap(),S.raw);S.parts=Math.min(bufferCap(),S.parts);S.packIn=Math.min(bufferCap(),S.packIn);S.products=Math.min(bufferCap(),S.products);S.orderUrgent=!!t.orderUrgent;for(const [a,p] of [[player,data.player]]){if(p&&data.layout===4&&Number.isFinite(p.x)&&Number.isFinite(p.z)){a.x=Math.max(.7,Math.min(MAP_W-.7,p.x));a.z=Math.max(1,Math.min(MAP_D-.4,p.z));a.cargo=['raw','part','product','scrap'].includes(p.cargo)?p.cargo:null;a.count=a.cargo?Math.min(capacity(),Math.max(1,Math.floor(p.count)||1)):0;a.premium=!!p.premium}}
 for(let i=1;i<=S.workers;i++){const a=createWorker(i),p=data.actors?.[i-1];if(p){a.cargo=['raw','part','product'].includes(p.cargo)?p.cargo:null;a.count=a.cargo?Math.min(capacity(),Math.max(1,Math.floor(p.count)||1)):0;a.premium=!!p.premium}actors.push(a)}}catch{}}
function isUnlocked(st){return !st.unlock||chapter()>=st.unlock}
function ensureWalkable(a){if(!blocked(a.x,a.z))return;const x=a.x,z=a.z;for(let radius=.3;radius<4;radius+=.3)for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){if(!blocked(x+dx*radius,z+dz*radius)){a.x=x+dx*radius;a.z=z+dz*radius;a.target=null;a.path=[];return}}a.x=.8;a.z=MAP_D-.5;}
function stationAvailable(st,a=player){if(!isUnlocked(st))return false;if(st.type==='upgrade'){if(st.id==='expand')return S.stage<24&&S.money>=expansionCost()&&S.stageSold>=expansionGoal();return S[st.id]<(st.id==='workers'?staffLimit():maxUpgrade())&&S.money>=upgradeCost(st.id)}if(st.id==='source')return (!a.cargo||a.cargo==='raw')&&a.count<capacity()&&S.stock>0;if(st.type==='proc')return a.cargo==='raw'?S.raw<bufferCap():(!a.cargo||a.cargo==='part')&&a.count<capacity()&&S.parts>0;if(st.id==='pack')return a.cargo==='part'?S.packIn<bufferCap():(!a.cargo||a.cargo==='product')&&!a.premium&&a.count<capacity()&&S.products>0;if(st.id==='delivery'||st.id==='export')return a.cargo==='product'&&a.count>0;if(st.id==='paint')return a.cargo==='product'&&!a.premium;if(st.id==='scrap')return !a.cargo&&S.scrap>0;if(st.id==='recycle')return a.cargo==='scrap';if(st.id==='cool')return S.heat+S.packHeat>8;if(st.id==='supply')return S.refillCooldown===0&&S.stock<stockCap();if(st.id==='power')return S.powerCooldown===0;return false;}
function recommendedStation(){const get=id=>stations.find(st=>st.id===id),closest=ids=>ids.map(get).filter(st=>stationAvailable(st)).sort((a,b)=>Math.hypot(a.x-player.x,a.z+1.55-player.z)-Math.hypot(b.x-player.x,b.z+1.55-player.z))[0]||null;if(player.cargo==='product'){if(!player.premium&&stationAvailable(get('paint')))return get('paint');return chapter()>=4?get('export'):get('delivery')}if(player.cargo==='scrap')return get('recycle');if(player.cargo==='raw'){if(S.heat>82&&stationAvailable(get('cool')))return get('cool');return closest(['proc','proc2'])||(stationAvailable(get('cool'))?get('cool'):stationAvailable(get('power'))?get('power'):null)}if(player.cargo==='part'){if(S.packHeat>82)return get('cool');return stationAvailable(get('pack'))?get('pack'):stationAvailable(get('cool'))?get('cool'):stationAvailable(get('power'))?get('power'):null}if(stationAvailable(get('expand')))return get('expand');if(S.products>0)return get('pack');if(S.parts>0&&chapter()<3)return closest(['proc','proc2']);if(S.heat>82||S.packHeat>82)return get('cool');if(S.stock>0&&S.raw<bufferCap())return get('source');if(!S.stock&&stationAvailable(get('supply')))return get('supply');if(stationAvailable(get('power'))&&S.raw+S.packIn>0)return get('power');if(stationAvailable(get('scrap')))return get('scrap');return null;}
function drawDestinationPin(dest){const p=project(dest.x,dest.z,1.05+Math.sin(S.time*4)*.1),x=Math.max(20,Math.min(width-20,p.x)),y=Math.max(100,Math.min(height-110,p.y)),off=x!==p.x||y!==p.y;ctx.save();ctx.translate(x,y);ctx.rotate(off?Math.atan2(p.y-y,p.x-x)-Math.PI/2:0);poly([{x:-9,y:-8},{x:9,y:-8},{x:0,y:7}],'#a7f3ff','#275a6b');ctx.restore();}
function tapDestinationAt(x,y){
 const edge=edgeTarget;
 if(edge && Math.abs(x-edge.x)<=edge.w/2+4 && Math.abs(y-edge.y)<=22){
   return {x:edge.st.x,z:edge.st.z+1.55,station:edge.st.id};
 }
 const hits=[];for(const st of stations){if(!isUnlocked(st))continue;const label=project(st.x,st.z,4.12),body=project(st.x,st.z,.9),pad=project(st.x,st.z+1.55,.02);ctx.font='700 12px system-ui';const labelWidth=ctx.measureText(st.name).width/2+12;if(Math.abs(x-label.x)<labelWidth&&Math.abs(y-label.y)<13)hits.push({st,score:Math.hypot(x-label.x,y-label.y)});else if(Math.abs(x-body.x)<tile*2.1&&Math.abs(y-body.y)<tile*1.9)hits.push({st,score:Math.hypot(x-body.x,y-body.y)+10});else if(Math.hypot((x-pad.x)/tile,(y-pad.y)/(tile*.5))<1)hits.push({st,score:Math.hypot(x-pad.x,y-pad.y)+5})}if(hits.length){hits.sort((a,b)=>a.score-b.score);const st=hits[0].st;return {x:st.x,z:st.z+1.55,station:st.id}}const sx=(x-width/2-camX)/tile,sy=(y-height*.15-camY)/(tile*.5);return {x:(sx+sy)/2,z:(sy-sx)/2,station:null};}
function navigatePlayer(dest){if(S.paused||!dest)return false;const x=Math.max(.7,Math.min(MAP_W-.5,dest.x)),z=Math.max(1.05,Math.min(MAP_D-.3,dest.z));if(!planPath(player,{x,z:z-1.55})){toast('Cannot move there');return false}player.autoPath=true;const last=player.path[player.path.length-1]||{x,z};player.tapDestination={x:last.x,z:last.z,station:dest.station};player.navStuck=0;return true;}

function nearStation(a){let closest=null,d=1.04;for(const st of stations){const dist=Math.hypot(a.x-st.x,a.z-(st.z+1.55));if(dist<d){d=dist;closest=st}}return closest}
function buyAt(id){if(S.paused)return false;const cap=id==='workers'?staffLimit():maxUpgrade();if(S[id==='gear'?'gear':id==='quality'?'quality':'workers']>=cap)return false;const cost=upgradeCost(id);if(S.money<cost)return false;S.money-=cost;S[id]++;if(id==='workers')actors.push(createWorker(S.workers));sound('buy');burst(player.x,player.z,32,['#bafa66','#8de2ff']);toast(id==='gear'?`Gear Lv.${S.gear}! Carry ${capacity()} / faster movement & processing`:id==='workers'?'A teammate joined! They collect, process, pack and deliver':'Quality up! Every delivery pays more');save();return true}
function expandAt(){if(S.paused||S.stage>=24||S.money<expansionCost()||S.stageSold<expansionGoal())return false;S.money-=expansionCost();S.stage++;for(const a of actors)ensureWalkable(a);S.stageSold=0;S.stock=Math.min(stockCap(),S.stock+8);S.heat=Math.max(0,S.heat-35);S.packHeat=Math.max(0,S.packHeat-35);$('celebrate-sub').textContent=level()===0?'NEW CHAPTER UNLOCKED':'LEVEL '+(level()+1)+' / 5 · EXPANDED';$('celebrate-title').textContent=level()===0?CHAPTERS[chapter()]:SUBLEVELS[level()]+' complete';$('celebrate-detail').textContent=level()===0?['','2nd Processor unlocked!','Paint Booth raises delivery value!','Conveyor now moves parts automatically!','Export Truck gives big bonuses!'][chapter()]:`Unit price ${fmt(unitPrice())} · On to the next level`;$('celebration').classList.add('show');clearTimeout(celebrateTimer);celebrateTimer=setTimeout(()=>$('celebration').classList.remove('show'),2400);burst(player.x,player.z,150,['#bafa66','#ffda6b','#71d9d0','#d5afff'],true);sound('expand');save();return true}
function deliver(a,st,exporting=false){if(a.cargo!=='product'||!a.count)return false;const count=a.count;if(!a.id){S.chain=S.chainTimer>0?Math.min(5,S.chain+1):1;S.chainTimer=22}const bonus=!a.id?1+.05*(S.chain-1)+.25*S.flow:1;earn(unitPrice()*count*(a.premium?1.6:1)*bonus*(exporting?1.35:1),st.x,st.z);if(!a.id)S.flow=0;S.sold+=count;S.stageSold+=count;S.orderCount+=count;if(exporting)S.exports+=count;a.cargo=null;a.count=0;a.premium=false;if(S.orderCount>=orderGoal()){const reward=orderBonus();S.orders++;S.orderIndex++;S.orderCount-=orderGoal();earn(reward,st.x,st.z,'Order complete +'+fmt(reward));toast('Order complete! '+fmt(reward)+' bonus');S.orderUrgent=chapter()>=1&&S.orderIndex%3===2;S.orderTimer=S.orderUrgent?90:0;}return true}
// One timing window per sweep. Production and manual work use the same stock accounting.
const stationById = id => stations.find(s => s.id === id);
let beatStart = 0, retryAt = 0, impactAt = -10;
const ripples = [], flights = [];
function finishUnit(pack) {
  if (pack) {
    if (!S.packIn || S.products >= bufferCap() || S.packHeat >= 92) return false;
    S.packIn--; S.products++; S.packHeat = Math.min(100, S.packHeat + 4);
  } else {
    if (!S.raw || S.parts >= bufferCap() || S.heat >= 92) return false;
    S.raw--; S.parts++; S.heat = Math.min(100, S.heat + 5);
    if ((S.parts + S.sold) % 7 === 0) S.scrap = Math.min(12, S.scrap + 1);
  }
  return true;
}
function workBench() {
  if (player.moving || player.autoPath || !player.dropped || player.cargo) return null;
  const st = stationById(player.zone);
  if (!st || player.dropped !== st.id) return null;
  if (st.id === 'pack' ? S.products || (S.packIn && S.packHeat < 92)
      : S.parts || (S.raw && S.heat < 92)) return st;
  return null;
}
const needle = () => 1 - Math.abs(((S.time - beatStart) / 1.05) % 2 - 1);
function pulse(st, color, big = false) {
  ripples.push({ x:st.x, z:st.z+1.55, color, start:S.time, big });
  if (big) impactAt = S.time;
}
function transfer(st, before, kind) {
  const taking = player.count > before;
  const color=goods[kind].color;

  const sale = !taking && ['delivery','export'].includes(st.id);
  pulse(st, sale ? '#ffdb47' : color, sale);
  if (!sale) sound(taking ? 'pickup' : 'load');
  for(let i=0;i<Math.abs(before-player.count);i++)
    flights.push({x:st.x,z:st.z,taking,kind,start:S.time+i*.045});
  if (taking) burst(player.x,player.z,7,[color,'#ffffff']);
}
function strike(st) {
  if (S.time < retryAt) return;
  const pack = st.id === 'pack', ready = () => pack ? S.products : S.parts;
  const perfect = Math.abs(needle()-.5) <= .14;
  if (perfect) {
    while (ready() < capacity() && finishUnit(pack)) {
      if (pack) S.packProgress = 0;
      else if (st.id === 'proc2') S.secondProgress = 0;
      else S.procProgress = 0;
    }
  } else if (!ready()) {
    retryAt = S.time + .36;
    sound('miss');
    cashFloats.push({x:player.x,z:player.z,text:'Try again',age:0});
    return;
  }
  if (!ready()) return;
  player.dropped = null;
  interact(player,st,.36);
  transfer(st,0,player.cargo);
  if (perfect) {
    S.flow = Math.min(2,S.flow+1);
    pulse(st,'#fff992',true);
    burst(player.x,player.z,26,['#fff596','#51ffef','#ffffff']);
    cashFloats.push({x:player.x,z:player.z,text:'PERFECT  +'+S.flow*25+'%',age:0});
    sound('perfect');
  }
}
function preferred() {
  if (!player.cargo && !player.dropped && player.zone==='pack' && S.packIn && !S.products && S.packHeat<92) return null;
  if (!player.cargo && player.dropped && !workBench()) {
    if (S.heat>=92 || S.packHeat>=92) return stationById('cool');
    if (chapter()>=3 && (S.packIn || S.products)) return stationById('pack');
  }
  return recommendedStation();
}
const upgrades = ['gear','workers','quality','expand'];
for (const id of upgrades) {
  $('visit-'+id).onclick = () => {
    const st = stationById(id);
    if (!S.paused && stationAvailable(st) && navigatePlayer({x:st.x,z:st.z+1.55,station:id})) {
      document.body?.classList.add('panels-off');
      canvas.focus({preventScroll:true});
    }
  };
}
function action() {
  if (S.paused || player.autoPath) return;
  const bench = workBench(), st = preferred();
  if (bench) strike(bench);
  else if (st && player.zone!==st.id) navigatePlayer({x:st.x,z:st.z+1.55,station:st.id});
  updateUI();
}
function showAction() {
  for(const id of upgrades){
    const st=stationById(id), button=$('visit-'+id);
    button.disabled=S.paused||!stationAvailable(st);
    button.textContent=st.name+' · '+labelDetail(st);
  }
  $('wallet').textContent=fmt(S.money); $('stage-label').textContent='SHIFT 0'+(chapter()+1)+' / '+(level()+1);
  $('client').textContent=S.orderUrgent?'RUSH '+Math.ceil(S.orderTimer)+'s':'ORDER'; $('request').textContent=S.orderCount+'/'+orderGoal()+' +'+fmt(orderBonus());
  const bench = workBench(), st = destination();
  $('act').disabled = S.paused || player.autoPath || (!bench && (!st || st.id===player.zone));
  $('beat').style.display = bench ? 'block' : 'none';
  $('act-label').textContent = bench ? (S.time < retryAt ? 'Retry…' : 'Hit the gold zone')
    : player.autoPath ? (st?'→ '+st.name:'Moving…') : st && st.id===player.zone ? 'Working…' : st ? (st.type==='upgrade'?'Buy · ':'→ ')+st.name : 'Stand by';
  $('flow').textContent = S.flow ? 'SALE +'+25*S.flow+'%' : S.chainTimer ? 'CHAIN '+S.chain+' · '+Math.ceil(S.chainTimer)+'s' : 'NEXT MOVE';
  $('quota').textContent = S.stage===24 ? 'MAX' : S.stageSold+' / '+expansionGoal()+' shipped';
  $('quota-bar').style.width = Math.min(100,100*S.stageSold/expansionGoal())+'%';
}
$('act').onclick = () => { action(); canvas.focus({preventScroll:true}); };
window.addEventListener('keydown', e => {
  if(e.code !== 'Space' || S.paused || e.target?.tagName === 'BUTTON') return;
  e.preventDefault();
  if(!e.repeat) action();
});
function interact(a,st,dt){if(!isUnlocked(st))return;const wait=a.id? .3:.35;if(a.moving||a.autoPath){a.actionTime=0;return}a.actionTime+=dt;if(st.type==='upgrade'){if(a.id||a.bought===st.id)return;const allowed=st.id==='expand'?S.stage<24&&S.money>=expansionCost()&&S.stageSold>=expansionGoal():S.money>=upgradeCost(st.id)&&S[st.id]<(st.id==='workers'?staffLimit():maxUpgrade());if(!allowed){a.actionTime=0;return}if(a.actionTime>=1.3){const success=st.id==='expand'?expandAt():buyAt(st.id);if(success)a.bought=st.id;a.actionTime=0}return}
 if(st.id==='paint'){if(a.cargo!=='product'||a.premium){a.paintTime=0;return}a.paintTime+=dt;if(a.paintTime>=2.2){a.premium=true;a.paintTime=0;burst(st.x,st.z,20,['#f2aedd','#c8abff']);if(!a.id)toast('Painted! Delivery value ×1.6')}return}
 if(a.actionTime<wait)return;a.actionTime=0;
 if(st.id==='source'){if(a.cargo&&a.cargo!=='raw')return;const count=Math.min(S.stock,capacity()-a.count);if(count>0){S.stock-=count;a.cargo='raw';a.count+=count;burst(st.x,st.z,4,['#d3b779'])}}
 else if(st.type==='proc'){if(a.cargo==='raw'){const n=Math.min(a.count,bufferCap()-S.raw);S.raw+=n;a.count-=n;if(!a.id&&n){a.dropped=st.id;beatStart=retryAt=S.time};if(!a.count)a.cargo=null}else if(a.dropped!==st.id&&(!a.cargo||a.cargo==='part')&&a.count<capacity()&&S.parts>0){const n=Math.min(capacity()-a.count,S.parts);a.count+=n;S.parts-=n;a.cargo='part'}}
 else if(st.id==='pack'){if(a.cargo==='part'){const n=Math.min(a.count,bufferCap()-S.packIn);S.packIn+=n;a.count-=n;if(!a.id&&n){a.dropped=st.id;beatStart=retryAt=S.time};if(!a.count)a.cargo=null}else if(a.dropped!==st.id&&(!a.cargo||a.cargo==='product')&&!a.premium&&a.count<capacity()&&S.products>0){const n=Math.min(capacity()-a.count,S.products);a.count+=n;S.products-=n;a.cargo='product'}}
 else if(st.id==='delivery'||st.id==='export')deliver(a,st,st.id==='export');
 else if(st.id==='scrap'&&!a.cargo&&S.scrap>0){a.count=Math.min(capacity(),S.scrap);S.scrap-=a.count;a.cargo='scrap'}
 else if(st.id==='recycle'&&a.cargo==='scrap'){earn(unitPrice()*.4*a.count,st.x,st.z);a.count=0;a.cargo=null;if(!a.id)toast('Scrap turned into cash!')}
 else if(st.id==='cool'){const h=S.heat+S.packHeat;S.heat=Math.max(0,S.heat-22);S.packHeat=Math.max(0,S.packHeat-22);if(h>10)burst(st.x,st.z,7,['#94ecff','#fff']);}
 else if(st.id==='supply'&&!S.refillCooldown){S.stock=stockCap();S.refillCooldown=30;burst(st.x,st.z,16,['#bafa66','#e3edc2']);if(!a.id)toast('Materials arrived! Stock refilled')}
 else if(st.id==='power'&&!S.powerCooldown){S.power=18;S.powerCooldown=65;burst(st.x,st.z,26,['#ffd65c','#fff6c9']);if(!a.id)toast('18s of faster processing & packing!')}
}
function blocked(x,z){if(x<.65||x>MAP_W-.4||z<1||z>MAP_D-.2)return true;for(const st of stations){if(!isUnlocked(st))continue;if(x>st.x-1.08&&x<st.x+1.08&&z>st.z-.75&&z<st.z+.73)return true}return false}
function move(a,dx,dz,dt){let n=Math.hypot(dx,dz);if(!n){a.moving=false;return}dx/=n;dz/=n;let speed=3.25*SPEED_K*(1+.045*S.gear)*(a.id?.91:S.flow?1.65:1.28)*(a.slow>0?.55:1)*(a.cargo?.94:1);const distance=a.autoPath?Math.min(n,speed*dt):speed*dt;
 const nx=a.x+dx*distance,nz=a.z+dz*distance;const oldX=a.x,oldZ=a.z;let moved=false;if(!blocked(nx,a.z)){a.x=nx;moved=true}if(!blocked(a.x,nz)){a.z=nz;moved=true}a.moving=moved;if(moved){a.facingX=dx;a.facingZ=dz;a.walkPhase=(a.walkPhase||0)+Math.hypot(a.x-oldX,a.z-oldZ)*3.4;}if(dx+dz!==0)a.dir=dx+dz>0?1:-1;}
const gridStep=.5;
function planPath(a,st){const desired={x:st.x,z:st.z+1.55},sx=Math.round(a.x/gridStep),sz=Math.round(a.z/gridStep),key=(x,z)=>(x+300)*1000+(z+300);let gx=Math.round(desired.x/gridStep),gz=Math.round(desired.z/gridStep);if(blocked(gx*gridStep,gz*gridStep)){let candidate=null;for(let dx=-3;dx<=3;dx++)for(let dz=-3;dz<=3;dz++){const x=gx+dx,z=gz+dz;if(blocked(x*gridStep,z*gridStep))continue;const dist=Math.hypot(x*gridStep-desired.x,z*gridStep-desired.z);if(!candidate||dist<candidate.dist)candidate={x,z,dist}}if(!candidate){a.path=[];return false}gx=candidate.x;gz=candidate.z;desired.x=gx*gridStep;desired.z=gz*gridStep}const start=key(sx,sz),goal=key(gx,gz),queue=[[sx,sz]],prev=new Map([[start,null]]);let found=false;for(let i=0;i<queue.length&&i<14000;i++){const [x,z]=queue[i];if(key(x,z)===goal){found=true;break}for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,nz=z+dz,k=key(nx,nz);if(prev.has(k)||blocked(nx*gridStep,nz*gridStep))continue;prev.set(k,key(x,z));queue.push([nx,nz])}}if(!found){a.path=[];return false}const path=[];let k=goal;while(k!==start&&k){const x=Math.floor(k/1000)-300,z=k%1000-300;path.unshift({x:x*gridStep,z:z*gridStep});k=prev.get(k)}if(!blocked(desired.x,desired.z))path.push(desired);a.path=path;return true;}

function chooseTarget(a){if(a.cargo==='product')return chapter()>=4&&a.id%2===0?'export':'delivery';if(a.cargo==='raw')return chapter()>=1&&a.id%2===0?'proc2':'proc';if(a.cargo==='part')return 'pack';if(S.products>0)return 'pack';if(S.parts>0&&chapter()<3)return chapter()>=1&&a.id%2===0?'proc2':'proc';if(S.raw<bufferCap()&&S.stock>0)return 'source';if(S.heat>65||S.packHeat>65)return 'cool';return 'pack'}
let stockFraction=0,spillClock=0,conveyorClock=0,paintSmoke=0;
function update(dt){if(S.paused)return;S.time+=dt;stockFraction+=dt*(.8+chapter()*.16);if(stockFraction>=1){const n=Math.floor(stockFraction);stockFraction-=n;S.stock=Math.min(stockCap(),S.stock+n)}S.heat=Math.max(0,S.heat-dt*2.25);S.packHeat=Math.max(0,S.packHeat-dt*2.1);S.power=Math.max(0,S.power-dt);S.powerCooldown=Math.max(0,S.powerCooldown-dt);S.refillCooldown=Math.max(0,S.refillCooldown-dt);S.chainTimer=Math.max(0,S.chainTimer-dt);if(S.chainTimer===0)S.chain=0;
 const process=(field,second=false)=>{if(S.raw>0&&S.parts<bufferCap()&&S.heat<92){S[field]+=dt/(machineTime()*(second?1.12:1));if(S[field]>=1){S[field]-=1;finishUnit(false)}}else S[field]=Math.min(.99,S[field])};process('procProgress');if(chapter()>=1)process('secondProgress',true);if(S.packIn>0&&S.products<bufferCap()&&S.packHeat<92){S.packProgress+=dt/packTime();if(S.packProgress>=1){S.packProgress-=1;finishUnit(true)}}
 if(chapter()>=3){conveyorClock+=dt;if(conveyorClock>=.85){conveyorClock=0;if(S.parts>0&&S.packIn<bufferCap()){S.parts--;S.packIn++;}}}
 if(S.orderUrgent){S.orderTimer=Math.max(0,S.orderTimer-dt);if(S.orderTimer===0){S.orderUrgent=false;S.orderCount=0;toast('Rush order ended. Back to regular orders.')}}
 let sx=0,sy=0;if(keys.has('KeyD')||keys.has('ArrowRight'))sx++;if(keys.has('KeyA')||keys.has('ArrowLeft'))sx--;if(keys.has('KeyS')||keys.has('ArrowDown'))sy++;if(keys.has('KeyW')||keys.has('ArrowUp'))sy--;if(drag){const dx=drag.x-drag.startX,dy=drag.y-drag.startY;const len=Math.hypot(dx,dy);if(len>7){sx=dx/len;sy=dy/len}}if(sx||sy){player.autoPath=false;player.path=[];player.tapDestination=null;move(player,(sx+sy*2)/2,(sy*2-sx)/2,dt)}else if(player.autoPath&&!drag){const p=player.path[0];if(p){const dist=Math.hypot(player.x-p.x,player.z-p.z);if(dist<.12){player.path.shift();player.moving=false;}else{const oldX=player.x,oldZ=player.z;move(player,p.x-player.x,p.z-player.z,dt);player.navStuck=Math.hypot(player.x-oldX,player.z-oldZ)<.0001?(player.navStuck||0)+dt:0;if(player.navStuck>1){if(!planPath(player,{x:player.tapDestination.x,z:player.tapDestination.z-1.55})){player.autoPath=false;player.tapDestination=null}player.navStuck=0}}}else{player.autoPath=false;player.tapDestination=null;player.moving=false;}}else move(player,0,0,dt);
 for(const a of actors){a.slow=Math.max(0,a.slow-dt);if(a.id){a.planAt-=dt;const target=chooseTarget(a);if(a.target!==target||a.planAt<=0&&a.path.length===0){a.target=target;a.planAt=2;planPath(a,stations.find(s=>s.id===target))}const p=a.path[0];if(p){const dist=Math.hypot(a.x-p.x,a.z-p.z);if(dist<.15)a.path.shift();else move(a,p.x-a.x,p.z-a.z,dt)}else a.moving=false;}
 const st=nearStation(a);if(st?.id!==a.zone){a.zone=st?.id||null;a.dropped=null;a.actionTime=0;a.paintTime=0;if(a.bought!==a.zone)a.bought=null}if(st){const before=a.count,kind=cargoKind(a);interact(a,st,dt);if(!a.id&&before!==a.count)transfer(st,before,kind||cargoKind(a))}else a.actionTime=0;
 if(!a.id){for(let i=spills.length-1;i>=0;i--){const sp=spills[i];if(Math.hypot(a.x-sp.x,a.z-sp.z)<.55){if(a.moving)a.slow=.6;else{sp.clean+=dt;if(sp.clean>1.1){spills.splice(i,1);S.cleaned++;earn(unitPrice()*.75,sp.x,sp.z,'Cleaning +'+fmt(unitPrice()*.75));toast('Aisle cleaned! Easier to move')}}}}}else for(const sp of spills)if(Math.hypot(a.x-sp.x,a.z-sp.z)<.5)a.slow=.7;}
 spillClock+=dt;if(spillClock>48&&spills.length<3&&S.sold>6){spillClock=0;for(let attempt=0;attempt<20;attempt++){const x=(4+Math.random()*9)*MAP_SCALE,z=(4.6+Math.random()*7.5)*MAP_SCALE;if(!blocked(x,z)&&!stations.some(st=>Math.hypot(x-st.x,z-st.z-1.55)<1)){spills.push({x,z,clean:0});break}}}
 const truckX=(2+(S.time*.45)%15)*MAP_SCALE;if(Math.abs(player.x-truckX)<.5&&Math.abs(player.z-15.3*MAP_SCALE)<.45)player.slow=.5;
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.age+=dt;p.x+=p.vx*dt;p.z+=p.vz*dt;p.h+=p.vh*dt;p.vh-=11*dt;if(p.h<0){p.h=0;p.vh*=-.25}if(p.age>=p.life)particles.splice(i,1)}for(let i=cashFloats.length-1;i>=0;i--){cashFloats[i].age+=dt;if(cashFloats[i].age>1.8)cashFloats.splice(i,1)}saveTimer+=dt;if(saveTimer>5){saveTimer=0;save()}}
function project(x,z,h=0){if(terrain){x*=MAP_SCALE;z*=MAP_SCALE}return {x:width/2+(x-z)*tile+camX,y:height*.15+(x+z)*tile*.5-h*tile+camY}}
function poly(points,color,stroke){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}
function shade(hex,f){const c=parseInt(hex.slice(1),16);return '#'+[c>>16,(c>>8)&255,c&255].map(n=>Math.min(255,Math.max(0,Math.round(n*f))).toString(16).padStart(2,'0')).join('')}
function box(x,z,w,d,h,color,base=0){const a=project(x,z,base+h),b=project(x+w,z,base+h),c=project(x+w,z+d,base+h),dd=project(x,z+d,base+h),bb=project(x+w,z,base),cc=project(x+w,z+d,base),ddd=project(x,z+d,base);poly([b,bb,cc,c],shade(color,.71));poly([dd,c,cc,ddd],shade(color,.88));poly([a,b,c,dd],shade(color,1.1))}
function tileQuad(x,z,w,d,color,h=0){poly([project(x,z,h),project(x+w,z,h),project(x+w,z+d,h),project(x,z+d,h)],color)}
function textAt(text,x,z,h=0,color='#eaf5ed',size=12,weight=600,background=false){const p=project(x,z,h);ctx.font=`${weight} ${size}px system-ui, sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';if(background){const w=ctx.measureText(text).width+13;ctx.fillStyle='#183b40e6';ctx.beginPath();ctx.roundRect(p.x-w/2,p.y-10,w,20,4);ctx.fill()}ctx.fillStyle=color;ctx.fillText(text,p.x,p.y)}
function ring(x,z,r,color,widthLine=2,percent=1){const p=project(x,z,.02);ctx.beginPath();ctx.ellipse(p.x,p.y,r*tile,r*tile*.5,0,0,Math.PI*2*percent);ctx.strokeStyle=color;ctx.lineWidth=widthLine;ctx.stroke()}
function shadow(x,z,w=1){const p=project(x+.18*w,z+.1*w,.015);ctx.fillStyle='#06122743';for(const k of [1,.72,.45]){ctx.beginPath();ctx.ellipse(p.x,p.y,tile*w*k,tile*w*k*.45,0,0,Math.PI*2);ctx.fill()}}
function labelDetail(st){if(!isUnlocked(st))return 'Unlocks in Chapter '+(st.unlock+1);switch(st.id){case 'source':return Math.floor(S.stock)+' pcs';case 'proc':case 'proc2':return 'Raw '+S.raw+' / Parts '+S.parts;case 'pack':return 'Parts '+S.packIn+' / Done '+S.products;case 'gear':return S.gear>=maxUpgrade()?'MAX this chapter':fmt(upgradeCost('gear'))+' · Lv.'+S.gear;case 'workers':return S.workers>=staffLimit()?'Staff cap MAX':fmt(upgradeCost('workers'))+' · '+S.workers+'/'+staffLimit();case 'quality':return S.quality>=maxUpgrade()?'MAX this chapter':fmt(upgradeCost('quality'))+' · Lv.'+S.quality;case 'expand':return S.stage>=24?'All 25 levels done!':fmt(expansionCost())+' · '+S.stageSold+'/'+expansionGoal()+' pcs';case 'cool':return 'Lowers heat';case 'power':return S.power>0?'Boosting '+Math.ceil(S.power)+'s':S.powerCooldown>0?Math.ceil(S.powerCooldown)+'s':'18s boost';case 'supply':return S.refillCooldown>0?Math.ceil(S.refillCooldown)+'s':'Refill stock';case 'scrap':return S.scrap+' pcs';case 'recycle':return 'Sells scrap';case 'paint':return 'Product ×1.6';case 'delivery':return fmt(unitPrice())+' / pc';case 'export':return 'Export pay ×1.35';default:return ''}}
const art = {};
const machineCells = [
  'source','proc','pack','delivery','supply','scrap','recycle','cool',
  'power','gear','workers','quality','expand','proc2','paint','export'
];
function sprite(name,cell,x,y,size,flip=false,anchor=.76){
  const sheet=art[name];
  if(!sheet?.width)return;
  const w=sheet.width/4,h=sheet.height/4;
  ctx.save();
  ctx.translate(x,y);
  if(flip)ctx.scale(-1,1);
  ctx.drawImage(sheet,cell%4*w+1,Math.floor(cell/4)*h+1,w-2,h-2,-size/2,-anchor*size,size,size);
  ctx.restore();
}
function robotPose(a){
  const dx=a.facingX??0,dz=a.facingZ??1;
  const back=dx+dz<-.01;
  const row=(a.cargo?2:0)+(back?1:0);
  const frame=a.moving?Math.floor((a.walkPhase||0)*2/Math.PI)%4:0;
  return {cell:row*4+frame,flip:dx>dz};
}
// The same item art is used in the robot's arms, the HUD and transfers.
const goods={
  raw:{name:'Materials',color:'#ffb54b',side:'#a9591d',top:'#ffe095'},
  part:{name:'Parts',color:'#44dafa',side:'#1974b5',top:'#c2faff'},
  product:{name:'Products',color:'#8eeb69',side:'#378b43',top:'#d9ffab'},
  painted:{name:'Painted',color:'#f994ee',side:'#a145af',top:'#ffd1fb'},
  scrap:{name:'Scrap',color:'#b9bfd1',side:'#606780',top:'#e4e9fa'}
};
const cargoKind=a=>a.premium && a.cargo==='product'?'painted':a.cargo;
function drawItem(c,kind,x,y,w,h){
  const {color,side,top}=goods[kind];
  c.save();
  c.translate(x,y);
  c.scale(w/24,h/18);
  const shape=(fill,...points)=>{
    c.beginPath();
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();c.fillStyle=fill;c.fill();
  };
  const rect=(fill,...args)=>{c.fillStyle=fill;c.fillRect(...args)};
  const dark='#142139';
  if(kind==='part'){
    shape(dark,0,5,5,0,19,0,24,5,24,14,19,18,5,18,0,14);
    shape(side,1,5,23,5,23,13,18,17,6,17,1,13);
    shape(top,1,5,6,1,18,1,23,5,18,11,6,11);
    shape(color,2,6,22,6,18,11,6,11);
    shape(dark,7,6,10,3,15,3,18,6,15,9,10,9);
    rect(color,6,12,12,2);
  }else if(kind==='scrap'){
    shape(dark,0,6,5,1,10,5,14,0,23,4,21,9,24,14,18,18,2,17);
    shape(color,1,7,5,3,9,6,5,13);
    shape(side,5,15,15,2,21,5,14,16);
    shape(top,10,15,20,9,22,13,17,16);
  }else{
    shape(dark,0,4,5,0,24,0,24,14,19,18,0,18);
    shape(top,1,5,6,1,22,1,18,5);
    shape(side,18,5,23,1,23,13,18,17);
    rect(color,1,5,17,12);
    if(kind==='raw'){
      rect(side,3,6,13,10);
      shape(top,3,6,6,6,16,15,13,15);
      shape(color,3,15,13,6,16,6,6,15);
    }else{
      shape('#fffbe2',7,5,12,1,16,1,11,5,11,17,7,17);
      rect(dark,12,11,4,3);
    }
  }
  c.restore();
}
function cargoLayout(n){
  const cols=n<=2?1:2;
  const w=cols===1?.255:.188;
  const h=n===1?.231:n===2?.148:n<=4?.15:.134;
  const reach=n>4?.154:n>1?.055:0;
  return Array.from({length:n},(_,i)=>{
    const row=Math.floor(i/cols);
    const col=i%cols;
    const center=n%2 && cols===2 && i===n-1?w*.5:0;
    return {x:.49-reach-(cols-col)*w+center,y:.728-(row+1)*h,w,h};
  });
}
function drawLoad(a,pose,p,size){
  const items=cargoLayout(a.count);
  const rear=pose.cell>=12;
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.scale(pose.flip?-size:size,size);
  ctx.translate(-.5-(rear?.12:0),-.917-(rear?.072:0));
  // The tray covers the fixed parcel in the carrying pose.
  const left=items[0].x-.022;
  ctx.fillStyle='#17253b';ctx.fillRect(left,.698,.532-left,.064);
  ctx.fillStyle='#a5c6db';ctx.fillRect(left,.714,.532-left,.018);
  ctx.fillStyle='#354760';ctx.fillRect(.258,.493,.231,.21);
  ctx.fillStyle='#68819e';ctx.fillRect(.262,.514,.19,.035);
  ctx.fillStyle='#9eb7cd';ctx.fillRect(.262,.577,.19,.025);
  for(const item of items)drawItem(ctx,cargoKind(a),item.x,item.y,item.w,item.h);
  // Glove wrapped around the near corner.
  ctx.fillStyle='#624739';ctx.beginPath();ctx.roundRect(.459,.596,.092,.108,.038);ctx.fill();
  ctx.fillStyle='#ffeacc';ctx.beginPath();ctx.roundRect(.466,.599,.073,.077,.03);ctx.fill();
  ctx.restore();
}
function destination(){
  return player.tapDestination ? stationById(player.tapDestination.station) : workBench()||preferred();
}
let edgeTarget=null;
function positionEdgeTarget(st){
  edgeTarget=null;
  if(!st||player.zone===st.id)return;
  const p=project(st.x,st.z+1.55),hero=project(player.x,player.z);
  const top=height>480?103:33,bottom=height-(height>480?132:88);
  const label=project(st.x,st.z,4.12);
  if(label.x>=62 && label.x<=width-62 && label.y>=top && label.y<=bottom)return;
  ctx.save();
  ctx.font='bold 12px system-ui';
  const w=ctx.measureText(st.name).width+48;
  const dx=p.x-hero.x,dy=p.y-hero.y;
  const tx=(dx>0?width-w/2-9-hero.x:hero.x-w/2-9)/(Math.abs(dx)||.01);
  const ty=(dy>0?bottom-hero.y:hero.y-top)/(Math.abs(dy)||.01);
  const f=Math.max(0,Math.min(1,tx,ty));
  const x=hero.x+dx*f,y=hero.y+dy*f;
  edgeTarget={x,y,w,st,dx,dy};
  ctx.restore();
}
function drawEdgeTarget(){
  if(!edgeTarget)return;
  const {x,y,w,st,dx,dy}=edgeTarget;
  ctx.save();
  ctx.font='bold 12px system-ui';
  ctx.fillStyle=player.tapDestination?'#7aeeff':'#ffd04d';
  ctx.strokeStyle='#11203a';ctx.lineWidth=2;
  ctx.beginPath();ctx.roundRect(x-w/2,y-17,w,34,17);ctx.fill();ctx.stroke();
  ctx.fillStyle='#132441';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(st.name,x+(dx>0?-11:11),y);
  ctx.translate(x+(dx>0?1:-1)*(w/2-18),y);
  ctx.rotate(Math.atan2(dy,dx));
  ctx.beginPath();ctx.moveTo(9,0);ctx.lineTo(-6,-8);ctx.lineTo(-3,0);ctx.lineTo(-6,8);ctx.fill();
  ctx.restore();
}
function drawActor(a){
  const pose=robotPose(a),p=project(a.x,a.z,gait(a).bob*.6);
  const size=tile*(a.id?2.28:a.count?3.38:2.89);
  sprite('robot',pose.cell,p.x,p.y,size,pose.flip,.917);
  if(a.cargo && a.count)drawLoad(a,pose,p,size);
}
// Compare the foot against the two visible edges, not the centre of the base.
// Behind the far corner either edge may be crossed while walking around it.
function inFront(a,st){
  const dx=a.x-st.x,dz=a.z-st.z;
  if((dx>=1.08 && dz>=-.73) || (dz>=.73 && dx>=-1.08))return true;
  if(dx<=-1.08 || dz<=-.73)return false;
  return dx+dz>=0;
}
function occludes(st,a){
  const dx=a.x-st.x,dz=a.z-st.z;
  return Math.abs(dx-dz)<2.36 && dx+dz>-7.4 && !inFront(a,st);
}
function drawStation(st){
  const p=project(st.x,st.z);
  ctx.save();
  if(occludes(st,player))ctx.globalAlpha=.47;
  sprite('machines',machineCells.indexOf(st.id),p.x,p.y,4.08*tile);
  if(st.type==='proc' && S.raw){
    const progress=st.id==='proc2'?S.secondProgress:S.procProgress;
    light(st.x,st.z+.25,1.12,1.25,'#ff8d26'+(40+Math.floor(170*progress)).toString(16));
  }
  if(st.id==='power' && S.power)light(st.x,st.z,2.2,2,'#77ffff99');
  ctx.restore();
}
function drawWorkshop(){
  const byFoot=(a,b)=>a.x+a.z-b.x-b.z;
  const visible=stations.filter(st=>isUnlocked(st)&&onScreen(st.x,st.z,false,5*tile));
  const truck={x:(2+(S.time*.45)%15)*MAP_SCALE,z:15.35*MAP_SCALE,id:'truck'};
  if(onScreen(truck.x,truck.z,false,5*tile))visible.push(truck);
  visible.sort(byFoot);
  const slots=Array.from({length:visible.length+1},()=>[]);
  for(const st of visible)shadow(st.x,st.z,2.16);
  for(const a of actors.filter(a=>onScreen(a.x,a.z,false,4*tile)).sort(byFoot)){
    shadow(a.x,a.z,.91);
    if(!a.id)ring(a.x,a.z,.65,'#65fff5',2.4);
    const index=visible.findIndex(st=>occludes(st,a));
    slots[index<0?visible.length:index].push(a);
  }
  for(let i=0;i<slots.length;i++){
    slots[i].forEach(drawActor);
    const st=visible[i];
    if(!st)break;
    if(st===truck){
      const p=project(st.x,st.z);
      sprite('machines',15,p.x,p.y,tile*3.9,true);
    }else drawStation(st);
  }
}
function gait(a){const phase=a.walkPhase||0,moving=a.moving;return {swing:moving?Math.sin(phase)*.34:0,bob:moving?Math.abs(Math.sin(phase))*.1:0,fx:a.facingX??.7,fz:a.facingZ??.7}}
function onScreen(x,z,terr,m=160){terrain=terr;const p=project(x,z,0);terrain=false;return p.x>-m&&p.x<width+m&&p.y>-m*1.6&&p.y<height+m}
function light(x,z,h,r,color) {
  const p=project(x,z,h), g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,tile*r);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;
  ctx.fillRect(p.x-tile*r,p.y-tile*r,2*r*tile,2*r*tile);
}
function nightFloor(){
  terrain=false;
  ctx.fillStyle='#142f56';ctx.fillRect(0,0,width,height);
  if(art.harbor?.width){
    const w=Math.max(width+80,height*1.32);
    const y=-height*.045;
    ctx.drawImage(art.harbor,(width-w)/2+Math.sin(camX/1500)*36,y,w,w*.5);
    if(y+w*.5<height){
      const fade=ctx.createLinearGradient(0,y+w*.39,0,y+w*.5);
      fade.addColorStop(0,'#142f5600');fade.addColorStop(1,'#142f56');
      ctx.fillStyle=fade;ctx.fillRect(0,y+w*.39,width,height);
    }
  }
  box(-.13,.87,38.26,31.4,.8,'#1b2f4a',-.83);
  const origin=project(0,1);
  ctx.save();
  ctx.transform(tile,tile*.5,-tile,tile*.5,origin.x,origin.y);
  ctx.beginPath();ctx.rect(0,0,38,31);ctx.clip();
  if(art.floor?.width){
    for(let i=0;i<38;i+=8)for(let j=0;j<31;j+=8){
      const p=project(i+4,j+5);
      if(p.x<-tile*8||p.x>width+tile*8||p.y<-tile*4||p.y>height+tile*4)continue;
      ctx.drawImage(art.floor,i,j,8.025,8.025);
    }
  }
  ctx.restore();
  for(let side=0;side<2;side++){
    const edge=(x,z,w,d,h,c,b)=>side?box(z-1,x+1,d,w,h,c,b):box(x,z,w,d,h,c,b);
    const length=side?31:38;
    edge(0,.92,length,.13,.26,'#172b49',0);
    edge(0,.92,length,.12,.055,'#ffbc51',.26);
    for(let i=.25;i<length;i+=2){
      edge(i,.88,.18,.2,.55,'#2a4668',0);
      edge(i,.88,.18,.2,.1,'#afffff',.55);
    }
  }
  for(let i=0;i<38;i+=.8)tileQuad(i,30.1,.45,.14,'#e8ae50');
  for(const st of stations){
    if(!isUnlocked(st)||!onScreen(st.x,st.z,false,200))continue;
    const {x,z,color}=st;
    light(x,z,.1,3.1,color+'57');
    for(let i=-1.2;i<1.2;i+=.34)tileQuad(x+i,z+1.07,.17,.13,color);
  }
}
function route(next){
  if(S.flow && player.moving){
    for(let i=1;i<=6;i++){
      const k=i*.23;
      light(player.x-player.facingX*k,player.z-player.facingZ*k,.23,.66-i*.06,'#48fff575');
    }
  }
  if(!next&&!player.autoPath)return;
  const points=player.autoPath?player.path:[{x:next.x,z:next.z+1.55}];
  ctx.save();
  ctx.lineWidth=3;ctx.strokeStyle='#ffe379cc';ctx.lineCap='round';
  ctx.setLineDash([3,12]);ctx.lineDashOffset=-S.time*32;
  ctx.beginPath();
  for(const a of [player,...points]){const p=project(a.x,a.z,.04);ctx.lineTo(p.x,p.y)}
  ctx.stroke();ctx.restore();
  if(next){
    light(next.x,next.z+1.55,0,2.1,'#ffca3766');
    const p=project(next.x,next.z+1.55,.72+.1*Math.sin(S.time*6));
    poly([[-11,-9],[0,-3],[11,-9],[11,-3],[0,4],[-11,-3]].map(([x,y])=>({x:x+p.x,y:y+p.y})),'#ffdc4a','#88512d');
  }
}
function effects(){
  for(let i=ripples.length-1;i>=0;i--){
    const f=ripples[i], t=(S.time-f.start)/.53;
    if(t>=1){ripples.splice(i,1);continue}
    ctx.globalAlpha=1-t;
    ring(f.x,f.z,.4+Math.sqrt(t)*(f.big?2.65:1.3),f.color,5*(1-t));
    light(f.x,f.z,.9,2.5,f.color+'89');
  }
  ctx.globalAlpha=1;
  for(let i=flights.length-1;i>=0;i--){
    const f=flights[i], t=(S.time-f.start)/.38;
    if(t>=1){flights.splice(i,1);continue}
    if(t<0)continue;
    const k=f.taking?t:1-t,x=f.x+(player.x-f.x)*k,z=f.z+(player.z-f.z)*k,h=1.05+Math.sin(t*Math.PI)*1.85;
    const q=project(x,z,h),w=tile*.79;
    drawItem(ctx,f.kind,q.x-w/2,q.y-w*.38,w,w*.76);
  }
}
function draw(){
 tile=Math.max(24,Math.min(44,width/26,height/18));
 const kick=Math.max(0,1-(S.time-impactAt)*4);
 const targetX=-(player.x-player.z)*tile,targetY=height*(width>=781?.46:.41)-(player.x+player.z)*tile*.5;
 if(camReset){camX=targetX;camY=targetY;camReset=false}
 else{camX+=(targetX-camX)*.14;camY+=(targetY-camY)*.14+kick*Math.sin(S.time*81)*3}
 nightFloor();
 if(chapter()>=3){const left=stations.find(st=>st.id==='proc'),right=stations.find(st=>st.id==='pack'),x=left.x+1.1,z=left.z-.8,w=right.x-left.x-2.2;box(x,z,w,.6,.15,'#5a7578',.65);for(let n=x+.1;n<x+w;n+=.35)box(n,z,.1,.6,.05,'#a5b9b1',.81);for(let i=0;i<3&&S.parts>0;i++)box(x+((S.time*.6+i*.7)%(w-.3)),z+.08,.26,.28,.15,'#c2dbce',.9)}
 const next=destination();route(next);
 for(const st of stations){if(!isUnlocked(st))continue;const available=stationAvailable(st);ring(st.x,st.z+1.55,.73,available?st.color:'#83948b',available?2:1);if(next?.id===st.id){ring(st.x,st.z+1.55,.96+Math.sin(S.time*4)*.07,player.tapDestination?'#79e9ff':'#f8cb42',4);ring(st.x,st.z+1.55,1.15,player.tapDestination?'#c9f7ff':'#fff4b7',1.5)}if(st.id===player.zone&&player.actionTime>0){ring(st.x,st.z+1.55,.84,'#fbefac',3,Math.min(1,player.actionTime/(st.type==='upgrade'?1.3:.35)))}}
 for(const sp of spills){const p=project(sp.x,sp.z,.02);poly([{x:p.x-10,y:p.y},{x:p.x-4,y:p.y-5},{x:p.x+13,y:p.y-2},{x:p.x+9,y:p.y+6},{x:p.x-5,y:p.y+5}],'#568b9580');if(sp.clean>0)ring(sp.x,sp.z,.5,'#ecffd8',2,sp.clean/1.1)}
 drawWorkshop();
 positionEdgeTarget(next);
 for(const st of stations){if(!isUnlocked(st)||!onScreen(st.x,st.z,false))continue;const focus=next===st;
 const hero=project(player.x,player.z,1.2),tag=project(st.x,st.z,4.12);
 if(cashFloats.some(f=>f.age<1.2 && Math.hypot(f.x-st.x,f.z-st.z)<2.3))continue;
 if(Math.abs(tag.x-hero.x)<tile*1.1+54 && Math.abs(tag.y-hero.y)<tile*1.15+22)continue;
 const labelY=4.12;
 const detail=focus||st.type==='upgrade'||st.type==='proc'||st.id==='pack'||st.id==='source';
 const p=project(st.x,st.z,labelY);
 if(edgeTarget && (focus || (Math.abs(p.x-edgeTarget.x)<edgeTarget.w/2+65 && Math.abs(p.y-edgeTarget.y)<46)))continue;
 if(!focus && (p.x<42 || p.x>width-42 || p.y>height-95))continue;
 const size=width<650?11:13;
 ctx.font='bold '+size+'px system-ui';
 const w=Math.max(ctx.measureText(st.name).width,detail?ctx.measureText(labelDetail(st)).width*.85:0)+20;
 ctx.fillStyle=focus?'#ffcf48':'#0b192ee8';ctx.beginPath();ctx.roundRect(p.x-w/2,p.y-13,w,detail?39:26,8);ctx.fill();
 textAt(st.name,st.x,st.z,labelY,focus?'#15233a':'#f5fbff',size,800);
 if(detail)textAt(labelDetail(st),st.x,st.z,labelY-16/tile,focus?'#513919':'#99d9fa',10,650);
 if((st.type==='proc'&&S.raw)||(st.id==='pack'&&S.packIn)){const p=project(st.x,st.z,4.12+15/tile),pct=st.id==='pack'?S.packProgress:st.id==='proc2'?S.secondProgress:S.procProgress;ctx.fillStyle='#345156';ctx.fillRect(p.x-17,p.y,34,3);ctx.fillStyle=st.id==='pack'?'#9ed5fa':'#bafa66';ctx.fillRect(p.x-17,p.y,34*Math.min(1,pct),3)}}
 if(player.tapDestination){if(!player.tapDestination.station){ring(player.tapDestination.x,player.tapDestination.z,.7,'#79e9ff',3);ring(player.tapDestination.x,player.tapDestination.z,.88,'#c9f7ff',1)}drawDestinationPin(player.tapDestination);}
 effects();for(const p of particles){ctx.globalAlpha=Math.max(0,1-p.age/p.life);const q=project(p.x,p.z,p.h);ctx.fillStyle=p.color;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(p.age*4);ctx.fillRect(-p.size*tile,-p.size*tile,p.size*tile*2,p.size*tile*2);ctx.restore()}ctx.globalAlpha=1;for(const f of cashFloats){const p=project(f.x,f.z,(f.text.startsWith('ORDER')?5.3:4.35)+f.age*1.1);ctx.globalAlpha=Math.max(0,1-f.age/1.8);ctx.font='bold '+(width<650?20:23)+'px system-ui';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#1e3b3a';ctx.strokeText(f.text,p.x,p.y);ctx.fillStyle='#eaff93';ctx.fillText(f.text,p.x,p.y)}ctx.globalAlpha=1;
 if(drag){ctx.beginPath();ctx.arc(drag.startX,drag.startY,42,0,Math.PI*2);ctx.fillStyle='#12364045';ctx.fill();ctx.strokeStyle='#ffffff65';ctx.lineWidth=2;ctx.stroke();const dx=drag.x-drag.startX,dy=drag.y-drag.startY,l=Math.hypot(dx,dy)||1,m=Math.min(33,l);ctx.beginPath();ctx.arc(drag.startX+dx/l*m,drag.startY+dy/l*m,17,0,Math.PI*2);ctx.fillStyle='#ecffc7a8';ctx.fill();}
 drawEdgeTarget();
 if(S.paused){ctx.fillStyle='#10253288';ctx.fillRect(0,0,width,height);ctx.fillStyle='#f0ffe5';ctx.textAlign='center';ctx.font='700 25px system-ui';ctx.fillText('Paused',width/2,height/2)}
}
function context(){const st=stations.find(s=>s.id===player.zone);let title='Head to the Material Yard',detail='Tap a machine or the floor to walk there. Stop on a ring to work.',icon='🧑‍🔧';if(player.cargo==='raw'){title='Carry materials to the Processor';detail='Stop on the Processor ring to load materials.'}else if(player.cargo==='part'){title='Carry parts to the Packing Bench';detail='Pack them into products, then deliver.'}else if(player.cargo==='product'){title=player.premium?'Deliver the painted product':'Take the product to Delivery';detail=chapter()>=2?'Visit the Paint Booth for ×1.6 price. Delivering earns cash.':'Stop on the Delivery ring to sell.'}else if(player.cargo==='scrap'){title='Take scrap to the Recycler';detail='Sell scrap at the green Recycler.'}else if(S.products>0){title='Collect products at the Packing Bench';detail=S.products+' product(s) waiting.'}else if(S.parts>0&&chapter()<3){title='Collect parts at the Processor';detail='Carry '+S.parts+' part(s) to the Packing Bench.'}
 if(st){icon=st.icon;title=st.name;if(!isUnlocked(st))detail='Unlocks in Chapter '+(st.unlock+1)+'. Grow the business at the Expansion Gate.';else if(st.type==='upgrade'){if(st.id==='expand'){detail=S.stage>=24?'All 25 levels done! Keep upgrading gear and staff to earn more.':S.stageSold<expansionGoal()?`Need ${S.stageSold} / ${expansionGoal()} deliveries. Cost ${fmt(expansionCost())}`:S.money<expansionCost()?`Deliveries met. Cost ${fmt(expansionCost())} / ${fmt(expansionCost()-S.money)} short`:player.bought===st.id?'Expanded. Leave the ring, then return for the next level.':'Stand here 1.3s to expand · '+fmt(expansionCost())}else{const max=st.id==='workers'?staffLimit():maxUpgrade();detail=S[st.id]>=max?'Cap reached for this chapter. More room next chapter.':S.money<upgradeCost(st.id)?`Cost ${fmt(upgradeCost(st.id))} · ${fmt(upgradeCost(st.id)-S.money)} short`:player.bought===st.id?'Purchased. Leave the ring before buying again.':`Stand here 1.3s to buy · ${fmt(upgradeCost(st.id))}`}}
 else if(st.id==='source')detail=S.stock?'Stop to collect materials. Carry up to '+capacity()+' at a time.':'Out of materials. Visit the green Restock to refill.';else if(st.type==='proc')detail=player.cargo==='raw'?'Stop to load materials.':S.parts?'Stop to take finished parts.':'Waiting. Raw '+S.raw+' · Heat '+Math.floor(S.heat)+'%';else if(st.id==='pack')detail=player.cargo==='part'?'Stop to load parts.':S.products?'Stop to take finished products.':'Waiting. Parts '+S.packIn;else if(st.id==='delivery')detail=player.cargo==='product'?'Stop to sell · '+fmt(unitPrice())+' / pc':'Bring finished products here. Raw materials and parts do not sell.';else if(st.id==='cool')detail='Lowers heat of both machines while you stand here.';else if(st.id==='power')detail=S.powerCooldown>0?'Next boost in '+Math.ceil(S.powerCooldown)+'s':'Stop to speed up processing & packing for 18s.';else if(st.id==='supply')detail=S.refillCooldown>0?'Next restock in '+Math.ceil(S.refillCooldown)+'s':'Stop to refill material stock.';else if(st.id==='paint')detail=player.cargo==='product'&&!player.premium?'Stand here 2.2s to paint · delivery value ×1.6':'Bring a finished product to raise its price with paint.';else if(st.id==='scrap')detail=S.scrap+' scrap from processing. Stop here empty-handed to collect.';else if(st.id==='recycle')detail='Stop here with scrap to turn it into cash.';else if(st.id==='export')detail='Exporting products pays ×1.35. Stacks with paint.';}
 for(const sp of spills)if(Math.hypot(player.x-sp.x,player.z-sp.z)<.55){title='Clean the aisle';detail='Stop on a puddle to clean it in 1.1s. Restores speed and pays a reward.';icon='🧹'}if(!st && preferred()){title='Head to '+preferred().name;detail='Follow the trail or press Space to walk there.'}
 if(player.cargo){
    const item=goods[cargoKind(player)];
    title=item.name+' × '+player.count;
    if(st?.type!=='upgrade')detail=player.count+' of '+capacity()+' slots used';
  }
  if(workBench()){title='Finish & collect';detail='Tap in gold to finish a batch instantly. Outside gold, collect ready items.'}showAction();$('context-title').textContent=title;$('context-detail').textContent=detail;$('context-icon').textContent=icon;const hold=st?.type==='upgrade'?player.actionTime/1.3:st?.id==='paint'?player.paintTime/2.2:0;$('hold-bar').style.width=Math.min(100,hold*100)+'%';const load=$('cargo');
  load.textContent=player.cargo?'Capacity '+capacity():'Empty · cap '+capacity();
  const kind=cargoKind(player);
  $('context-title').style.color=kind?goods[kind].color:'';
  $('load-icon').hidden=!kind;
  if(kind && $('load-icon').tagName==='CANVAS'){
    const c=$('load-icon').getContext('2d');
    c.clearRect(0,0,80,64);
    drawItem(c,kind,2,3,76,57);
  }
}
function updateUI(){$('money').textContent=fmt(S.money);$('income').textContent='Total earned '+fmt(S.total);$('level').textContent=(chapter()+1)+' − '+(level()+1);$('level-name').textContent=CHAPTERS[chapter()]+' · '+SUBLEVELS[level()];$('world-title').textContent=CHAPTERS[chapter()];$('chapter-sub').textContent=`CHAPTER 0${chapter()+1} / 05 · LEVEL ${level()+1} / 5`;$('delivered').textContent=S.sold.toLocaleString()+' pcs';$('unit-price').textContent='1 pc '+fmt(unitPrice())+(S.chain>1?' · Chain ×'+(1+.05*(S.chain-1)).toFixed(2):'');$('order-title').textContent=S.orderUrgent?'Rush Bulk Order':S.orderIndex%2?'Order from a Local Shop':'Order from Town Shop';$('order-count').textContent=S.orderCount+' / '+orderGoal()+' pcs';$('order-reward').textContent='Bonus '+fmt(orderBonus());$('order-bar').style.width=Math.min(100,S.orderCount/orderGoal()*100)+'%';$('order-time').textContent=S.orderUrgent?Math.ceil(S.orderTimer)+'s left. Failing costs nothing.':'Deliveries count toward the order. No deadline.';$('stock').textContent=Math.floor(S.stock)+' / '+stockCap();$('process-stock').textContent=S.raw+' / '+S.parts;$('pack-stock').textContent=S.packIn+' / '+S.products;$('staff-count').textContent=S.workers+' / '+staffLimit()+' staff';$('gear-level').textContent=capacity()+' pcs / Lv.'+S.gear;$('heat').textContent=Math.floor(S.heat)+'% / Pack '+Math.floor(S.packHeat)+'%';$('event-text').textContent=S.heat>80||S.packHeat>80?'Machines overheating! Go to Cooling.':S.power>0?'Power Boost active! '+Math.ceil(S.power)+'s left.':chapter()>=3?'The conveyor is carrying parts to the Packing Bench.':S.scrap>0?S.scrap+' scrap waiting. Collect and recycle it for side income.':'Gear raises carry capacity. Staff use the same equipment.';$('expand-cost').textContent=S.stage===24?'All levels done':fmt(expansionCost());$('expand-bar').style.width=(S.stage===24?100:Math.min(100,S.money/expansionCost()*100))+'%';$('expand-goal').innerHTML=S.stage===24?'All 25 levels complete!<br>Take on the world\'s orders.':`Delivered ${S.stageSold} / ${expansionGoal()} this level<br>Head to the Expansion Gate at bottom right.`;const growthHtml=CHAPTERS.map((name,c)=>`<div class="chapter ${c===chapter()?'current':c<chapter()?'done':''}"><span class="chapter-num">${c<chapter()?'✓':c+1}</span><span class="chapter-name">${name}</span><div class="nodes">${Array.from({length:5},(_,l)=>`<i class="node ${c*5+l<S.stage?'done':c*5+l===S.stage?'current':''}" title="${c+1}-${l+1} ${SUBLEVELS[l]}"></i>`).join('')}</div></div>`).join('');if(growthHtml!==lastGrowth){lastGrowth=growthHtml;$('growth').innerHTML=growthHtml}$('pause').textContent=S.paused?'Resume':'Pause';context();}
function resize(){const r=canvas.parentElement.getBoundingClientRect();width=Math.max(280,r.width);height=Math.max(360,r.height);const ratio=Math.min(1.5,devicePixelRatio||1);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);camReset=true;}
function release(cancelNavigation=true){drag=null;keys.clear();player.moving=false;if(cancelNavigation===true){player.autoPath=false;player.path=[];player.tapDestination=null}}
canvas.addEventListener('pointerdown',e=>{if(S.paused||e.button!==0)return;e.preventDefault();release(true);canvas.focus({preventScroll:true});const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;drag={id:e.pointerId,startX:x,startY:y,x,y,didDrag:false,tapDest:tapDestinationAt(x,y)};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;const r=canvas.getBoundingClientRect();drag.x=e.clientX-r.left;drag.y=e.clientY-r.top;if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>7)drag.didDrag=true;e.preventDefault()});
canvas.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==undefined&&drag.id!==e.pointerId)return;const dest=drag.tapDest,tap=!drag.didDrag;release(false);if(tap)navigatePlayer(dest)});
canvas.addEventListener('pointercancel',()=>release(true));canvas.addEventListener('lostpointercapture',()=>{if(drag)release(true)});window.addEventListener('blur',()=>release(true));window.addEventListener('resize',resize);

const movementKeys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];window.addEventListener('keydown',e=>{if(movementKeys.includes(e.code)&&!$('help-dialog').open){e.preventDefault();if(!S.paused){player.autoPath=false;player.path=[];player.tapDestination=null;keys.add(e.code)}}});window.addEventListener('keyup',e=>keys.delete(e.code));document.addEventListener('visibilitychange',()=>{release();last=performance.now();save()});window.addEventListener('pagehide',save);
$('panels').onclick=()=>document.body?.classList.toggle('panels-off');document.body?.classList.add('panels-off');$('pause').onclick=()=>{S.paused=!S.paused;release();updateUI()};$('sound').onclick=()=>{S.sound=!S.sound;$('sound').textContent='Sound '+(S.sound?'ON':'OFF');sound('buy')};$('help').onclick=()=>{helpWasPaused=S.paused;S.paused=true;release();$('help-dialog').showModal();updateUI()};$('close-help').onclick=()=>$('help-dialog').close();$('help-dialog').addEventListener('close',()=>{S.paused=helpWasPaused;release();updateUI()});
function frame(now){const elapsed=Math.min(.1,Math.max(0,(now-last)/1000));last=now;accumulator+=elapsed;while(accumulator>=1/60){update(1/60);accumulator-=1/60}uiTimer+=elapsed;if(uiTimer>.08){uiTimer=0;updateUI()}if(workBench())$('needle').style.left=100*needle()+'%';draw();rafId=requestAnimationFrame(frame)}
if(typeof Image!=='undefined'){
  for(const name of ['robot','machines','harbor','floor']){
    const image=new Image();
    image.onload=()=>{art[name]=image};
    image.src=typeof embeddedArt!=='undefined'?embeddedArt[name]:'art/'+name+'.webp';
  }
}
load();for(const a of actors)ensureWalkable(a);resize();updateUI();requestAnimationFrame(frame);
const lifecycle=new AbortController();if(document.modelContext?.registerTool){try{Promise.resolve(document.modelContext.registerTool({name:'read_workshop',description:'Read the current factory funds, materials, character cargo and 25-level progress.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true},execute:()=>({stage:S.stage+1,chapter:chapter()+1,level:level()+1,money:S.money,stock:S.stock,raw:S.raw,parts:S.parts,products:S.products,workers:S.workers,character:{x:player.x,z:player.z,cargo:player.cargo,count:player.count},expansion:{cost:expansionCost(),quota:expansionGoal(),delivered:S.stageSold}})},{signal:lifecycle.signal})).catch(()=>{})}catch{}}window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
