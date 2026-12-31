document.querySelectorAll('[data-onclick="privacy_center-1"]').forEach(el => el.addEventListener('click', function () { exportData('pdf'); }));
document.querySelectorAll('[data-onclick="privacy_center-2"]').forEach(el => el.addEventListener('click', function () { openDeleteConfirm(); }));
document.querySelectorAll('[data-onclick="privacy_center-3"]').forEach(el => el.addEventListener('click', function () { confirmDelete(); }));
document.querySelectorAll('[data-onclick="privacy_center-4"]').forEach(el => el.addEventListener('click', function () { closeDeleteConfirm(); }));

const SUPABASE_URL=window._env.SUPABASE_URL;
const sb=window.__sb;
let session=null;
const SCOPE_KEYS=['sentiment','pragmatic','temporal','goal_inference','ai_full_history'];
let scopes={};
let scopesLoaded=false;

function setStatus(el,text,type){
  el.textContent=text;
  el.className='status-line'+(type?' '+type:'');
}

function renderScope(el,on){
  el.classList.toggle('on',on);
  el.setAttribute('aria-checked',on?'true':'false');
}

async function loadScopes(){
  if(!session)return;
  scopesLoaded=false;
  const statusEl=document.getElementById('scopeStatus');
  const toggles=document.querySelectorAll('#scopeList .toggle-switch');
  toggles.forEach(el=>el.setAttribute('aria-disabled','true'));
  let result;
  try{
    result=await sb.from('user_consent_scopes').select(SCOPE_KEYS.join(',')).eq('user_id',session.user.id).maybeSingle();
    if(result.error)throw result.error;
  }catch(e){
    toggles.forEach(el=>renderScope(el,false));
    setStatus(statusEl,'Could not load your privacy settings. Refresh the page to try again.','error');
    return;
  }
  SCOPE_KEYS.forEach(key=>{
    scopes[key]=!result.data||result.data[key]!==false;
    const el=document.getElementById('scope-'+key);
    if(!el)return;
    renderScope(el,scopes[key]);
    el.removeAttribute('aria-disabled');
  });
  window.MindNookConsentScopes={...scopes};
  scopesLoaded=true;
}

async function toggleScope(el,key){
  if(!scopesLoaded||el.classList.contains('saving'))return;
  el.classList.add('saving');
  const nextValue=!scopes[key];
  const statusEl=document.getElementById('scopeStatus');
  setStatus(statusEl,'Saving…');
  try{
    const{error}=await sb.from('user_consent_scopes').upsert({user_id:session.user.id,[key]:nextValue,updated_at:new Date().toISOString()},{onConflict:'user_id'});
    if(error)throw error;
    scopes={...scopes,[key]:nextValue};
    window.MindNookConsentScopes={...scopes};
    renderScope(el,nextValue);
    setStatus(statusEl,'Saved.','success');
  }catch(e){
    setStatus(statusEl,'Could not save — please try again.','error');
  }finally{
    el.classList.remove('saving');
  }
}

function bindToggleSwitches(){
  document.querySelectorAll('#scopeList .toggle-switch').forEach(el=>{
    const key=el.id.replace('scope-','');
    const activate=()=>toggleScope(el,key);
    if(window.MindNookA11y){
      window.MindNookA11y.bindActivation(el,activate);
    }else{
      el.addEventListener('click',activate);
    }
  });
}

let calibrationWizard=null;

const PREF_SLIDERS={autonomy_preference:'autonomyPref'};

function showSliderValue(id){
  document.getElementById(id+'Val').textContent=Number(document.getElementById(id).value).toFixed(2);
}

async function loadGoalPreferences(){
  if(!session)return;
  const statusEl=document.getElementById('prefStatus');
  const saveBtn=document.getElementById('prefSaveBtn');
  const{data,error}=await sb.from('user_preferences').select('autonomy_preference').eq('user_id',session.user.id).maybeSingle();
  if(error){setStatus(statusEl,'Could not load your preferences. Please refresh.','error');return;}
  Object.entries(PREF_SLIDERS).forEach(([column,id])=>{
    const slider=document.getElementById(id);
    if(data&&data[column]!=null)slider.value=String(data[column]);
    slider.oninput=()=>showSliderValue(id);
    showSliderValue(id);
  });
  saveBtn.disabled=false;
  saveBtn.onclick=saveGoalPreferences;
}

async function saveGoalPreferences(){
  const statusEl=document.getElementById('prefStatus');
  const values=Object.fromEntries(Object.entries(PREF_SLIDERS).map(([column,id])=>[column,Number(document.getElementById(id).value)]));
  setStatus(statusEl,'Saving…');
  const{error}=await sb.from('user_preferences').upsert({user_id:session.user.id,...values},{onConflict:'user_id'});
  if(error){setStatus(statusEl,'Could not save — please try again.','error');return;}
  window.MindNookBaseline.storePreferences(values);
  setStatus(statusEl,'Saved.','success');
}

async function loadCalibrationWizard(){
  const container=document.getElementById('calibrationWizardContainer');
  if(!container||!session)return;
  let prefs=null;
  try{
    const{data,error}=await sb.from('user_preferences')
      .select('cfp_weight,cfn_weight,w_task,w_safety,lambda_privacy,lambda_autonomy')
      .eq('user_id',session.user.id)
      .maybeSingle();
    if(!error)prefs=data;
  }catch(e){
    console.warn('Could not load calibration preferences:',e);
  }
  calibrationWizard=window.MindNookCalibrationWizard.renderCalibrationWizard(container,{
    initialCfp:prefs?.cfp_weight,
    initialCfn:prefs?.cfn_weight,
    initialWeights:{
      w_task:prefs?.w_task,
      w_safety:prefs?.w_safety,
      lambda_privacy:prefs?.lambda_privacy,
      lambda_autonomy:prefs?.lambda_autonomy,
    },
    showSaveButton:true,
    onSave:async(values)=>{
      const presetNames=Object.keys(window.MindNookCalibrationWizard.PRESETS);
      const matchedPreset=presetNames.find(name=>{
        const p=window.MindNookCalibrationWizard.PRESETS[name];
        return Math.abs(p.cfp-values.cfp)<0.005&&Math.abs(p.cfn-values.cfn)<0.005;
      });
      const{error}=await sb.from('user_preferences').upsert({
        user_id:session.user.id,
        cfp_weight:values.cfp,
        cfn_weight:values.cfn,
        w_task:values.w_task,
        w_safety:values.w_safety,
        lambda_privacy:values.lambda_privacy,
        lambda_autonomy:values.lambda_autonomy,
        intervention_preference:matchedPreset||'custom',
        calibration_baseline:{
          cfp_weight:values.cfp,
          cfn_weight:values.cfn,
          w_task:values.w_task,
          w_safety:values.w_safety,
          lambda_privacy:values.lambda_privacy,
          lambda_autonomy:values.lambda_autonomy,
        },
        weights_last_adjusted_at:null,
        feedback_reset_at:new Date().toISOString(),
      },{onConflict:'user_id'});
      if(error)throw error;
      mnStore.setItem('mindnook_cfp',String(values.cfp));
      mnStore.setItem('mindnook_cfn',String(values.cfn));
      if(values.w_task!=null)mnStore.setItem('mindnook_w_task',String(values.w_task));
      if(values.w_safety!=null)mnStore.setItem('mindnook_w_safety',String(values.w_safety));
      if(values.lambda_privacy!=null)mnStore.setItem('mindnook_lambda_privacy',String(values.lambda_privacy));
      if(values.lambda_autonomy!=null)mnStore.setItem('mindnook_lambda_autonomy',String(values.lambda_autonomy));
    }
  });
}

function pdfPad(v){return v===null||v===undefined||v===''?'\u2014':String(v);}
function pdfTitleCase(s){if(!s)return'\u2014';const t=String(s);return t.charAt(0).toUpperCase()+t.slice(1);}
function pdfPct(v){return v===null||v===undefined?'\u2014':Math.round(v*100)+'%';}
function pdfDate(iso){
  if(!iso)return'\u2014';
  try{return new Date(iso).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});}
  catch(e){return String(iso);}
}

function pdfText(html){
  const spaced=String(html||'').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|blockquote|pre)>/gi,'$&\n');
  const text=new DOMParser().parseFromString(spaced,'text/html').body.textContent||'';
  return text.trim()||'\u2014';
}

function buildDataPdf(data,session){
  const{jsPDF}=window.jspdf;
  const doc=new jsPDF({unit:'pt',format:'a4'});
  const pageWidth=doc.internal.pageSize.getWidth();
  const pageHeight=doc.internal.pageSize.getHeight();
  const margin=42;
  const inkDark=[27,46,43];
  const gold=[217,197,178];
  const gold2=[184,140,96];
  const textGray=[110,118,114];

  function sectionTitle(text,y){
    if(y>pageHeight-90){doc.addPage();y=48;}
    doc.setFont('times','normal');
    doc.setFontSize(14);
    doc.setTextColor(inkDark[0],inkDark[1],inkDark[2]);
    doc.text(text,margin,y);
    doc.setDrawColor(gold2[0],gold2[1],gold2[2]);
    doc.setLineWidth(1.2);
    doc.line(margin,y+6,margin+34,y+6);
    return y+24;
  }

  function ensureRoom(y,needed){
    if(y+needed>pageHeight-60){doc.addPage();return 48;}
    return y;
  }

  doc.setFillColor(inkDark[0],inkDark[1],inkDark[2]);
  doc.rect(0,0,pageWidth,88,'F');
  doc.setFont('times','italic');
  doc.setFontSize(22);
  doc.setTextColor(gold[0],gold[1],gold[2]);
  doc.text('MindNook',margin,40);
  doc.setFont('helvetica','normal');
  doc.setFontSize(10.5);
  doc.setTextColor(232,227,218);
  doc.text('Personal Data Export',margin,60);
  doc.setFontSize(8.5);
  doc.setTextColor(190,185,175);
  doc.text(`Generated ${pdfDate(data.exported_at)}  \u00b7  Account: ${session?.user?.email||data.user_id||'\u2014'}`,margin,75);

  let y=118;

  const prefs=(data.user_preferences&&data.user_preferences[0])||{};
  y=sectionTitle('Account Overview',y);
  window.MindNookPdf.table(doc,{
    startY:y,
    margin:{left:margin,right:margin},
    theme:'plain',
    styles:{fontSize:9,textColor:[50,55,53],cellPadding:{top:3,bottom:3,left:0,right:8}},
    columnStyles:{0:{fontStyle:'bold',cellWidth:160,textColor:inkDark},1:{cellWidth:pageWidth-margin*2-160}},
    body:[
      ['Journaling frequency',pdfPad(prefs.journaling_frequency)],
      ['Preferred time',pdfPad(prefs.preferred_time)],
      ['Initial stress level',prefs.stress_level!=null?`${prefs.stress_level} / 10`:'\u2014'],
      ['Initial emotions',Array.isArray(prefs.initial_emotions)?prefs.initial_emotions.join(', '):'\u2014'],
      ['Country',pdfPad(prefs.country)],
      ['Check-in preference',pdfTitleCase(prefs.intervention_preference)],
      ['Reply priorities',`fitting your writing ${prefs.w_task??'\u2014'} \u00b7 safety ${prefs.w_safety??'\u2014'} \u00b7 privacy ${prefs.lambda_privacy??'\u2014'} \u00b7 not pushing you ${prefs.lambda_autonomy??'\u2014'}`],
    ],
  });
  y=doc.lastAutoTable.finalY+30;

  const scopes=(data.consent_scopes&&data.consent_scopes[0])||{};
  y=sectionTitle('Your Privacy Choices',y);
  window.MindNookPdf.table(doc,{
    startY:y,
    margin:{left:margin,right:margin},
    theme:'grid',
    headStyles:{fillColor:inkDark,textColor:[236,230,220],fontSize:9},
    bodyStyles:{fontSize:9,textColor:[50,55,53]},
    head:[['Feature','Status']],
    body:[
      ['Mood detection',scopes.sentiment?'On':'Off'],
      ['Purpose of your writing',scopes.pragmatic?'On':'Off'],
      ['Mood changes over time',scopes.temporal?'On':'Off'],
      ['Progress towards your goals',scopes.goal_inference?'On':'Off'],
      ['Let Nook AI read past entries',scopes.ai_full_history?'On':'Off'],
    ],
  });
  y=doc.lastAutoTable.finalY+30;

  const goals=data.user_goals||[];
  y=sectionTitle('Goals',y);
  if(goals.length){
    window.MindNookPdf.table(doc,{
      startY:y,
      margin:{left:margin,right:margin},
      theme:'grid',
      styles:{fontSize:8.5},
      headStyles:{fillColor:inkDark,textColor:[236,230,220],fontSize:8.5},
      bodyStyles:{textColor:[50,55,53]},
      head:[['Goal','Type','Status','Confidence','Set on']],
      body:goals.map(g=>[pdfPad(g.text),pdfTitleCase(g.type),pdfTitleCase(g.status),pdfPct(g.confidence),pdfDate(g.created_at)]),
    });
    y=doc.lastAutoTable.finalY+30;
  }else{
    doc.setFont('helvetica','italic');doc.setFontSize(9);doc.setTextColor(textGray[0],textGray[1],textGray[2]);
    doc.text('No goals set.',margin,y);
    y+=26;
  }

  const entries=(data.journal_entries||[]).slice().sort((a,b)=>new Date(b.created_at||b.t)-new Date(a.created_at||a.t));
  doc.addPage();y=48;
  y=sectionTitle(`Journal Entries (${entries.length})`,y);
  if(entries.length){
    window.MindNookPdf.table(doc,{
      startY:y,
      margin:{left:margin,right:margin},
      theme:'grid',
      styles:{fontSize:8},
      headStyles:{fillColor:inkDark,textColor:[236,230,220],fontSize:8},
      bodyStyles:{textColor:[50,55,53]},
      columnStyles:{0:{cellWidth:62},1:{cellWidth:171},2:{cellWidth:50},3:{cellWidth:32},4:{cellWidth:34},5:{cellWidth:68},6:{cellWidth:52},7:{cellWidth:42}},
      head:[['Date','Entry','Sentiment','Score','Words','Goal Alignment','AI Response','Match Score']],
      body:entries.map(e=>{
        const l4=e.layer4_goal||{};
        const l5=e.layer5_action||{};
        return[
          pdfDate(e.created_at||e.t),
          pdfText(e.content),
          pdfTitleCase(e.sentiment),
          e.sentiment_score!=null?String(e.sentiment_score):'\u2014',
          e.word_count!=null?String(e.word_count):'\u2014',
          l4.label?`${l4.label}${l4.score!=null?` (${l4.score}%)`:''}`:l4.alignment?`${pdfTitleCase(l4.alignment)} (${pdfPct(l4.alignment_score)})`:'\u2014',
          l5.action?pdfTitleCase(l5.action):'\u2014',
          l5.utility!=null?Number(l5.utility).toFixed(3):'\u2014',
        ];
      }),
    });
    y=doc.lastAutoTable.finalY+30;
  }else{
    doc.setFont('helvetica','italic');doc.setFontSize(9);doc.setTextColor(textGray[0],textGray[1],textGray[2]);
    doc.text('No journal entries yet.',margin,y);
    y+=26;
  }

  const chat=data.chat_messages||[];
  if(chat.length){
    doc.addPage();
    const top=sectionTitle(`Nook AI Chat (${chat.length})`,48);
    window.MindNookPdf.table(doc,{
      startY:top,
      margin:{left:margin,right:margin},
      theme:'grid',
      styles:{fontSize:8.5},
      headStyles:{fillColor:inkDark,textColor:[236,230,220],fontSize:8.5},
      columnStyles:{0:{cellWidth:80},1:{cellWidth:55},2:{cellWidth:pageWidth-margin*2-135}},
      head:[['Date','From','Message']],
      body:chat.map(m=>[pdfDate(m.created_at),m.role==='user'?'You':'Nook AI',String(m.content||'')]),
    });
  }

  const actionFeedback=data.action_feedback||[];
  const explanationFeedback=data.explanation_feedback||[];
  if(actionFeedback.length||explanationFeedback.length){
    doc.addPage();y=48;
    y=sectionTitle('Feedback History',y);
    if(actionFeedback.length){
      doc.setFont('helvetica','bold');doc.setFontSize(9.5);doc.setTextColor(inkDark[0],inkDark[1],inkDark[2]);
      doc.text('Action Feedback',margin,y);
      y+=10;
      window.MindNookPdf.table(doc,{
        startY:y,
        margin:{left:margin,right:margin},
        theme:'striped',
        styles:{fontSize:8.5},
        headStyles:{fillColor:gold2,textColor:[255,255,255]},
        head:[['Date','Entry ID','Action','Rating']],
        body:actionFeedback.map(f=>[pdfDate(f.created_at),pdfPad(f.entry_id),pdfTitleCase(f.action),pdfTitleCase(f.rating)]),
      });
      y=doc.lastAutoTable.finalY+26;
    }
    if(explanationFeedback.length){
      y=ensureRoom(y,60);
      doc.setFont('helvetica','bold');doc.setFontSize(9.5);doc.setTextColor(inkDark[0],inkDark[1],inkDark[2]);
      doc.text('Explanation Disagreements',margin,y);
      y+=10;
      window.MindNookPdf.table(doc,{
        startY:y,
        margin:{left:margin,right:margin},
        theme:'striped',
        styles:{fontSize:8.5},
        headStyles:{fillColor:gold2,textColor:[255,255,255]},
        head:[['Date','Entry ID','Disagreed Layer','Comment']],
        body:explanationFeedback.map(f=>[pdfDate(f.created_at),pdfPad(f.entry_id),pdfTitleCase(f.disagreed_layer),f.comment||'\u2014']),
      });
      y=doc.lastAutoTable.finalY+26;
    }
  }

  const safetyTables=[
    ['Safety Escalations',data.escalation_events||[],['Type','Confidence','Acknowledged','Recorded'],e=>[pdfTitleCase(e.type),pdfPct(e.confidence),e.acknowledged?'Yes':'No',pdfDate(e.created_at)]],
    ['Moderation Records',data.moderation_events||[],['Category','Confidence','Action','Recorded'],e=>[pdfPad(e.category),pdfPct(e.confidence),pdfPad(e.action_taken),pdfDate(e.created_at)]],
  ];
  safetyTables.forEach(([title,rows,head,toRow])=>{
    doc.addPage();
    const top=sectionTitle(`${title} (${rows.length})`,48);
    window.MindNookPdf.table(doc,{
      startY:top,
      margin:{left:margin,right:margin},
      theme:'grid',
      styles:{fontSize:8.5},
      headStyles:{fillColor:inkDark,textColor:[236,230,220],fontSize:8.5},
      head:[head],
      body:rows.length?rows.map(toRow):[['None','\u2014','\u2014','\u2014']],
    });
  });

  const pageCount=doc.internal.getNumberOfPages();
  for(let i=1;i<=pageCount;i++){
    doc.setPage(i);
    doc.setFont('helvetica','normal');
    doc.setFontSize(8);
    doc.setTextColor(150,150,150);
    doc.text(`MindNook \u00b7 Personal Data Export \u00b7 Page ${i} of ${pageCount}`,margin,pageHeight-24);
  }

  return doc;
}

async function fetchExport(){
  if(!session){throw new Error('You need to be signed in to export your data.');}
  const accessToken=await window.mnAccessToken();
  if(!accessToken){throw new Error('Your session has expired. Please sign in again.');}
  const res=await fetch(`${SUPABASE_URL}/functions/v1/privacy-export`,{
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
  });
  let data=null;
  try{
    data=await res.json();
  }catch(parseErr){
    throw new Error(`Export failed (${res.status}) — the server did not return a valid response.`);
  }
  if(!res.ok){
    throw new Error(data?.error||data?.message||`Export failed (${res.status}) — please try again.`);
  }
  if(!data||typeof data!=='object'){
    throw new Error('Export failed — the server returned an empty response.');
  }
  return data;
}

function saveJson(data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=`mindnook-export-${session.user.id}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function hasNonLatinText(data){
  return /[^\u0000-\u024F\u2000-\u206F\u20AC]/.test(JSON.stringify([data.journal_entries,data.user_goals,data.explanation_feedback,data.chat_messages]));
}

async function exportData(format){
  const buttons=[document.getElementById('exportBtn'),document.getElementById('exportJsonBtn')];
  const statusEl=document.getElementById('exportStatus');
  buttons.forEach(btn=>{btn.disabled=true;});
  setStatus(statusEl,'Preparing your export…');
  try{
    if(format!=='json'&&(!window.jspdf||!window.jspdf.jsPDF)){throw new Error('PDF generator failed to load — check your connection and try again.');}
    const data=await fetchExport();
    const count=data.journal_entries?.length||0;
    let note='';
    if(format==='json'){
      saveJson(data);
    }else{
      buildDataPdf(data,session).save(`mindnook-export-${session.user.id}.pdf`);
      if(hasNonLatinText(data))note=' Non-Latin text is stored as pictures, so it cannot be searched or copied. Download the JSON for an exact copy.';
    }
    setStatus(statusEl,`Export complete — ${count} entries included.${note}`,'success');
  }catch(e){
    console.error('Export failed:',e);
    setStatus(statusEl,e.message||'Export failed — please try again.','error');
  }finally{
    buttons.forEach(btn=>{btn.disabled=false;});
  }
}

function openAccountConfirm(){
  document.getElementById('accountConfirm').classList.add('open');
}
function closeAccountConfirm(){
  document.getElementById('accountConfirm').classList.remove('open');
  document.getElementById('accountPhrase').value='';
  setStatus(document.getElementById('accountStatus'),'');
}

async function deleteAccount(){
  const phrase=document.getElementById('accountPhrase').value.trim();
  const statusEl=document.getElementById('accountStatus');
  const btn=document.getElementById('accountConfirmBtn');
  if(phrase!=='DELETE MY ACCOUNT'){
    setStatus(statusEl,'Please type the phrase exactly as shown.','error');
    return;
  }
  btn.disabled=true;
  setStatus(statusEl,'Deleting your account…');
  try{
    const accessToken=await window.mnAccessToken();
    if(!accessToken)throw new Error('Your session has expired. Please sign in again.');
    const res=await fetch(`${SUPABASE_URL}/functions/v1/delete-account`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
      body:JSON.stringify({confirmationPhrase:phrase})
    });
    const data=await res.json();
    if(!res.ok)throw new Error(data.message||data.error||'delete_failed');
    try{mnStore.clearUser();}catch(e){}
    await sb.auth.signOut({scope:'local'});
    window.location.href='login.html';
  }catch(e){
    setStatus(statusEl,e.message||'Deletion failed — please try again.','error');
    btn.disabled=false;
  }
}

document.getElementById('exportJsonBtn').addEventListener('click',()=>exportData('json'));
document.getElementById('accountOpenBtn').addEventListener('click',openAccountConfirm);
document.getElementById('accountCancelBtn').addEventListener('click',closeAccountConfirm);
document.getElementById('accountConfirmBtn').addEventListener('click',deleteAccount);

function openDeleteConfirm(){
  document.getElementById('deleteConfirm').classList.add('open');
}
function closeDeleteConfirm(){
  document.getElementById('deleteConfirm').classList.remove('open');
  document.getElementById('deletePhrase').value='';
  setStatus(document.getElementById('deleteStatus'),'');
}

async function confirmDelete(){
  const phrase=document.getElementById('deletePhrase').value.trim();
  const statusEl=document.getElementById('deleteStatus');
  const btn=document.getElementById('deleteConfirmBtn');
  if(phrase!=='DELETE MY DATA'){
    setStatus(statusEl,'Please type the phrase exactly as shown.','error');
    return;
  }
  btn.disabled=true;
  setStatus(statusEl,'Deleting…');
  try{
    const accessToken=await window.mnAccessToken();
    if(!accessToken)throw new Error('Your session has expired. Please sign in again.');
    const res=await fetch(`${SUPABASE_URL}/functions/v1/privacy-delete`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
      body:JSON.stringify({confirmationPhrase:phrase})
    });
    const data=await res.json();
    if(!res.ok)throw new Error(data.message||data.error||'delete_failed');
    setStatus(statusEl,'Your data has been deleted. Your account and privacy choices are kept.','success');
    try{mnStore.clearUser();}catch(e){}
    setTimeout(closeDeleteConfirm,3000);
  }catch(e){
    setStatus(statusEl,e.message||'Deletion failed — please try again.','error');
  }finally{
    btn.disabled=false;
  }
}

async function init(){
  const user=window.mnRequireUser();
  if(!user)return;
  session=window.__session;
  bindToggleSwitches();
  await loadScopes();
  await loadCalibrationWizard();
  await loadGoalPreferences();
}

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);