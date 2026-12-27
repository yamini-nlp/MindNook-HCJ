const SUPABASE_URL=window._env.SUPABASE_URL;



const {countTone,tokenise}=window.MindNookSentiment;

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

function getNextType(){
    const last=mnStore.getItem('lastContentType')||'quote';
    const next=last==='quote'?'story':'quote';
    mnStore.setItem('lastContentType',next);
    return next;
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
const CURATED_QUOTES={
    Positive:[
        {quote:'Write it on your heart that every day is the best day in the year.',author:'Ralph Waldo Emerson'},
        {quote:'\u201CHope\u201D is the thing with feathers \u2014 that perches in the soul.',author:'Emily Dickinson'},
        {quote:'Only that day dawns to which we are awake.',author:'Henry David Thoreau'},
    ],
    Neutral:[
        {quote:'Only that day dawns to which we are awake.',author:'Henry David Thoreau'},
        {quote:'I am large, I contain multitudes.',author:'Walt Whitman'},
        {quote:'\u2019Tis not too late to seek a newer world.',author:'Alfred, Lord Tennyson'},
    ],
    Negative:[
        {quote:'If Winter comes, can Spring be far behind?',author:'Percy Bysshe Shelley'},
        {quote:'The best way out is always through.',author:'Robert Frost'},
        {quote:'Into each life some rain must fall.',author:'Henry Wadsworth Longfellow'},
    ],
};

function showQuote(sentiment){
    const list=CURATED_QUOTES[sentiment]||CURATED_QUOTES.Neutral;
    const{quote,author}=list[Math.floor(Math.random()*list.length)];
    const bodyEl=document.getElementById('story-body');
    document.getElementById('story-loading').style.display='none';
    bodyEl.style.display='block';
    bodyEl.className='quote-body';
    typewrite(bodyEl,quote,18);
    setTimeout(()=>{
        const ae=document.createElement('div');ae.className='quote-author';
        ae.innerText='\u2014 '+author;bodyEl.parentNode.appendChild(ae);
    },quote.length*18+500);
}

async function fetchContent(a,jtext){
    if(window.MindNookCrisisScreen.screenForAcuteRisk(jtext).triggered){
        await showSafetySupport();
        return;
    }
    const type=getNextType();const isStory=type==='story';
    const bodyEl=document.getElementById('story-body');
    const loadEl=document.getElementById('story-loading');
    document.getElementById('story-tag').innerText=isStory?'✦ A Story For You':'✦ A Quote For You';
    const consent=await window.mnGetConsent();
    if(!isStory){
        showQuote(consent.sentiment?a.sentiment||'Neutral':'Neutral');
        return;
    }
    try{
        const token=await window.mnAccessToken();
        if(!token)throw new Error('no_session');
        const r=await fetch(`${SUPABASE_URL}/functions/v1/analyze-journal`,{
            method:'POST',
            headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
            body:JSON.stringify({text:jtext,mode:type,sentiment:consent.sentiment?a.sentiment||'Neutral':'Neutral'})
        });
        if(!r.ok)throw new Error('content_failed');
        const raw=await r.json();
        if(raw.safety){
            await showSafetySupport();
            return;
        }
        const replyText=(raw.reply||'').replace(/```json|```/g,'').trim();
        let d={};
        try{d=JSON.parse(replyText);}catch{d={};}
        loadEl.style.display='none';bodyEl.style.display='block';
        const storyText=d.story||d.moodLifter||Object.values(d).find(v=>typeof v==='string'&&v.length>40)||'Every step forward is a step toward the light.';
        bodyEl.className='story-body';typewrite(bodyEl,storyText,15);
    }catch(err){
        loadEl.style.display='none';bodyEl.style.display='block';
        bodyEl.className='story-body';
        bodyEl.innerText=a.moodLifter||'Every word you write is a step forward.';
    }
}

function calcReadability(text){
    const sentences=text.split(/[.!?]+/).filter(s=>s.trim().length>0);
    const words=text.trim().split(/\s+/).filter(w=>w.length>0);
    const syllables=words.reduce((acc,w)=>{
        const clean=w.toLowerCase().replace(/[^a-z]/g,'');
        const count=clean.replace(/[^aeiouy]/g,'').length||1;
        return acc+Math.max(1,count);
    },0);
    if(!sentences.length||!words.length)return{score:0,label:'N/A',avgSentLen:0};
    const score=206.835-1.015*(words.length/sentences.length)-84.6*(syllables/words.length);
    const clamped=Math.max(0,Math.min(100,Math.round(score)));
    let label='Advanced';
    if(clamped>90)label='Very Easy';
    else if(clamped>70)label='Easy';
    else if(clamped>50)label='Standard';
    else if(clamped>30)label='Difficult';
    return{score:clamped,label,avgSentLen:Math.round(words.length/sentences.length)};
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

async function renderGoalAlignment(a,jtext){
    if(!window.MindNookBaseline)return;
    const card=document.getElementById('goal-align-card');
    const storedGoals=JSON.parse(mnStore.getItem('mindnook_goals')||'[]');
    if(!storedGoals.length){card.style.display='none';return;}
    let entries=[];
    try{
        if(window.__sb&&window.__user){
            const{data}=await window.__sb.from('journal_entries').select('*').eq('user_id',window.__user.id).order('created_at',{ascending:false}).limit(10);
            entries=data||[];
        }
    }catch(e){console.warn('Could not fetch entries for goal alignment',e);}
    const goalAlign=window.MindNookBaseline.computeGoalAlignment(a,entries);
    if(goalAlign.score===null){card.style.display='none';return;}
    card.style.display='block';
    document.getElementById('goal-align-qualitative').innerText=scoreToQualitative(goalAlign.score);
    document.getElementById('goal-align-label').innerText=goalAlign.label;
    document.getElementById('goal-align-detail').innerText=goalAlign.detail;
    setTimeout(()=>{document.getElementById('goal-align-bar').style.width=goalAlign.score+'%';},400);
    const tagsEl=document.getElementById('goal-tags');
    (goalAlign.goals||[]).forEach(g=>{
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
                if(dbEntry.layer5_breakdown)a.utilityScoreBreakdown=dbEntry.layer5_breakdown;
                if(dbEntry.layer3_temporal)a.temporalTrend=dbEntry.layer3_temporal;
                if(dbEntry.sentiment)a.sentiment=dbEntry.sentiment;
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
        document.getElementById('orb-word').innerText=a.sentiment||'Neutral';

        document.getElementById('sw').innerText=a.wordCount||0;
        document.getElementById('ss').innerText=a.sentenceCount||0;
        document.getElementById('su').innerText=a.uniqueWords||'—';
        document.getElementById('sm').innerText=a.mistakeCount||0;
        document.getElementById('sr').innerText=a.readability||'—';

        const counts=countTone(jtext);
        let pos=counts.pos,neg=counts.neg,neu=counts.neu;
        if((a.positiveWordCount||0)+(a.negativeWordCount||0)>0){
            pos=Math.round((pos+(a.positiveWordCount||0))/2);
            neg=Math.round((neg+(a.negativeWordCount||0))/2);
            neu=Math.round((neu+(a.neutralWordCount||0))/2);
        }
        const total=(pos+neg+neu)||1;
        setBar('tfp','tvp','pcp',pos,total);
        setBar('tfn','tvn','pcn',neg,total);
        setBar('tfu','tvu','pcu',neu,total);

        const tagsEl=document.getElementById('emotionTags');
        counts.posFound.forEach(w=>{const t=document.createElement('span');t.className='etag pos';t.textContent=w;tagsEl.appendChild(t);});
        counts.negFound.forEach(w=>{const t=document.createElement('span');t.className='etag neg';t.textContent=w;tagsEl.appendChild(t);});

        const words=jtext.trim().split(/\s+/).filter(w=>w.length>0);
        const uniqueRatio=words.length>0?((a.uniqueWords||0)/words.length*100).toFixed(0)+'%':'—';
        document.getElementById('ic-vocab').innerText=uniqueRatio;

        const rd=calcReadability(jtext);
        document.getElementById('ic-complex').innerText=rd.avgSentLen||'—';
        document.getElementById('ic-read').innerText=rd.score?rd.score+' · '+rd.label:'—';

        const emotionalWords=pos+neg;
        const density=words.length>0?((emotionalWords/words.length)*100).toFixed(1):'—';
        document.getElementById('ic-density').innerText=density+'%';

        if(a.pragmatic){
            renderPragmatic(a.pragmatic);
        }else if(window.MindNookBaseline&&jtext){
            const pragmatic=window.MindNookBaseline.classifyPragmatic(jtext);
            renderPragmatic(pragmatic);
        }

        await renderGoalAlignment(a,jtext);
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
