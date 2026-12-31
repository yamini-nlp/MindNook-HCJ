document.querySelectorAll('[data-onclick="dashboard-1"]').forEach(el => el.addEventListener('click', function () { switchTab(this,'week'); }));
document.querySelectorAll('[data-onclick="dashboard-2"]').forEach(el => el.addEventListener('click', function () { switchTab(this,'month'); }));
document.querySelectorAll('[data-onclick="dashboard-3"]').forEach(el => el.addEventListener('click', function () { setFilter(this,'all'); }));
document.querySelectorAll('[data-onclick="dashboard-4"]').forEach(el => el.addEventListener('click', function () { setFilter(this,'positive'); }));
document.querySelectorAll('[data-onclick="dashboard-5"]').forEach(el => el.addEventListener('click', function () { setFilter(this,'neutral'); }));
document.querySelectorAll('[data-onclick="dashboard-6"]').forEach(el => el.addEventListener('click', function () { setFilter(this,'negative'); }));

const sb=window.__sb;
let allEntries=[];
function themeVar(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim();}
document.addEventListener('mindnook:themechange',function(){
  if(!allEntries.length)return;
  const activeTab=document.querySelector('.ttab.active');
  const{data,labels}=(activeTab&&activeTab.dataset.onclick==='dashboard-2')?buildMonthData(allEntries):buildWeekData(allEntries);
  drawChart(data,labels);
});

const bgCanvas=document.getElementById('bgCanvas');
const bgCtx=bgCanvas.getContext('2d');
let W,H,pts=[];
function resizeBg(){W=bgCanvas.width=innerWidth;H=bgCanvas.height=innerHeight;}
resizeBg();window.addEventListener('resize',resizeBg);
for(let i=0;i<32;i++)pts.push({x:Math.random()*1600,y:Math.random()*900,vx:(Math.random()-.5)*.1,vy:(Math.random()-.5)*.1,r:Math.random()*1.1+.3,o:Math.random()*.18+.05});
(function frame(){bgCtx.clearRect(0,0,W,H);pts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;if(p.x<0)p.x=W;if(p.x>W)p.x=0;if(p.y<0)p.y=H;if(p.y>H)p.y=0;bgCtx.beginPath();bgCtx.arc(p.x,p.y,p.r,0,Math.PI*2);bgCtx.fillStyle=`rgba(217,197,178,${p.o})`;bgCtx.fill();});requestAnimationFrame(frame);})();

const prompts=['"What\'s been on your mind today?"','"Write freely — patterns emerge from persistence."','"Reflection begins with honesty."','"What did you feel but not say today?"','"Name one thing that surprised you this week."'];
let pi=0;
function rotatePrompt(){const el=document.getElementById('ctaPrompt');el.style.opacity=0;setTimeout(()=>{el.textContent=prompts[pi%prompts.length];pi++;el.style.transition='opacity .6s';el.style.opacity=1;},400);}
setInterval(rotatePrompt,4200);

const DAILY_PROMPTS=[
"What did today ask of you that you didn't expect?",
'What gave you energy today, and what drained it?',
'Which moment from today would you like to remember?',
'What are you avoiding, and what makes it hard to face?',
'Who were you grateful for this week, and why?',
'What would you tell a friend who had your day?',
'What felt heavier than it should have?',
'Where did you surprise yourself recently?',
'What do you need more of right now?',
'What did you learn about yourself this week?',
'Which worry turned out smaller than it looked?',
'What boundary would make tomorrow easier?',
'What are you quietly proud of?',
'What question keeps returning to you?'
];
function renderDailyPrompt(){
  const now=new Date();
  const dayNumber=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000);
  document.getElementById('dailyPrompt').textContent=`"${DAILY_PROMPTS[dayNumber%DAILY_PROMPTS.length]}"`;
}
renderDailyPrompt();

async function syncTimezone(userId){
  const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  if(!timezone)return;
  const{data,error}=await sb.from('user_preferences').select('timezone').eq('user_id',userId).maybeSingle();
  if(error||!data||data.timezone===timezone)return;
  const{error:zoneError}=await sb.from('user_preferences').update({timezone}).eq('user_id',userId);
  if(zoneError)console.warn('Could not save your time zone:',zoneError.message);
}

function setBar(id,pct){setTimeout(()=>{const el=document.getElementById(id);if(el)el.style.width=Math.min(100,Math.max(0,pct))+'%';},600);}

function sentimentScore(s){if(!s)return 50;const l=s.toLowerCase();if(l.includes('positive'))return 78;if(l.includes('negative'))return 22;return 50;}

function drawChart(data,labels){
  const mc=document.getElementById('moodChart');if(!mc)return;
  mc.width=mc.offsetWidth||400;mc.height=mc.offsetHeight||130;
  const cx=mc.getContext('2d');const w=mc.width,h=mc.height,pad=18;
  cx.clearRect(0,0,w,h);
  const values=(data||[]).filter(v=>v!=null);
  if(values.length<2){cx.fillStyle=themeVar('--chart-tick');cx.font='300 11px DM Sans';cx.textAlign='center';cx.fillText('Not enough data yet',w/2,h/2);return;}
  const min=Math.min(...values)-8,max=Math.max(...values)+6;
  const xStep=(w-pad*2)/(data.length-1);
  const yScale=(v)=>h-pad-(v-min)/(max-min+1)*(h-pad*2);
  const ps=data.map((v,i)=>({x:pad+i*xStep,y:v==null?null:yScale(v)}));
  const segments=[];
  let segment=[];
  ps.forEach(p=>{
    if(p.y==null){if(segment.length)segments.push(segment);segment=[];}
    else segment.push(p);
  });
  if(segment.length)segments.push(segment);
  const trace=(points)=>{
    cx.beginPath();cx.moveTo(points[0].x,points[0].y);
    for(let i=1;i<points.length;i++){const cp={x:(points[i-1].x+points[i].x)/2,y:(points[i-1].y+points[i].y)/2};cx.quadraticCurveTo(points[i-1].x,points[i-1].y,cp.x,cp.y);}
    cx.lineTo(points[points.length-1].x,points[points.length-1].y);
  };
  const grad=cx.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,themeVar('--gsoft'));grad.addColorStop(1,'rgba(0,0,0,0)');
  segments.filter(points=>points.length>1).forEach(points=>{
    trace(points);
    cx.lineTo(points[points.length-1].x,h);cx.lineTo(points[0].x,h);cx.closePath();cx.fillStyle=grad;cx.fill();
    trace(points);
    cx.strokeStyle=themeVar('--gold2');cx.lineWidth=1.5;cx.stroke();
  });
  const lastPoint=segments[segments.length-1].slice(-1)[0];
  ps.forEach((p,i)=>{
    if(p.y!=null){cx.fillStyle=p===lastPoint?themeVar('--gold'):themeVar('--text3');cx.beginPath();cx.arc(p.x,p.y,3,0,Math.PI*2);cx.fill();}
    if(labels&&labels[i]){cx.fillStyle=themeVar('--chart-tick2');cx.font='400 9px DM Sans';cx.textAlign='center';cx.fillText(labels[i],p.x,h-2);}
  });
}

function buildWeekData(entries){
  const data=[],labels=[];
  for(let i=6;i>=0;i--){
    const d=new Date();d.setDate(d.getDate()-i);
    const ds=d.toDateString();
    const de=entries.filter(e=>e.sentiment&&new Date(e.created_at).toDateString()===ds);
    data.push(de.length?Math.round(de.reduce((a,e)=>a+sentimentScore(e.sentiment),0)/de.length):null);
    labels.push(['Su','Mo','Tu','We','Th','Fr','Sa'][d.getDay()]);
  }
  return{data,labels};
}

function buildMonthData(entries){
  const data=[],labels=[];
  const tomorrow=new Date();tomorrow.setHours(0,0,0,0);tomorrow.setDate(tomorrow.getDate()+1);
  for(let i=3;i>=0;i--){
    const start=new Date(tomorrow);start.setDate(start.getDate()-(i+1)*7);
    const end=new Date(tomorrow);end.setDate(end.getDate()-i*7);
    const inWindow=entries.filter(e=>{const d=new Date(e.created_at);return !!e.sentiment&&d>=start&&d<end;});
    data.push(inWindow.length?Math.round(inWindow.reduce((a,e)=>a+sentimentScore(e.sentiment),0)/inWindow.length):null);
    labels.push('W'+(4-i));
  }
  return{data,labels};
}

function computeConsistency(entries){
  if(!entries.length)return 0;
  const first=new Date(Math.min(...entries.map(e=>new Date(e.created_at).getTime())));
  first.setHours(0,0,0,0);
  const today=new Date();today.setHours(0,0,0,0);
  const totalDays=Math.max(1,Math.round((today-first)/86400000)+1);
  const activeDays=new Set(entries.map(e=>new Date(e.created_at).toDateString())).size;
  return Math.min(100,Math.round((activeDays/totalDays)*100));
}

function renderMoodBars(entries){
  entries=entries.filter(e=>e.sentiment);
  const total=entries.length||1;
  const pos=entries.filter(e=>e.sentiment&&e.sentiment.toLowerCase().match(/positive/)).length;
  const neg=entries.filter(e=>e.sentiment&&e.sentiment.toLowerCase().match(/negative/)).length;
  const neu=entries.length-pos-neg;
  const pp=Math.round(pos/total*100),np=Math.round(neg/total*100),nep=Math.round(neu/total*100);
  setTimeout(()=>{
    document.getElementById('mb-pos').style.width=pp+'%';document.getElementById('mb-pos-pct').textContent=pp+'%';
    document.getElementById('mb-neu').style.width=nep+'%';document.getElementById('mb-neu-pct').textContent=nep+'%';
    document.getElementById('mb-neg').style.width=np+'%';document.getElementById('mb-neg-pct').textContent=np+'%';
  },500);
}

function renderEntries(entries,limit=6){
  const el=document.getElementById('entryCards');
  if(!entries.length){el.innerHTML='<div class="entry-card" style="padding:32px;text-align:center;"><div class="sc-loading">No entries match.</div></div>';return;}
  el.replaceChildren(...entries.slice(0,limit).map(e=>{
    const date=new Date(e.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
    const rawContent=plainText(e.content);
    const preview=rawContent.slice(0,200)+(rawContent.length>200?'…':'');
    const card=window.mnEl('div','entry-card');
    const meta=window.mnEl('div','ec-meta');
    meta.append(window.mnEl('div','mood-tag',e.sentiment||'—'),window.mnEl('div','ec-sub',`${e.sentence_count||0} sentences · ${e.mistake_count||0} corrections`));
    const left=window.mnEl('div');
    left.append(window.mnEl('div','ec-date',date),window.mnEl('div','ec-preview',preview),meta);
    const right=window.mnEl('div','ec-right');
    right.append(window.mnEl('div','ec-words',e.word_count||0),window.mnEl('div','ec-wlbl','words'));
    card.append(left,right);
    return card;
  }));
}

let activeFilter='all';
let searchPool=null;
let viewRequest=0;

function plainText(html){
  const spaced=String(html||'').replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi,' $&');
  return new DOMParser().parseFromString(spaced,'text/html').body.textContent||'';
}

async function fetchSearchPool(){
  const user=window.mnRequireUser();
  if(!user)return allEntries;
  const rows=[];
  for(;;){
    const{data,error}=await sb.from('journal_entries').select('id,content,sentiment,created_at,word_count,sentence_count,mistake_count').eq('user_id',user.id).order('created_at',{ascending:false}).range(rows.length,rows.length+999);
    if(error)throw error;
    if(!data||!data.length)return rows;
    rows.push(...data);
  }
}

async function loadSearchPool(){
  if(!searchPool)searchPool=fetchSearchPool();
  try{
    return await searchPool;
  }catch(e){
    console.warn('Could not load all entries for search:',e);
    searchPool=null;
    return allEntries;
  }
}

async function updateEntryView(){
  const request=++viewRequest;
  const q=document.getElementById('searchInput').value.trim().toLowerCase();
  const pool=q?await loadSearchPool():allEntries;
  if(request!==viewRequest)return;
  const filtered=pool.filter(e=>(activeFilter==='all'||(e.sentiment||'').toLowerCase().includes(activeFilter))&&(!q||plainText(e.content).toLowerCase().includes(q)));
  renderEntries(filtered,q?30:6);
}

function setFilter(el,filter){
  document.querySelectorAll('.filter-pill').forEach(p=>p.classList.remove('active'));el.classList.add('active');
  activeFilter=filter;
  updateEntryView();
}

document.getElementById('searchInput').addEventListener('input',updateEntryView);

function switchTab(el,tab){
  document.querySelectorAll('.ttab').forEach(t=>t.classList.remove('active'));el.classList.add('active');
  const{data,labels}=tab==='week'?buildWeekData(allEntries):buildMonthData(allEntries);
  drawChart(data,labels);
}

function showRecommendationNote(text){
  document.getElementById('recommendationList').replaceChildren(window.mnEl('div','rec-card rec-note',text));
}

function renderRecommendations(cards){
  document.getElementById('recommendationList').replaceChildren(...cards.map(c=>{
    const card=window.mnEl('div','rec-card');
    card.append(window.mnEl('div','rec-tag',c.tag),window.mnEl('div','',c.text),window.mnEl('div','rec-why',c.footer));
    return card;
  }));
}

async function fetchRecommendations(entries,totalCount){
  const consent=await window.mnGetConsent();
  if(!consent.ai_full_history){
    showRecommendationNote('Recommendations are off because Nook AI cannot read your journal history. You can change this in the Privacy Center.');
    return;
  }
  const latestEdit=entries.reduce((latest,e)=>(e.metadata?.edited_at||'')>latest?e.metadata.edited_at:latest,'');
  const cacheKey=`${totalCount}:${entries[0].id}:${latestEdit}`;
  let cached=null;
  try{cached=JSON.parse(mnStore.getItem('mindnook_recommendations_cache')||'null');}catch(e){}
  if(cached&&cached.key===cacheKey){renderRecommendations(cached.cards);return;}
  try{
    const token=await window.mnAccessToken();
    if(!token)throw new Error('no_session');
    const res=await fetch(`${window._env.SUPABASE_URL}/functions/v1/analyze-journal`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
      body:JSON.stringify({mode:'insights'})
    });
    if(!res.ok)throw new Error('recommendations_failed');
    const{aiCards}=await res.json();
    if(!aiCards?.length)throw new Error('recommendations_empty');
    mnStore.setItem('mindnook_recommendations_cache',JSON.stringify({key:cacheKey,cards:aiCards}));
    renderRecommendations(aiCards);
  }catch(e){
    console.warn('Recommendations failed',e);
    showRecommendationNote('Recommendations are unavailable right now. Please try again later.');
  }
}

function renderWeeklyMood(week){
  const rated=week.filter(e=>e.sentiment);
  const summaryEl=document.getElementById('weeklySummary');
  if(!rated.length){summaryEl.appendChild(window.mnEl('div','','No mood data for this week.'));return;}
  const mix=['Positive','Neutral','Negative'].map(mood=>`${mood} ${Math.round(rated.filter(e=>e.sentiment===mood).length/rated.length*100)}%`).join(' · ');
  const scores=rated.filter(e=>e.sentiment_score!=null).map(e=>Number(e.sentiment_score));
  const average=scores.length?`${Math.round(scores.reduce((a,b)=>a+b,0)/scores.length)}/100`:'not available';
  const counts={};
  rated.forEach(e=>{
    let words=e.emotion_words;
    if(typeof words==='string'){try{words=JSON.parse(words);}catch(err){words=[];}}
    (Array.isArray(words)?words:[]).forEach(word=>{const key=String(word).toLowerCase();counts[key]=(counts[key]||0)+1;});
  });
  const top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([word])=>word).join(', ')||'none yet';
  summaryEl.append(
    window.mnEl('div','',`Mood mix: ${mix}`),
    window.mnEl('div','',`Average mood score: ${average}`),
    window.mnEl('div','',`Top emotion words: ${top}`)
  );
}

function injectBaselineDelta(delta){
  const summaryEl=document.getElementById('weeklySummary');
  if(!summaryEl)return;
  const fmt=n=>(n>0?`<span style="color:var(--teal)">↑ +${n}</span>`:n<0?`<span style="color:var(--rose)">↓ ${n}</span>`:`<span style="color:var(--text3)">→ 0</span>`);
  const baselineHtml=`<div style="margin-top:14px;padding:12px 14px;background:rgba(217,197,178,0.05);border:1px solid var(--border);border-radius:10px"><div style="font-size:0.6rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:8px">vs your personal baseline</div><div style="display:flex;gap:16px;flex-wrap:wrap;font-size:0.78rem"><span>Words ${fmt(delta.wordsDelta)} vs avg ${delta.baseline.avgWords}</span><span>Lexical ${fmt(delta.lexDelta)} vs avg ${delta.baseline.avgLex}</span><span>Readability ${fmt(delta.readDelta)} vs avg ${delta.baseline.avgRead}</span></div></div>`;
  summaryEl.insertAdjacentHTML('beforeend',baselineHtml);
}

function injectSentimentBaselineCard(sentimentBaseline,sentimentBaselineDelta){
  if(!sentimentBaseline||!sentimentBaselineDelta)return;
  const summaryEl=document.getElementById('weeklySummary');
  if(!summaryEl)return;
  const interp=sentimentBaselineDelta.interpretation||'within normal range';
  const zScore=sentimentBaselineDelta.zScore||0;
  const color=zScore>1?'var(--teal)':zScore<-1?'var(--rose)':'var(--text3)';
  const html=`<div style="margin-top:10px;padding:12px 14px;background:rgba(217,197,178,0.05);border:1px solid var(--border);border-radius:10px"><div style="font-size:0.6rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:8px">mood vs your personal average</div><div style="font-size:0.78rem;color:${color}">${interp} (z=${zScore > 0 ? '+' : ''}${zScore})</div><div style="font-size:0.72rem;color:var(--text3);margin-top:4px">Your mood baseline: ${sentimentBaseline.muUser}/100 · σ ${sentimentBaseline.stdDev} · ${sentimentBaseline.sampleSize} entries</div></div>`;
  summaryEl.insertAdjacentHTML('beforeend',html);
}

function getTimeOfDay(){const h=new Date().getHours();if(h<12)return'morning';if(h<17)return'afternoon';return'evening';}
function capitalize(s){return s?s.charAt(0).toUpperCase()+s.slice(1):'';}
async function initDashboard(){
  const user=window.mnRequireUser();
  if(!user)return;
  const name=user.user_metadata?.full_name||user.email?.split('@')[0]||'there';
  document.getElementById('navAvatar').textContent=name.charAt(0).toUpperCase();
  document.getElementById('heroGreeting').replaceChildren(`Good ${getTimeOfDay()}, `,window.mnEl('em','',`${capitalize(name)}.`));

  if(window.MindNookBaseline){
    await window.MindNookBaseline.syncGoalsFromSupabase(sb,user.id);
  }
  syncTimezone(user.id).catch(e=>console.warn('Could not save your time zone:',e));

  const{data:entries,error}=await sb.from('journal_entries').select('*').eq('user_id',user.id).order('created_at',{ascending:false}).limit(50);
  if(error){console.error(error);document.getElementById('bannerText').textContent='Could not load your entries. Please refresh and try again.';return;}
  allEntries=entries||[];
  window.MindNookReflectionNudge.render(sb,user.id,allEntries[0]?.created_at,document.getElementById('mnNudgeHost')).catch(()=>{});
  let trueTotal=allEntries.length,entryDates=allEntries;
  if(allEntries.length){
    const{count}=await sb.from('journal_entries').select('id',{count:'exact',head:true}).eq('user_id',user.id);
    if(typeof count==='number')trueTotal=count;
    entryDates=await window.MindNookHistory.getEntryDates(user.id)||allEntries;
  }
  const total=allEntries.length;
  if(total===0){
    document.getElementById('emptyState').style.display='block';
    document.getElementById('analyticsSection').style.display='none';
    document.getElementById('streakVal').textContent='0';
    document.getElementById('totalEntries').textContent='0';
    document.getElementById('consistency').textContent='0%';
    document.getElementById('bannerText').textContent='No entries yet — start writing to see your personal stats.';
    document.getElementById('weeklySummary').innerHTML='No entries yet this week.';
    ['entries','words','mood','streak','mistakes'].forEach(k=>{document.getElementById('stat-'+k).textContent='—';document.getElementById('trend-'+k).textContent='Write to see stats';});
    drawChart([],[]);return;
  }
  document.getElementById('emptyState').style.display='none';
  document.getElementById('analyticsSection').style.display='block';
  const streak=window.MindNookHistory.computeStreak(entryDates);
  const consistency=computeConsistency(entryDates);
  const avgWords=Math.round(allEntries.reduce((a,e)=>a+(e.word_count||0),0)/total);
  const avgMistakes=(allEntries.reduce((a,e)=>a+(e.mistake_count||0),0)/total).toFixed(1);
  const moodCounts={};
  allEntries.forEach(e=>{if(e.sentiment){const k=e.sentiment.toLowerCase().trim();moodCounts[k]=(moodCounts[k]||0)+1;}});
  const dominantMoodEntry=Object.entries(moodCounts).sort((a,b)=>b[1]-a[1])[0];
  const dominantMoodLabel=dominantMoodEntry?capitalize(dominantMoodEntry[0]):'Mixed';
  const dominantMoodPct=dominantMoodEntry?Math.round(dominantMoodEntry[1]/allEntries.filter(e=>e.sentiment).length*100):0;
  const thisWeek=allEntries.filter(e=>new Date(e.created_at)>=new Date(Date.now()-7*86400000));
  const lastWeek=allEntries.filter(e=>{const d=new Date(e.created_at);return d>=new Date(Date.now()-14*86400000)&&d<new Date(Date.now()-7*86400000);});
  const weekWordAvg=thisWeek.length?Math.round(thisWeek.reduce((a,e)=>a+(e.word_count||0),0)/thisWeek.length):0;
  const lastWeekWordAvg=lastWeek.length?Math.round(lastWeek.reduce((a,e)=>a+(e.word_count||0),0)/lastWeek.length):0;
  const dayCount={};allEntries.forEach(e=>{const d=new Date(e.created_at).toLocaleDateString('en-US',{weekday:'long'});dayCount[d]=(dayCount[d]||0)+1;});
  const bestDay=Object.entries(dayCount).sort((a,b)=>b[1]-a[1])[0]?.[0]||'N/A';
  document.getElementById('streakVal').textContent=streak;
  document.getElementById('totalEntries').textContent=trueTotal;
  document.getElementById('consistency').textContent=consistency+'%';
  const circ=2*Math.PI*38;
  document.getElementById('streakRing').style.strokeDashoffset=circ-Math.min(streak/30,1)*circ;
  document.getElementById('stat-entries').textContent=trueTotal;
  document.getElementById('trend-entries').textContent=thisWeek.length+' this week';
  setBar('bar-entries',Math.min(trueTotal/50,1)*100);
  document.getElementById('stat-words').textContent=avgWords;
  document.getElementById('trend-words').textContent=weekWordAvg>lastWeekWordAvg?`↑ up from ${lastWeekWordAvg} last week`:`${weekWordAvg} words this week`;
  setBar('bar-words',Math.min(avgWords/500,1)*100);
  document.getElementById('stat-mood').textContent=dominantMoodLabel;
  document.getElementById('trend-mood').textContent=dominantMoodPct+'% of entries';
  setBar('bar-mood',dominantMoodPct);
  document.getElementById('stat-streak').textContent=streak+' days';
  document.getElementById('trend-streak').textContent=consistency+'% consistency';
  setBar('bar-streak',Math.min(streak/30,1)*100);
  document.getElementById('stat-mistakes').textContent=avgMistakes;
  document.getElementById('trend-mistakes').textContent='Per entry average';
  setBar('bar-mistakes',Math.max(0,100-avgMistakes*10));
  renderMoodBars(allEntries);
  const{data:wd,labels:wl}=buildWeekData(allEntries);
  drawChart(wd,wl);
  renderEntries(allEntries);
  document.getElementById('weeklySummary').innerHTML=`You wrote <b>${thisWeek.length} entries</b> this week averaging <b>${weekWordAvg} words</b>. Streak: <b>${streak} days</b>. Most active day: <b>${bestDay}</b>.`;
  if((await window.mnGetConsent()).sentiment)renderWeeklyMood(thisWeek);
  document.getElementById('bannerText').textContent=`${trueTotal} entries · streak ${streak} days · consistency ${consistency}% · updated ${new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`;

  if(window.MindNookBaseline&&allEntries.length>=3){
    const sentimentBaseline=window.MindNookBaseline.computeSentimentBaseline(allEntries);
    const lastRaw=mnStore.getItem('latestAnalysis');
    if(lastRaw){
      try{
        const lastAnalysis=JSON.parse(lastRaw);
        const delta=window.MindNookBaseline.computeBaselineDelta(lastAnalysis,allEntries);
        if(delta)injectBaselineDelta(delta);
        if(sentimentBaseline&&lastAnalysis.sentimentScore!=null){
          const sentDelta=window.MindNookBaseline.computePersonalBaselineDelta(lastAnalysis.sentimentScore,sentimentBaseline);
          if(sentDelta)injectSentimentBaselineCard(sentimentBaseline,sentDelta);
        }
      }catch(e){}
    }
  }
  const features=await window.mnGetFeatures();
  if(!features.weekly_summary)window.mnMarkFeatureOff(document.getElementById('weeklySummary').parentElement,'Weekly emotional summaries');
  if(!features.mood_tracking)window.mnMarkFeatureOff(document.getElementById('moodChart').closest('.panel'),'Longitudinal mood tracking');
  if(features.recommendations)fetchRecommendations(allEntries,trueTotal);
  else window.mnMarkFeatureOff(document.getElementById('recommendationSection'),'Nook AI recommendations');
}
if(window.__authReady){initDashboard();}
window.addEventListener('auth-ready',initDashboard);
