/* 해적선 항해 공통 엔진: 바다, 섬, 배, 대포, 보물, 지도, 입력. 모드는 PirateGame.run(mode)로 시작한다. */
(function(){
'use strict';
const WORLD=3600,TAU=Math.PI*2;
const rnd=(a,b)=>a+Math.random()*(b-a);
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const hash=(x,y)=>{const s=Math.sin(x*12.9898+y*78.233)*43758.5453;return s-Math.floor(s)};
const fmtTime=(s,dec)=>{s=Math.max(0,s);const m=Math.floor(s/60),r=s-m*60;return m+':'+(dec?r.toFixed(1).padStart(4,'0'):String(Math.floor(r)).padStart(2,'0'))};

let ctx=null,S=null,T=0,AC=null,W=0,H=0,DPR=1,shake=0,mode=null,running=false,paused=false,best=null;
const keys={};
const $=id=>document.getElementById(id);

/* ---------- 소리 ---------- */
function boom(vol){if(!AC)return;try{const len=AC.sampleRate*.4|0,b=AC.createBuffer(1,len,AC.sampleRate),d=b.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=b;f.type='lowpass';f.frequency.value=500;g.gain.value=vol;
  s.connect(f).connect(g).connect(AC.destination);s.start()}catch(e){}}
function ding(hi){if(!AC)return;try{const o=AC.createOscillator(),g=AC.createGain(),t=AC.currentTime;o.type='triangle';
  o.frequency.setValueAtTime(hi?660:880,t);o.frequency.exponentialRampToValueAtTime(hi?990:1500,t+.12);
  g.gain.setValueAtTime(.15,t);g.gain.exponentialRampToValueAtTime(.001,t+.3);o.connect(g).connect(AC.destination);o.start(t);o.stop(t+.3)}catch(e){}}

/* ---------- 세계 ---------- */
function makeIslands(){
  const arr=[];let t=0;
  while(arr.length<16&&t<900){t++;
    const r=rnd(70,180),x=rnd(r+150,WORLD-r-150),y=rnd(r+150,WORLD-r-150);
    if(Math.hypot(x-WORLD/2,y-WORLD/2)<r+320)continue;
    if(arr.some(i=>Math.hypot(i.x-x,i.y-y)<i.r+r+190))continue;
    const pts=[],n=16,s=Math.random()*10;
    for(let k=0;k<n;k++){const a=k/n*TAU;pts.push(r*(.86+.1*Math.sin(a*3+s)+.06*Math.sin(a*5+s*2)))}
    const palms=[];for(let k=0;k<Math.round(r/40);k++){const a=rnd(0,TAU),d=rnd(0,r*.42);palms.push({x:Math.cos(a)*d,y:Math.sin(a)*d,a:rnd(0,TAU)})}
    arr.push({x,y,r,pts,palms});
  }
  return arr;
}
const isFree=(x,y,m)=>!S.islands.some(i=>Math.hypot(i.x-x,i.y-y)<i.r+m);
function freeSpot(minP){
  for(let t=0;t<200;t++){const x=rnd(120,WORLD-120),y=rnd(120,WORLD-120);
    if(!isFree(x,y,60))continue;
    if(S.player&&Math.hypot(S.player.x-x,S.player.y-y)<minP)continue;
    return {x,y}}
  return {x:rnd(100,WORLD-100),y:rnd(100,WORLD-100)};
}
function spawnLoot(x,y,kind,ttl){
  if(x==null){const p=freeSpot(250);x=p.x;y=p.y}
  const rc=mode.loot?mode.loot.repair:0;
  S.loot.push({x,y,kind:kind||(Math.random()<rc?'repair':'chest'),bob:rnd(0,TAU),ttl:ttl==null?null:ttl});
}
function spawnEnemy(){
  let p=null;
  for(let t=0;t<60&&!p;t++){const a=rnd(0,TAU),d=rnd(800,1100),x=S.player.x+Math.cos(a)*d,y=S.player.y+Math.sin(a)*d;
    if(x<100||y<100||x>WORLD-100||y>WORLD-100)continue;
    if(isFree(x,y,70))p={x,y}}
  if(!p)p=freeSpot(700);
  const lvl=Math.min(6,Math.floor(S.t/50)),hp=3+Math.floor(lvl/2);
  S.enemies.push({x:p.x,y:p.y,a:rnd(0,TAU),v:60,hp,maxHp:hp,cool:rnd(1.5,3),spd:100+lvl*9});
}
function newGame(){
  S={t:0,gold:0,sunk:0,chests:0,bigs:0,bumps:0,islands:makeIslands(),enemies:[],balls:[],fx:[],wake:[],loot:[],
     spawnT:4,hitT:0,slowT:0,hurt:0,started:false,wind:{a:rnd(0,TAU),target:0,chg:0},player:null};
  S.player={x:WORLD/2,y:WORLD/2,a:-Math.PI/2,v:0,hp:100,cool:0};
  if(mode.loot)for(let i=0;i<mode.loot.count;i++)spawnLoot();
  if(mode.init)mode.init(S,G);
}

/* ---------- 효과 ---------- */
function puff(x,y,type,n){for(let k=0;k<n;k++){const l=rnd(.35,.9);S.fx.push({x,y,vx:rnd(-50,50),vy:rnd(-50,50),life:l,max:l,type,r:type==='smoke'?rnd(5,9):rnd(2,5)})}}
function floatTxt(x,y,text,col){S.fx.push({x,y,vx:0,vy:-40,life:1.2,max:1.2,type:'text',text,col})}
let msgT=0;
function msg(t,sticky){const m=$('msg');m.textContent=t;m.style.opacity=t?1:0;clearTimeout(msgT);if(t&&!sticky)msgT=setTimeout(()=>m.style.opacity=0,1600)}

/* ---------- 갱신 ---------- */
function fire(s,side,isP){
  const n=isP?3:2,sp=isP?430:340,pa=s.a+side*Math.PI/2;
  for(let k=0;k<n;k++){const off=(k-(n-1)/2)*13,bx=s.x+Math.cos(s.a)*off+Math.cos(pa)*15,by=s.y+Math.sin(s.a)*off+Math.sin(pa)*15,sp2=rnd(-.06,.06);
    S.balls.push({x:bx,y:by,vx:Math.cos(pa+sp2)*sp+Math.cos(s.a)*s.v,vy:Math.sin(pa+sp2)*sp+Math.sin(s.a)*s.v,life:isP?1:.95,p:isP});
    puff(bx,by,'smoke',2)}
}
function moveShip(s,dt,isP){
  s.x+=Math.cos(s.a)*s.v*dt;s.y+=Math.sin(s.a)*s.v*dt;
  s.x=Math.max(30,Math.min(WORLD-30,s.x));s.y=Math.max(30,Math.min(WORLD-30,s.y));
  for(const i of S.islands){const dx=s.x-i.x,dy=s.y-i.y,d=Math.hypot(dx,dy)||1,min=i.r*.95+16;
    if(d<min){s.x=i.x+dx/d*min;s.y=i.y+dy/d*min;
      if(isP&&running&&s.v>50&&S.hitT<=0){const dmg=mode.islandDamage==null?8:mode.islandDamage;
        s.hp-=dmg;S.hitT=1;S.bumps++;if(dmg)S.hurt=.4;S.slowT=mode.islandSlow||0;shake=7;msg(mode.islandMsg||'암초에 부딪혔다!');boom(.2)}
      s.v*=.5}}
  if(s.v>25&&Math.random()<1-Math.pow(.0001,dt*3))S.wake.push({x:s.x-Math.cos(s.a)*24+rnd(-3,3),y:s.y-Math.sin(s.a)*24+rnd(-3,3),life:1.4,r:rnd(3,6)});
}
function step(dt){
  S.t+=dt;T+=dt;const p=S.player,w=S.wind;
  w.chg-=dt;if(w.chg<=0){w.target=w.a+rnd(-1.3,1.3);w.chg=rnd(12,22)}
  w.a+=angDiff(w.a,w.target)*dt*.3;
  S.hitT-=dt;S.slowT=Math.max(0,S.slowT-dt);S.hurt=Math.max(0,S.hurt-dt);shake=Math.max(0,shake-dt*20);

  const turn=(keys.right?1:0)-(keys.left?1:0);
  p.a+=turn*dt*(.9+1.3*Math.min(1,p.v/100));
  let maxV=150+55*Math.cos(angDiff(p.a,w.a));if(S.slowT>0)maxV*=.45;
  if(keys.up)p.v+=110*dt;else p.v-=30*dt;
  if(keys.down)p.v-=160*dt;
  if(p.v>maxV)p.v-=Math.min(p.v-maxV,140*dt);
  p.v=Math.max(0,p.v);
  moveShip(p,dt,true);
  p.cool=Math.max(0,p.cool-dt);
  if(mode.cannons&&keys.fire&&p.cool<=0){fire(p,1,true);fire(p,-1,true);p.cool=1.1;boom(.45);shake=Math.max(shake,3)}

  if(mode.enemies){
    const target=Math.min(7,1+Math.floor(S.t/35));
    S.spawnT-=dt;if(S.enemies.length<target&&S.spawnT<=0){spawnEnemy();S.spawnT=6;if(S.enemies.length===1&&S.sunk===0)msg('적 해적선 출현!')}
    for(const e of S.enemies){
      const dx=p.x-e.x,dy=p.y-e.y,d=Math.hypot(dx,dy),toP=Math.atan2(dy,dx),rel=angDiff(e.a,toP);
      let want=d>320?toP:toP-(rel>0?1:-1)*Math.PI/2;
      const ax=e.x+Math.cos(e.a)*110,ay=e.y+Math.sin(e.a)*110;
      for(const i of S.islands)if(Math.hypot(ax-i.x,ay-i.y)<i.r+45){const ai=Math.atan2(i.y-e.y,i.x-e.x);want=e.a+(angDiff(e.a,ai)>0?-1.4:1.4);break}
      e.a+=Math.max(-1,Math.min(1,angDiff(e.a,want)*2))*1.3*dt;
      e.v+=((d<220?e.spd*.6:e.spd)-e.v)*dt*.8;
      moveShip(e,dt,false);
      e.cool-=dt;
      if(d<380&&e.cool<=0&&Math.abs(Math.abs(rel)-Math.PI/2)<.45){fire(e,rel>0?1:-1,false);e.cool=rnd(2,3.2);boom(.22)}
    }
    const ships=[p,...S.enemies];
    for(let i=0;i<ships.length;i++)for(let j=i+1;j<ships.length;j++){const a=ships[i],b=ships[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
      if(d<44){const push=(44-d)/2;a.x-=dx/d*push;a.y-=dy/d*push;b.x+=dx/d*push;b.y+=dy/d*push;a.v*=.9;b.v*=.9}}
  }

  for(const b of S.balls){
    b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;
    if(b.life<=0){b.dead=1;puff(b.x,b.y,'splash',6);continue}
    if(S.islands.some(i=>Math.hypot(b.x-i.x,b.y-i.y)<i.r*.9)){b.dead=1;puff(b.x,b.y,'sand',6);continue}
    if(b.p){for(const e of S.enemies)if(e.hp>0&&Math.hypot(b.x-e.x,b.y-e.y)<24){e.hp--;b.dead=1;puff(b.x,b.y,'fire',10);puff(b.x,b.y,'smoke',4);boom(.3);break}}
    else if(Math.hypot(b.x-p.x,b.y-p.y)<22){p.hp-=9;b.dead=1;S.hurt=.4;shake=8;puff(b.x,b.y,'fire',10);boom(.35)}
  }
  S.balls=S.balls.filter(b=>!b.dead);
  S.enemies=S.enemies.filter(e=>{if(e.hp>0)return true;
    S.sunk++;S.gold+=50;puff(e.x,e.y,'fire',24);puff(e.x,e.y,'smoke',14);puff(e.x,e.y,'splash',14);boom(.6);
    floatTxt(e.x,e.y-30,'격침! +50','#ffd36b');spawnLoot(e.x+20,e.y,'chest');if(Math.random()<.5)spawnLoot(e.x-20,e.y+10,'repair');return false});

  for(const l of S.loot){l.bob+=dt*2;
    if(l.ttl!=null){l.ttl-=dt;if(l.ttl<=0){l.got=1;puff(l.x,l.y,'splash',8);continue}}
    if(Math.hypot(l.x-p.x,l.y-p.y)<(l.kind==='big'?42:34)){l.got=1;
      if(l.kind==='chest'){const g=10+Math.floor(Math.random()*4)*10;S.gold+=g;S.chests++;floatTxt(l.x,l.y-20,'+'+g+' 금화','#ffd36b');ding(false)}
      else if(l.kind==='big'){S.gold+=100;S.bigs++;floatTxt(l.x,l.y-26,'큰 보물! +100','#ffe27a');puff(l.x,l.y,'sand',16);ding(false);setTimeout(()=>ding(true),120)}
      else{p.hp=Math.min(100,p.hp+25);floatTxt(l.x,l.y-20,'수리 +25','#8ff09a');ding(true)}}}
  S.loot=S.loot.filter(l=>!l.got);
  if(mode.loot&&S.loot.filter(l=>l.kind!=='big').length<mode.loot.count)spawnLoot();

  for(const f of S.fx){f.x+=f.vx*dt;f.y+=f.vy*dt;f.vx*=.95;f.vy*=.95;f.life-=dt}
  S.fx=S.fx.filter(f=>f.life>0);
  for(const k of S.wake)k.life-=dt;S.wake=S.wake.filter(k=>k.life>0);

  if(mode.update)mode.update(S,G,dt);
  if(running&&p.hp<=0){p.hp=0;end('sunk')}
}

/* ---------- 그리기 ---------- */
function smoothPath(i,sc){
  const n=i.pts.length,P=i.pts.map((r,k)=>{const a=k/n*TAU;return[i.x+Math.cos(a)*r*sc,i.y+Math.sin(a)*r*sc]});
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];ctx.beginPath();let m=mid(P[n-1],P[0]);ctx.moveTo(m[0],m[1]);
  for(let k=0;k<n;k++){m=mid(P[k],P[(k+1)%n]);ctx.quadraticCurveTo(P[k][0],P[k][1],m[0],m[1])}ctx.closePath();
}
function drawIsland(i){
  smoothPath(i,1.32);ctx.fillStyle='rgba(110,225,215,.28)';ctx.fill();
  smoothPath(i,1.13);ctx.fillStyle='rgba(165,240,222,.5)';ctx.fill();
  smoothPath(i,1);ctx.fillStyle='#f0cf7c';ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#d6a957';ctx.stroke();
  smoothPath(i,.7);ctx.fillStyle='#5fae47';ctx.fill();
  smoothPath(i,.5);ctx.fillStyle='#4b973a';ctx.fill();
  ctx.lineCap='round';
  for(const p of i.palms){const x=i.x+p.x,y=i.y+p.y;
    ctx.fillStyle='rgba(20,60,20,.3)';ctx.beginPath();ctx.arc(x+5,y+6,16,0,TAU);ctx.fill();
    ctx.lineWidth=6;ctx.strokeStyle='#2e7a2a';ctx.beginPath();
    for(let k=0;k<5;k++){const a=p.a+k*TAU/5;ctx.moveTo(x,y);ctx.quadraticCurveTo(x+Math.cos(a+.3)*12,y+Math.sin(a+.3)*12,x+Math.cos(a)*21,y+Math.sin(a)*21)}ctx.stroke();
    ctx.fillStyle='#7a4a22';ctx.beginPath();ctx.arc(x,y,4,0,TAU);ctx.fill()}
}
function hull(){ctx.beginPath();ctx.moveTo(32,0);ctx.bezierCurveTo(22,-12,0,-14,-24,-11);ctx.lineTo(-27,0);ctx.lineTo(-24,11);ctx.bezierCurveTo(0,14,22,12,32,0);ctx.closePath()}
function drawShip(s,isP){
  ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.a);
  ctx.save();ctx.translate(3,6);hull();ctx.fillStyle='rgba(0,40,50,.35)';ctx.fill();ctx.restore();
  hull();ctx.fillStyle=isP?'#7a4522':'#4a3426';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#2b170a';ctx.stroke();
  ctx.save();ctx.scale(.78,.66);hull();ctx.fillStyle=isP?'#b9824a':'#8c6a4c';ctx.fill();ctx.restore();
  ctx.strokeStyle='rgba(60,30,10,.35)';ctx.lineWidth=1;ctx.beginPath();for(const y of[-4,0,4]){ctx.moveTo(-17,y);ctx.lineTo(19,y)}ctx.stroke();
  ctx.fillStyle='#1e1e1e';for(const x of[-12,-2,8]){ctx.fillRect(x,-15,5,4);ctx.fillRect(x,11,5,4)}
  const fw=Math.sin(T*9+s.x*.1)*2;
  ctx.fillStyle=isP?'#141414':'#7a1010';ctx.beginPath();ctx.moveTo(-25,-4);ctx.quadraticCurveTo(-31,-4+fw,-38,-3+fw);ctx.lineTo(-38,4+fw);ctx.quadraticCurveTo(-31,4+fw,-25,4);ctx.fill();
  if(isP){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(-32,fw*.6,1.8,0,TAU);ctx.fill()}
  const bulge=4+Math.min(8,s.v/20);
  for(const[m,h]of[[11,15],[-7,18]]){
    ctx.beginPath();ctx.moveTo(m,-h);ctx.quadraticCurveTo(m+bulge*2,0,m,h);ctx.lineTo(m-4,h);ctx.quadraticCurveTo(m-4+bulge*1.6,0,m-4,-h);ctx.closePath();
    ctx.fillStyle=isP?'#fbf3dc':'#d6452f';ctx.fill();ctx.lineWidth=1;ctx.strokeStyle='rgba(0,0,0,.25)';ctx.stroke();
    ctx.strokeStyle='#3a220f';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(m-2,-h-2);ctx.lineTo(m-2,h+2);ctx.stroke()}
  ctx.restore();
  if(!isP&&s.hp<s.maxHp){ctx.fillStyle='rgba(0,0,0,.5)';ctx.fillRect(s.x-20,s.y-38,40,6);ctx.fillStyle='#e8553f';ctx.fillRect(s.x-20,s.y-38,40*s.hp/s.maxHp,6)}
}
function chest(){
  ctx.fillStyle='#6b3a17';ctx.fillRect(-12,-8,24,16);ctx.fillStyle='#8a4f22';ctx.fillRect(-12,-11,24,6);
  ctx.fillStyle='#f6c945';ctx.fillRect(-12,-3,24,3);ctx.fillRect(-2,-5,4,7);ctx.fillRect(-12,-8,3,16);ctx.fillRect(9,-8,3,16);
}
function drawLoot(l){
  const b=Math.sin(l.bob)*2;ctx.save();ctx.translate(l.x,l.y+b);
  if(l.kind==='big'){
    if(l.ttl<5&&Math.sin(T*16)>0)ctx.globalAlpha=.45;
    const pr=(T*1.2)%1;ctx.strokeStyle=`rgba(255,226,122,${1-pr})`;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,22+pr*40,0,TAU);ctx.stroke();
    ctx.fillStyle='rgba(255,226,122,.35)';ctx.beginPath();ctx.arc(0,0,30,0,TAU);ctx.fill();
    ctx.scale(1.6,1.6);chest();
    ctx.fillStyle='#fff6c8';for(let k=0;k<3;k++){const a=T*2+k*2.1;ctx.fillRect(Math.cos(a)*16-1,Math.sin(a)*12-1,2.5,2.5)}
    ctx.restore();ctx.globalAlpha=1;return;
  }
  ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,6,20+b,8,0,0,TAU);ctx.stroke();
  if(l.kind==='chest')chest();
  else{
    ctx.fillStyle='#9b6b3a';ctx.fillRect(-11,-11,22,22);ctx.strokeStyle='#5c3b1c';ctx.lineWidth=2;ctx.strokeRect(-11,-11,22,22);
    ctx.fillStyle='#3fbf5a';ctx.beginPath();ctx.arc(0,0,7,0,TAU);ctx.fill();ctx.fillStyle='#fff';ctx.fillRect(-1.5,-4.5,3,9);ctx.fillRect(-4.5,-1.5,9,3);
  }
  ctx.restore();
}
function drawWaves(cx,cy,w,h,t){
  const G2=80,x0=Math.floor(cx/G2)*G2,y0=Math.floor(cy/G2)*G2;
  ctx.strokeStyle='rgba(255,255,255,.14)';ctx.lineWidth=2;ctx.lineCap='round';ctx.beginPath();
  for(let x=x0-G2;x<cx+w+G2;x+=G2)for(let y=y0-G2;y<cy+h+G2;y+=G2){const hh=hash(x,y),ox=x+hh*50+Math.sin(t*.9+hh*6)*8,oy=y+(hh*7%1)*50;
    ctx.moveTo(ox-10,oy);ctx.quadraticCurveTo(ox-5,oy-4,ox,oy);ctx.quadraticCurveTo(ox+5,oy+4,ox+10,oy)}
  ctx.stroke();
}
/* 화면 밖 목표를 가리키는 가장자리 화살표 */
function edgeArrow(cam,x,y,col,label){
  const sx=x-cam.x,sy=y-cam.y;if(sx>30&&sx<W-30&&sy>30&&sy<H-30)return;
  /* HUD(위)와 터치 버튼(아래)을 피한 안쪽 상자 가장자리에 놓는다 */
  const l=50,r=W-50,t=Math.min(130,H*.3),b=Math.max(t+60,H-120),cx=(l+r)/2,cy=(t+b)/2;
  const a=Math.atan2(sy-cy,sx-cx),tx=Math.cos(a),ty=Math.sin(a);
  const k=Math.min((r-l)/2/Math.max(1e-6,Math.abs(tx)),(b-t)/2/Math.max(1e-6,Math.abs(ty)));
  const px=cx+tx*k,py=cy+ty*k;
  ctx.save();ctx.translate(px,py);ctx.rotate(a);ctx.fillStyle=col;ctx.strokeStyle='#3a220f';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.moveTo(20,0);ctx.lineTo(-9,-13);ctx.lineTo(-3,0);ctx.lineTo(-9,13);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  if(label){ctx.font='15px Jua, sans-serif';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='rgba(4,40,48,.85)';
    ctx.strokeText(label,px-tx*30,py-ty*30+5);ctx.fillStyle='#fff8e6';ctx.fillText(label,px-tx*30,py-ty*30+5)}
}
function render(){
  ctx.setTransform(DPR,0,0,DPR,0,0);
  const p=S.player,cam={x:p.x-W/2+rnd(-shake,shake),y:p.y-H/2+rnd(-shake,shake)};
  ctx.fillStyle='#0b4d58';ctx.fillRect(0,0,W,H);
  ctx.save();ctx.translate(-cam.x,-cam.y);
  ctx.fillStyle='#137f8e';ctx.fillRect(0,0,WORLD,WORLD);
  drawWaves(cam.x,cam.y,W,H,T);
  ctx.strokeStyle='rgba(255,255,255,.25)';ctx.lineWidth=2;ctx.setLineDash([14,12]);ctx.strokeRect(0,0,WORLD,WORLD);ctx.setLineDash([]);
  const vis=(x,y,m)=>x>cam.x-m&&x<cam.x+W+m&&y>cam.y-m&&y<cam.y+H+m;
  for(const k of S.wake){ctx.fillStyle=`rgba(255,255,255,${k.life/1.4*.45})`;ctx.beginPath();ctx.arc(k.x,k.y,k.r+(1.4-k.life)*6,0,TAU);ctx.fill()}
  for(const i of S.islands)if(vis(i.x,i.y,i.r*1.4))drawIsland(i);
  if(mode.drawWorld)mode.drawWorld(ctx,S,G);
  for(const l of S.loot)if(vis(l.x,l.y,70))drawLoot(l);
  for(const e of S.enemies)if(vis(e.x,e.y,60))drawShip(e,false);
  drawShip(p,true);
  for(const b of S.balls){ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();ctx.arc(b.x+3,b.y+5,4,0,TAU);ctx.fill();ctx.fillStyle='#1a1a1a';ctx.beginPath();ctx.arc(b.x,b.y,4.2,0,TAU);ctx.fill()}
  for(const f of S.fx){const a=f.life/f.max;
    if(f.type==='text'){ctx.globalAlpha=Math.min(1,a*2);ctx.font='20px Jua, sans-serif';ctx.textAlign='center';ctx.fillStyle='#3a220f';ctx.fillText(f.text,f.x+1,f.y+2);ctx.fillStyle=f.col;ctx.fillText(f.text,f.x,f.y);ctx.globalAlpha=1;continue}
    ctx.fillStyle={fire:`rgba(255,${120+a*100|0},40,${a})`,smoke:`rgba(90,90,90,${a*.6})`,splash:`rgba(255,255,255,${a*.8})`,sand:`rgba(240,207,124,${a})`}[f.type];
    ctx.beginPath();ctx.arc(f.x,f.y,f.r*(f.type==='smoke'?2-a:1),0,TAU);ctx.fill()}
  ctx.restore();
  if(S.hurt>0){ctx.fillStyle=`rgba(220,40,30,${S.hurt*.5})`;ctx.fillRect(0,0,W,H)}
  if(running&&mode.drawScreen)mode.drawScreen(ctx,S,G,cam);
  drawMap();
}
function drawMap(){
  const M=Math.min(130,W*.3),x=W-M-12,y=12,k=M/WORLD;
  ctx.fillStyle='rgba(243,220,160,.92)';ctx.strokeStyle='#8a5a2b';ctx.lineWidth=3;ctx.beginPath();
  if(ctx.roundRect)ctx.roundRect(x,y,M,M,8);else ctx.rect(x,y,M,M);ctx.fill();ctx.stroke();
  ctx.fillStyle='rgba(19,127,142,.35)';ctx.fillRect(x+4,y+4,M-8,M-8);
  ctx.fillStyle='#6f9e3c';for(const i of S.islands){ctx.beginPath();ctx.arc(x+i.x*k,y+i.y*k,Math.max(2,i.r*k),0,TAU);ctx.fill()}
  for(const l of S.loot){const s=l.kind==='big'?5:3;ctx.fillStyle=l.kind==='repair'?'#2f9e48':l.kind==='big'?'#e0a000':'#c9901a';ctx.fillRect(x+l.x*k-s/2,y+l.y*k-s/2,s,s)}
  ctx.fillStyle='#c22d1c';for(const e of S.enemies){ctx.beginPath();ctx.arc(x+e.x*k,y+e.y*k,3,0,TAU);ctx.fill()}
  if(mode.drawMap)mode.drawMap(ctx,S,x,y,k);
  const p=S.player;ctx.save();ctx.translate(x+p.x*k,y+p.y*k);ctx.rotate(p.a);ctx.fillStyle='#fff';ctx.strokeStyle='#3a220f';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-4,-4);ctx.lineTo(-4,4);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  const r=26,wx=W-12-M/2,wy=y+M+r+14;
  ctx.fillStyle='rgba(4,40,48,.75)';ctx.strokeStyle='rgba(240,207,124,.6)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(wx,wy,r,0,TAU);ctx.fill();ctx.stroke();
  ctx.save();ctx.translate(wx,wy);ctx.rotate(S.wind.a);ctx.fillStyle='#f0cf7c';ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(4,-8);ctx.lineTo(6,-3);ctx.lineTo(-16,-3);ctx.lineTo(-16,3);ctx.lineTo(6,3);ctx.lineTo(4,8);ctx.closePath();ctx.fill();ctx.restore();
  ctx.font='14px Jua, sans-serif';ctx.textAlign='center';ctx.fillStyle='#fff8e6';ctx.fillText('바람',wx,wy+r+16);
}

/* ---------- HUD / 흐름 ---------- */
let last=[];
function buildHud(){
  $('hud').innerHTML=mode.hud.map((h,i)=>`<div class="pill">${h.label} ${h.type==='num'?`<b id="h${i}"></b>`:`<span class="bar${h.type==='bar'?' r':''}"><i id="h${i}"></i></span>`}</div>`).join('');last=[];
}
function hud(){mode.hud.forEach((h,i)=>{const v=h.get(S),key=h.type==='num'?String(v):Math.round(v);if(last[i]===key)return;last[i]=key;const el=$('h'+i);
  if(h.type==='num')el.textContent=v;else{el.style.width=Math.max(0,Math.min(100,v))+'%';if(h.type==='hp')el.style.background=v>50?'#5fd068':v>25?'#f0b23c':'#e8553f'}})}
const bestKey=()=>'pirate-best-'+mode.key;
function loadBest(){try{let v=localStorage.getItem(bestKey());if(v==null&&mode.key==='battle')v=localStorage.getItem('pirate-best');best=v==null?null:+v}catch(e){best=null}}
const bestLine=()=>best==null?'아직 기록이 없어요':`최고 기록: ${mode.fmt(best)}`;
const acts=label=>`<div class="acts"><button class="go" id="start">${label}</button><a class="back" href="../index.html">← 모드 선택</a></div>`;
function showStart(){
  $('card').innerHTML=`<h1>${mode.title}</h1><p>${mode.intro}</p>
  <div class="keys pc"><kbd>↑ / W</kbd><span>돛 올려 가속</span><kbd>↓ / S</kbd><span>감속</span><kbd>← → / A D</kbd><span>방향 전환</span>
  ${mode.cannons?'<kbd>Space</kbd><span>양쪽 대포 발사</span>':''}<kbd>P</kbd><span>일시정지</span></div>
  <p class="mo">화면 아래 버튼으로 조작해요.</p><p>${mode.tip||'바람을 등지면 더 빨라요'}</p><p>${bestLine()}</p>${acts('출항!')}`;
  $('start').onclick=start;
}
function start(){
  try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();if(AC.resume)AC.resume()}catch(e){}
  newGame();S.started=true;buildHud();running=true;paused=false;$('ov').classList.add('hidden');msg(mode.startMsg||'출항!');
}
function end(reason){
  if(!running)return;running=false;paused=false;
  for(const k in keys)keys[k]=false;
  const r=mode.result(S,reason);let nb=false;
  const ok=r.score!=null&&(mode.better==='low'||r.score>0);
  if(ok&&(best==null||(mode.better==='low'?r.score<best:r.score>best))){best=r.score;nb=true;try{localStorage.setItem(bestKey(),String(best))}catch(e){}}
  $('card').innerHTML=`<h1>${r.title}</h1><p>${nb?'새 최고 기록이에요!':(r.sub||'다음 항해엔 더 멀리!')}</p>
  <div class="stats">${r.stats.map(([v,l])=>`<div><b>${v}</b>${l}</div>`).join('')}</div><p>${bestLine()}</p>${acts('다시 출항')}`;
  $('start').onclick=start;msg('');$('ov').classList.remove('hidden');$('start').focus();
}
function bindInput(){
  const map={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'fire'};
  addEventListener('keydown',e=>{const k=map[e.code];if(k&&running){keys[k]=true;e.preventDefault()}
    if(e.code==='KeyP'&&running){paused=!paused;msg(paused?'일시정지 (P)':'',paused)}
    if(e.code==='Enter'&&!running&&document.activeElement.tagName!=='A'){e.preventDefault();start()}});
  addEventListener('keyup',e=>{const k=map[e.code];if(k)keys[k]=false});
  addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
  for(const b of document.querySelectorAll('#touch button')){const k=b.dataset.k;
    const on=e=>{e.preventDefault();keys[k]=true;b.classList.add('on');try{b.setPointerCapture(e.pointerId)}catch(_){}},
          off=()=>{keys[k]=false;b.classList.remove('on')};
    b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('lostpointercapture',off)}
}

const G={WORLD,TAU,rnd,angDiff,fmtTime,isFree,freeSpot,spawnLoot,msg,floatTxt,puff,ding,boom,end,edgeArrow};

function run(m){
  mode=Object.assign({cannons:false,enemies:false,loot:false,better:'high',fmt:v=>v},m);
  document.title=mode.title+' · 해적선 항해';
  document.body.innerHTML=`<div id="g"><canvas id="c" aria-label="${mode.title} 게임 화면"></canvas>
  <div class="hud" id="hud" aria-live="off"></div><div id="msg" role="status"></div>
  <div class="touch" id="touch"><div><button data-k="left" aria-label="왼쪽으로">◀</button><button data-k="right" aria-label="오른쪽으로">▶</button></div>
  <div><button data-k="down" aria-label="감속">감속</button><button data-k="up" aria-label="돛 올리기">돛</button>${mode.cannons?'<button class="fire" data-k="fire" aria-label="대포 발사">발사</button>':''}</div></div>
  <div id="ov"><div class="card" id="card"></div></div></div>`;
  const cv=$('c');ctx=cv.getContext('2d');
  const resize=()=>{DPR=Math.min(2,window.devicePixelRatio||1);W=cv.clientWidth;H=cv.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR)};
  const ro=new ResizeObserver(resize);ro.observe(cv);resize();
  bindInput();loadBest();newGame();buildHud();showStart();
  let prev=performance.now();
  const frame=now=>{const dt=Math.min(.05,(now-prev)/1000);prev=now;
    if(running&&!paused)step(dt);
    else if(!running){T+=dt;if(!S.started){S.player.a+=dt*.15;S.player.v=40;moveShip(S.player,dt,false);for(const k of S.wake)k.life-=dt;S.wake=S.wake.filter(k=>k.life>0)}}
    render();if(running)hud();requestAnimationFrame(frame)};
  requestAnimationFrame(frame);
}
/* 메뉴 화면 장식용: 다른 캔버스에 배 한 척 그리기 */
function drawShipOn(c,s,isP,t){const o=ctx,ot=T;ctx=c;T=t;drawShip(s,isP);ctx=o;T=ot}
function drawWavesOn(c,w,h,t){const o=ctx;ctx=c;drawWaves(0,0,w,h,t);ctx=o}

window.PirateGame={run,fmtTime,drawShipOn,drawWavesOn,
  HUD:{gold:{label:'금화',type:'num',get:S=>S.gold},hp:{label:'선체',type:'hp',get:S=>S.player.hp},
       reload:{label:'대포',type:'bar',get:S=>(1-S.player.cool/1.1)*100},sunk:{label:'격침',type:'num',get:S=>S.sunk}},
  _state:()=>S,_end:r=>end(r)};
})();
