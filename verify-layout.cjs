const path = require('node:path');
const fs=require('fs'),vm=require('vm'),assert=require('assert');const {Canvas}=require('skia-canvas');
function setup(w=980,h=650){const cv=new Canvas(w,h),els=new Map(),events=new Map();function el(id){if(!els.has(id))els.set(id,{id,textContent:'',innerHTML:'',style:{},open:false,classList:{add(){},remove(){},toggle(){}},addEventListener(name,f){events.set(id+':'+name,f)},querySelector(){return el(id+':child')},getBoundingClientRect(){return {left:0,top:0,width:w,height:h}},focus(){},setPointerCapture(){},showModal(){this.open=true},close(){this.open=false},parentElement:{getBoundingClientRect(){return {width:w,height:h}}},getContext:()=>cv.getContext('2d')});return els.get(id)}const can=el('game');Object.defineProperty(can,'width',{set:v=>cv.width=v,get:()=>cv.width});Object.defineProperty(can,'height',{set:v=>cv.height=v,get:()=>cv.height});const storage=new Map();let frame;const context={console,document:{getElementById:el,addEventListener(){},activeElement:{tagName:'CANVAS'}},window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},performance:{now:()=>0},devicePixelRatio:1,matchMedia:()=>({matches:false}),AbortController,setTimeout:()=>1,clearTimeout(){},requestAnimationFrame:f=>{frame=f}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname, "engine.js"),'utf8'),context);const run=s=>vm.runInContext(s,context);return {run,cv,events,els,storage}}
function advance(g,t){g.run(`for(let i=0;i<${Math.ceil(t*60)};i++)update(1/60)`)}
function travel(g,id){g.run(`planPath(player,stations.find(s=>s.id==='${id}'))`);let ticks=0;while(g.run('player.path.length')&&ticks<3600){g.run(`(()=>{const p=player.path[0],dx=p.x-player.x,dz=p.z-player.z;if(Math.hypot(dx,dz)<.16){player.path.shift();drag=null;}else drag={startX:0,startY:0,x:(dx-dz)*100,y:(dx+dz)*50};update(1/60)})()`);ticks++}g.run('release()');assert(ticks<3600,'Path stuck '+id);return ticks/60}
const g=setup();
assert.equal(g.run("stations.find(s=>s.id==='proc').x-stations.find(s=>s.id==='source').x"),4.6*2);
assert.equal(g.run("recommendedStation().id"),'source');
assert.equal(g.run("stationAvailable(stations.find(s=>s.id==='gear'))"),false);
g.run("player.cargo='raw';player.count=2");assert.equal(g.run("recommendedStation().id"),'proc');
g.run("player.cargo='part'");assert.equal(g.run("recommendedStation().id"),'pack');
g.run("player.cargo='product'");assert.equal(g.run("recommendedStation().id"),'delivery');
assert.equal(g.run("blocked(stations.find(s=>s.id==='proc2').x,stations.find(s=>s.id==='proc2').z)"),false);
g.run('S.stage=5');assert.equal(g.run("blocked(stations.find(s=>s.id==='proc2').x,stations.find(s=>s.id==='proc2').z)"),true);
g.run('S.stage=10;player.premium=false');assert.equal(g.run('recommendedStation().id'),'paint');
g.run('player.premium=true;S.stage=20');assert.equal(g.run('recommendedStation().id'),'export');
g.run('player.moving=true;player.walkPhase=.5');const p1=g.run('gait(player).swing');g.run('player.walkPhase=2');assert.notEqual(p1,g.run('gait(player).swing'));g.run('player.moving=false');assert.equal(g.run('gait(player).swing'),0);
g.run("S.money=500;save()");const saved=JSON.parse(g.storage.get('shift-walk-factory-v2'));assert.equal(saved.layout,4);assert.equal(saved.state.money,500);
console.log('PASS wider station spacing, cargo-aware destinations, unavailable equipment, hidden-equipment collisions, walking gait and versioned saves');

// Exercise the same next-action control as the browser, including misses and pause.
const flowGame=setup(390,844);
const run=flowGame.run;
function arrive(id) {
  run('action(); for(let i=0;i<900 && player.autoPath;i++) update(1/60)');
  assert.equal(run('player.zone'),id);
  advance(flowGame,.4);
}
arrive('source');
arrive('proc');
run('action()');
assert.equal(run('S.raw'),2);
assert.equal(run('player.count'),0);
advance(flowGame,.47);
run('S.paused=true;action()');
assert.equal(run('S.flow'),0);
run('S.paused=false;action()');
assert.equal(run('S.flow'),1);
assert.equal(run('S.raw+S.parts'),0);
assert.equal(run('player.count'),2);
arrive('pack');
advance(flowGame,.47);
run('action()');
assert.equal(run('S.flow'),2);
assert.equal(run('S.packIn+S.products'),0);
arrive('delivery');
assert.equal(run('S.sold'),2);
assert.equal(run('S.money'),42);
assert.equal(run('S.flow'),0);
console.log('PASS retry, pause, two perfect finishes, conservation and sale reset');

// Check both faces and the two rear corners of the press.
assert.equal(run('machineCells.length'),16);
assert(run('stations.every(st=>machineCells.includes(st.id))'));
for(const [dx,dz,hidden] of [[0,-1,true],[-1.2,0,true],[0,1,false],[1.2,0,false],[-1.3,-1,true],[1.3,1,false]]){
  assert.equal(run(`occludes({x:0,z:0},{x:${dx},z:${dz}})`),hidden);
}
assert.equal(run('robotPose({facingX:0,facingZ:-1,cargo:"part"}).cell'),12);
assert.equal(run('robotPose({facingX:1,facingZ:0}).flip'),true);
assert.equal(run('robotPose({facingX:0,facingZ:1,cargo:"raw"}).cell'),8);
console.log('PASS workshop sprite coverage, rear occlusion and cargo pose');

for(let n=1;n<=8;n++){
  const slots=run(`cargoLayout(${n})`);
  assert.equal(slots.length,n);
  assert.equal(new Set(slots.map(s=>s.x+','+s.y)).size,n);
}
assert.equal(run("cargoKind({cargo:'product',premium:true})"),'painted');
const phone=setup(320,640);
phone.run("Object.assign(player,{x:5.2,z:7.15,zone:'source',cargo:'raw',count:2});updateUI();draw()");
assert.equal(phone.els.get('context-title').textContent,'Materials × 2');
assert.equal(phone.run('edgeTarget.st.id'),'proc');
assert.equal(phone.run('tapDestinationAt(edgeTarget.x,edgeTarget.y).station'),'proc');
phone.run("navigatePlayer(tapDestinationAt(edgeTarget.x,edgeTarget.y));updateUI()");
assert(phone.els.get('act-label').textContent.includes('Processor'));
assert.equal(phone.run('destination().id'),'proc');
console.log('PASS cargo stacks, painted products, mobile destination marker and travel label');
