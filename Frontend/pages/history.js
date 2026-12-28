const sb=window.__sb;
const SI={Positive:'↑',Negative:'↓',Neutral:'→'};
let lastEntries=[];
let moodChartInst=null;
function themeVar(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim();}
document.addEventListener('mindnook:themechange',function(){
if(lastEntries.length)buildMoodChart(lastEntries);
});
function formatDate(iso){
const d=new Date(iso);
return{
main:d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),
sub:d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}),
month:d.toLocaleDateString('en-GB',{month:'long',year:'numeric'}),
day:d.toDateString(),
};
}
function buildMoodChart(entries){
const slice=entries.filter(e=>e.sentiment).slice(0,20).reverse();
const labels=slice.map(e=>new Date(e.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}));
const sentVal=s=>s==='Positive'?2:s==='Neutral'?1:0;
const data=slice.map(e=>sentVal(e.sentiment));
if(moodChartInst)moodChartInst.destroy();
moodChartInst=new Chart(document.getElementById('moodChart'),{
type:'line',
data:{labels,datasets:[{
data,
borderColor:'rgba(91,196,168,0.6)',
backgroundColor:'rgba(91,196,168,0.06)',
pointBackgroundColor:slice.map(e=>e.sentiment==='Positive'?'#5bc4a8':e.sentiment==='Negative'?'#c47a8a':'#9b8ea0'),
pointRadius:5,pointHoverRadius:7,
borderWidth:1.5,fill:true,tension:0.4,
}]},
options:{
responsive:true,maintainAspectRatio:false,
plugins:{legend:{display:false},tooltip:{
backgroundColor:themeVar('--chart-tooltip-bg2'),titleColor:themeVar('--gold'),bodyColor:themeVar('--chart-tooltip-body'),
borderColor:themeVar('--chart-tooltip-border'),borderWidth:1,padding:10,cornerRadius:8,
callbacks:{label:ctx=>['Negative','Neutral','Positive'][ctx.raw]||''}
}},
scales:{
x:{ticks:{color:themeVar('--chart-tick2'),font:{size:9}},grid:{display:false}},
y:{display:false,min:-0.3,max:2.3},
}
}
});
}
let currentEntry=null;
let loadStarted=false;
const byId=id=>document.getElementById(id);
const modal=byId('entry-modal');
function entryText(html){
const doc=new DOMParser().parseFromString(String(html||'').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi,'$&\n'),'text/html');
return doc.body.textContent.replace(/\n{3,}/g,'\n\n').trim();
}
function toHtml(text){
return text.split('\n').map(line=>{const p=document.createElement('p');p.textContent=line;if(!line)p.appendChild(document.createElement('br'));return p.outerHTML;}).join('');
}
function renderStats(entries){
const has=entries.length>0;
byId('empty').style.display=has?'none':'block';
byId('agg-row').style.display=has?'flex':'none';
byId('chart-strip').style.display=has?'block':'none';
byId('search-wrap').hidden=!has;
if(!has)return;
byId('agg-total').innerText=entries.length;
byId('agg-pos').innerText=entries.filter(e=>e.sentiment==='Positive').length;
byId('agg-neg').innerText=entries.filter(e=>e.sentiment==='Negative').length;
byId('agg-neu').innerText=entries.filter(e=>e.sentiment==='Neutral').length;
let streak=0;
const today=new Date();today.setHours(0,0,0,0);
const days=new Set(entries.map(e=>new Date(e.created_at).toDateString()));
for(let i=0;i<365;i++){const d=new Date(today);d.setDate(today.getDate()-i);if(days.has(d.toDateString()))streak++;else if(i>0)break;}
byId('agg-streak').innerText=streak;
buildMoodChart(entries);
}
function renderTimeline(){
const query=byId('entry-search').value.trim().toLowerCase();
const matches=lastEntries.filter(e=>!query||[entryText(e.content),e.sentiment||'',formatDate(e.created_at).main].join(' ').toLowerCase().includes(query));
const tl=byId('timeline');
tl.replaceChildren();
if(query&&!matches.length){tl.appendChild(window.mnEl('p','entry-status','No entries match your search.'));return;}
let month='';
matches.forEach(entry=>{
const d=formatDate(entry.created_at);
if(d.month!==month){month=d.month;tl.appendChild(window.mnEl('div','period-label',month));}
const s=entry.sentiment||'Unrated';
const row=window.mnEl('div',`entry-row ${s}`);
row.tabIndex=0;
row.setAttribute('role','button');
const left=window.mnEl('div','entry-left');
const meta=entry.metadata||{};
const mark=meta.analysis_stale?' · Edited, analysis outdated':meta.edited_at?' · Edited':'';
left.append(window.mnEl('div','entry-date-main',d.main),window.mnEl('div','entry-date-sub',d.sub+mark));
row.append(left,window.mnEl('span',`badge ${s}`,`${SI[s]||'→'} ${s}`));
row.addEventListener('click',()=>openEntry(entry));
row.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();openEntry(entry);}});
tl.appendChild(row);
});
}
function setEditing(on){
byId('entry-body').hidden=on;
byId('entry-editor').hidden=!on;
byId('entry-edit').hidden=on;
byId('entry-save').hidden=!on;
}
function renderInsights(entry){
let box=byId('entry-insights');
if(!box){
box=window.mnEl('div','entry-status');
box.id='entry-insights';
byId('entry-body').insertAdjacentElement('afterend',box);
}
const suggestions=Array.isArray(entry.lexical_feedback)?entry.lexical_feedback.filter(v=>typeof v==='string'&&v):[];
const enrichment={pending:'Not finished',failed:'Failed',skipped:'Turned off in privacy settings',complete:'Complete'}[entry.layer_enrichment_status];
byId('entry-retry').hidden=!['pending','failed'].includes(entry.layer_enrichment_status);
const rows=[
['Summary',entry.progress_summary],
['Grammar (AI estimate)',entry.grammar_trend],
['Vocabulary (AI estimate)',entry.vocabulary_trend],
['Vocabulary suggestions',suggestions.join('; ')],
['Deeper analysis',enrichment]
].filter(row=>row[1]);
if(rows.length&&(entry.metadata||entry.m||{}).analysis_stale)rows.unshift(['Note','These results describe the text before your last edit.']);
box.replaceChildren(...rows.map(([label,value])=>window.mnEl('p','',`${label}: ${value}`)));
}
function openEntry(entry){
currentEntry=entry;
const d=formatDate(entry.created_at);
byId('entry-title').textContent=`${d.main}, ${d.sub}`;
byId('entry-body').textContent=entryText(entry.content);
renderInsights(entry);
byId('entry-status').textContent='';
setEditing(false);
modal.showModal();
}
async function screenEdit(text,userId,serverFlag){
const result=window.MindNookCrisisScreen.screenForAcuteRisk(text);
if(!result.triggered&&!serverFlag)return false;
const confidence=result.triggered?result.confidence:0.8;
modal.close();
const resource=await window.MindNookCrisisBanner.loadResource(await window.mnGetCountry());
window.MindNookCrisisBanner.renderAcuteBanner(resource,async()=>{
try{await sb.from('escalation_events').update({acknowledged:true}).eq('user_id',userId).eq('type','acute').eq('acknowledged',false);}catch(e){}
});
try{await sb.from('escalation_events').insert([{user_id:userId,type:'acute',confidence,acknowledged:false}]);}catch(e){}
return true;
}
async function reanalyzeEntry(entry,text,user){
const layersApi=window.MindNookEntryLayers;
const{data:{session}}=await sb.auth.getSession();
await window.MindNookBaseline.loadConsentScopes(sb,user.id);
await window.MindNookBaseline.syncGoalsFromSupabase(sb,user.id);
const consent=await window.mnGetConsent();
const analysis=await layersApi.requestAnalysis(window._env.SUPABASE_URL,session.access_token,text);
layersApi.applyConsent(analysis,consent);
analysis._rawText=text;
const older=lastEntries.filter(e=>e.id!==entry.id&&new Date(e.created_at)<new Date(entry.created_at)).slice(0,20);
const layers=await layersApi.compute({supabaseClient:sb,userId:user.id,analysis,text,entries:older,consent});
const guard=layers.utilityScore.contextCollapseGuard;
const columns={
...layersApi.toColumns(analysis,layers,consent),
hyperbole_flag:!!(guard&&guard.collapseDetected),
hyperbole_score:layers.utilityScore.hyperboleScore,
layer_enrichment_status:'pending'
};
return{analysis,layers,consent,columns,accessToken:session.access_token};
}
async function enrichEntry(entry,text,result){
const user=window.mnRequireUser();
if(!user)return null;
const outcome=await window.MindNookEntryLayers.enrichAndTrack({supabaseClient:sb,userId:user.id,supabaseUrl:window._env.SUPABASE_URL,accessToken:result.accessToken,text,analysis:result.analysis,temporalTrend:result.layers.temporalTrend,entryId:entry.id,consent:result.consent});
if(!outcome){entry.layer_enrichment_status='skipped';return null;}
entry.layer_enrichment_status=outcome.succeeded?'complete':'failed';
const enriched=outcome.data;
if(!enriched)return outcome;
if(enriched.pragmatic){entry.layer2_pragmatic=enriched.pragmatic;result.analysis.pragmatic=enriched.pragmatic;}
if(enriched.goal?.label){entry.layer4_goal=enriched.goal;result.analysis.goalAlignment=enriched.goal;}
if(enriched.layer5_action){entry.layer5_action=enriched.layer5_action;result.analysis.utilityScore=enriched.layer5_action;result.analysis.utilityScoreBreakdown=enriched.layer5_action.breakdown;}
return outcome;
}
async function retryEnrichment(){
const user=window.mnRequireUser();
if(!user||!currentEntry)return;
const entry=currentEntry;
const button=byId('entry-retry');
button.disabled=true;
byId('entry-status').textContent='Retrying deeper analysis…';
let message='Deeper analysis failed again. Please try later.';
try{
const consent=await window.mnGetConsent();
if(!window.MindNookEntryLayers.canEnrich(consent)){
message='Turn on pragmatic analysis or goal inference in the Privacy Center to retry.';
}else{
const accessToken=await window.mnAccessToken();
if(!accessToken)throw new Error('no_session');
const{error}=await sb.from('journal_entries').update({layer_enrichment_status:'pending'}).eq('id',entry.id).eq('user_id',user.id);
if(error)throw error;
entry.layer_enrichment_status='pending';
const analysis=window.MindNookEntryLayers.applyConsent({
sentiment:entry.sentiment,
sentimentScore:entry.sentiment_score??null,
sentimentConfidence:null,
positiveWordCount:entry.positive_word_count||0,
negativeWordCount:entry.negative_word_count||0
},consent);
const older=lastEntries.filter(e=>e.id!==entry.id&&new Date(e.created_at)<new Date(entry.created_at)).slice(0,20);
const baseline=window.MindNookBaseline.computeSentimentBaseline([entry,...older]);
if(consent.sentiment&&baseline)analysis.sentimentBaseline=baseline;
const outcome=await enrichEntry(entry,entryText(entry.content),{analysis,consent,accessToken,layers:{temporalTrend:entry.layer3_temporal}});
if(outcome?.succeeded)message='Deeper analysis complete.';
}
}catch(e){console.warn('Retry failed:',e);}
button.disabled=false;
if(currentEntry===entry){
renderInsights(entry);
byId('entry-status').textContent=message;
}
}
async function saveEntry(){
const user=window.mnRequireUser();
const text=byId('entry-editor').value.trim();
if(!user||!currentEntry)return;
if(!text){byId('entry-status').textContent='An entry cannot be empty.';return;}
const entry=currentEntry;
if(text===entryText(entry.content)){setEditing(false);return;}
const saveButton=byId('entry-save');
saveButton.disabled=true;
const flagged=await screenEdit(text,user.id);
byId('entry-status').textContent='Reanalyzing your entry…';
let result=null;
let failure=null;
try{result=await reanalyzeEntry(entry,text,user);}catch(e){failure=e;console.warn('Reanalysis failed:',e);}
const risk=result?result.analysis:failure;
if(!flagged&&risk?.safety)await screenEdit(text,user.id,true);
else if(!flagged&&risk?.safetyUnknown)await window.MindNookCrisisBanner.renderSupportNote();
const metadata={...(entry.metadata||{}),edited_at:new Date().toISOString(),analysis_stale:!result};
const changes={
...(result?result.columns:{}),
content:toHtml(text),
word_count:result?result.columns.word_count:text.split(/\s+/).length,
metadata
};
const{data,error}=await sb.from('journal_entries').update(changes).eq('id',entry.id).eq('user_id',user.id).select('id');
if(error||!data||!data.length){saveButton.disabled=false;byId('entry-status').textContent='Could not save your changes.';return;}
Object.assign(entry,changes,{m:metadata,s:result?changes.sentiment_score:entry.s});
if(result){
try{await enrichEntry(entry,text,result);}catch(e){console.warn('Enrichment failed:',e);}
}
if(String(window.mnStore.getItem('mindnook_last_entry_id'))===String(entry.id)){
window.mnStore.setItem('latestJournalText',text);
window.mnStore.setItem('mindnook_last_entry_content',text);
if(result){
window.mnStore.setItem('latestAnalysis',JSON.stringify(result.analysis));
window.mnStore.setItem('mindnook_last_entry_sentiment',result.analysis.sentiment||'');
}
}
saveButton.disabled=false;
if(currentEntry===entry){
byId('entry-body').textContent=text;
renderInsights(entry);
byId('entry-status').textContent=result?'Saved and reanalyzed.':'Saved and marked as edited. Mood and analysis still reflect the original text.';
setEditing(false);
}
renderStats(lastEntries);
renderTimeline();
}
async function deleteEntry(){
const user=window.mnRequireUser();
if(!user||!currentEntry||!window.confirm('Delete this entry permanently?'))return;
const id=currentEntry.id;
const{data,error}=await sb.from('journal_entries').delete().eq('id',id).eq('user_id',user.id).select('id');
if(error||!data||!data.length){byId('entry-status').textContent='Could not delete this entry.';return;}
if(String(window.mnStore.getItem('mindnook_last_entry_id'))===String(id)){
['mindnook_last_entry_id','mindnook_last_entry_content','mindnook_last_entry_sentiment','latestAnalysis','latestJournalText'].forEach(name=>window.mnStore.removeItem(name));
}
window.mnStore.removeItem('mindnook_insights_cache');
lastEntries=lastEntries.filter(e=>e.id!==id);
currentEntry=null;
modal.close();
renderStats(lastEntries);
renderTimeline();
}
byId('entry-search').addEventListener('input',renderTimeline);
byId('entry-edit').addEventListener('click',()=>{byId('entry-editor').value=entryText(currentEntry.content);byId('entry-status').textContent='Saving stores plain paragraphs and removes rich formatting.';setEditing(true);});
byId('entry-save').addEventListener('click',saveEntry);
byId('entry-delete').addEventListener('click',deleteEntry);
byId('entry-retry').addEventListener('click',retryEnrichment);
byId('entry-close').addEventListener('click',()=>modal.close());
async function load(){
if(loadStarted)return;
const user=window.mnRequireUser();
if(!user)return;
loadStarted=true;
lastEntries=await window.MindNookHistory.getHistory(user.id,100000)||[];
renderStats(lastEntries);
renderTimeline();
}
if(window.__authReady){load();}
window.addEventListener('auth-ready',load);
