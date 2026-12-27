const sb=window.__sb;
const EMOTIONS=['Calm','Hopeful','Anxious','Overwhelmed','Burned Out','Motivated','Disconnected','Neutral'];
const FEATURE_LABELS={reminders:'Journaling reminders',weekly_summary:'Weekly emotional summaries',mood_tracking:'Longitudinal mood tracking',vocab_growth:'Vocabulary and writing growth',recommendations:'Reflect AI recommendations'};
const SOURCES={onboarding:'From setup',user:'Added by you',inferred:'Inferred by AI'};
let userId=null;
let goals=[];
let editingId=null;
let started=false;

const byId=id=>document.getElementById(id);

function setStatus(id,text,isError){
  const el=byId(id);
  el.textContent=text;
  el.className='status'+(isError?' error':'');
}

function renderEmotions(selected){
  byId('emotions').replaceChildren(...EMOTIONS.map(name=>{
    const button=window.mnEl('button','option',name);
    button.type='button';
    button.setAttribute('aria-pressed',String(selected.includes(name)));
    button.onclick=()=>button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
    return button;
  }));
}

function renderFeatures(features){
  byId('features').replaceChildren(...window.mnFeatureKeys.map(key=>{
    const row=window.mnEl('label','check');
    const box=document.createElement('input');
    box.type='checkbox';
    box.id='feature-'+key;
    box.checked=features[key];
    row.append(box,document.createTextNode(FEATURE_LABELS[key]));
    return row;
  }));
}

async function loadProfile(){
  const{data,error}=await sb.from('user_preferences').select('*').eq('user_id',userId).maybeSingle();
  if(error){setStatus('profileStatus','Could not load your profile. Please refresh.',true);return null;}
  const prefs=data||{};
  byId('country').value=prefs.country||'prefer_not_to_say';
  byId('stress').value=prefs.stress_level??5;
  byId('stressVal').textContent=byId('stress').value;
  renderEmotions(Array.isArray(prefs.initial_emotions)?prefs.initial_emotions:[]);
  byId('frequency').value=prefs.journaling_frequency||'';
  byId('preferredTime').value=prefs.preferred_time||'';
  byId('emailReminders').checked=prefs.email_reminders===true;
  const stored=prefs.feature_settings||{};
  renderFeatures(Object.fromEntries(window.mnFeatureKeys.map(key=>[key,stored[key]!==false])));
  byId('saveProfile').disabled=false;
  return prefs;
}

async function saveProfile(){
  byId('saveProfile').disabled=true;
  setStatus('profileStatus','Saving…');
  const{error}=await sb.from('user_preferences').upsert({
    user_id:userId,
    country:byId('country').value,
    journaling_frequency:byId('frequency').value,
    preferred_time:byId('preferredTime').value,
    email_reminders:byId('emailReminders').checked,
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
    stress_level:Number(byId('stress').value),
    initial_emotions:[...document.querySelectorAll('#emotions [aria-pressed=true]')].map(el=>el.textContent),
    feature_settings:Object.fromEntries(window.mnFeatureKeys.map(key=>[key,byId('feature-'+key).checked]))
  },{onConflict:'user_id'});
  byId('saveProfile').disabled=false;
  if(error){setStatus('profileStatus','Could not save. Please try again.',true);return;}
  window.mnStore.setItem('mindnook_country',byId('country').value);
  await window.MindNookBaseline.syncGoalsFromSupabase(sb,userId);
  setStatus('profileStatus','Saved.');
}

async function fetchGoals(){
  const{data,error}=await sb.from('user_goals').select('id,text,type,source,status,rejection_count').eq('user_id',userId).order('created_at',{ascending:true});
  if(error)throw error;
  return data||[];
}

async function loadGoals(legacyGoals){
  try{
    let rows=await fetchGoals();
    if(!rows.length&&legacyGoals&&legacyGoals.length){
      const{error}=await sb.rpc('replace_onboarding_goals',{goal_texts:legacyGoals});
      if(error)throw error;
      rows=await fetchGoals();
    }
    goals=rows.filter(goal=>goal.status!=='rejected');
    renderGoals();
    byId('addGoal').disabled=false;
  }catch(e){
    console.warn('Could not load goals:',e);
    setStatus('goalStatus','Could not load your goals. Please refresh.',true);
  }
}

async function changeGoals(request){
  setStatus('goalStatus','Saving…');
  const{error}=await request;
  if(error){setStatus('goalStatus','Could not save. Please try again.',true);return false;}
  editingId=null;
  await loadGoals();
  await window.MindNookBaseline.syncGoalsFromSupabase(sb,userId);
  setStatus('goalStatus','Saved.');
  return true;
}

function updateGoal(goal,changes){
  return changeGoals(sb.from('user_goals').update({...changes,updated_at:new Date().toISOString()}).eq('id',goal.id).eq('user_id',userId));
}

function isDuplicate(text,ownId){
  return goals.some(goal=>goal.id!==ownId&&goal.text.toLowerCase()===text.toLowerCase());
}

function actionButton(label,handler){
  const button=window.mnEl('button','btn',label);
  button.type='button';
  button.onclick=handler;
  return button;
}

function renderGoals(){
  const list=byId('goals');
  if(!goals.length){list.replaceChildren(window.mnEl('p','status','No goals yet.'));return;}
  list.replaceChildren(...goals.map(goal=>{
    const row=window.mnEl('div','goal');
    if(goal.id===editingId){
      const input=document.createElement('input');
      input.type='text';
      input.maxLength=200;
      input.value=goal.text;
      input.className='goal-text';
      input.setAttribute('aria-label','Goal text');
      row.append(input,actionButton('Save',()=>{
        const text=input.value.trim();
        if(!text){setStatus('goalStatus','A goal cannot be empty.',true);return;}
        if(isDuplicate(text,goal.id)){setStatus('goalStatus','You already have that goal.',true);return;}
        updateGoal(goal,{text,type:'explicit',source:'user',status:'active',confidence:1});
      }),actionButton('Cancel',()=>{editingId=null;renderGoals();}));
      return row;
    }
    const copy=window.mnEl('div','goal-text',goal.text);
    const pending=goal.status==='pending_confirmation';
    copy.appendChild(window.mnEl('span','goal-meta',(SOURCES[goal.source]||goal.source)+(pending?' · waiting for your confirmation':'')));
    row.appendChild(copy);
    if(pending)row.appendChild(actionButton('Confirm',()=>updateGoal(goal,{status:'active',confidence:1})));
    row.append(
      actionButton('Edit',()=>{editingId=goal.id;renderGoals();}),
      actionButton('Remove',()=>updateGoal(goal,{status:'rejected',rejection_count:(goal.rejection_count||0)+1}))
    );
    return row;
  }));
}

async function addGoal(){
  const text=byId('newGoal').value.trim();
  if(!text)return;
  if(isDuplicate(text)){setStatus('goalStatus','You already have that goal.',true);return;}
  byId('addGoal').disabled=true;
  const saved=await changeGoals(sb.from('user_goals').insert([{user_id:userId,text,type:'explicit',source:'user',status:'active',confidence:1}]));
  if(saved)byId('newGoal').value='';
  byId('addGoal').disabled=false;
}

byId('stress').addEventListener('input',e=>{byId('stressVal').textContent=e.target.value;});
byId('saveProfile').addEventListener('click',saveProfile);
byId('addGoal').addEventListener('click',addGoal);
byId('newGoal').addEventListener('keydown',e=>{if(e.key==='Enter'&&!byId('addGoal').disabled)addGoal();});

async function init(){
  if(started)return;
  const user=window.mnRequireUser();
  if(!user)return;
  started=true;
  userId=user.id;
  const prefs=await loadProfile();
  await loadGoals(prefs&&Array.isArray(prefs.goals)?prefs.goals:[]);
}

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);
