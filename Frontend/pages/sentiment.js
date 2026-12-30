const SUPABASE_URL=window._env.SUPABASE_URL;



const {countTone}=window.MindNookSentiment;

function setBar(fid,vid,pcid,count,total){
    document.getElementById(vid).innerText=count;
    const pct=total>0?Math.round(count/total*100):0;
    document.getElementById(pcid).innerText=pct+'%';
    setTimeout(()=>{document.getElementById(fid).style.width=pct+'%';},500);
}

function typewrite(el,text,speed=16){
    el.innerHTML='';let i=0;
    const cur=document.createElement('span');cur.className='cursor';el.appendChild(cur);
    const iv=setInterval(()=>{
        if(i<text.length){el.insertBefore(document.createTextNode(text[i++]),cur);}
        else{clearInterval(iv);cur.remove();}
    },speed);
}

async function showSafetySupport(){
    const bodyEl=document.getElementById('story-body');
    document.getElementById('story-loading').style.display='none';
    document.getElementById('story-tag').innerText='Support is available';
    const resource=await window.MindNookCrisisBanner.loadResource(await window.mnGetCountry());
    const contact=resource.number?`${resource.name}: ${resource.number}`:`${resource.name}: ${resource.url}`;
    bodyEl.style.display='block';
    bodyEl.className='story-body';
    bodyEl.innerText=`What you wrote sounds very painful, and your safety matters. Please contact this crisis line or your local emergency number now. ${contact}. If you can, tell someone you trust and ask them to stay with you.`;
    window.MindNookCrisisBanner.renderAcuteBanner(resource);
}
function showTakeaway(bodyEl,quote){
    if(!quote)return;
    bodyEl.parentNode.appendChild(window.mnEl('div','story-takeaway',quote));
}

function showStoryError(a,jtext){
    const bodyEl=document.getElementById('story-body');
    bodyEl.style.display='block';
    bodyEl.className='story-body';
    bodyEl.textContent="Your story couldn't be written just now.";
    const retry=window.mnEl('button','ghost-btn story-retry','Try again');
    retry.type='button';
    retry.onclick=()=>{
        retry.remove();
        bodyEl.style.display='none';
        document.getElementById('story-loading').style.display='flex';
        fetchContent(a,jtext);
    };
    bodyEl.parentNode.appendChild(retry);
}

async function fetchContent(a,jtext){
    if(window.MindNookCrisisScreen.screenForAcuteRisk(jtext).triggered){
        await showSafetySupport();
        return;
    }
    const bodyEl=document.getElementById('story-body');
    const loadEl=document.getElementById('story-loading');
    document.getElementById('story-tag').innerText='✦ A Story For You';
    try{
        const consent=await window.mnGetConsent();
        const token=await window.mnAccessToken();
        if(!token)throw new Error('no_session');
        const r=await fetch(`${SUPABASE_URL}/functions/v1/analyze-journal`,{
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
            body:JSON.stringify({text:jtext,mode:'story',sentiment:consent.sentiment?a.sentiment||'Neutral':'Neutral'})
        });
        if(!r.ok)throw new Error('content_failed');
        const raw=await r.json();
        if(raw.safety){
            await showSafetySupport();
            return;
        }
        const d=JSON.parse((raw.reply||'').replace(/```json|```/g,'').trim());
        if(!d.story)throw new Error('empty_story');
        loadEl.style.display='none';
        bodyEl.style.display='block';
        bodyEl.className='story-body';
        typewrite(bodyEl,d.story,12);
        setTimeout(()=>showTakeaway(bodyEl,d.quote),d.story.length*12+300);
    }catch(err){
        console.warn('Story failed:',err);
        loadEl.style.display='none';
        showStoryError(a,jtext);
    }
}

function renderPragmatic(pragmatic){
    if(!pragmatic)return;
    const card=document.getElementById('pragmatic-card');
    card.style.display='block';
    const labelMap={assertion:'Assertion',expression:'Expression','help-seeking':'Help-Seeking',question:'Question',catharsis:'Catharsis',help_seeking:'Help-Seeking',request:'Request'};
    document.getElementById('pragmatic-dominant').innerText=labelMap[pragmatic.dominant]||pragmatic.dominant;
    const distEl=document.getElementById('pragmatic-dist');
    const dist=pragmatic.distribution||{};
    const items=[
        {key:'assertion',label:'Assert'},
        {key:'expression',label:'Express'},
        {key:'helpSeeking',label:'Help'},
        {key:'question',label:'Question'},
        {key:'request',label:'Request'},
    ];
    distEl.replaceChildren(...items.map(it=>{
        const item=window.mnEl('div','pragmatic-item');
        item.append(window.mnEl('div','pragmatic-item-val',`${Number(dist[it.key])||0}%`),window.mnEl('div','pragmatic-item-label',it.label));
        return item;
    }));
}

function scoreToQualitative(score){
    if(score>=75)return'Strong';
    if(score>=55)return'Partial';
    if(score>=35)return'Loose';
    return'Low';
}

function renderGoalAlignment(a){
    const card=document.getElementById('goal-align-card');
    const goalAlign=a.goalAlignment;
    if(!goalAlign||goalAlign.disabled||goalAlign.score==null){card.style.display='none';return;}
    card.style.display='block';
    document.getElementById('goal-align-qualitative').innerText=scoreToQualitative(goalAlign.score);
    document.getElementById('goal-align-label').innerText=goalAlign.label;
    document.getElementById('goal-align-detail').innerText=goalAlign.detail;
    setTimeout(()=>{document.getElementById('goal-align-bar').style.width=goalAlign.score+'%';},400);
    const tagsEl=document.getElementById('goal-tags');
    (goalAlign.goals||JSON.parse(mnStore.getItem('mindnook_goals')||'[]')).forEach(g=>{
        const span=document.createElement('span');
        span.className='goal-tag';
        span.innerText=g;
        tagsEl.appendChild(span);
    });
}

async function loadFromDB(entryId){
    if(!entryId||!window.__sb||!window.__user)return null;
    try{
        const{data,error}=await window.__sb.from('journal_entries').select('*').eq('id',entryId).eq('user_id',window.__user.id).single();
        if(error||!data)return null;
        return data;
    }catch(e){return null;}
}

function revealPage(){
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('page').classList.remove('hidden');
}

let initDone=false;
async function init(){
    if(initDone)return;
    initDone=true;
    try{
        if(window.MindNookBaseline&&window.__sb&&window.__user){
            await window.MindNookBaseline.loadConsentScopes(window.__sb,window.__user.id);
        }
        const raw=mnStore.getItem('latestAnalysis');
        const jtext=mnStore.getItem('latestJournalText')||'';
        if(!raw){window.location.href='canvas.html';return;}
        let a=JSON.parse(raw);

        const entryId=mnStore.getItem('mindnook_last_entry_id');
        if(entryId){
            const dbEntry=await loadFromDB(entryId);
            if(dbEntry){
                if(dbEntry.layer2_pragmatic)a.pragmatic=dbEntry.layer2_pragmatic;
                if(dbEntry.layer4_goal)a.goalAlignment=window.MindNookBaseline?window.MindNookBaseline.normalizeGoalAlignment(dbEntry.layer4_goal):dbEntry.layer4_goal;
                if(dbEntry.layer5_action)a.utilityScore=dbEntry.layer5_action;
                if(dbEntry.layer5_action?.breakdown)a.utilityScoreBreakdown=dbEntry.layer5_action.breakdown;
                if(dbEntry.layer3_temporal)a.temporalTrend=dbEntry.layer3_temporal;
                a.sentiment=dbEntry.sentiment;
                if(dbEntry.word_count)a.wordCount=dbEntry.word_count;
                if(dbEntry.sentence_count)a.sentenceCount=dbEntry.sentence_count;
                if(dbEntry.unique_words)a.uniqueWords=dbEntry.unique_words;
                if(dbEntry.mistake_count!=null)a.mistakeCount=dbEntry.mistake_count;
                if(dbEntry.readability)a.readability=dbEntry.readability;
                if(dbEntry.positive_word_count!=null)a.positiveWordCount=dbEntry.positive_word_count;
                if(dbEntry.negative_word_count!=null)a.negativeWordCount=dbEntry.negative_word_count;
                if(dbEntry.neutral_word_count!=null)a.neutralWordCount=dbEntry.neutral_word_count;
                if(dbEntry.emotion_words)a.emotionWords=dbEntry.emotion_words;
                if(dbEntry.sentiment_score!=null)a.sentimentScore=dbEntry.sentiment_score;
                mnStore.setItem('latestAnalysis',JSON.stringify(a));
            }
        }

        document.getElementById('entry-date').innerText=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});

        const icons={Positive:'☀️',Negative:'🌧️',Neutral:'🌤️'};
        const orb=document.getElementById('sent-orb');
        orb.className='orb '+(a.sentiment||'Neutral');
        document.getElementById('orb-icon').innerText=icons[a.sentiment]||'🌤️';
        document.getElementById('orb-word').innerText=a.sentiment||'Not analyzed';

        const counts=countTone(jtext);
        const moodOn=!!a.sentiment;
        const hasAiCounts=(a.positiveWordCount||0)+(a.negativeWordCount||0)+(a.neutralWordCount||0)>0;
        const source=hasAiCounts?{pos:a.positiveWordCount||0,neg:a.negativeWordCount||0,neu:a.neutralWordCount||0}:counts;
        const pos=moodOn?source.pos:0,neg=moodOn?source.neg:0,neu=moodOn?source.neu:0;
        const total=(pos+neg+neu)||1;
        setBar('tfp','tvp','pcp',pos,total);
        setBar('tfn','tvn','pcn',neg,total);
        setBar('tfu','tvu','pcu',neu,total);

        const tagsEl=document.getElementById('emotionTags');
        (moodOn?counts.posFound:[]).forEach(w=>{const t=document.createElement('span');t.className='etag pos';t.textContent=w;tagsEl.appendChild(t);});
        (moodOn?counts.negFound:[]).forEach(w=>{const t=document.createElement('span');t.className='etag neg';t.textContent=w;tagsEl.appendChild(t);});

        const words=jtext.trim().split(/\s+/).filter(w=>w.length>0);
        const score=parseFloat(a.sentimentScore);
        const density=words.length>0?Math.min(100,(pos+neg)/words.length*100).toFixed(1)+'%':'—';
        document.getElementById('st-score').innerText=moodOn&&Number.isFinite(score)?Math.round(score):'—';
        document.getElementById('st-pos').innerText=moodOn?pos:'—';
        document.getElementById('st-neg').innerText=moodOn?neg:'—';
        document.getElementById('st-neu').innerText=moodOn?neu:'—';
        document.getElementById('st-density').innerText=moodOn?density:'—';

        if(a.pragmatic){
            renderPragmatic(a.pragmatic);
        }else if(window.MindNookBaseline&&jtext){
            const pragmatic=window.MindNookBaseline.classifyPragmatic(jtext);
            renderPragmatic(pragmatic);
        }

        renderGoalAlignment(a);
        if(window.MindNookExplanation){
            const explainContainer=document.getElementById('explanation-panel-container');
            const l1={sentiment:a.sentiment,positiveWordCount:a.positiveWordCount,negativeWordCount:a.negativeWordCount,sentimentConfidence:a.sentimentConfidence};
            const l5=a.utilityScore?{...a.utilityScore,breakdown:a.utilityScoreBreakdown||a.utilityScore.breakdown}:null;
            window.MindNookExplanation.renderExplanationPanel(explainContainer,{l1,l2:a.pragmatic||null,l3:a.temporalTrend||null,l4:a.goalAlignment||null,l5},{
                supabaseClient:window.__sb,
                userId:window.__user?.id,
                entryId:mnStore.getItem('mindnook_last_entry_id'),
            });
        }
        fetchContent(a,jtext);
    }catch(err){
        console.error('init error',err);
    }finally{
        revealPage();
    }
}

const hardTimeout=setTimeout(()=>{
    if(!initDone){initDone=true;revealPage();}
},8000);

window.addEventListener('auth-ready',()=>{clearTimeout(hardTimeout);init();});

window.addEventListener('load',()=>{
    setTimeout(()=>{
        if(!initDone&&window.__authReady){clearTimeout(hardTimeout);init();}
    },1500);
});

if(window.__authReady&&!initDone){clearTimeout(hardTimeout);init();}