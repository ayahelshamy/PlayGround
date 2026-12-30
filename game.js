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
    ctx.clearRect(0,0,W,H);ctx.fillStyle='#0a141d';ctx.fillRect(0,0,W,H);
    // Fine technical grid and faint arena scan lines.
    ctx.fillStyle='#13212b';for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=index(x,y);if(owner[i]===0){ctx.fillRect(x+.5,y+.5,.17,.17)}}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const id=owner[index(x,y)];if(!id)continue;const c=colors[id-1];ctx.globalAlpha=id===1?.19:.16;ctx.fillStyle=c;ctx.fillRect(x,y,1,1);ctx.globalAlpha=.38;ctx.fillStyle=c;ctx.fillRect(x+.12,y+.12,.75,.75);ctx.globalAlpha=1;
      // crisp perimeter stitches make each captured patch readable
      ctx.globalAlpha=.68;ctx.strokeStyle=c;ctx.lineWidth=.055;if(x===0||owner[index(x-1,y)]!==id){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+1);ctx.stroke()}if(x===W-1||owner[index(x+1,y)]!==id){ctx.beginPath();ctx.moveTo(x+1,y);ctx.lineTo(x+1,y+1);ctx.stroke()}if(y===0||owner[index(x,y-1)]!==id){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+1,y);ctx.stroke()}if(y===H-1||owner[index(x,y+1)]!==id){ctx.beginPath();ctx.moveTo(x,y+1);ctx.lineTo(x+1,y+1);ctx.stroke()}ctx.globalAlpha=1;
    }
    // Neutral terrain flecks
    for(let k=0;k<64;k++){const x=(k*47+13)%W,y=(k*29+5)%H;if(owner[index(x,y)]===0){ctx.fillStyle=k%3?'#243641':'#35505a';ctx.globalAlpha=.55;ctx.fillRect(x+.36,y+.36,.22,.22)}}ctx.globalAlpha=1;
    if(trail.length){ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#53edda';ctx.lineWidth=.55;ctx.shadowColor='#53edda';ctx.shadowBlur=5;ctx.beginPath();ctx.moveTo(trail[0].x+.5,trail[0].y+.5);for(let i=1;i<trail.length;i++)ctx.lineTo(trail[i].x+.5,trail[i].y+.5);ctx.lineTo(player.x+.5,player.y+.5);ctx.stroke();trail.forEach((p,i)=>{if(i%3===0){ctx.fillStyle='#b9fff5';ctx.globalAlpha=.42;ctx.fillRect(p.x+.38,p.y+.38,.24,.24)}});ctx.globalAlpha=1;ctx.restore()}
    bots.forEach((b,i)=>drawUnit(b.x,b.y,colors[i+1],now,i+1));drawUnit(player.x,player.y,colors[0],now,0);
    // subtle corner brackets
    ctx.strokeStyle='#6f8b94';ctx.globalAlpha=.46;ctx.lineWidth=.12;const l=1.5;[[.7,.7,1,1],[W-.7,.7,-1,1],[.7,H-.7,1,-1],[W-.7,H-.7,-1,-1]].forEach(([x,y,sx,sy])=>{ctx.beginPath();ctx.moveTo(x+sx*l,y);ctx.lineTo(x,y);ctx.lineTo(x,y+sy*l);ctx.stroke()});ctx.globalAlpha=1;
  }
  function drawUnit(x,y,color,now,id){const pulse=.08*Math.sin(now/170+id*2);ctx.save();ctx.shadowColor=color;ctx.shadowBlur=7;ctx.fillStyle=color;ctx.globalAlpha=.2;ctx.beginPath();ctx.arc(x+.5,y+.5,.78+pulse,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;ctx.beginPath();ctx.arc(x+.5,y+.5,.39+pulse*.35,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#08131a';ctx.beginPath();ctx.arc(x+.5,y+.5,.13,0,Math.PI*2);ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=.09;ctx.beginPath();ctx.arc(x+.5,y+.5,.62+pulse,0,Math.PI*2);ctx.stroke();ctx.restore()}

  document.getElementById('playBtn').addEventListener('click',begin);document.getElementById('againBtn').addEventListener('click',()=>{freshGame();begin()});ui.pause.addEventListener('click',togglePause);document.getElementById('soundBtn').addEventListener('click',e=>{sound=!sound;e.currentTarget.style.color=sound?'var(--cyan)':'#8291a0';e.currentTarget.textContent=sound?'♫':'♪';if(sound)tone()});
  window.addEventListener('keydown',e=>{if(keys[e.key]){e.preventDefault();setDirection(keys[e.key])}if(e.code==='Space'){e.preventDefault();if(!running&&!ended)begin();else togglePause()}if(e.key==='Enter'&&!running&&!ended)begin()});
  document.querySelectorAll('[data-dir]').forEach(button=>{const act=e=>{e.preventDefault();setDirection(button.dataset.dir)};button.addEventListener('pointerdown',act);button.addEventListener('click',act)});
  window.addEventListener('resize',resize);init();
})();
