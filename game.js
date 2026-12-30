(() => {
  'use strict';
  const W=72,H=42,N=W*H,canvas=document.getElementById('gameCanvas'),ctx=canvas.getContext('2d');
  const colors=['#53edda','#ff8f60','#a78bfa'];
  const names=['YOU','VEX','NOVA'];
  const keys={ArrowUp:'up',w:'up',ArrowDown:'down',s:'down',ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right'};
  const vectors={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
  let owner=new Uint8Array(N),trailMap=new Uint8Array(N),player,bots=[],trail=[],direction='right',queued='right';
  let running=false,paused=false,ended=false,tickAt=0,botBeat=0,lastFrame=0,acc=0,timeLeft=90,lives=3,captures=0,streak=0,bestStreak=0,toastTimer=0,toastUntil=0,sound=true,audio;
  const index=(x,y)=>y*W+x,inside=(x,y)=>x>=0&&x<W&&y>=0&&y<H;
  const pct=id=>owner.reduce((n,v)=>n+(v===id),0)/N*100;
  const ui={timer:document.getElementById('timer'),status:document.getElementById('matchStatus'),claim:document.getElementById('claimText'),bar:document.getElementById('progressBar'),territory:document.getElementById('territoryNumber'),cells:document.getElementById('territoryCells'),streak:document.getElementById('streakNumber'),ranks:document.getElementById('rankList'),overlay:document.getElementById('startOverlay'),over:document.getElementById('gameoverOverlay'),toast:document.getElementById('toast'),pause:document.getElementById('pauseBtn'),pauseLabel:document.getElementById('pauseLabel')};

  function freshGame(){
    owner.fill(0);trailMap.fill(0);trail=[];direction='right';queued='right';timeLeft=90;lives=3;captures=0;streak=0;bestStreak=0;acc=0;botBeat=0;tickAt=0;paused=false;ended=false;
    for(let y=15;y<27;y++)for(let x=4;x<17;x++)owner[index(x,y)]=1;
    for(let y=4;y<17;y++)for(let x=53;x<66;x++)owner[index(x,y)]=2;
    for(let y=25;y<38;y++)for(let x=53;x<66;x++)owner[index(x,y)]=3;
    player={x:10,y:21,dir:'right',active:false,trail:[]};
    bots=[{x:58,y:10,dir:'left',turn:0},{x:58,y:31,dir:'left',turn:0}];
    updateUI();draw();
  }
  function resize(){const r=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);draw()}
  function showToast(text){ui.toast.textContent=text;ui.toast.classList.add('show');toastUntil=performance.now()+1350}
  function tone(freq=520,duration=.08){if(!sound)return;try{audio ||= new (window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(_){}}
  function init(){freshGame();resize();requestAnimationFrame(frame)}
  function begin(){if(ended)freshGame();running=true;paused=false;ui.overlay.classList.add('hidden');ui.over.classList.add('hidden');ui.status.textContent='LIVE MATCH';ui.pauseLabel.textContent='PAUSE';tone(660,.12);lastFrame=performance.now()}
  function end(win){running=false;paused=false;ended=true;ui.status.textContent=win?'VICTORY':'MATCH COMPLETE';document.getElementById('resultTitle').textContent=win?'GRID DOMINATED.':(timeLeft<=0?'TIME’S UP.':'TRAIL CUT.');document.getElementById('resultCopy').textContent=win?`You claimed ${pct(1).toFixed(1)}% of the arena. Legendary.`:`You secured ${pct(1).toFixed(1)}% of the arena and banked ${captures} loop${captures===1?'':'s'}.`;ui.over.classList.remove('hidden');ui.pauseLabel.textContent='PAUSE';tone(win?880:180,.25)}
  function togglePause(){if(!running||ended)return;paused=!paused;ui.pauseLabel.textContent=paused?'RESUME':'PAUSE';ui.status.textContent=paused?'MATCH PAUSED':'LIVE MATCH';if(!paused)lastFrame=performance.now();draw()}
  function setDirection(d){if(!running||paused||ended)return;const a=vectors[d],b=vectors[queued];if(a[0]===-b[0]&&a[1]===-b[1])return;queued=d;direction=d;player.dir=d}
  function die(){if(!player.active&&trail.length===0)return;trail.forEach(p=>trailMap[index(p.x,p.y)]=0);trail=[];player.active=false;streak=0;lives--;updateUI();tone(160,.18);showToast(lives>0?`TRAIL CUT — ${lives} ${lives===1?'LIFE':'LIVES'} LEFT`:'TRAIL CUT');if(lives<=0)end(false);else{player.x=10;player.y=21;player.dir='right';direction='right';queued='right'}}
  function movePlayer(){
    direction=queued;player.dir=direction;const [dx,dy]=vectors[direction],x=player.x+dx,y=player.y+dy;
    if(!inside(x,y)){die();return}const i=index(x,y);
    if(trailMap[i]){die();return}
    // A rival can sever an open line by reaching the next cell.
    if(trail.length&&owner[i]>1){die();return}
    if(owner[i]===1&&trail.length){player.x=x;player.y=y;closeLoop();return}
    if(owner[i]===1){player.x=x;player.y=y;return}
    if(!trail.length&&owner[i]>1){player.x=x;player.y=y;return}
    player.x=x;player.y=y;player.active=true;trail.push({x,y});trailMap[i]=1;streak=trail.length;updateUI();
  }
  function closeLoop(){
    const areaTrail=trail.slice();areaTrail.forEach(p=>{owner[index(p.x,p.y)]=1;trailMap[index(p.x,p.y)]=0});
    // Flood the open area from the board edges. Anything the trail and existing land enclose is captured.
    const seen=new Uint8Array(N),queue=new Int32Array(N);let head=0,tail=0;
    const canEscape=i=>owner[i]!==1&&trailMap[i]!==1;
    for(let x=0;x<W;x++){for(const y of [0,H-1]){const i=index(x,y);if(!seen[i]&&canEscape(i)){seen[i]=1;queue[tail++]=i}}}
    for(let y=1;y<H-1;y++){for(const x of [0,W-1]){const i=index(x,y);if(!seen[i]&&canEscape(i)){seen[i]=1;queue[tail++]=i}}}
    while(head<tail){const i=queue[head++],x=i%W,y=(i/W)|0;for(const [nx,ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]])if(inside(nx,ny)){const ni=index(nx,ny);if(!seen[ni]&&canEscape(ni)){seen[ni]=1;queue[tail++]=ni}}}
    let gained=0;for(let i=0;i<N;i++)if(!seen[i]&&owner[i]!==1&&owner[i]<2){owner[i]=1;gained++}
    // The seam itself always belongs to the closer.
    areaTrail.forEach(p=>{const i=index(p.x,p.y);if(owner[i]!==1){owner[i]=1;gained++}});
    captures++;bestStreak=Math.max(bestStreak,streak);player.active=false;trail=[];streak=0;updateUI();draw();
    const share=pct(1);if(gained>2){showToast(`+${gained} CELLS  /  ${share.toFixed(1)}% CLAIMED`);tone(660+Math.min(gained,100)*2,.16)}else{showToast('LOOP CLOSED');tone(490,.08)}
    if(share>=35)end(true);
  }
  function moveBots(){bots.forEach((b,bi)=>{
    // Rivals patrol their turf, then make short raids toward a vulnerable player trail.
    const chasing=trail.length>0&&trail.some(p=>Math.abs(p.x-b.x)+Math.abs(p.y-b.y)<24);
    let choices=['up','down','left','right'].filter(d=>{const [dx,dy]=vectors[d],nx=b.x+dx,ny=b.y+dy;return inside(nx,ny)&&owner[index(nx,ny)]<2});
    if(chasing){const target=trail.reduce((best,p)=>Math.abs(p.x-b.x)+Math.abs(p.y-b.y)<Math.abs(best.x-b.x)+Math.abs(best.y-b.y)?p:best,trail[0]);choices.sort((a,c)=>{const [ax,ay]=vectors[a],[cx,cy]=vectors[c];return (Math.abs(target.x-b.x-cx)+Math.abs(target.y-b.y-cy))-(Math.abs(target.x-b.x-ax)+Math.abs(target.y-b.y-ay))})}
    else{const [dx,dy]=vectors[b.dir],nx=b.x+dx,ny=b.y+dy;if(Math.random()<.18||!inside(nx,ny)||owner[index(nx,ny)]!==bi+2){const safe=choices.filter(d=>{const [vx,vy]=vectors[d];return owner[index(b.x+vx,b.y+vy)]===bi+2});if(safe.length)b.dir=safe[(Math.random()*safe.length)|0]}choices=choices.filter(d=>{const [vx,vy]=vectors[d];return owner[index(b.x+vx,b.y+vy)]===bi+2})}
    if(!choices.length)return;const d=choices[0],[dx,dy]=vectors[d];b.dir=d;b.x+=dx;b.y+=dy;if(trailMap[index(b.x,b.y)])die();
  })}
  function updateUI(){const share=pct(1),cells=Math.round(share/100*N);ui.timer.textContent=`${String(Math.floor(timeLeft/60)).padStart(2,'0')}:${String(timeLeft%60).padStart(2,'0')}`;document.getElementById('lifeText').textContent=`♥ ${lives}`;ui.claim.textContent=`${share.toFixed(1)}% CLAIMED`;ui.bar.style.width=`${Math.min(100,share/35*100)}%`;ui.territory.textContent=share.toFixed(1);ui.cells.textContent=`${cells} cells secured`;ui.streak.textContent=streak;
    const scores=[{id:1,name:'YOU',score:share},{id:2,name:'VEX',score:pct(2)},{id:3,name:'NOVA',score:pct(3)}].sort((a,b)=>b.score-a.score);
    ui.ranks.innerHTML=scores.map((p,n)=>`<div class="rank-row ${p.id===1?'me':''}"><span class="rank-player"><span class="rank-avatar" style="background:${colors[p.id-1]}22;color:${colors[p.id-1]}">${p.name[0]}</span>${p.name}${p.id===1?' · YOU':''}</span><span class="rank-pct">${p.score.toFixed(1)}%</span></div>`).join('');
  }
  function step(){movePlayer();if(!running)return;tickAt++;if(++botBeat>=3){botBeat=0;moveBots()}if(tickAt%10===0){timeLeft=Math.max(0,timeLeft-1);updateUI();if(timeLeft===0)end(pct(1)>=35)}}
  function frame(now){const delta=Math.min(80,now-(lastFrame||now));lastFrame=now;if(running&&!paused&&!ended){acc+=delta;const speed=player.active?105:125;while(acc>=speed&&running&&!paused){acc-=speed;step()}}if(toastUntil&&now>toastUntil){ui.toast.classList.remove('show');toastUntil=0}draw(now);requestAnimationFrame(frame)}

  function draw(now=performance.now()){
    ctx.clearRect(0,0,W,H);
    const floor=ctx.createLinearGradient(0,0,0,H);floor.addColorStop(0,'#142733');floor.addColorStop(.52,'#0c1a24');floor.addColorStop(1,'#08131d');ctx.fillStyle=floor;ctx.fillRect(0,0,W,H);
    // Soft pools of light and a receding floor mesh give the arena a little depth.
    const glow=ctx.createRadialGradient(W*.5,H*.42,2,W*.5,H*.42,W*.72);glow.addColorStop(0,'#24455355');glow.addColorStop(1,'#07111b00');ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
    ctx.save();ctx.strokeStyle='#8bd5d022';ctx.lineWidth=.035;
    for(let x=0;x<=W;x+=4){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(W/2+(x-W/2)*.94,H);ctx.stroke()}
    for(let y=0;y<=H;y+=3){const t=y/H;ctx.globalAlpha=.2+t*.55;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}ctx.restore();
    // Territory is rendered as glossy, overlapping bubbles rather than hard-edged pixels.
    for(let id=1;id<=3;id++){
      const color=colors[id-1];ctx.save();ctx.beginPath();
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(owner[index(x,y)]===id){ctx.moveTo(x+.5+.72,y+.5);ctx.arc(x+.5,y+.5,.72,0,Math.PI*2)}
      ctx.shadowColor=color;ctx.shadowBlur=.75;ctx.shadowOffsetY=.22;ctx.fillStyle='#02090d';ctx.fill();ctx.shadowOffsetY=0;ctx.shadowBlur=0;
      const land=ctx.createLinearGradient(0,0,0,H);land.addColorStop(0,id===1?'#53eddaaa':id===2?'#ff8f60aa':'#a78bfaaa');land.addColorStop(.52,color+'77');land.addColorStop(1,color+'44');ctx.fillStyle=land;ctx.fill();
      ctx.globalAlpha=.48;ctx.fillStyle='#ffffff';ctx.beginPath();
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(owner[index(x,y)]===id)ctx.ellipse(x+.31,y+.25,.13,.055,-.45,0,Math.PI*2);
      ctx.fill();
      ctx.restore();
    }
    // A soft, glassy bubble ribbon marks the exposed trail.
    if(trail.length){ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(trail[0].x+.5,trail[0].y+.5);for(let i=1;i<trail.length;i++)ctx.lineTo(trail[i].x+.5,trail[i].y+.5);ctx.lineTo(player.x+.5,player.y+.5);ctx.strokeStyle='#53edda';ctx.lineWidth=.52;ctx.shadowColor='#53edda';ctx.shadowBlur=1.2;ctx.stroke();ctx.shadowBlur=0;ctx.strokeStyle='#c9fff8';ctx.globalAlpha=.65;ctx.lineWidth=.09;ctx.stroke();ctx.restore()}
    bots.forEach((b,i)=>drawUnit(b.x,b.y,colors[i+1],now,i+1));drawUnit(player.x,player.y,colors[0],now,0);
    ctx.strokeStyle='#9dc4cc';ctx.globalAlpha=.48;ctx.lineWidth=.1;const l=1.5;[[.7,.7,1,1],[W-.7,.7,-1,1],[.7,H-.7,1,-1],[W-.7,H-.7,-1,-1]].forEach(([x,y,sx,sy])=>{ctx.beginPath();ctx.moveTo(x+sx*l,y);ctx.lineTo(x,y);ctx.lineTo(x,y+sy*l);ctx.stroke()});ctx.globalAlpha=1;
  }
  function drawUnit(x,y,color,now,id){const pulse=.07*Math.sin(now/170+id*2);ctx.save();const gx=x+.5,gy=y+.5;ctx.shadowColor=color;ctx.shadowBlur=.8;ctx.fillStyle=color+'44';ctx.beginPath();ctx.arc(gx,gy,.83+pulse,0,Math.PI*2);ctx.fill();const orb=ctx.createRadialGradient(gx-.13,gy-.17,.04,gx,gy,.48+pulse*.3);orb.addColorStop(0,'#ffffff');orb.addColorStop(.22,color);orb.addColorStop(1,color+'bb');ctx.shadowBlur=.35;ctx.fillStyle=orb;ctx.beginPath();ctx.arc(gx,gy,.42+pulse*.25,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#08131a';ctx.beginPath();ctx.arc(gx,gy,.13,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#efffff';ctx.globalAlpha=.65;ctx.lineWidth=.045;ctx.beginPath();ctx.arc(gx,gy,.29,Math.PI*1.08,Math.PI*1.78);ctx.stroke();ctx.restore()}

  document.getElementById('playBtn').addEventListener('click',begin);document.getElementById('againBtn').addEventListener('click',()=>{freshGame();begin()});ui.pause.addEventListener('click',togglePause);document.getElementById('soundBtn').addEventListener('click',e=>{sound=!sound;e.currentTarget.style.color=sound?'var(--cyan)':'#8291a0';e.currentTarget.textContent=sound?'♫':'♪';if(sound)tone()});
  window.addEventListener('keydown',e=>{if(keys[e.key]){e.preventDefault();setDirection(keys[e.key])}if(e.code==='Space'){e.preventDefault();if(!running&&!ended)begin();else togglePause()}if(e.key==='Enter'&&!running&&!ended)begin()});
  document.querySelectorAll('[data-dir]').forEach(button=>{const act=e=>{e.preventDefault();setDirection(button.dataset.dir)};button.addEventListener('pointerdown',act);button.addEventListener('click',act)});
  let touchStart=null;canvas.addEventListener('pointerdown',e=>{touchStart={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);e.preventDefault()});canvas.addEventListener('pointerup',e=>{if(!touchStart)return;const dx=e.clientX-touchStart.x,dy=e.clientY-touchStart.y;touchStart=null;if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;setDirection(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up'));e.preventDefault()});canvas.addEventListener('pointercancel',()=>{touchStart=null});
  window.addEventListener('resize',resize);init();
})();
