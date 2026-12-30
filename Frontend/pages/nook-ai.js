document.querySelectorAll('[data-onclick="nook-ai-1"]').forEach(el => el.addEventListener('click', function () { usePrompt(this); }));
document.querySelectorAll('[data-onclick="nook-ai-2"]').forEach(el => el.addEventListener('click', function () { sendMessage(); }));

const SUPABASE_URL=window._env.SUPABASE_URL;
const sb=window.__sb;

let session=null;
let conversationHistory=[];
let userEntries=[];
let consentScopes={sentiment:true,pragmatic:true,temporal:true,goal_inference:true,ai_full_history:true};
const shownClarificationGoals=new Set();

const canvas=document.getElementById('particles');
const ctx2=canvas.getContext('2d');
let pts=[];
function resizeCanvas(){canvas.width=innerWidth;canvas.height=innerHeight;}
resizeCanvas();window.addEventListener('resize',resizeCanvas);
for(let i=0;i<45;i++)pts.push({x:Math.random()*1600,y:Math.random()*900,vx:(Math.random()-.5)*.18,vy:(Math.random()-.5)*.18,r:Math.random()*.9+.2,o:Math.random()*.25+.06});
(function animPts(){
  ctx2.clearRect(0,0,canvas.width,canvas.height);
  pts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;if(p.x<0)p.x=canvas.width;if(p.x>canvas.width)p.x=0;if(p.y<0)p.y=canvas.height;if(p.y>canvas.height)p.y=0;ctx2.beginPath();ctx2.arc(p.x,p.y,p.r,0,Math.PI*2);ctx2.fillStyle=`rgba(91,196,168,${p.o})`;ctx2.fill();});
  requestAnimationFrame(animPts);
})();

function formatTime(){return new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
function getInitials(name){if(!name)return'Y';return name.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2);}

function toPlainText(value){
  return String(value)
    .replace(/^[ \t]*[*+-][ \t]+/gm,'• ')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm,'')
    .replace(/\*\*|__|`/g,'')
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]+?)\*(?![\w*])/g,'$1$2')
    .replace(/\*{2,}/g,'')
    .trim();
}

function addMessage(role,content,animate=true){
  const wrap=document.getElementById('messagesWrap');
  const empty=document.getElementById('emptyState');
  if(empty)empty.remove();
  const div=document.createElement('div');
  div.className=`msg ${role}`;
  if(!animate)div.style.animationDuration='0s';
  const initials=role==='ai'?'◈':getInitials(session?.user?.user_metadata?.full_name||'Y');
  const bubble=window.mnEl('div','msg-bubble');
  if(role==='ai')bubble.appendChild(window.mnEl('div','msg-tag','◦ Nook AI'));
  (role==='ai'?toPlainText(content):String(content)).split('\n').filter(p=>p.trim()).forEach(p=>bubble.appendChild(window.mnEl('p','',p)));
  bubble.appendChild(window.mnEl('div','msg-meta',formatTime()));
  div.append(window.mnEl('div','msg-avatar',initials),bubble);
  wrap.appendChild(div);
  wrap.scrollTop=wrap.scrollHeight;
  return div;
}

let chatSaveQueue=Promise.resolve();

function remember(role,content){
  conversationHistory.push({role,content});
  if(!session||!sb)return;
  const row={user_id:session.user.id,role,content:content.slice(0,20000)};
  chatSaveQueue=chatSaveQueue.then(async()=>{
    const{error}=await sb.from('chat_messages').insert([row]);
    if(error)console.warn('Could not save chat message:',error.message);
  }).catch(e=>console.warn('Could not save chat message:',e));
}

async function restoreChat(){
  try{
    const{data,error}=await sb.from('chat_messages').select('role,content,created_at').eq('user_id',session.user.id).order('id',{ascending:false}).limit(50);
    if(error)throw error;
    if(!data||!data.length)return false;
    data.reverse().forEach(m=>{
      const bubble=addMessage(m.role==='user'?'user':'ai',m.content,false);
      bubble.querySelector('.msg-meta').textContent=new Date(m.created_at).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      conversationHistory.push({role:m.role,content:m.content});
    });
    return true;
  }catch(e){
    console.warn('Could not restore chat:',e);
    return false;
  }
}

function showTyping(){
  const wrap=document.getElementById('messagesWrap');
  const div=document.createElement('div');
  div.id='typingIndicator';
  div.className='typing-bubble';
  div.innerHTML=`
    <div class="msg-avatar" style="width:34px;height:34px;border-radius:50%;background:rgba(91,196,168,0.1);border:1px solid rgba(91,196,168,0.22);display:flex;align-items:center;justify-content:center;font-size:1rem;color:var(--teal);">◈</div>
    <div class="typing-dots"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>`;
  wrap.appendChild(div);
  wrap.scrollTop=wrap.scrollHeight;
}

function hideTyping(){const t=document.getElementById('typingIndicator');if(t)t.remove();}

async function loadUserData(){
  if(!session)return;
  try{
    const[entries,totalCount,entryDates]=await Promise.all([
      window.MindNookHistory.getHistory(session.user.id,20),
      fetchTotalEntryCount(session.user.id),
      window.MindNookHistory.getEntryDates(session.user.id)
    ]);
    if(!entries||!entries.length){setEmptySidebar();return;}
    userEntries=entries;
    totalEntryCount=totalCount!=null?totalCount:entries.length;
    buildSidebar(entries,totalEntryCount,entryDates);
  }catch(e){console.warn('Failed to load user data:',e);setEmptySidebar();}
}

async function fetchTotalEntryCount(userId){
  if(!sb)return null;
  try{
    const{count,error}=await sb.from('journal_entries').select('id',{count:'exact',head:true}).eq('user_id',userId);
    if(error)throw error;
    return typeof count==='number'?count:null;
  }catch(e){console.warn('Could not fetch total entry count:',e);return null;}
}

function setEmptySidebar(){
  document.getElementById('ctx-mood').innerText='—';
  document.getElementById('ctx-mood-sub').innerText='No entries yet';
  document.getElementById('ctx-streak').innerText='0';
  document.getElementById('ctx-streak-sub').innerText='Start writing today';
  document.getElementById('ctx-stability').innerText='—';
  document.getElementById('ctx-stability-sub').innerText='Write to track';
  document.getElementById('ctx-vocab').innerText='—';
  document.getElementById('ctx-vocab-sub').innerText='Growing with you';
  document.getElementById('ctx-entries').innerText='0';
  document.getElementById('ctx-entries-sub').innerText='Your journey begins here';
  document.getElementById('themeTags').innerHTML='<span class="theme-tag neu">No themes yet</span>';
}

function mean(values){return values.reduce((a,b)=>a+b,0)/values.length;}

function signed(value,digits){
  const rounded=Number(value.toFixed(digits));
  return(rounded>0?'+':'')+rounded.toFixed(digits);
}

function describeStability(chronological){
  const scores=chronological.filter(e=>window.MindNookBaseline.hasMood(e)).map(e=>window.MindNookBaseline.computeNumericSentimentScore(e));
  if(scores.length<4)return{value:'—',detail:'Needs 4 rated entries'};
  const average=mean(scores);
  const variance=mean(scores.map(s=>(s-average)**2));
  const half=Math.floor(scores.length/2);
  const change=mean(scores.slice(-half))-mean(scores.slice(0,half));
  const deviation=Math.sqrt(variance);
  return{
    value:deviation<10?'Steady':deviation<20?'Variable':'Volatile',
    detail:`Variance ${variance.toFixed(0)} · mood ${signed(change,1)} vs earlier`
  };
}

function describeVocabulary(chronological){
  const values=chronological.map(e=>parseFloat(e.lexical_diversity)).filter(v=>v>0);
  if(values.length<4)return{value:'—',detail:'Needs 4 analysed entries'};
  const half=Math.floor(values.length/2);
  const earlier=mean(values.slice(0,half));
  const recent=mean(values.slice(-half));
  return{
    value:signed(recent-earlier,2),
    detail:`Lexical diversity ${earlier.toFixed(2)} → ${recent.toFixed(2)}`
  };
}

function buildSidebar(entries,totalCount,entryDates){
  const resolvedTotal=typeof totalCount==='number'?totalCount:entries.length;
  const sentiments=entries.map(e=>e.sentiment).filter(Boolean);
  const posCount=sentiments.filter(s=>s==='Positive').length;
  const moodPct=sentiments.length?Math.round(posCount/sentiments.length*100):0;
  const streak=window.MindNookHistory.computeStreak(entryDates||entries);
  const chronological=[...entries].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const stability=describeStability(chronological);
  const vocabulary=describeVocabulary(chronological);
  document.getElementById('ctx-mood').innerText=moodPct+'%';
  document.getElementById('ctx-mood-sub').innerText=moodPct>60?'Positive trend':'Room to grow';
  document.getElementById('ctx-streak').innerText=streak;
  document.getElementById('ctx-streak-sub').innerText=streak>0?`${streak} day${streak>1?'s':''} in a row`:'Write today to start';
  document.getElementById('ctx-stability').innerText=stability.value;
  document.getElementById('ctx-stability-sub').innerText=stability.detail;
  document.getElementById('ctx-vocab').innerText=vocabulary.value;
  document.getElementById('ctx-vocab-sub').innerText=vocabulary.detail;
  document.getElementById('ctx-entries').innerText=resolvedTotal;
  document.getElementById('ctx-entries-sub').innerText='Total reflections';
  const allEmotionWords=entries.flatMap(e=>{try{return Array.isArray(e.emotion_words)?e.emotion_words:(JSON.parse(e.emotion_words||'[]'));}catch{return[];}});
  const wordFreq={};
  allEmotionWords.forEach(w=>{if(w)wordFreq[w]=(wordFreq[w]||0)+1;});
  const topThemes=Object.entries(wordFreq).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([w])=>w);
  const posWords=window.MindNookSentiment.POSITIVE;
  const negWords=window.MindNookSentiment.NEGATIVE;
  const tagsEl=document.getElementById('themeTags');
  if(topThemes.length===0){tagsEl.innerHTML='<span class="theme-tag neu">Write more to reveal themes</span>';return;}
  tagsEl.replaceChildren(...topThemes.map(w=>window.mnEl('span',`theme-tag ${posWords.has(w)?'pos':negWords.has(w)?'neg':'neu'}`,w)));
}

async function handleAcuteRisk(acuteResult){
  const countryCode=await window.mnGetCountry();
  const resource=window.MindNookCrisisBanner?await window.MindNookCrisisBanner.loadResource(countryCode):{name:'International Association for Suicide Prevention',number:'',url:'https://www.iasp.info/resources/Crisis_Centres/'};
  if(window.MindNookCrisisBanner){
    window.MindNookCrisisBanner.renderAcuteBanner(resource,async()=>{
      if(session&&sb){
        try{await sb.from('escalation_events').update({acknowledged:true}).eq('user_id',session.user.id).eq('type','acute').eq('acknowledged',false);}catch(e){}
      }
    });
  }
  if(session&&sb){
    try{await sb.from('escalation_events').insert([{user_id:session.user.id,type:'acute',confidence:acuteResult.confidence,acknowledged:false}]);}catch(e){}
  }
}

async function replyWithSafety(msg){
  const resource=await window.MindNookCrisisBanner.loadResource(await window.mnGetCountry());
  const contact=resource.number?`${resource.name}: ${resource.number}`:`${resource.name}: ${resource.url}`;
  const reply="I'm really glad you told me, and I'm concerned about your safety.\nPlease contact this crisis line or your local emergency number now.\n"+contact+"\nIf you can, tell someone you trust and ask them to stay with you.";
  addMessage('ai',reply);
  remember('assistant',reply);
}

async function sendMessage(){
  const input=document.getElementById('chatInput');
  const sendBtn=document.getElementById('sendBtn');
  const msg=input.value.trim();
  if(!msg)return;
  if(inFlight&&!isAcuteRisk(msg))return;

  if(window.MindNookCrisisScreen){
    const acuteResult=window.MindNookCrisisScreen.screenForAcuteRisk(msg);
    if(acuteResult.triggered){
handleAcuteRisk(acuteResult);
addMessage('user',msg);
remember('user',msg);
input.value='';input.style.height='auto';
sendBtn.disabled=true;
await replyWithSafety(msg);
return;
}
  }

  addMessage('user',msg);
  remember('user',msg);
  const priorHistory=conversationHistory.slice(0,-1).slice(-8);
  input.value='';input.style.height='auto';
  sendBtn.disabled=true;
  inFlight=true;
  try{
  showTyping();
consentScopes=await window.mnGetConsent();
  const accessToken=await window.mnAccessToken();
  if(!accessToken){
    hideTyping();
    addMessage('ai','Your session has expired. Please sign in again.');
    return;
  }

  let currentLayers=null;
  if(window.MindNookBaseline&&userEntries.length>0){
    const lastAnalysisRaw=mnStore.getItem('latestAnalysis');
    const lastAnalysis=lastAnalysisRaw?JSON.parse(lastAnalysisRaw):{};
    const lastText=mnStore.getItem('latestJournalText')||'';

    const l1Raw={
      sentiment:lastAnalysis.sentiment||(userEntries[0]?.sentiment)||'Neutral',
      positiveWordCount:lastAnalysis.positiveWordCount||0,
      negativeWordCount:lastAnalysis.negativeWordCount||0,
    };
    const l1=consentScopes.sentiment?l1Raw:{sentiment:'Neutral',positiveWordCount:0,negativeWordCount:0,disabled:true};
    const l2=lastAnalysis.pragmatic&&consentScopes.pragmatic?lastAnalysis.pragmatic:window.MindNookBaseline.classifyPragmatic(lastText||msg,consentScopes);
    const l3=await window.MindNookBaseline.classifyTemporalTrend(userEntries,{consent:consentScopes});
    const storedGoals=JSON.parse(mnStore.getItem('mindnook_goals')||'[]');
    const typedGoals=session?.user?.id&&consentScopes.goal_inference?await window.MindNookBaseline.fetchTypedGoals(sb,session.user.id):null;
    const l4=storedGoals.length>0
      ?window.MindNookBaseline.computeGoalAlignment(lastAnalysis,userEntries,typedGoals,consentScopes)
      :{score:null,label:'No goals set',detail:'',goals:[]};
    if(l4.lowConfidenceGoal&&window.MindNookGoalClarification&&!shownClarificationGoals.has(l4.lowConfidenceGoal.id)){
      shownClarificationGoals.add(l4.lowConfidenceGoal.id);
      window.MindNookGoalClarification.renderClarificationPrompt(l4.lowConfidenceGoal,{
        supabaseUrl:SUPABASE_URL,accessToken
      });
    }
    const cfpW=parseFloat(mnStore.getItem('mindnook_cfp')||'0.4');
    const cfnW=parseFloat(mnStore.getItem('mindnook_cfn')||'0.6');
    const wTask=parseFloat(mnStore.getItem('mindnook_w_task')||'0.4');
    const wSafety=parseFloat(mnStore.getItem('mindnook_w_safety')||'0.35');
    const lambdaPrivacy=parseFloat(mnStore.getItem('mindnook_lambda_privacy')||'0.15');
    const lambdaAutonomy=parseFloat(mnStore.getItem('mindnook_lambda_autonomy')||'0.10');
    const autonomyPref=parseFloat(mnStore.getItem('mindnook_autonomy_pref')||'0.5');
    const l5Raw=window.MindNookBaseline.buildUtilityScore(l1,l2,l3,l4,{cfp_weight:cfpW,cfn_weight:cfnW,w_task:wTask,w_safety:wSafety,lambda_privacy:lambdaPrivacy,lambda_autonomy:lambdaAutonomy,autonomy_preference:autonomyPref},userEntries,consentScopes);
    const l5Detail=window.MindNookBaseline.applyEthicalFilter(l5Raw.action,userEntries,l1,{l3,rawText:lastText||msg,typedGoals,returnDetails:true});
    const l5={...l5Raw,action:l5Detail.action,hyperboleScore:l5Detail.hyperboleScore,contextCollapseGuard:l5Detail.contextCollapseGuard};

    currentLayers={l1,l2,l3,l4,l5};
  }
const layers=currentLayers?{action:currentLayers.l5.action,style:currentLayers.l2.dominant,trend:currentLayers.l3.label}:{};

  try{
    const res=await fetch(`${SUPABASE_URL}/functions/v1/analyze-journal`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
      body:JSON.stringify({text:msg,mode:'chat',layers,history:priorHistory,entry_id:null,tz_offset:new Date().getTimezoneOffset()})
    }).catch(e=>{window.MindNookCrisisBanner?.renderSupportNote();throw e;});
    const data=await res.json().catch(()=>null);
    if(data?.safety){
      hideTyping();
      handleAcuteRisk({confidence:0.8});
      await replyWithSafety(msg);
      return;
    }
    if(!data||data.safetyUnknown)window.MindNookCrisisBanner?.renderSupportNote();
    if(res.status===429){hideTyping();addMessage('ai','You are sending messages quickly. Please wait a minute and try again.');return;}
    if(!res.ok||!data){console.warn('Edge function error:',res.status);throw new Error('edge_fn_error');}
    hideTyping();
    let reply=data.reply||data.response||data.message||data.content||data.text;
    if(!reply)throw new Error('empty_reply');
    reply=toPlainText(reply);
    addMessage('ai',reply);
    remember('assistant',reply);
    if(data.noEntries)return;
    if(window.MindNookExplanation){
      const lastBubble=document.querySelector('#messagesWrap .msg.ai:last-child .msg-bubble');
      if(lastBubble){
        const explainContainer=document.createElement('div');
        lastBubble.appendChild(explainContainer);
        window.MindNookExplanation.renderExplanationPanel(explainContainer,currentLayers||{},{
          supabaseClient:sb,
          userId:session?.user?.id,
          entryId:null,
        });
      }
    }
    if(window.MindNookFeedbackControls){
      const lastBubble=document.querySelector('#messagesWrap .msg.ai:last-child .msg-bubble');
      if(lastBubble){
        const feedbackContainer=document.createElement('div');
        lastBubble.appendChild(feedbackContainer);
        window.MindNookFeedbackControls.renderFeedbackControls(feedbackContainer,{
          supabaseClient:sb,
          userId:session?.user?.id,
          entryId:null,
          action:currentLayers&&currentLayers.l5?currentLayers.l5.action:null,
        });
      }
    }
  }catch(err){
    console.warn('AI call failed:',err);
    hideTyping();
    addMessage('ai','AI unavailable. Please try again in a moment.');
  }
  }finally{
    hideTyping();
    inFlight=false;
    sendBtn.disabled=chatInput.value.trim().length===0;
  }
}

function usePrompt(el){
  const input=document.getElementById('chatInput');
  input.value=el.textContent;
  input.dispatchEvent(new Event('input'));
  input.focus();
}

async function signOut(){await window.signOut();}
window.signOut=signOut;

async function checkWeightAdjustmentNotice(){
  if(!session||!sb)return;
  try{
    const{data,error}=await sb.from('user_preferences').select('weights_last_adjusted_at,w_task,w_safety,lambda_privacy,lambda_autonomy,cfp_weight,cfn_weight').eq('user_id',session.user.id).maybeSingle();
    if(error||!data||!data.weights_last_adjusted_at)return;
    const lastSeen=mnStore.getItem('mindnook_last_seen_adjustment');
    if(lastSeen===data.weights_last_adjusted_at)return;
    mnStore.setItem('mindnook_last_seen_adjustment',data.weights_last_adjusted_at);
    if(window.MindNookFeedbackControls){
      const wrap=document.getElementById('messagesWrap');
      window.MindNookFeedbackControls.renderAdjustmentNotice(wrap,{
        onRevert:async()=>{
          const accessToken=await window.mnAccessToken();
          if(!accessToken)throw new Error('no_session');
          const res=await fetch(`${SUPABASE_URL}/functions/v1/preference-learning`,{
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
            body:JSON.stringify({revert:true})
          });
          if(!res.ok)throw new Error('revert_failed');
          const reverted=await res.json();
          window.MindNookBaseline.storePreferences(reverted.weights);
          mnStore.removeItem('mindnook_last_seen_adjustment');
        }
      });
    }
  }catch(e){console.warn('Could not check weight adjustment notice:',e);}
}

let started=false;
async function init(){
  if(started)return;
  const user=window.mnRequireUser();
  if(!user)return;
  started=true;
  session=window.__session;
  if(window.MindNookBaseline){
    consentScopes=await window.MindNookBaseline.loadConsentScopes(sb,user.id);
  }
  await checkWeightAdjustmentNotice();
  if(window.MindNookBaseline){
    await window.MindNookBaseline.syncGoalsFromSupabase(sb,user.id);
  }
  await loadUserData();
  if(await restoreChat())return;
  const consent=await window.mnGetConsent();
  setTimeout(()=>{
    const greeting=!consent.ai_full_history
      ?`Hey, I'm Nook AI, a reflective companion. Access to your journal history is turned off, so I only see what you write in this chat.\n\nWhat's on your mind?`
      :userEntries.length>0
      ?`Hey, I'm Nook AI — a reflective companion woven from your own journal. I notice the patterns you might not see yourself: the moods, the words you return to, the story shape underneath it all.\n\nI've been reading through your ${userEntries.length} most recent of ${totalEntryCount} total entries, and lately your writing carries a ${userEntries[0]?.sentiment||'thoughtful'} tone — ${Math.round(userEntries.filter(e=>e.sentiment==='Positive').length/userEntries.length*100)}% of those recent entries lean positive.\n\nWhat would you like to explore together?`
      :`Hey, I'm Nook AI — a reflective companion woven from your own journal. I notice the patterns you might not see yourself: the moods, the words you return to, the story shape underneath it all.\n\nRight now your journal is just beginning, so I don't have much to go on yet. Write a few reflections in the Canvas, and I'll start to notice the patterns that make your story yours.\n\nFor now — what's on your mind?`;
    addMessage('ai',greeting);
  },600);
}

const chatInput=document.getElementById('chatInput');
const sendBtn=document.getElementById('sendBtn');
let inFlight=false;
let totalEntryCount=0;

function isAcuteRisk(text){
  return !!(window.MindNookCrisisScreen&&window.MindNookCrisisScreen.screenForAcuteRisk(text).triggered);
}

chatInput.addEventListener('input',function(){
  this.style.height='auto';
  this.style.height=Math.min(this.scrollHeight,100)+'px';
  const text=this.value.trim();
  sendBtn.disabled=!text||(inFlight&&!isAcuteRisk(text));
});

chatInput.addEventListener('keydown',function(e){
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!sendBtn.disabled)sendMessage();}
});

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);