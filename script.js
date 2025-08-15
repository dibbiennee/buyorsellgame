// ===== Config =====
const START_PRICE=100, START_CASH_USD=1000;
let TICK_MS=900, DRIFT=0.0004, EVENT_PROB_BASE=0.18, VOL=0.012;

const SHOCKS=[
  {t:"SEC delays decision on spot Bitcoin ETF",impact:-0.020,icon:"↓"},
  {t:"Spot Ethereum ETF approved; inflows beat expectations",impact:+0.030,icon:"↑"},
  {t:"Rumor: Treasury weighs tighter AML rules for crypto",impact:-0.015,icon:"↓"},
  {t:"Federal court narrows scope of lawsuit against US exchange",impact:+0.018,icon:"↑"},
  {t:"Short liquidations exceed $120M in one hour",impact:+0.022,icon:"↑"},
  {t:"Whale deposits 8,000 BTC to major exchanges",impact:-0.017,icon:"↓"},
  {t:"Funding rates rise notably on perpetuals",impact:+0.012,icon:"↑"},
  {t:"Open interest drops 9% — profit-taking risk",impact:-0.013,icon:"↓"},
  {t:"Large payment processor adds retail stablecoin support",impact:+0.016,icon:"↑"},
  {t:"Mainnet upgrade cuts L2 fees by 25%",impact:+0.014,icon:"↑"},
  {t:"DeFi protocol exploit puts $25M at risk",impact:-0.028,icon:"↓"},
  {t:"Critical bug fix released for primary node client",impact:+0.010,icon:"↑"},
  {t:"Fear & Greed Index falls to 42 (moderate fear)",impact:-0.008,icon:"↓"},
  {t:"Fear & Greed Index rises to 74 (greed)",impact:+0.009,icon:"↑"},
  {t:"Implied vol declines on front-month options",impact:-0.006,icon:"↓"},
  {t:"Realized vol tops 30d IV — breakout risk",impact:+0.011,icon:"↑"}
];

// ===== Seed/RNG =====
const seedStr=new Date().toISOString().slice(0,10);
let seed=cyrb128(seedStr)[0];
function rng(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
function rand(){return rng();}
function randn(){let u=1-rand(),v=1-rand();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function cyrb128(str){let h1=1779033703,h2=3144134277,h3=1013904242,h4=2773480762;
  for(let i=0;i<str.length;i++){let k=str.charCodeAt(i);
    h1=h2^Math.imul(h1^k,597399067);
    h2=h3^Math.imul(h2^k,2869860233);
    h3=h4^Math.imul(h3^k,951274213);
    h4=h1^Math.imul(h4^k,2716044179);
  }
  h1=Math.imul(h3^(h1>>>18),597399067);
  h2=Math.imul(h4^(h2>>>22),2869860233);
  h3=Math.imul(h1^(h3>>>17),951274213);
  h4=Math.imul(h2^(h4>>>19),2716044179);
  return [(h1^h2^h3^h4)>>>0];
}

// ===== State =====
let price=START_PRICE,cash=START_CASH_USD,pos=0,avg=0,tick=0,sessionBest=START_CASH_USD,day=1;
let allTimeBest=Number(localStorage.getItem('bos_best')||START_CASH_USD);
let target=Math.round(allTimeBest*1.05);
const MAX_POINTS=400;
let series=Array.from({length:120},()=>START_PRICE);

// ===== DOM =====
const el={
  price:$('#price'),cash:$('#cash'),position:$('#position'),
  avg:$('#avg'),upl:$('#upl'),equity:$('#equity'),tick:$('#tick'),
  target:$('#target'),feed:$('#feed'),
  buyBtn:$('#buyBtn'),sellBtn:$('#sellBtn'),resetBtn:$('#resetBtn'),
  vol:$('#vol'), soundBtn:$('#soundBtn'),
  canvas:$('#chart'), qtyNum:$('#qtyNum'), qtyMinus:$('#qtyMinus'), qtyPlus:$('#qtyPlus'),
  clockTime:$('#clockTime'),progressBar:$('#progressBar'),
  toasts:$('#toasts'),shareBtn:$('#shareBtn'),shareOverlay:$('#shareOverlay'),
  shareEquity:$('#shareEquity'),sharePct:$('#sharePct'),shareSubtitle:$('#shareSubtitle')
};
const ctx=el.canvas.getContext('2d');
function $(s){return document.querySelector(s);}

// ===== Utils =====
function fmtUsd(v){const sign=v<0?'-':'';return sign+'$'+Math.abs(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});}
function pad(n){return String(n).padStart(2,'0');}
function nowTime(){const d=new Date();return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;}
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;el.toasts.appendChild(t);setTimeout(()=>t.remove(),1400);}

// ===== Clock =====
setInterval(()=>{el.clockTime.textContent=nowTime();},1000);

// ===== Audio =====
let audioCtx=null,masterGain=null,musicInterval=null,soundsOn=true;
function ensureAudio(){if(audioCtx)return;audioCtx=new(window.AudioContext||window.webkitAudioContext)();masterGain=audioCtx.createGain();masterGain.gain.value=Number(el.vol.value)/100;masterGain.connect(audioCtx.destination);}
function tone(f=440,ms=120,type='sine',vol=0.08){if(!soundsOn||!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=f;g.gain.value=vol;o.connect(g);g.connect(masterGain);o.start();setTimeout(()=>{try{o.stop();}catch{}},ms);}
function sBuy(){tone(700,90,'square',0.09);tone(920,110,'sine',0.06);}
function sSell(){tone(320,130,'triangle',0.08);}
function sGood(){tone(880,80,'triangle',0.07);}
function sBad(){tone(220,110,'triangle',0.07);}
function startMusic(){if(!soundsOn)return;ensureAudio();stopMusic();const notes=[220,277,330,440];let i=0;musicInterval=setInterval(()=>{if(soundsOn)tone(notes[i++%notes.length],120,'sine',0.035);},500);}
function stopMusic(){if(musicInterval){clearInterval(musicInterval);musicInterval=null;}}
el.soundBtn.addEventListener('click',async()=>{ensureAudio();if(audioCtx.state==='suspended')await audioCtx.resume();soundsOn=!soundsOn;el.soundBtn.textContent=soundsOn?'🔊':'🔇';el.soundBtn.classList.toggle('sound-off',!soundsOn);if(soundsOn){startMusic();sGood();}else{stopMusic();}});
el.vol.addEventListener('input',()=>{ensureAudio();masterGain.gain.value=Number(el.vol.value)/100;});
window.addEventListener('pointerdown',()=>{if(!audioCtx){ensureAudio();startMusic();}},{once:true});

// ===== Events =====
function realisticEvent(){
  const trend5=series.slice(-5),trendUp=trend5.length>=2&&trend5[trend5.length-1]>trend5[0];
  const v=VOL*(1+Math.abs(randn())*0.5);
  const buckets=[
    {t:()=>`Liquidations on ${trendUp?'shorts':'longs'} exceed $${(50+rand()*150|0)}M`,base:trendUp?+0.012:-0.012},
    {t:()=>`Whale moves ${(1000+rand()*8000|0)} BTC to ${rand()<0.6?'exchanges':'cold wallet'}`,base:rand()<0.6?-0.014:+0.010},
    {t:()=>`Spot ETF sees ${rand()<0.5?'positive':'negative'} net flows of $${(20+rand()*200|0)}M`,base:rand()<0.5?+0.015:-0.015},
    {t:()=>`L2 network upgrade cuts fees by ${(10+rand()*30|0)}%`,base:+0.012},
    {t:()=>`Regulatory inquiry targets mid-cap DeFi protocol`,base:-0.020},
    {t:()=>`Open interest ${rand()<0.5?'rises':'falls'} by ${(3+rand()*10|0)}%`,base:rand()<0.5?+0.009:-0.009}
  ];
  const pick=buckets[(Math.random()*buckets.length)|0];
  const impact=Math.max(-0.03,Math.min(0.03, pick.base+(v-VOL)*(pick.base>0?+0.6:-0.6)));
  const icon=impact>=0?'↑':'↓';
  return {t:`${icon} ${pick.t()}`,impact};
}

// ===== Price Loop =====
let lastPrice=START_PRICE;
function nextPrice(){
  tick++; if(tick%10===0) day++;
  let impact=0,note="";
  if(rand()<EVENT_PROB_BASE){
    const ev = rand()<0.6 ? realisticEvent() : ( ()=>{const b=SHOCKS[(rand()*SHOCKS.length)|0];return{t:`${b.icon} ${b.t}`,impact:b.impact};} )();
    impact=ev.impact; note = `${ev.t} (${impact>0?'+':''}${(impact*100).toFixed(1)}%)`;
    if(impact>0)sGood(); else if(impact<0)sBad();
  }
  const shock=VOL*randn()+DRIFT+impact;
  price=Math.max(0.01, price*(1+shock));
  series.push(price); if(series.length>MAX_POINTS) series.shift();

  const upl=pos*(price-avg);
  const equity=cash+pos*price;
  render(note,upl,equity);
}

// ===== Render =====
function render(note,upl,equity){
  if(price!==lastPrice){
    const up=price>lastPrice;
    el.price.style.color=up?"#7CFFB2":"#FF8A8A";
    clearTimeout(render._t); render._t=setTimeout(()=>{el.price.style.color="#f3f6ff"},180);
    lastPrice=price;
  }
  el.price.textContent=fmtUsd(price);
  el.cash.textContent=fmtUsd(cash);
  el.position.textContent=pos;

  const plPct=pos?((price-avg)/avg*100):0;
  el.avg.textContent=pos?fmtUsd(avg):"—";
  el.upl.innerHTML=pos?`<span class="equity-${upl>=0?"pos":"neg"}">${upl>=0?"+":""}${fmtUsd(upl).slice(1)} (${plPct.toFixed(1)}%)</span>`:"—";
  el.equity.textContent=fmtUsd(equity);
  el.tick.textContent=tick;
  el.target.textContent=fmtUsd(target);

  el.sellBtn.disabled=pos===0; el.sellBtn.title=pos===0?"No position":"";
  const qty=getQty(); el.buyBtn.disabled=cash<qty*price; el.buyBtn.title=el.buyBtn.disabled?"Not enough cash":"";

  const progress=Math.max(0,Math.min(100,((equity-allTimeBest)/(target-allTimeBest))*100));
  const bar=el.progressBar; if(bar) bar.style.width=progress+"%";

  if(equity>sessionBest){ sessionBest=equity; }
  if(equity>allTimeBest){ allTimeBest=equity; localStorage.setItem('bos_best', String(allTimeBest)); target=Math.round(allTimeBest*1.05); toast(`All-time best: ${fmtUsd(allTimeBest)}`); }

  if(note) pushEvent(note);
  drawChart();
}

// ===== Chart =====
function drawChart(){
  const w=el.canvas.width,h=el.canvas.height; ctx.clearRect(0,0,w,h);
  ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--grid').trim()||"#121212";
  ctx.lineWidth=1; for(let i=0;i<=4;i++){const y=h/4*i;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  if(series.length<2) return;
  const mi=Math.min(...series),ma=Math.max(...series);
  const pad=(ma-mi)*0.08||1,lo=mi-pad,hi=ma+pad;
  const pts=series.map((v,i)=>[(i/(series.length-1))*w,h-((v-lo)/(hi-lo))*h]);

  // area
  ctx.beginPath(); pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.lineTo(w,h); ctx.lineTo(0,h); ctx.closePath(); ctx.fillStyle="rgba(123,166,255,.06)"; ctx.fill();

  // line glow + line
  ctx.shadowColor="rgba(155,191,255,.45)"; ctx.shadowBlur=6;
  const grad=ctx.createLinearGradient(0,0,w,0); grad.addColorStop(0,"#9bf"); grad.addColorStop(1,"#fff");
  ctx.strokeStyle=grad; ctx.lineWidth=2; ctx.beginPath(); pts.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p)); ctx.stroke();
  ctx.shadowBlur=0;

  // dot + pill
  const [dx,dy]=pts[pts.length-1];
  ctx.fillStyle="#fff"; ctx.beginPath(); ctx.arc(dx,dy,3,0,Math.PI*2); ctx.fill();
  const lbl=fmtUsd(series[series.length-1]); const bw=86,bh=22,bx=w-bw-8,by=dy-bh/2,rr=8;
  ctx.fillStyle="rgba(20,20,20,.85)"; ctx.strokeStyle="#2a2a2a";
  ctx.beginPath(); ctx.moveTo(bx+rr,by); ctx.lineTo(bx+bw-rr,by); ctx.quadraticCurveTo(bx+bw,by,bx+bw,by+rr);
  ctx.lineTo(bx+bw,by+bh-rr); ctx.quadraticCurveTo(bx+bw,by+bh,bx+bw-rr,by+bh);
  ctx.lineTo(bx+rr,by+bh); ctx.quadraticCurveTo(bx,by+bh,bx,by+bh-rr);
  ctx.lineTo(bx,by+rr); ctx.quadraticCurveTo(bx,by,bx+rr,by); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle="#eaf1ff"; ctx.font="12px ui-monospace,monospace"; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(lbl,bx+bw/2,by+bh/2+0.5);
}

// ===== Feed =====
function pushEvent(msg){
  const row=document.createElement('div');
  const ts=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  row.className = msg.includes('↑') ? 'up new' : 'down new';
  const b=document.createElement('span'); b.className='badge'; b.textContent=ts;
  const t=document.createElement('span'); t.textContent=`[Day ${day}] ${msg} @ ${fmtUsd(price)}`;
  row.append(b,t);
  el.feed.prepend(row);
  setTimeout(()=>row.classList.remove('new'), 700);
  while(el.feed.childNodes.length>80) el.feed.removeChild(el.feed.lastChild);
}

// ===== Qty & Trading =====
function getQty(){ return Math.max(1, Number(el.qtyNum.textContent)||1); }
function setQty(v){ v=Math.max(1,Math.min(999,v)); el.qtyNum.textContent=String(v); refresh(); }
el.qtyMinus.addEventListener('click',()=>setQty(getQty()-1));
el.qtyPlus.addEventListener('click',()=>setQty(getQty()+1));
function bounce(btn){ btn.classList.add('bouncing'); setTimeout(()=>btn.classList.remove('bouncing'),100); }
function buy(q=getQty()){ const cost=q*price; if(cash<cost){ toast(`No cash: need ${fmtUsd(cost)}`); return; }
  const newPos=pos+q; avg=newPos?((pos*avg+q*price)/newPos):0; pos=newPos; cash-=cost; toast(`Bought ${q} @ ${fmtUsd(price)}`); sBuy(); bounce(el.buyBtn); refresh(); }
function sell(q=getQty()){ if(pos<q){ toast(`No position to sell ${q}`); return; }
  const proceeds=q*price; pos-=q; cash+=proceeds; if(!pos) avg=0; toast(`Sold ${q} @ ${fmtUsd(price)}`); sSell(); bounce(el.sellBtn); refresh(); }
function refresh(){ const upl=pos*(price-avg); const equity=cash+pos*price; render("",upl,equity); }

el.buyBtn.addEventListener('click',()=>buy());
el.sellBtn.addEventListener('click',()=>sell());
el.resetBtn.addEventListener('click',()=>init());
el.shareBtn.addEventListener('click',()=>{ const equity=cash+pos*price; const pct=(equity-START_CASH_USD)/START_CASH_USD*100;
  $('#shareEquity').textContent=fmtUsd(equity);
  $('#sharePct').textContent=`${pct>=0?'+':''}${pct.toFixed(1)}%`;
  $('#shareSubtitle').textContent=`I turned $${START_CASH_USD.toFixed(0)} into ${fmtUsd(equity).replace('-','')}`;
  el.shareOverlay.style.display='flex';
  setTimeout(()=>el.shareOverlay.style.display='none',5000);
});

// ===== Hotkeys =====
window.addEventListener('keydown',e=>{ const k=e.key.toLowerCase(); if(k==='b')buy(); else if(k==='s')sell(); else if(k==='a')setQty(getQty()-1); else if(k==='d')setQty(getQty()+1); });

// ===== Loop & Init =====
let loopTimer;
function loop(){ nextPrice(); loopTimer=setTimeout(loop,TICK_MS); }
function init(){
  if(loopTimer) clearTimeout(loopTimer);
  series=Array.from({length:120},()=>START_PRICE);
  price=START_PRICE; cash=START_CASH_USD; pos=0; avg=0; tick=0; sessionBest=START_CASH_USD; day=1;
  allTimeBest=Number(localStorage.getItem('bos_best')||START_CASH_USD);
  target=Math.round(allTimeBest*1.05);
  setQty(1);
  refresh(); drawChart();
  loopTimer=setTimeout(loop,TICK_MS);
}
init();
