const SUPABASE_URL=window._env.SUPABASE_URL;
function themeVar(name){return getComputedStyle(document.documentElement).getPropertyValue(name).trim();}
let lastTone=null;
let toneChartInst=null;
document.addEventListener('mindnook:themechange',function(){
if(lastTone)drawDonut(lastTone.pos,lastTone.neg,lastTone.neu);
});

const {tokenise}=window.MindNookSentiment;

function countUnique(text){return new Set(tokenise(text)).size;}

function drawDonut(pos,neg,neu){
    lastTone={pos,neg,neu};
    const ctx=document.getElementById('tone-chart').getContext('2d');
    const bc=themeVar('--chart-doughnut-border');
    if(toneChartInst)toneChartInst.destroy();
    toneChartInst=new Chart(ctx,{type:'doughnut',data:{datasets:[{data:[pos||0.001,neg||0.001,neu||0.001],backgroundColor:['rgba(91,196,168,0.82)','rgba(196,118,138,0.82)','rgba(155,142,160,0.55)'],borderColor:[bc,bc,bc],borderWidth:3}]},options:{cutout:'72%',plugins:{legend:{display:false},tooltip:{enabled:false}},animation:{duration:1000}}});
    document.getElementById('tone-pos-n').innerText=pos;
    document.getElementById('tone-neg-n').innerText=neg;
    document.getElementById('tone-neu-n').innerText=neu;
}

async function callAI(mode,jtext,mistakeCount){
    const token=await window.mnAccessToken();
    if(!token)throw new CheckError('Your session has expired. Please sign in again.');
    const r=await fetch(`${SUPABASE_URL}/functions/v1/analyze-journal`,{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
        body:JSON.stringify({text:jtext,mode,mistake_count:mistakeCount})
    });
    if(r.status===429)throw new CheckError('Too many requests right now. Wait a minute, then retry.');
    if(!r.ok)throw new CheckError('This check is unavailable right now.');
    const raw=await r.json();
    return JSON.parse((raw.reply||'').replace(/```json|```/g,'').trim());
}

class CheckError extends Error{}

async function loadSection(section,jtext,mistakeCount){
    const loading=document.getElementById(section.loadingId);
    const target=document.getElementById(section.targetId);
    const body=section.bodyId?document.getElementById(section.bodyId):target;
    loading.style.display='';
    target.style.display='none';
    body.replaceChildren();
    try{
        const data=await callAI(section.mode,jtext,mistakeCount);
        if(!Array.isArray(data[section.key]))throw new Error('unexpected_reply');
        section.render(body,data[section.key]);
    }catch(err){
        const message=err instanceof CheckError?err.message:'This check could not be completed.';
        const box=window.mnEl('div','',`${message} `);
        box.style.cssText='color:var(--rose);font-size:0.82rem;padding:10px 0;';
        box.setAttribute('role','alert');
        const retry=window.mnEl('button','chip','Retry');
        retry.type='button';
        retry.style.cursor='pointer';
        retry.onclick=()=>loadSection(section,jtext,mistakeCount);
        box.appendChild(retry);
        if(section.bodyId){
            const row=document.createElement('tr');
            const cell=document.createElement('td');
            cell.colSpan=3;
            cell.appendChild(box);
            row.appendChild(cell);
            body.appendChild(row);
        }else{
            body.appendChild(box);
        }
    }
    loading.style.display='none';
    target.style.display=section.display;
}

const SECTIONS={
    grammar:{mode:'grammar',key:'mistakes',loadingId:'grammar-loading',targetId:'mistake-list',display:'grid',render(el,mistakes){
        document.getElementById('g-mistakes').innerText=mistakes.length;
        if(!mistakes.length){el.appendChild(window.mnEl('span','no-mistakes','✓ No significant mistakes found'));return;}
        mistakes.forEach(m=>{
            const div=window.mnEl('div','mistake-item');
            div.append(window.mnEl('span','wrong',m.wrong),window.mnEl('span','arr','→'),window.mnEl('span','right',m.correct),window.mnEl('span','mtype',m.type||''));
            el.appendChild(div);
        });
    }},
    vocabulary:{mode:'vocabulary',key:'pairs',loadingId:'vocab-loading',targetId:'vocab-rows',display:'grid',render(el,pairs){
        if(!pairs.length){el.appendChild(window.mnEl('span','chip','No common words detected'));return;}
        pairs.forEach(p=>{
            const div=window.mnEl('div','vocab-row');
            div.append(window.mnEl('span','used',p.used),window.mnEl('span','varr','→'),window.mnEl('span','better',p.better));
            el.appendChild(div);
        });
    }},
    expressions:{mode:'expressions',key:'expressions',loadingId:'expr-loading',targetId:'expr-table',bodyId:'replace-tbody',display:'table',render(el,expressions){
        if(!expressions.length){
            const row=document.createElement('tr');
            const cell=window.mnEl('td','','No weak expressions detected — your writing is already expressive!');
            cell.colSpan=3;
            cell.style.cssText='color:var(--text2);padding:12px 0;';
            row.appendChild(cell);
            el.appendChild(row);
            return;
        }
        expressions.forEach(e=>{
            const tr=document.createElement('tr');
            tr.append(window.mnEl('td','',e.weak),window.mnEl('td','arrow','→'),window.mnEl('td','',e.strong));
            el.appendChild(tr);
        });
    }}
};

async function init(){
    const raw=mnStore.getItem('latestAnalysis');
    const jtext=mnStore.getItem('latestJournalText')||'';
    if(!raw){window.location.href='canvas.html';return;}
    const a=JSON.parse(raw);
    const totalWords=a.wordCount||tokenise(jtext).length;
    const uniqueWords=(a.uniqueWords&&a.uniqueWords>0)?a.uniqueWords:countUnique(jtext);

    document.getElementById('m-total').innerText=totalWords;
    document.getElementById('m-unique').innerText=uniqueWords;
    document.getElementById('m-sentences').innerText=a.sentenceCount||0;

    const avgLen=totalWords&&a.sentenceCount?Math.round(totalWords/a.sentenceCount):'—';
    document.getElementById('m-avg').innerText=avgLen;

    const avgNum=typeof avgLen==='number'?avgLen:0;
    document.getElementById('sentence-feedback').innerText=
        avgNum>25?'Long sentences detected. Consider breaking some up for clarity.':
        avgNum>15?'Good sentence variety — clear and readable.':
        avgNum>0?'Short, punchy sentences. Consider adding some longer ones for flow.':'—';

    const ld=(a.lexicalDiversity!=null&&a.lexicalDiversity>0)
        ?a.lexicalDiversity
        :(uniqueWords&&totalWords?+(uniqueWords/totalWords).toFixed(2):null);
    if(ld!=null){
        document.getElementById('lex-score').innerText=ld.toFixed(2);
        setTimeout(()=>{document.getElementById('lex-bar').style.width=Math.min(ld*100,100)+'%';},300);
        document.getElementById('lex-feedback').innerText=
            ld>0.7?'Excellent vocabulary variety! Your writing is rich and diverse.':
            ld>0.5?'Good variety. A few more unique words would enrich your writing further.':
            'Consider varying your word choices — repeating words reduces impact.';
    }

    const consent=await window.mnGetConsent();
    if(consent.sentiment&&a.sentiment){
        drawDonut(a.positiveWordCount||0,a.negativeWordCount||0,a.neutralWordCount||0);
    }else{
        const card=document.getElementById('tone-chart').closest('.card');
        card.replaceChildren(window.mnEl('div','ctag','Emotional Tone Score'),window.mnEl('p','','Mood analysis is turned off or was not available for this entry.'));
    }

    document.getElementById('g-mistakes').innerText=a.mistakeCount??'—';
    document.getElementById('g-readability').innerText=a.readability||'—';

    const repEl=document.getElementById('repeated-chips');
    (a.repeatedWords||[]).forEach(w=>{const c=document.createElement('span');c.className='chip warn';c.innerText=w;repEl.appendChild(c);});
    if(!a.repeatedWords||a.repeatedWords.length===0)
        repEl.innerHTML='<span class="chip">No overused words detected 🎉</span>';

    const features=await window.mnGetFeatures();
    const checks=[loadSection(SECTIONS.grammar,jtext,a.mistakeCount)];
    if(features.vocab_growth){
        checks.push(loadSection(SECTIONS.vocabulary,jtext),loadSection(SECTIONS.expressions,jtext));
    }else{
        ['vocab-loading','expr-loading'].forEach(id=>window.mnMarkFeatureOff(document.getElementById(id).parentElement,'Vocabulary and writing growth'));
    }
    await Promise.all(checks);
}

if(window.__authReady){init();}
window.addEventListener('auth-ready',init);
