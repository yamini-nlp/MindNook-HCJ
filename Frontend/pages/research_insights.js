document.querySelectorAll('[data-onclick="research_insights-1"]').forEach(el => el.addEventListener('click', function () { loadMetrics(); }));
document.querySelectorAll('[data-onclick="research_insights-2"]').forEach(el => el.addEventListener('click', function () { exportCsv(); }));

const SUPABASE_URL=window._env.SUPABASE_URL;
const sb=window.__sb;
let session=null;
let latestMetrics=null;
let actionChartInstance=null;
function themeVar(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim();}
document.addEventListener('mindnook:themechange',function(){
if(latestMetrics&&latestMetrics.action_distribution)renderActionChart(latestMetrics.action_distribution);
});

function formatPct(v){
  if(v===null||v===undefined)return null;
  return (v*100).toFixed(1)+'%';
}

function setMetric(elId,value){
  const el=document.getElementById(elId);
  const pct=formatPct(value);
  if(pct===null){
    el.textContent='No data';
    el.classList.add('empty');
  }else{
    el.textContent=pct;
    el.classList.remove('empty');
  }
}

function renderActionChart(distribution){
  const ctx=document.getElementById('actionChart').getContext('2d');
  const labels=Object.keys(distribution);
  const data=labels.map(k=>distribution[k]);
  if(actionChartInstance)actionChartInstance.destroy();
  actionChartInstance=new Chart(ctx,{
    type:'bar',
    data:{
      labels,
      datasets:[{
        label:'Entries',
        data,
        backgroundColor:'rgba(217,197,178,0.55)',
        borderRadius:8
      }]
    },
    options:{
      responsive:true,
      maintainAspectRatio:false,
      plugins:{legend:{display:false}},
      scales:{
        y:{beginAtZero:true,ticks:{precision:0,color:themeVar('--chart-tick2')},grid:{color:themeVar('--chart-grid')}},
        x:{ticks:{color:themeVar('--chart-tick2')},grid:{display:false}}
      }
    }
  });
  const tbody=document.getElementById('actionChartTableBody');
  tbody.replaceChildren(...labels.map((label,i)=>{
    const row=document.createElement('tr');
    const head=document.createElement('th');
    head.scope='row';
    head.textContent=label;
    const cell=document.createElement('td');
    cell.textContent=String(data[i]);
    row.append(head,cell);
    return row;
  }));
  const total=data.reduce((a,b)=>a+b,0);
  const summaryParts=labels.map((label,i)=>`${label}: ${data[i]}`);
  document.getElementById('actionChartSummary').textContent=total
    ?`Action distribution, ${total} total entries. ${summaryParts.join(', ')}.`
    :'No action distribution data for this range.';
}

function setPreset(days){
  const to=new Date();
  const from=new Date(to.getTime()-days*24*60*60*1000);
  document.getElementById('toDate').value=to.toISOString().slice(0,10);
  document.getElementById('fromDate').value=from.toISOString().slice(0,10);
  document.querySelectorAll('.preset-btn').forEach(b=>{
    const isActive=b.dataset.days===String(days);
    b.classList.toggle('active',isActive);
    b.setAttribute('aria-pressed',isActive?'true':'false');
  });
}

document.querySelectorAll('.preset-btn').forEach(btn=>{
  btn.addEventListener('click',()=>{
    setPreset(parseInt(btn.dataset.days,10));
    loadMetrics();
  });
});

async function loadMetrics(){
  if(!session)return;
  const statusEl=document.getElementById('statusLine');
  const refreshBtn=document.getElementById('refreshBtn');
  const exportBtn=document.getElementById('exportBtn');
  const resultsWrap=document.getElementById('resultsWrap');
  const emptyState=document.getElementById('emptyState');
  refreshBtn.disabled=true;
  exportBtn.disabled=true;
  statusEl.className='status-line';
  statusEl.textContent='Computing metrics…';
  resultsWrap.style.display='none';
  emptyState.style.display='none';

  const fromVal=document.getElementById('fromDate').value;
  const toVal=document.getElementById('toDate').value;
  const from=fromVal?new Date(fromVal+'T00:00:00Z').toISOString():null;
  const to=toVal?new Date(toVal+'T23:59:59Z').toISOString():null;

  try{
    const accessToken=await window.mnAccessToken();
    if(!accessToken)throw new Error('no_session');
    const res=await fetch(`${SUPABASE_URL}/functions/v1/research-metrics`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},
      body:JSON.stringify({from,to})
    });
    if(!res.ok)throw new Error('metrics_failed');
    const data=await res.json();
    latestMetrics=data;

    if(!data.entry_count){
      emptyState.style.display='block';
      statusEl.textContent='';
      return;
    }

    setMetric('metricFalseIntervention',data.false_intervention_rate);
    setMetric('metricMissedSupport',data.missed_support_rate);
    setMetric('metricAppropriateness',data.user_perceived_appropriateness);
    setMetric('metricAutonomy',data.autonomy_preservation_proxy);
    renderActionChart(data.action_distribution);
    resultsWrap.style.display='block';
    statusEl.textContent=`${data.entry_count} entries in range.`;
    exportBtn.disabled=false;
  }catch(e){
    statusEl.className='status-line error';
    statusEl.textContent='Could not compute metrics — please try again.';
  }finally{
    refreshBtn.disabled=false;
  }
}

function exportCsv(){
  if(!latestMetrics)return;
  const rows=[
    ['metric','value'],
    ['range_from',latestMetrics.range.from],
    ['range_to',latestMetrics.range.to],
    ['entry_count',latestMetrics.entry_count],
    ['false_intervention_rate',latestMetrics.false_intervention_rate],
    ['missed_support_rate',latestMetrics.missed_support_rate],
    ['user_perceived_appropriateness',latestMetrics.user_perceived_appropriateness],
    ['autonomy_preservation_proxy',latestMetrics.autonomy_preservation_proxy],
  ];
  Object.keys(latestMetrics.action_distribution).forEach(k=>{
    rows.push([`action_distribution_${k}`,latestMetrics.action_distribution[k]]);
  });
  const csv=rows.map(r=>r.map(v=>`"${String(v===null||v===undefined?'':v).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=`mindnook-research-metrics-${session.user.id}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function init(){
  const user=window.mnRequireUser();
  if(!user)return;
  session=window.__session;
  setPreset(30);
  await loadMetrics();
}

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);
