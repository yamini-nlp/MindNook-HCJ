document.querySelectorAll('[data-onclick="analysis-1"]').forEach(el => el.addEventListener('click', function () { setPeriod(this,'7d'); }));
document.querySelectorAll('[data-onclick="analysis-2"]').forEach(el => el.addEventListener('click', function () { setPeriod(this,'30d'); }));
document.querySelectorAll('[data-onclick="analysis-3"]').forEach(el => el.addEventListener('click', function () { setPeriod(this,'90d'); }));
document.querySelectorAll('[data-onclick="analysis-4"]').forEach(el => el.addEventListener('click', function () { switchMoodChart(this,'line'); }));
document.querySelectorAll('[data-onclick="analysis-5"]').forEach(el => el.addEventListener('click', function () { switchMoodChart(this,'bar'); }));
document.querySelectorAll('[data-onclick="analysis-6"]').forEach(el => el.addEventListener('click', function () { switchMoodChart(this,'heatmap'); }));
document.querySelectorAll('[data-onclick="analysis-7"]').forEach(el => el.addEventListener('click', function () { switchGrowthView(this,'metrics'); }));
document.querySelectorAll('[data-onclick="analysis-8"]').forEach(el => el.addEventListener('click', function () { switchGrowthView(this,'style'); }));
document.querySelectorAll('[data-onclick="analysis-9"]').forEach(el => el.addEventListener('click', function () { switchGrowthView(this,'radar'); }));

const SUPABASE_URL=window._env.SUPABASE_URL;
const sb=window.__sb;

let moodLineChartInst=null,moodBarChartInst=null,toneChartInst=null,radarChartInst=null,trendMiniInst=null;
let allEntries=[];
let entries=[];
let currentUser=null;
let currentPeriod='7d';
let moodTrackingOff=false;

function themeVar(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim();}

document.addEventListener('mindnook:themechange',function(){
  if(!entries.length)return;
  buildMoodLineChart(entries);
  buildTrendMini(entries);
  if(document.getElementById('mood-bar-wrap')&&document.getElementById('mood-bar-wrap').style.display!=='none')buildMoodBarChart(entries);
  if(document.getElementById('growth-style-wrap')&&document.getElementById('growth-style-wrap').style.display!=='none')buildToneChart(entries);
  if(document.getElementById('growth-radar-wrap')&&document.getElementById('growth-radar-wrap').style.display!=='none')buildRadarChart(entries);
});

const rated=list=>list.filter(e=>window.MindNookBaseline.hasMood(e));

function sentimentScore(e){
    return window.MindNookBaseline.computeNumericSentimentScore(e);
}

function plainText(html){
    const spaced=String(html||'').replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi,'. $&');
    return new DOMParser().parseFromString(spaced,'text/html').body.textContent||'';
}

function computeEmotionIntensity(data){
    const emotionMap={Joy:0,Calm:0,Hope:0,Uncertain:0,Melancholy:0};
    const posWords=window.MindNookSentiment.POSITIVE;
    const calmWords=new Set(['calm','peace','peaceful','serene','content','still','quiet','gentle','patient','soft','ease','rest','breathe','steady','grounded','balanced','tranquil','relaxed','composed','settled','centered','mindful','present','unhurried','restful','undisturbed','placid','harmonious']);
    const hopeWords=new Set(['hope','hopeful','optimistic','inspired','motivation','dream','future','forward','progress','grow','growth','possible','believe','trust','faith','aspire','vision','anticipate','expect','wish','yearn','eager','aspiration','prospect','promise','potential','encourage','uplift','bright','opportunity','renewal']);
    const uncertainWords=new Set(['uncertain','confused','lost','unsure','doubt','unclear','worried','anxious','nervous','hesitant','wondering','maybe','perhaps','unknown','afraid','apprehensive','indecisive','ambivalent','perplexed','baffled','puzzled','bewildered','disoriented','vulnerable','insecure','uneasy','restless','unsettled','troubled','wary','skeptical']);
    const sadWords=new Set(['sad','melancholy','sorrow','grief','lonely','hurt','pain','broken','tears','cry','empty','heavy','dark','miss','regret','shame','guilt','numb','hopeless','depressed','suffering','anguish','despair','desolate','mourning','lamenting','heartbroken','miserable','wretched','gloomy','downcast','discouraged','defeated','dejected','disheartened','forlorn','bereft','abandoned','neglected','forgotten','isolated','alienated','worthless','useless','helpless','powerless','trapped','stuck']);

    data.forEach(e=>{
        const text=plainText(e.content);
        (e.emotion_words||[]).map(w=>w.toLowerCase()).forEach(w=>{
            const negated=window.MindNookSentiment.isNegatedInText(text,w);
            if(!negated){
                if(posWords.has(w))emotionMap.Joy++;
                if(calmWords.has(w))emotionMap.Calm++;
                if(hopeWords.has(w))emotionMap.Hope++;
                if(uncertainWords.has(w))emotionMap.Uncertain++;
                if(sadWords.has(w))emotionMap.Melancholy++;
            } else {
                if(posWords.has(w))emotionMap.Melancholy++;
                if(sadWords.has(w))emotionMap.Joy++;
            }
        });
    });

    const total=Object.values(emotionMap).reduce((a,b)=>a+b,0)||1;
    return Object.entries(emotionMap).map(([name,count])=>({name,pct:Math.round(count/total*100)}));
}

function computeStyleBreakdown(data){
    const counts={Descriptive:0,Reflective:0,Narrative:0,Analytical:0};
    data.forEach(e=>{
        const style=(e.writing_style||'').toLowerCase();
        const ld=e.lexical_diversity||0;
        const pos=e.positive_word_count||0;
        const neg=e.negative_word_count||0;
        if(style.includes('expressive')||style.includes('descriptive')||ld>0.65)counts.Descriptive++;
        else if(style.includes('reflective')||style.includes('conversational')||(pos>0&&neg>0))counts.Reflective++;
        else if(style.includes('narrative')||style.includes('simple'))counts.Narrative++;
        else counts.Analytical++;
    });
    const total=data.length||1;
    return Object.entries(counts).map(([name,count])=>({name,pct:Math.round(count/total*100)}));
}

function computeGrowthMetrics(data){
    if(data.length<2)return null;
    const half=Math.max(1,Math.floor(data.length/2));
    const prev=data.slice(0,half);
    const curr=data.slice(half);
    const avg=(arr,key)=>arr.length?arr.reduce((a,e)=>a+(parseFloat(e[key])||0),0)/arr.length:0;

    const prevVocab=Math.round(avg(prev,'unique_words'));
    const currVocab=Math.round(avg(curr,'unique_words'));
    const prevSentLen=prev.length?Math.round(avg(prev,'word_count')/Math.max(1,avg(prev,'sentence_count'))):0;
    const currSentLen=curr.length?Math.round(avg(curr,'word_count')/Math.max(1,avg(curr,'sentence_count'))):0;
    const prevRead=Math.round(avg(prev,'readability'));
    const currRead=Math.round(avg(curr,'readability'));
    const prevGram=Math.round(100-avg(prev,'mistake_count')*5);
    const currGram=Math.round(100-avg(curr,'mistake_count')*5);

    return{
        vocab:{prev:prevVocab,curr:currVocab,delta:currVocab-prevVocab},
        sentLen:{prev:prevSentLen,curr:currSentLen,delta:currSentLen-prevSentLen},
        readability:{prev:prevRead,curr:currRead,delta:currRead-prevRead},
        grammar:{prev:Math.max(0,prevGram),curr:Math.max(0,currGram),delta:Math.max(0,currGram)-Math.max(0,prevGram)}
    };
}

function renderGrowthMetrics(metrics){
    if(!metrics){document.getElementById('growthMetrics').innerHTML='<div style="color:var(--text3);font-size:0.82rem">Write more entries to see growth comparisons.</div>';return;}
    const items=[
        {icon:'✦',cls:'teal',title:'Vocabulary Range',val:`${metrics.vocab.curr}`,delta:metrics.vocab.delta,unit:'unique words',color:'var(--teal)',prevPct:Math.min(100,metrics.vocab.prev/Math.max(metrics.vocab.curr,1)*100),currPct:100},
        {icon:'◈',cls:'gold',title:'Avg Sentence Length',val:`${metrics.sentLen.curr}`,delta:metrics.sentLen.delta,unit:'words per sentence',color:'var(--gold2)',prevPct:Math.min(100,metrics.sentLen.prev/Math.max(metrics.sentLen.curr,1)*100),currPct:100},
        {icon:'◉',cls:'rose',title:'Grammar Accuracy',val:`${metrics.grammar.curr}%`,delta:metrics.grammar.delta,unit:'accuracy',color:'var(--rose)',prevPct:metrics.grammar.prev,currPct:metrics.grammar.curr},
        {icon:'◇',cls:'amber',title:'Readability Score',val:`${metrics.readability.curr}`,delta:metrics.readability.delta,unit:'Flesch score',color:'var(--amber)',prevPct:metrics.readability.prev,currPct:metrics.readability.curr}
    ];
    document.getElementById('growthMetrics').innerHTML=items.map(m=>`
        <div class="gmetric">
            <div class="gmetric-icon ${m.cls}">${m.icon}</div>
            <div class="gmetric-info">
                <div class="gmetric-title">${m.title}</div>
                <div class="gmetric-val">${m.val} <span style="font-size:0.8rem;color:${m.delta>=0?'var(--teal)':'var(--rose)'}">${m.delta>=0?'↑ +':'↓ '}${Math.abs(m.delta)}</span></div>
            </div>
            <div class="gmetric-bar-wrap">
                <div class="gmetric-compare">
                    <span style="color:var(--text3)">prev</span>
                    <div class="compare-dot" style="background:var(--text3);opacity:0.4"></div>
                    <div class="compare-dot" style="background:${m.color}"></div>
                    <span style="color:${m.color}">now</span>
                </div>
                <div class="gmetric-double-bar">
                    <div class="gdb-prev" style="width:${m.prevPct}%;background:var(--text3)"></div>
                    <div class="gdb-curr" style="width:${m.currPct}%;background:${m.color}"></div>
                </div>
            </div>
        </div>`).join('');
}

function renderStyleBreakdown(data){
    const styles=computeStyleBreakdown(data);
    const colors=['var(--teal)','var(--sage)','var(--amber)','var(--rose)'];
    document.getElementById('styleBreakdown').innerHTML=styles.map((s,i)=>`
        <div class="style-bar-row">
            <div class="style-bar-label"><span class="style-bar-name">${s.name}</span><span class="style-bar-pct">${s.pct}%</span></div>
            <div class="style-bar-track"><div class="style-bar-fill" style="width:${s.pct}%;background:${colors[i]}"></div></div>
        </div>`).join('');
}

function renderRepeatedWords(data){
    const freq={};
    data.forEach(e=>(e.repeated_words||[]).forEach(w=>{freq[w]=(freq[w]||0)+1;}));
    const top=Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,8);
    const el=document.getElementById('repeatedWordTags');
    if(!top.length){el.innerHTML='<span style="color:var(--text3);font-size:0.82rem">No repeated words detected.</span>';return;}
    el.replaceChildren(...top.map(([w,c])=>{
        const chip=window.mnEl('span','',`${w} (${c}×)`);
        chip.style.cssText='background:rgba(196,118,138,0.1);border:1px solid rgba(196,118,138,0.25);color:var(--rose);padding:4px 12px;border-radius:50px;font-size:0.75rem';
        return chip;
    }));
}

function renderEmotionTags(data){
    const intensities=computeEmotionIntensity(data);
    const sorted=intensities.sort((a,b)=>b.pct-a.pct);
    const classMap={Joy:'joy',Calm:'calm',Hope:'hope',Uncertain:'anxiety',Melancholy:'melancholy'};
    document.getElementById('dominantEmotionTags').innerHTML=sorted.filter(e=>e.pct>0).map(e=>`<span class="etag ${classMap[e.name]||'calm'}">${e.name}</span>`).join('');
    const colors={Joy:'var(--teal)',Calm:'var(--sage)',Hope:'var(--amber)',Uncertain:'var(--neutral)',Melancholy:'var(--rose)'};
    document.getElementById('intensityBars').innerHTML=sorted.map(e=>`
        <div class="ibar-row">
            <span class="ibar-name">${e.name}</span>
            <div class="ibar-track"><div class="ibar-fill" style="width:${e.pct}%;background:${colors[e.name]}"></div></div>
            <span class="ibar-val">${e.pct}</span>
        </div>`).join('');
}

function buildMoodLineChart(data){
    const ctx=document.getElementById('moodLineChart').getContext('2d');
    if(moodLineChartInst)moodLineChartInst.destroy();
    data=rated(data);
    const labels=data.map(e=>new Date(e.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}));
    const scores=data.map(e=>sentimentScore(e));
    moodLineChartInst=new Chart(ctx,{type:'line',data:{labels,datasets:[{label:'Mood Score',data:scores,borderColor:'#5bc4a8',backgroundColor:'rgba(91,196,168,0.08)',borderWidth:2,pointBackgroundColor:'#5bc4a8',pointRadius:4,pointHoverRadius:6,tension:0.4,fill:true},{label:'Moving Avg',data:scores.map((_,i,a)=>Math.round(a.slice(Math.max(0,i-2),i+1).reduce((s,v)=>s+v,0)/Math.min(i+1,3))),borderColor:'rgba(217,197,178,0.5)',borderWidth:1.5,pointRadius:0,tension:0.4,fill:false,borderDash:[4,4]}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{backgroundColor:themeVar('--chart-tooltip-bg'),titleColor:themeVar('--chart-tooltip-title'),bodyColor:themeVar('--chart-tooltip-body'),borderColor:themeVar('--chart-tooltip-border'),borderWidth:1,padding:10}},scales:{x:{grid:{color:themeVar('--chart-grid')},ticks:{color:themeVar('--chart-tick'),font:{size:11}}},y:{min:0,max:100,grid:{color:themeVar('--chart-grid')},ticks:{color:themeVar('--chart-tick'),font:{size:11}}}}}});
}

function buildMoodBarChart(data){
    const ctx=document.getElementById('moodBarChart').getContext('2d');
    if(moodBarChartInst)moodBarChartInst.destroy();
    const bucketConfig={'7d':{count:7,days:1},'30d':{count:6,days:5},'90d':{count:9,days:10}};
    const{count,days}=bucketConfig[currentPeriod]||bucketConfig['7d'];
    const bucketMs=days*24*3600*1000;
    const now=Date.now();
    const weeks=Array.from({length:count},(_,i)=>new Date(now-(count-i)*bucketMs+(days===1?bucketMs:0)).toLocaleDateString('en-GB',{day:'numeric',month:'short'}));
    const posData=new Array(count).fill(0),neuData=new Array(count).fill(0),negData=new Array(count).fill(0);
    rated(data).forEach(e=>{
        const ago=now-new Date(e.created_at).getTime();
        const wi=count-1-Math.max(0,Math.min(count-1,Math.floor(ago/bucketMs)));
        const s=(e.sentiment||'').toLowerCase();
        if(s.includes('positive'))posData[wi]++;
        else if(s.includes('negative'))negData[wi]++;
        else neuData[wi]++;
    });
    moodBarChartInst=new Chart(ctx,{type:'bar',data:{labels:weeks,datasets:[{label:'Positive',data:posData,backgroundColor:'rgba(91,196,168,0.75)',borderRadius:6},{label:'Neutral',data:neuData,backgroundColor:'rgba(155,142,160,0.5)',borderRadius:6},{label:'Negative',data:negData,backgroundColor:'rgba(196,118,138,0.6)',borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:themeVar('--chart-tooltip-bg'),titleColor:themeVar('--chart-tooltip-title'),bodyColor:themeVar('--chart-tooltip-body'),borderColor:themeVar('--chart-tooltip-border'),borderWidth:1}},scales:{x:{stacked:true,grid:{display:false},ticks:{color:themeVar('--chart-tick'),font:{size:11}}},y:{stacked:true,grid:{color:themeVar('--chart-grid')},ticks:{color:themeVar('--chart-tick'),font:{size:11}}}}}});
}

function buildHeatmap(data){
    const grid=document.getElementById('heatmap-grid');
    grid.innerHTML='';
    const dateMap={};
    rated(data).forEach(e=>{
        const ds=new Date(e.created_at).toDateString();
        if(!dateMap[ds])dateMap[ds]=[];
        dateMap[ds].push(e);
    });
    const today=new Date();
    const first=new Date(today);
    first.setDate(today.getDate()-27);
    for(let i=0;i<(first.getDay()+6)%7;i++)grid.appendChild(document.createElement('div'));
    for(let i=27;i>=0;i--){
        const d=new Date(today);
        d.setDate(today.getDate()-i);
        const ds=d.toDateString();
        const dayEntries=dateMap[ds]||[];
        const cell=document.createElement('div');
        cell.className='hm-cell';
        const formattedDate=d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
        if(dayEntries.length===0){
            cell.style.background='rgba(217,197,178,0.04)';
            cell.setAttribute('title',`${formattedDate} · No entry`);
        }else{
            const avgScore=dayEntries.reduce((a,e)=>a+sentimentScore(e),0)/dayEntries.length;
            const s=(dayEntries[0].sentiment||'').toLowerCase();
            let bg;
            if(s.includes('negative'))bg=`rgba(196,118,138,${0.2+avgScore/300})`;
            else if(s.includes('neutral'))bg=`rgba(155,142,160,${0.2+avgScore/300})`;
            else bg=`rgba(91,196,168,${0.15+avgScore/150})`;
            cell.style.background=bg;
            cell.setAttribute('title',`${formattedDate} · Score ${Math.round(avgScore)}`);
        }
        grid.appendChild(cell);
    }
}

function buildToneChart(data){
    const ctx=document.getElementById('toneChart').getContext('2d');
    if(toneChartInst)toneChartInst.destroy();
    const half=Math.max(1,Math.floor(data.length/2));
    const prev=data.slice(0,half);
    const curr=data.slice(half);
    const avgScore=(list)=>{const arr=rated(list);return arr.length?Math.round(arr.reduce((a,e)=>a+sentimentScore(e),0)/arr.length):0;};
    const avgLex=(arr)=>arr.length?parseFloat((arr.reduce((a,e)=>a+(parseFloat(e.lexical_diversity)||0),0)/arr.length).toFixed(2)):0;
    const prevScores=[avgScore(prev),Math.round(avgLex(prev)*100),rated(prev).length?Math.round(rated(prev).reduce((a,e)=>a+(e.positive_word_count||0),0)/rated(prev).length):0,prev.length?Math.round(100-prev.reduce((a,e)=>a+(e.mistake_count||0),0)/prev.length*5):0,prev.length?Math.round(prev.reduce((a,e)=>a+(parseInt(e.readability)||50),0)/prev.length):0];
    const currScores=[avgScore(curr),Math.round(avgLex(curr)*100),rated(curr).length?Math.round(rated(curr).reduce((a,e)=>a+(e.positive_word_count||0),0)/rated(curr).length):0,curr.length?Math.round(100-curr.reduce((a,e)=>a+(e.mistake_count||0),0)/curr.length*5):0,curr.length?Math.round(curr.reduce((a,e)=>a+(parseInt(e.readability)||50),0)/curr.length):0];
    toneChartInst=new Chart(ctx,{type:'bar',data:{labels:['Sentiment','Vocabulary','Positivity','Grammar','Readability'],datasets:[{label:'Previous',data:prevScores,backgroundColor:themeVar('--gsoft'),borderRadius:4},{label:'Current',data:currScores,backgroundColor:'rgba(91,196,168,0.65)',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:themeVar('--chart-tooltip-bg'),titleColor:themeVar('--chart-tooltip-title'),bodyColor:themeVar('--chart-tooltip-body'),borderColor:themeVar('--chart-tooltip-border'),borderWidth:1}},scales:{x:{grid:{display:false},ticks:{color:themeVar('--chart-tick'),font:{size:10}}},y:{grid:{color:themeVar('--chart-grid')},ticks:{color:themeVar('--chart-tick'),font:{size:10}}}}}});
}

function buildRadarChart(data){
    const ctx=document.getElementById('radarChart').getContext('2d');
    if(radarChartInst)radarChartInst.destroy();
    const half=Math.max(1,Math.floor(data.length/2));
    const prev=data.slice(0,half);
    const curr=data.slice(half);
    const mk=(arr)=>{
        const avgUw=arr.length?arr.reduce((a,e)=>a+(e.unique_words||0),0)/arr.length:0;
        const avgR=arr.length?arr.reduce((a,e)=>a+(parseInt(e.readability)||50),0)/arr.length:50;
        const avgG=arr.length?100-arr.reduce((a,e)=>a+(e.mistake_count||0),0)/arr.length*5:80;
        const avgLd=arr.length?arr.reduce((a,e)=>a+(parseFloat(e.lexical_diversity)||0),0)/arr.length*100:50;
        const avgEd=arr.length?arr.reduce((a,e)=>a+((e.positive_word_count||0)+(e.negative_word_count||0)),0)/arr.length/Math.max(1,arr.reduce((a,e)=>a+(e.word_count||1),0)/arr.length)*100:50;
        const avgWc=arr.length?Math.min(100,arr.reduce((a,e)=>a+(e.word_count||0),0)/arr.length/3):50;
        return[Math.round(avgLd),Math.round(avgR),Math.round(Math.max(0,avgG)),Math.round(avgWc),Math.round(avgEd),Math.round(avgUw/2)];
    };
    radarChartInst=new Chart(ctx,{type:'radar',data:{labels:['Vocabulary','Clarity','Grammar','Depth','Emotion','Style'],datasets:[{label:'Previous',data:mk(prev),borderColor:themeVar('--text3'),backgroundColor:themeVar('--gsoft'),borderWidth:1.5,pointRadius:3,pointBackgroundColor:themeVar('--text3'),borderDash:[4,4]},{label:'Current',data:mk(curr),borderColor:'#5bc4a8',backgroundColor:'rgba(91,196,168,0.1)',borderWidth:2,pointRadius:4,pointBackgroundColor:'#5bc4a8'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:themeVar('--chart-tooltip-bg'),titleColor:themeVar('--chart-tooltip-title'),bodyColor:themeVar('--chart-tooltip-body'),borderColor:themeVar('--chart-tooltip-border'),borderWidth:1}},scales:{r:{grid:{color:themeVar('--chart-grid2')},angleLines:{color:themeVar('--chart-grid2')},pointLabels:{color:themeVar('--chart-tick'),font:{size:11}},ticks:{display:false},min:0,max:100}}}});
    const half2=Math.max(1,Math.floor(data.length/2));
    const currData=data.slice(half2);
    const avgLd2=currData.length?parseFloat((currData.reduce((a,e)=>a+(parseFloat(e.lexical_diversity)||0),0)/currData.length).toFixed(2)):0;
    const avgR2=currData.length?Math.round(currData.reduce((a,e)=>a+(parseInt(e.readability)||50),0)/currData.length):50;
    const avgG2=currData.length?Math.round(100-currData.reduce((a,e)=>a+(e.mistake_count||0),0)/currData.length*5):80;
    const rings=[{pct:Math.round(avgLd2*100),label:'Vocabulary',color:'var(--teal)'},{pct:avgR2,label:'Clarity',color:'var(--gold2)'},{pct:Math.max(0,avgG2),label:'Grammar',color:'var(--sage)'}];
    document.getElementById('radarRings').innerHTML=rings.map(r=>{
        const circ=2*Math.PI*36;
        const offset=circ-(r.pct/100)*circ;
        return`<div class="ring-item"><svg width="88" height="88" viewBox="0 0 88 88"><circle cx="44" cy="44" r="36" fill="none" stroke="var(--track)" stroke-width="8"/><circle cx="44" cy="44" r="36" fill="none" stroke="${r.color}" stroke-width="8" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 44 44)"/><text x="44" y="48" text-anchor="middle" font-family="Playfair Display,serif" font-size="16" fill="var(--text)">${r.pct}%</text></svg><div class="ring-label">${r.label}</div></div>`;
    }).join('');
}

function buildTrendMini(data){
    const ctx=document.getElementById('trendMini').getContext('2d');
    if(trendMiniInst)trendMiniInst.destroy();
    const sorted=rated(data).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    const chunkSize=Math.max(1,Math.ceil(sorted.length/7));
    const posData=[],negData=[],labels=[];
    for(let i=0;i<sorted.length;i+=chunkSize){
        const chunk=sorted.slice(i,i+chunkSize);
        posData.push(Math.round(chunk.reduce((a,e)=>a+(e.positive_word_count||0),0)/chunk.length));
        negData.push(Math.round(chunk.reduce((a,e)=>a+(e.negative_word_count||0),0)/chunk.length));
        labels.push(new Date(chunk[0].created_at).toLocaleDateString('en-GB',{month:'short'}));
    }
    trendMiniInst=new Chart(ctx,{type:'line',data:{labels,datasets:[{label:'Positive',data:posData,borderColor:'#5bc4a8',borderWidth:2,pointRadius:2,tension:0.4,fill:false},{label:'Negative',data:negData,borderColor:'#c47a8a',borderWidth:2,pointRadius:2,tension:0.4,fill:false,borderDash:[3,3]}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{backgroundColor:themeVar('--chart-tooltip-bg'),titleColor:themeVar('--chart-tooltip-title'),bodyColor:themeVar('--chart-tooltip-body'),borderColor:themeVar('--chart-tooltip-border'),borderWidth:1}},scales:{x:{grid:{display:false},ticks:{color:themeVar('--chart-tick2'),font:{size:10}}},y:{grid:{color:themeVar('--chart-grid')},ticks:{color:themeVar('--chart-tick2'),font:{size:10}}}}}});
}

function buildMonthTimeline(data){
    const container=document.getElementById('month-timeline');
    container.innerHTML='';
    const monthMap={};
    rated(data).forEach(e=>{
        const key=new Date(e.created_at).toLocaleDateString('en-US',{month:'short',year:'numeric'});
        if(!monthMap[key])monthMap[key]=[];
        monthMap[key].push(e);
    });
    Object.entries(monthMap).slice(-7).forEach(([month,monthEntries])=>{
        const col=document.createElement('div');
        col.className='month-col';
        col.innerHTML=`<div class="month-name">${month.split(' ')[0]}</div><div class="month-dots"></div>`;
        const dotsWrap=col.querySelector('.month-dots');
        monthEntries.slice(-4).forEach((e,idx)=>{
            const dot=document.createElement('div');
            dot.className='mdot';
            const score=sentimentScore(e);
            const s=(e.sentiment||'').toLowerCase();
            let bg;
            if(s.includes('negative'))bg=`rgba(196,118,138,${0.2+score/300})`;
            else if(s.includes('neutral'))bg=`rgba(155,142,160,0.25)`;
            else bg=`rgba(91,196,168,${0.15+score/150})`;
            dot.style.background=bg;
            dot.title=`Entry ${idx+1} · ${score}`;
            dot.innerHTML=`<span style="font-size:0.65rem;color:${themeVar('--chart-tick')}">${score}</span>`;
            dotsWrap.appendChild(dot);
        });
        container.appendChild(col);
    });
}

function updateStatsStrip(data){
    const total=data.length;
    if(!total){
        document.getElementById('avg-sentiment-val').textContent='—';
        document.getElementById('avg-sentiment-delta').textContent='No entries in this period';
        document.getElementById('entries-val').textContent='0';
        document.getElementById('entries-delta').textContent='No entries in this period';
        document.getElementById('lexical-val').textContent='—';
        document.getElementById('lexical-delta').textContent='No entries in this period';
        document.getElementById('words-val').textContent='—';
        document.getElementById('words-delta').textContent='No entries in this period';
        document.getElementById('dist-pos').textContent='—';
        document.getElementById('dist-neu').textContent='—';
        document.getElementById('dist-neg').textContent='—';
        return;
    }
    const moods=rated(data);
    const avgScore=moods.length?Math.round(moods.reduce((a,e)=>a+sentimentScore(e),0)/moods.length):'—';
    const totalWords=data.reduce((a,e)=>a+(e.word_count||0),0);
    const avgLex=data.reduce((a,e)=>a+(parseFloat(e.lexical_diversity)||0),0)/total;
    const pos=moods.filter(e=>(e.sentiment||'').toLowerCase().includes('positive')).length;
    const neg=moods.filter(e=>(e.sentiment||'').toLowerCase().includes('negative')).length;
    const neu=moods.length-pos-neg;
    document.getElementById('avg-sentiment-val').textContent=avgScore;
    document.getElementById('avg-sentiment-delta').textContent=`${pos} positive entries`;
    document.getElementById('entries-val').textContent=total;
    document.getElementById('entries-delta').textContent=`${pos} pos · ${neu} neu · ${neg} neg`;
    document.getElementById('lexical-val').innerHTML=`${Math.round(avgLex*100)}<span style="font-size:1.2rem;color:var(--text3)">%</span>`;
    document.getElementById('lexical-delta').textContent='Unique word ratio avg';
    const kWords=totalWords>=1000?(totalWords/1000).toFixed(1)+'k':String(totalWords);
    document.getElementById('words-val').innerHTML=`${kWords}`;
    document.getElementById('words-delta').textContent=`${Math.round(totalWords/total)} avg per entry`;
    document.getElementById('dist-pos').textContent=Math.round(pos/total*100)+'%';
    document.getElementById('dist-neu').textContent=Math.round(neu/total*100)+'%';
    document.getElementById('dist-neg').textContent=Math.round(neg/total*100)+'%';
}

function switchMoodChart(btn,type){
    document.querySelectorAll('.panel-tabs .ptab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('mood-line-wrap').style.display='none';
    document.getElementById('mood-bar-wrap').style.display='none';
    document.getElementById('mood-heatmap-wrap').style.display='none';
    if(type==='line'){document.getElementById('mood-line-wrap').style.display='block';if(moodLineChartInst)moodLineChartInst.update();}
    else if(type==='bar'){document.getElementById('mood-bar-wrap').style.display='block';buildMoodBarChart(entries);}
    else{document.getElementById('mood-heatmap-wrap').style.display='block';buildHeatmap(allEntries);}
}

function switchGrowthView(btn,view){
    btn.closest('.panel-tabs').querySelectorAll('.ptab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('growth-metrics-wrap').style.display='none';
    document.getElementById('growth-style-wrap').style.display='none';
    document.getElementById('growth-radar-wrap').style.display='none';
    if(view==='metrics')document.getElementById('growth-metrics-wrap').style.display='block';
    else if(view==='style'){document.getElementById('growth-style-wrap').style.display='block';setTimeout(()=>buildToneChart(entries),50);}
    else{document.getElementById('growth-radar-wrap').style.display='block';setTimeout(()=>buildRadarChart(entries),50);}
}

function renderAll(){
    updateStatsStrip(entries);
    buildMoodLineChart(entries);
    buildHeatmap(allEntries);
    buildMonthTimeline(allEntries);
    buildTrendMini(entries);
    renderEmotionTags(entries);
    renderGrowthMetrics(computeGrowthMetrics(entries));
    renderStyleBreakdown(entries);
    renderRepeatedWords(entries);
    const moodBarWrap=document.getElementById('mood-bar-wrap');
    if(moodBarWrap&&moodBarWrap.style.display!=='none')buildMoodBarChart(entries);
    const styleWrap=document.getElementById('growth-style-wrap');
    if(styleWrap&&styleWrap.style.display!=='none')buildToneChart(entries);
    const radarWrap=document.getElementById('growth-radar-wrap');
    if(radarWrap&&radarWrap.style.display!=='none')buildRadarChart(entries);
}

async function updateTrendCard(){
    if(window.MindNookBaseline&&currentUser&&entries.length>=3){
        const trend=await window.MindNookBaseline.classifyTemporalTrend([...entries].reverse(),{supabaseUrl:SUPABASE_URL,accessToken:window.__session?.access_token,userId:currentUser.id,mode:'read'});
        injectTrendCard(trend,currentUser.id);
        if(moodTrackingOff)window.mnMarkFeatureOff(document.getElementById('trendCard'),'Longitudinal mood tracking');
    }else{
        const existing=document.getElementById('trendCard');
        if(existing)existing.remove();
    }
}

async function applyPeriodFilter(period){
    const daysMap={'7d':7,'30d':30,'90d':90};
    const days=daysMap[period]||7;
    const cutoff=Date.now()-days*24*60*60*1000;
    entries=allEntries.filter(e=>new Date(e.created_at).getTime()>=cutoff);
    renderAll();
    await updateTrendCard();
}

async function setPeriod(btn,period){
    document.querySelectorAll('.period-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentPeriod=period;
    await applyPeriodFilter(period);
}

function injectTrendCard(trend,userId){
    const mainGrid=document.querySelector('.main-grid');
    if(!mainGrid)return;
    const colorMap={up:'var(--teal)',down:'var(--rose)',mixed:'var(--amber)',neutral:'var(--neutral)'};
    const iconMap={up:'↗',down:'↘',mixed:'↔',neutral:'→'};
    const existing=document.getElementById('trendCard');
    if(existing)existing.remove();
    const card=document.createElement('div');
    card.id='trendCard';
    card.className='panel';
    card.style.cssText='grid-column:1/-1;padding:24px 28px;';
    card.innerHTML=`
        <div class="panel-header" style="border-bottom:none;padding-bottom:0">
            <div>
                <h2 style="font-family:'Playfair Display',serif;font-size:1.2rem;font-weight:400">
                    Sentiment Trajectory · <span data-f="title" style="color:${colorMap[trend.direction]};font-style:italic"></span>
                </h2>
                <p style="font-size:0.78rem;color:var(--text3);margin-top:4px">Trend Analysis — <span data-f="method"></span></p>
            </div>
            <div style="font-size:2.5rem;color:${colorMap[trend.direction]}">${iconMap[trend.direction]}</div>
        </div>
        <div style="display:flex;gap:24px;margin-top:18px;flex-wrap:wrap">
            <div style="background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px 20px;flex:1;min-width:120px">
                <div style="font-size:0.62rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:6px">Trend</div>
                <div style="font-family:'Playfair Display',serif;font-size:1.4rem;color:${colorMap[trend.direction]}" data-f="label"></div>
            </div>
            <div style="background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px 20px;flex:1;min-width:120px">
                <div style="font-size:0.62rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:6px">Slope</div>
                <div style="font-family:'Playfair Display',serif;font-size:1.4rem;color:var(--gold)" data-f="slope"></div>
            </div>
            <div style="background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px 20px;flex:1;min-width:120px">
                <div style="font-size:0.62rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:6px">Variance</div>
                <div style="font-family:'Playfair Display',serif;font-size:1.4rem;color:var(--gold)" data-f="variance"></div>
            </div>
            <div style="background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:14px 20px;flex:2;min-width:200px">
                <div style="font-size:0.62rem;letter-spacing:2px;text-transform:uppercase;color:var(--text3);margin-bottom:8px">Score Trajectory</div>
                <div data-f="bars" style="display:flex;gap:4px;align-items:flex-end;height:32px"></div>
            </div>
        </div>`;
    const field=name=>card.querySelector(`[data-f="${name}"]`);
    field('title').textContent=trend.label;
    field('method').textContent=trend.method||'multi-window-regression';
    field('label').textContent=trend.label;
    field('slope').textContent=`${trend.slope>0?'+':''}${trend.slope}`;
    field('variance').textContent=trend.variance;
    field('bars').replaceChildren(...(trend.scores||[]).map(s=>{
        const bar=window.mnEl('div');
        bar.style.cssText=`flex:1;background:${colorMap[trend.direction]};opacity:0.7;border-radius:2px 2px 0 0;height:${Math.round((Number(s)/100)*32)}px`;
        return bar;
    }));
    mainGrid.insertBefore(card,mainGrid.firstChild);
    if(window.MindNookExplanation){
        const explainContainer=document.createElement('div');
        card.appendChild(explainContainer);
        window.MindNookExplanation.renderExplanationPanel(explainContainer,{l3:trend},{
            supabaseClient:sb,
            userId:userId,
            entryId:null,
        });
    }
}

async function init(){
    const user=window.mnRequireUser();
    if(!user)return;
    currentUser=user;
    try{
        if(window.MindNookBaseline){
            await window.MindNookBaseline.loadConsentScopes(sb,user.id);
            await window.MindNookBaseline.syncGoalsFromSupabase(sb,user.id);
        }
        const rows=await window.MindNookHistory.getHistory(user.id,100000);
        if(rows&&rows.length>0){
            allEntries=rows.slice().sort((a,b)=>new Date(a.t||a.created_at)-new Date(b.t||b.created_at));
        }
    }catch(e){console.warn('Could not load entries:',e);}

    if(!allEntries.length){
        document.querySelector('.stats-strip').innerHTML='<div style="padding:20px;color:var(--text3);font-size:0.88rem">No entries yet. Start journaling to see your analytics.</div>';
        return;
    }

    await applyPeriodFilter(currentPeriod);
    await applyFeatureSettings();
}

async function applyFeatureSettings(){
    const features=await window.mnGetFeatures();
    const panels=document.querySelectorAll('.main-grid > .panel:not(#trendCard)');
    if(!features.mood_tracking){
        window.mnMarkFeatureOff(panels[0],'Longitudinal mood tracking');
        window.mnMarkFeatureOff(document.querySelector('.timeline-panel'),'Longitudinal mood tracking');
        const trendCard=document.getElementById('trendCard');
        if(trendCard)window.mnMarkFeatureOff(trendCard,'Longitudinal mood tracking');
        moodTrackingOff=true;
    }
    if(!features.vocab_growth)window.mnMarkFeatureOff(panels[1],'Vocabulary and writing growth');
}

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);