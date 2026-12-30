document.querySelectorAll('[data-onclick="onboarding-1"]').forEach(el => el.addEventListener('click', function () { goTo(2); }));
document.querySelectorAll('[data-onclick="onboarding-2"]').forEach(el => el.addEventListener('click', function () { toggleGoal(this); }));
document.querySelectorAll('[data-onclick="onboarding-3"]').forEach(el => el.addEventListener('click', function () { toggleChip(this); }));
document.querySelectorAll('[data-oninput="onboarding-4"]').forEach(el => el.addEventListener('input', function () { updateStress(this.value); }));
document.querySelectorAll('[data-onclick="onboarding-5"]').forEach(el => el.addEventListener('click', function () { togglePill(this,'freq'); }));
document.querySelectorAll('[data-onclick="onboarding-6"]').forEach(el => el.addEventListener('click', function () { togglePill(this,'time'); }));
document.querySelectorAll('[data-onclick="onboarding-7"]').forEach(el => el.addEventListener('click', function () { toggleSwitch(this); }));
document.querySelectorAll('[data-onclick="onboarding-8"]').forEach(el => el.addEventListener('click', function () { enterMindNook(); }));
document.querySelectorAll('[data-onclick="onboarding-9"]').forEach(el => el.addEventListener('click', function () { goBack(); }));
document.querySelectorAll('[data-onclick="onboarding-10"]').forEach(el => el.addEventListener('click', function () { goNext(); }));

  (function(){
  var saved=(function(){try{return localStorage.getItem('mindnook_theme')||'dark';}catch(e){return 'dark';}})();
  document.documentElement.setAttribute('data-theme',saved);
  document.getElementById('mnThemeBtn').addEventListener('click',function(){
    var current=document.documentElement.getAttribute('data-theme');
    var next=current==='dark'?'light':'dark';
    document.documentElement.setAttribute('data-theme',next);
    try{localStorage.setItem('mindnook_theme',next);}catch(e){}
  });
})();
const SUPABASE_URL=window._env.SUPABASE_URL;
const sb=window.__sb;

let current=1;
const total=7;
let calibrationWizard=null;

function initCalibrationWizard(values){
  const container=document.getElementById('calibrationWizardContainer');
  if(!container||calibrationWizard)return;
  calibrationWizard=window.MindNookCalibrationWizard.renderCalibrationWizard(container,{
    initialCfp:values?.cfp??0.4,
    initialCfn:values?.cfn??0.6,
    initialWeights:values||{}
  });
}

const DRAFT_KEY='mindnook_onboarding_draft';
const CONSENT_KEYS=['sentiment','pragmatic','temporal','goal_inference','ai_full_history'];
let setupReady=Promise.resolve();

function waitForAuth(){
  if(window.__authReady)return Promise.resolve();
  return new Promise(resolve=>window.addEventListener('auth-ready',resolve,{once:true}));
}

function setSelected(el,on){
  el.classList.toggle('selected',on);
  el.setAttribute('aria-pressed',String(on));
}

function setSwitch(id,on){
  const el=document.getElementById(id);
  el.classList.toggle('on',on);
  el.setAttribute('aria-checked',String(on));
}

function applyState(state){
  if(Array.isArray(state.goals)){
    document.querySelectorAll('.goal-card').forEach(el=>setSelected(el,state.goals.includes(el.querySelector('.gc-title').textContent.trim())));
  }
  if(Array.isArray(state.emotions)){
    document.querySelectorAll('.chip').forEach(el=>setSelected(el,state.emotions.includes(el.textContent.trim())));
  }
  if(state.stress!=null){
    document.getElementById('stressSlider').value=state.stress;
    updateStress(state.stress);
  }
  if(state.country)document.getElementById('countrySelect').value=state.country;
  [['freq',state.frequency],['time',state.time]].forEach(([group,value])=>{
    if(!value)return;
    document.querySelectorAll(PILL_GROUPS[group]).forEach(el=>setSelected(el,el.textContent.trim()===value));
  });
  if(state.features){
    window.mnFeatureKeys.forEach(key=>setSwitch('feature-'+key,state.features[key]!==false));
  }
  if(state.consent){
    CONSENT_KEYS.forEach(key=>setSwitch('consent-'+key,state.consent[key]!==false));
  }
}

function readConsent(){
  return Object.fromEntries(CONSENT_KEYS.map(key=>[key,document.getElementById('consent-'+key).classList.contains('on')]));
}

function readState(){
  const pill=group=>document.querySelector(PILL_GROUPS[group]+'.selected')?.textContent.trim()||'';
  const values=calibrationWizard?calibrationWizard.getValues():null;
  return {
    goals:[...document.querySelectorAll('.goal-card.selected .gc-title')].map(el=>el.textContent.trim()),
    emotions:selectedTexts('.chip.selected'),
    stress:parseInt(document.getElementById('stressSlider').value,10),
    country:document.getElementById('countrySelect').value,
    frequency:pill('freq'),
    time:pill('time'),
    features:readFeatureSettings(),
    consent:readConsent(),
    calibration:values
  };
}

function saveDraft(){
  if(!calibrationWizard)return;
  try{window.mnStore.setItem(DRAFT_KEY,JSON.stringify(readState()));}catch(e){}
}

function readDraft(){
  try{return JSON.parse(window.mnStore.getItem(DRAFT_KEY)||'null');}catch(e){return null;}
}

async function fetchSavedState(userId){
  const[prefsResult,consentResult]=await Promise.all([
    sb.from('user_preferences').select('*').eq('user_id',userId).maybeSingle(),
    sb.from('user_consent_scopes').select('*').eq('user_id',userId).maybeSingle()
  ]);
  if(prefsResult.error)throw prefsResult.error;
  if(consentResult.error)throw consentResult.error;
  const prefs=prefsResult.data;
  const state={consent:consentResult.data||undefined};
  if(!prefs)return state;
  const baseline=prefs.calibration_baseline||prefs;
  return {
    ...state,
    goals:Array.isArray(prefs.goals)?prefs.goals:[],
    emotions:Array.isArray(prefs.initial_emotions)?prefs.initial_emotions:[],
    stress:prefs.stress_level,
    country:prefs.country,
    frequency:prefs.journaling_frequency,
    time:prefs.preferred_time,
    features:prefs.feature_settings||undefined,
    calibration:{
      cfp:baseline.cfp_weight,
      cfn:baseline.cfn_weight,
      w_task:baseline.w_task,
      w_safety:baseline.w_safety,
      lambda_privacy:baseline.lambda_privacy,
      lambda_autonomy:baseline.lambda_autonomy
    }
  };
}

async function restoreSetup(){
  let calibration=null;
  try{
    await waitForAuth();
    const user=window.__user;
    if(!user)return;
    try{
      const saved=await fetchSavedState(user.id);
      applyState(saved);
      calibration=saved.calibration;
    }catch(e){
      console.warn('Could not load your saved setup:',e);
    }
    const draft=readDraft();
    if(draft){
      applyState(draft);
      calibration=draft.calibration||calibration;
    }
  }finally{
    initCalibrationWizard(calibration);
    if(current===total)renderSummary();
  }
}

['click','input','change'].forEach(type=>document.querySelector('.card').addEventListener(type,()=>setTimeout(saveDraft,0)));

function updateUI(){
  const header=document.getElementById('cardHeader');
  header.style.display=current===1?'none':'flex';
  document.getElementById('progressFill').style.width=((current/total)*100)+'%';
  document.getElementById('stepLabel').textContent='Step '+current+' of '+total;
  document.getElementById('backBtn').disabled=current<=1;
  const navRow=document.getElementById('navRow');
  navRow.style.display=current===1||current===7?'none':'flex';
}

function goTo(n){
  const prev=document.getElementById('step'+current);
  prev.classList.remove('visible');
  setTimeout(()=>{
    prev.classList.remove('active');
    current=n;
    if(n===total)renderSummary();
    const next=document.getElementById('step'+current);
    next.classList.add('active');
    setTimeout(()=>next.classList.add('visible'),20);
    updateUI();
    window.scrollTo({top:0,behavior:'smooth'});
  },300);
}

function goNext(){if(current<total)goTo(current+1);}
function goBack(){if(current>1)goTo(current-1);}
function toggleGoal(el){el.setAttribute('aria-pressed',String(el.classList.toggle('selected')));}
function toggleChip(el){el.setAttribute('aria-pressed',String(el.classList.toggle('selected')));}
const PILL_GROUPS={freq:'[data-onclick="onboarding-5"]',time:'[data-onclick="onboarding-6"]'};
function togglePill(el,group){
  document.querySelectorAll(PILL_GROUPS[group]).forEach(p=>{p.classList.remove('selected');p.setAttribute('aria-pressed','false');});
  el.classList.add('selected');
  el.setAttribute('aria-pressed','true');
}
function toggleSwitch(el){el.setAttribute('aria-checked',String(el.classList.toggle('on')));}
function updateStress(v){document.getElementById('stressVal').textContent=v;}

function selectedTexts(selector){return [...document.querySelectorAll(selector)].map(el=>el.textContent.trim());}
function readFeatureSettings(){
  return Object.fromEntries(window.mnFeatureKeys.map(key=>[key,document.getElementById('feature-'+key).classList.contains('on')]));
}

function renderSummary(){
  const goals=selectedTexts('.goal-card.selected .gc-title');
  const emotions=selectedTexts('.chip.selected');
  const frequency=selectedTexts(PILL_GROUPS.freq+'.selected')[0];
  const time=selectedTexts(PILL_GROUPS.time+'.selected')[0];
  const features=readFeatureSettings();
  const featureLabels={reminders:'Show journaling reminders',weekly_summary:'Show a weekly emotional summary',mood_tracking:'Track your mood over time',vocab_growth:'Follow vocabulary and writing growth',recommendations:'Offer AI recommendations'};
  const lines=window.mnFeatureKeys.filter(key=>features[key]).map(key=>featureLabels[key]);
  if(!lines.length)lines.push('Keep a private journal with the extras turned off');
  document.getElementById('summaryList').replaceChildren(...lines.map(line=>window.mnEl('li','',line)));
  document.getElementById('summaryPills').replaceChildren(...[...goals,...emotions].map(text=>window.mnEl('span','pill-select selected',text)));
  const sentences=[goals.length?`You chose to focus on: ${goals.join(', ').toLowerCase()}.`:'You have not picked a goal yet. You can add one any time in Profile & Goals.'];
  if(emotions.length)sentences.push(`Recently you have felt ${emotions.join(', ').toLowerCase()}.`);
  sentences.push(`Stress level: ${document.getElementById('stressSlider').value}/10.`);
  if(frequency)sentences.push(`You plan to reflect ${frequency.toLowerCase()}${time?', usually in the '+time.toLowerCase():''}.`);
  document.getElementById('summaryText').textContent=sentences.join(' ');
}

async function enterMindNook(){
  const countryVal=document.getElementById('countrySelect')?.value||'';
  if(!countryVal){
    document.getElementById('countryError').style.display='block';
    goTo(3);
    return;
  }
  document.getElementById('countryError').style.display='none';

  const btn=document.getElementById('enterBtn');
  const btnMarkup=btn.innerHTML;
  btn.disabled=true;
  btn.textContent='Saving…';
  await setupReady;

  let saveStatus=document.getElementById('saveStatus');
  if(!saveStatus){
    saveStatus=document.createElement('div');
    saveStatus.id='saveStatus';
    saveStatus.setAttribute('role','alert');
    saveStatus.style.cssText='margin-top:12px;font-size:0.82rem;color:var(--rose,#c47a8a)';
    btn.insertAdjacentElement('afterend',saveStatus);
  }
  saveStatus.textContent='';
  const fail=(label,error)=>{
    console.warn(label,error);
    saveStatus.textContent='Could not save your setup. '+(error?.message||'Please check your connection and try again.');
    btn.innerHTML=btnMarkup;
    btn.disabled=false;
  };

  const user=window.mnRequireUser();
  if(!user){return;}

  const selectedGoals=[...document.querySelectorAll('.goal-card.selected')].map(el=>el.querySelector('.gc-title').textContent.trim());
  const selectedEmotions=[...document.querySelectorAll('.chip.selected')].map(el=>el.textContent.trim());
  const stressVal=parseInt(document.getElementById('stressSlider')?.value||'5');
  const freqEl=document.querySelector(PILL_GROUPS.freq+'.selected');
  const timeEl=document.querySelector(PILL_GROUPS.time+'.selected');
  const journalingFrequency=freqEl?freqEl.textContent.trim():'';
  const preferredTime=timeEl?timeEl.textContent.trim():'';

  const wizardValues=calibrationWizard?calibrationWizard.getValues():{cfp:0.4,cfn:0.6};
  const presetNames=Object.keys(window.MindNookCalibrationWizard.PRESETS);
  const matchedPreset=presetNames.find(name=>{
    const p=window.MindNookCalibrationWizard.PRESETS[name];
    return Math.abs(p.cfp-wizardValues.cfp)<0.005&&Math.abs(p.cfn-wizardValues.cfn)<0.005;
  });
  const interventionPreference=matchedPreset||'custom';

  mnStore.setItem('mindnook_goals',JSON.stringify(selectedGoals));
  mnStore.setItem('mindnook_emotions',JSON.stringify(selectedEmotions));
  mnStore.setItem('mindnook_stress',String(stressVal));
  mnStore.setItem('mindnook_cfp',String(wizardValues.cfp));
  mnStore.setItem('mindnook_cfn',String(wizardValues.cfn));
  mnStore.setItem('mindnook_country',countryVal);
  if(wizardValues.w_task!=null)mnStore.setItem('mindnook_w_task',String(wizardValues.w_task));
  if(wizardValues.w_safety!=null)mnStore.setItem('mindnook_w_safety',String(wizardValues.w_safety));
  if(wizardValues.lambda_privacy!=null)mnStore.setItem('mindnook_lambda_privacy',String(wizardValues.lambda_privacy));
  if(wizardValues.lambda_autonomy!=null)mnStore.setItem('mindnook_lambda_autonomy',String(wizardValues.lambda_autonomy));

  const consentScopes=readConsent();
  try{
    const{error}=await sb.from('user_consent_scopes').upsert({user_id:user.id,...consentScopes},{onConflict:'user_id'});
    if(error)throw error;
  }catch(e){
    fail('Could not save consent scopes:',e);
    return;
  }

  try{
    const{error}=await sb.from('user_preferences').upsert({
      user_id:user.id,
      goals:selectedGoals,
      initial_emotions:selectedEmotions,
      stress_level:stressVal,
      journaling_frequency:journalingFrequency,
      feature_settings:readFeatureSettings(),
      preferred_time:preferredTime,
      timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      cfp_weight:wizardValues.cfp,
      cfn_weight:wizardValues.cfn,
      w_task:wizardValues.w_task,
      w_safety:wizardValues.w_safety,
      lambda_privacy:wizardValues.lambda_privacy,
      lambda_autonomy:wizardValues.lambda_autonomy,
      intervention_preference:interventionPreference,
      calibration_baseline:{
        cfp_weight:wizardValues.cfp,
        cfn_weight:wizardValues.cfn,
        w_task:wizardValues.w_task,
        w_safety:wizardValues.w_safety,
        lambda_privacy:wizardValues.lambda_privacy,
        lambda_autonomy:wizardValues.lambda_autonomy,
      },
      country:countryVal
    },{onConflict:'user_id'});
    if(error)throw error;
  }catch(e){
    fail('Could not save preferences:',e);
    return;
  }

  try{
    const{error}=await sb.rpc('replace_onboarding_goals',{goal_texts:selectedGoals});
    if(error)throw error;
  }catch(e){
    fail('Could not sync typed goals:',e);
    return;
  }

  window.mnStore.removeItem(DRAFT_KEY);
  window.mnStore.removeItem('mindnook_insights_cache');
  window.location.href='dashboard.html';
}

async function requireTermsAcceptance(){
  const{data:{session}}=await sb.auth.getSession();
  if(!session||session.user.user_metadata?.terms_accepted_at)return;
  const{data,error}=await sb.from('user_preferences').select('user_id').eq('user_id',session.user.id).maybeSingle();
  if(!error&&!data)window.location.href='login.html';
}

window.addEventListener('load',()=>{
  requireTermsAcceptance();
  updateUI();
  setupReady=restoreSetup();
  setTimeout(()=>document.getElementById('step1').classList.add('visible'),100);
});

const canvas=document.getElementById('particles');
const ctx=canvas.getContext('2d');
let W,H,pts=[];
function resize(){W=canvas.width=innerWidth;H=canvas.height=innerHeight;}
resize();window.addEventListener('resize',resize);
for(let i=0;i<40;i++)pts.push({x:Math.random()*1400,y:Math.random()*900,vx:(Math.random()-0.5)*0.15,vy:(Math.random()-0.5)*0.15,r:Math.random()*1.2+0.3,o:Math.random()*0.25+0.08});
function frame(){
  ctx.clearRect(0,0,W,H);
  pts.forEach(p=>{
    p.x+=p.vx;p.y+=p.vy;
    if(p.x<0)p.x=W;if(p.x>W)p.x=0;
    if(p.y<0)p.y=H;if(p.y>H)p.y=0;
    ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
    ctx.fillStyle=`rgba(217,197,178,${p.o})`;ctx.fill();
  });
  requestAnimationFrame(frame);
}
frame();
