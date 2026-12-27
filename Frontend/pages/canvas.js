const SUPABASE_URL=window._env.SUPABASE_URL;
        const supabaseClient=window.__sb;

        const POS_WORDS=new Set(['happy','happiness','joy','joyful','glad','grateful','gratitude','thankful','love','loved','loving','hopeful','hope','peace','peaceful','calm','content','contented','proud','pride','excited','excitement','inspired','inspiration','motivated','motivation','amazing','wonderful','fantastic','great','good','excellent','beautiful','blessed','cheerful','delight','delighted','energised','energized','enthusiastic','optimistic','pleased','positive','radiant','refreshed','satisfied','uplifted','warm','bright','elated','ecstatic','confident','empowered','fulfilled','lively','playful','serene','sunny','thrilled','victorious','vibrant','alive','appreciative','brave','caring','creative','eager','free','generous','gentle','glowing','graceful','healing','honest','imaginative','kind','light','mindful','nurturing','open','patient','resilient','safe','strong','tender','trusting','whole','wise','fun','laugh','smile','smiling','enjoy','enjoyed','enjoying','celebrate','celebration','achievement','accomplish','accomplished','success','successful','progress','grow','growth','adventure']);
        const NEG_WORDS=new Set(['sad','sadness','angry','anger','tired','tiredness','stress','stressed','worry','worried','fear','fearful','lonely','loneliness','hurt','pain','painful','lost','dark','difficult','struggle','struggling','hopeless','anxious','anxiety','frustrated','frustration','overwhelmed','exhausted','exhaustion','upset','depressed','depression','nervous','scared','terrible','awful','horrible','miserable','disappointed','disappointment','annoyed','confused','helpless','weak','broken','cry','crying','tears','grief','grieving','regret','regretful','shame','ashamed','guilt','guilty','hate','hatred','bored','boredom','burned','burnout','chaos','chaotic','cruel','defeated','desperate','doubt','dread','dull','empty','fail','failure','gloomy','heavy','hollow','ignored','insecure','irritated','jealous','meaningless','numb','panicked','paralysed','paralyzed','powerless','rejection','resentment','restless','shattered','sorrow','stuck','suffering','tense','tension','tragic','trapped','troubled','uncertain','uncomfortable','unfair','unhappy','unloved','unworthy','useless','vulnerable','worthless','wrong','mistake','mistakes','hard','bad','worse','worst','never','cannot','alone','miss','missing']);

        function localAnalysis(text){
            const words=text.trim().split(/\s+/).filter(w=>w.length>0);
            const sentences=text.split(/[.!?]+/).filter(s=>s.trim().length>3);
            const uniqueSet=new Set(words.map(w=>w.toLowerCase().replace(/[^a-z]/g,'')));
            let posCount=0,negCount=0;
            const emotionWords=[];
            words.forEach(w=>{
                const clean=w.toLowerCase().replace(/[^a-z]/g,'');
                const forms=[clean,clean.replace(/ing$/,''),clean.replace(/ed$/,''),clean.replace(/ly$/,''),clean.replace(/ness$/,''),clean.replace(/s$/,'')];
                if(forms.some(f=>POS_WORDS.has(f))){posCount++;emotionWords.push(clean);}
                else if(forms.some(f=>NEG_WORDS.has(f))){negCount++;emotionWords.push(clean);}
            });
            let sentiment='Neutral';
            if(posCount>negCount*1.4)sentiment='Positive';
            else if(negCount>posCount*1.2)sentiment='Negative';
            const syllables=words.reduce((acc,w)=>{const c=w.toLowerCase().replace(/[^a-z]/g,'');return acc+Math.max(1,c.replace(/[^aeiouy]/g,'').length||1);},0);
            const sentLen=sentences.length>0?words.length/sentences.length:words.length;
            const syllPerWord=words.length>0?syllables/words.length:1;
            const readability=Math.max(0,Math.min(100,Math.round(206.835-1.015*sentLen-84.6*syllPerWord)));
            const wordFreq={};
            words.forEach(w=>{const c=w.toLowerCase().replace(/[^a-z]/g,'');if(c.length>3)wordFreq[c]=(wordFreq[c]||0)+1;});
            const repeatedWords=Object.entries(wordFreq).filter(([,v])=>v>2).map(([k])=>k).slice(0,5);
            const lexicalDiversity=words.length>0?parseFloat((uniqueSet.size/words.length).toFixed(2)):0;
            const wc=words.length||1;
            const sentimentScore=Math.max(0,Math.min(100,Math.round(50+((posCount-negCount)/wc)*50)));
            return{sentiment,wordCount:words.length,sentenceCount:sentences.length,uniqueWords:uniqueSet.size,mistakeCount:0,readability,positiveWordCount:posCount,negativeWordCount:negCount,neutralWordCount:Math.max(0,words.length-posCount-negCount),lexicalDiversity,sentimentScore,sentimentConfidence:0.6,emotionWords:[...new Set(emotionWords)].slice(0,10),repeatedWords,writingStyle:lexicalDiversity>0.7?'Expressive':lexicalDiversity>0.5?'Conversational':'Simple',grammarTrend:'Stable',vocabularyTrend:lexicalDiversity>0.65?'Improving':'Developing',progressSummary:`You wrote ${words.length} words across ${sentences.length} sentences with ${uniqueSet.size} unique words.`,moodLifter:sentiment==='Negative'?'Even the heaviest days carry something worth holding onto.':sentiment==='Positive'?'Your words carry warmth — keep that energy close.':'Every honest reflection is a step toward knowing yourself better.',vocabularySuggestions:[]};
        }

        const templates=[
            {id:'floral',name:'Floral Petals',icon:'🌸'},
            {id:'ruled',name:'Classic Ruled',icon:'📜'},
            {id:'midnight',name:'Midnight Blue',icon:'🌑'},
            {id:'parchment',name:'Old Parchment',icon:'📜'},
            {id:'lavender',name:'Lavender Mist',icon:'🌿'},
            {id:'minimal',name:'Pure Minimalist',icon:'⚪'},
            {id:'matcha',name:'Matcha Tea',icon:'🍵'},
            {id:'sunset',name:'Warm Sunset',icon:'🌇'},
            {id:'noir',name:'Noir Luxury',icon:'🎩'},
            {id:'ocean',name:'Deep Ocean',icon:'🌊'}
        ];

        const FONT_MAP={
            'times':'Times New Roman,Times,serif',
            'bookman':'Bookman Old Style,serif',
            'apple-chancery':'Apple Chancery,cursive',
            'big-caslon':'Big Caslon,serif',
            'bradley-hand':'Bradley Hand,cursive',
            'chalkduster':'Chalkduster,cursive',
            'copperplate':'Copperplate,serif',
            'impact':'Impact,sans-serif',
            'market-felt':'Market Felt,cursive',
            'luminari':'Luminari,fantasy',
            'noteworthy':'Noteworthy,sans-serif',
            'palatino':'Palatino,serif',
            'rockhand':'Rockwell,cursive',
            'snell-roundhand':'Snell Roundhand,cursive',
            'papyrus':'Papyrus,fantasy'
        };

        const DRAFT_KEY='mindnook_canvas_draft';
        let selectedTemplate=null;
        let quill=null;
        let hasUnsavedProgress=false;
        let autosaveTimer=null;

        function showToast(message,{warn=false,duration=3600}={}){
            const stack=document.getElementById('mn-toast-stack');
            if(!stack)return;
            const toast=document.createElement('div');
            toast.className='mn-toast'+(warn?' warn':'');
            toast.setAttribute('role',warn?'alert':'status');
            toast.textContent=message;
            stack.appendChild(toast);
            setTimeout(()=>{
                toast.style.transition='opacity 0.25s ease';
                toast.style.opacity='0';
                setTimeout(()=>toast.remove(),260);
            },duration);
        }

        function readDraft(){
            try{
                const raw=mnStore.getItem(DRAFT_KEY);
                if(!raw)return null;
                const draft=JSON.parse(raw);
                if(!draft||!draft.text||draft.text.trim().length<5)return null;
                return draft;
            }catch(e){return null;}
        }

        function saveDraft(){
            if(!quill||!selectedTemplate)return;
            const text=quill.getText().trim();
            if(text.length<5){mnStore.removeItem(DRAFT_KEY);return;}
            const draft={
                text:text,
                delta:quill.getContents(),
                templateId:selectedTemplate.id,
                templateName:selectedTemplate.name,
                savedAt:Date.now()
            };
            try{
                mnStore.setItem(DRAFT_KEY,JSON.stringify(draft));
                const indicator=document.getElementById('autosave-indicator');
                const label=document.getElementById('autosave-text');
                if(indicator&&label){
                    label.textContent='Draft saved';
                    indicator.classList.add('show');
                }
            }catch(e){}
        }

        function clearDraft(){
            mnStore.removeItem(DRAFT_KEY);
            hasUnsavedProgress=false;
        }

        function scheduleAutosave(){
            clearTimeout(autosaveTimer);
            const indicator=document.getElementById('autosave-indicator');
            const label=document.getElementById('autosave-text');
            if(indicator&&label){label.textContent='Saving draft…';indicator.classList.add('show');}
            autosaveTimer=setTimeout(saveDraft,900);
        }

        function updateWordCount(){
            const text=quill.getText().trim();
            const words=text.length?text.split(/\s+/).filter(Boolean):[];
            const sentences=text.split(/[.!?]+/).filter(s=>s.trim().length>0);
            const wcWords=document.getElementById('wc-words');
            const wcSentences=document.getElementById('wc-sentences');
            if(wcWords)wcWords.textContent=words.length;
            if(wcSentences)wcSentences.textContent=sentences.length;
        }

        function initCanvas(){
            const grid=document.getElementById('canvas-grid');
            const startBtn=document.getElementById('start-writing');
            if(!grid)return;

            templates.forEach(t=>{
                const div=document.createElement('div');
                div.className='canvas-square';
                div.setAttribute('tabindex','0');
                div.setAttribute('role','button');
                div.setAttribute('aria-pressed','false');
                div.setAttribute('aria-label',`${t.name} canvas theme`);
                div.innerHTML=`<div class="canvas-square-check">✓</div><div class="canvas-square-icon" aria-hidden="true">${t.icon}</div><p>${t.name}</p>`;
                const selectTemplate=()=>{
                    document.querySelectorAll('.canvas-square').forEach(el=>{el.classList.remove('active');el.setAttribute('aria-pressed','false');});
                    div.classList.add('active');
                    div.setAttribute('aria-pressed','true');
                    selectedTemplate=t;
                    startBtn.disabled=false;
                    startBtn.setAttribute('aria-disabled','false');
                    startBtn.classList.remove('disabled');
                };
                div.onclick=selectTemplate;
                div.onkeydown=(e)=>{
                    if(e.key==='Enter'||e.key===' '){e.preventDefault();selectTemplate();}
                };
                grid.appendChild(div);
            });

            const existingDraft=readDraft();
            if(existingDraft){
                const banner=document.getElementById('draft-banner');
                banner.style.display='flex';
                document.getElementById('draft-resume-btn').onclick=()=>{
                    const match=templates.find(t=>t.id===existingDraft.templateId);
                    selectedTemplate=match||templates[0];
                    document.querySelectorAll('.canvas-square').forEach((el,i)=>{
                        if(templates[i].id===selectedTemplate.id){el.classList.add('active');el.setAttribute('aria-pressed','true');}
                    });
                    launchEditor();
                    quill.setContents(existingDraft.delta||[{insert:existingDraft.text}]);
                    updateWordCount();
                    hasUnsavedProgress=true;
                    showToast('Draft restored.');
                };
                document.getElementById('draft-discard-btn').onclick=()=>{
                    clearDraft();
                    banner.style.display='none';
                    showToast('Draft discarded.');
                };
            }

            const Parchment=Quill.import('parchment');
            const FontClass=new Parchment.Attributor.Class('font','ql-font',{scope:Parchment.Scope.INLINE,whitelist:Object.keys(FONT_MAP)});
            Quill.register(FontClass,true);

            const Size=Quill.import('formats/size');
            Size.whitelist=['10px','11px','12px','13px','14px','15px','16px','17px','18px','19px','20px','21px','22px','23px','24px','25px','26px','27px','28px','29px','30px'];
            Quill.register(Size,true);

            quill=new Quill('#editor',{
                theme:'snow',
                placeholder:'Start writing whatever is on your mind…',
                modules:{
                    toolbar:[
                        [{'font':Object.keys(FONT_MAP)}],
                        [{'size':Size.whitelist}],
                        ['bold','italic','underline','strike'],
                        [{'color':[]},{'background':[]}],
                        [{'align':[]}],
                        ['clean']
                    ]
                }
            });

            const saveBtn=document.getElementById('save-btn');
            saveBtn.disabled=true;

            quill.on('text-change',()=>{
                const text=quill.getText().trim();
                saveBtn.disabled=text.length<=10;
                updateWordCount();
                document.getElementById('wc-limit').textContent=text.length>2000?`${text.length.toLocaleString()} characters · AI reads the first 2,000`:`${text.length.toLocaleString()} / 2,000 characters analyzed`;
                hasUnsavedProgress=text.length>0;
                scheduleAutosave();
            });

            document.getElementById('start-writing').onclick=()=>{
                launchEditor();
            };

            function launchEditor(){
                document.getElementById('picker-view').style.display='none';
                const editorView=document.getElementById('editor-view');
                editorView.style.display='block';
                editorView.className=`editor-view theme-${selectedTemplate.id}`;
                document.getElementById('badge').innerText=`${selectedTemplate.icon} ${selectedTemplate.name}`;
                mnStore.setItem('mindnook_canvas_name',selectedTemplate.name);
                mnStore.setItem('mindnook_canvas_id',selectedTemplate.id);
                setTimeout(()=>quill.focus(),50);
            }

            document.getElementById('back-btn').onclick=()=>{
                if(hasUnsavedProgress){
                    const confirmed=window.confirm('You have unsaved writing. Your draft is saved automatically, but leaving now will discard anything after your last autosave. Go back anyway?');
                    if(!confirmed)return;
                }
                document.getElementById('editor-view').style.display='none';
                document.getElementById('picker-view').style.display='flex';
            };

            window.addEventListener('mn-session-ending',()=>{if(hasUnsavedProgress)saveDraft();});
            window.addEventListener('beforeunload',(e)=>{
                if(hasUnsavedProgress&&document.getElementById('editor-view').style.display!=='none'){
                    e.preventDefault();
                    e.returnValue='';
                }
            });

            saveBtn.onclick=async()=>{
                const textContent=quill.getText().trim();
                if(textContent.length<20){showToast('Please write at least a few sentences before saving.',{warn:true});return;}

                let localRisk=false;
                if(window.MindNookCrisisScreen){
                    const acuteResult=window.MindNookCrisisScreen.screenForAcuteRisk(textContent);
                    localRisk=acuteResult.triggered;
                    if(acuteResult.triggered){
                        handleAcuteRisk(acuteResult);
                    }
                }

                clearTimeout(autosaveTimer);
                saveDraft();
                saveBtn.innerText='Analyzing…';
                saveBtn.disabled=true;
                quill.disable();
                const htmlContent=quill.root.innerHTML;
                mnStore.setItem('latestJournalText',textContent);

                const{data:{session}}=await supabaseClient.auth.getSession();
                if(!session){showToast('Session expired. Please sign in again.',{warn:true});setTimeout(()=>{window.location.href='login.html';},1200);return;}

                if(window.MindNookBaseline){
                    try{await window.MindNookBaseline.syncGoalsFromSupabase(supabaseClient,session.user.id);}catch(e){}
                }

                const consent=await window.mnGetConsent();
                let analysis=null;
                try{
                    analysis=await window.MindNookEntryLayers.requestAnalysis(SUPABASE_URL,session.access_token,textContent);
                    if(analysis.safety&&!localRisk){handleAcuteRisk({confidence:0.8});}
                    if(analysis.truncated){showToast(`AI analysis used only the first ${analysis.analysisLimit.toLocaleString()} characters. Your full entry is saved.`,{warn:true,duration:6000});}
                }catch(err){
                    analysis=localAnalysis(textContent);
                }

                window.MindNookEntryLayers.applyConsent(analysis,consent);
                analysis._rawText=textContent;

                let layers={pragmatic:null,temporalTrend:null,goalAlignment:null,utilityScore:null};

                try{
                    const entries=await window.MindNookHistory.getHistory(session.user.id,20);
                    layers=await window.MindNookEntryLayers.compute({supabaseClient,userId:session.user.id,analysis,text:textContent,entries,consent});
                    await checkPatternEscalation(layers.temporalTrend,layers.utilityScore,session);
                }catch(layerErr){
                    console.warn('Layer computation failed (non-fatal):',layerErr.message);
                }

                mnStore.setItem('latestAnalysis',JSON.stringify(analysis));

                let{pragmatic,temporalTrend,goalAlignment,utilityScore}=layers;
                let savedEntryId=null;
                try{
                    const insertPayload={
                        ...window.MindNookEntryLayers.toColumns(analysis,layers,consent),
                        user_id:session.user.id,
                        metadata:window.MindNookHistory.buildEntryMetadata({mode:'journal',wordCount:analysis.wordCount||0}),
                        content:htmlContent,
                        layer_enrichment_status:'pending',
                        created_at:new Date().toISOString()
                    };
                    const{data,error}=await supabaseClient.from('journal_entries').insert([insertPayload]).select();
                    if(error)throw error;
                    if(data&&data[0]){
                        savedEntryId=data[0].id;
                        mnStore.setItem('mindnook_last_entry_id',savedEntryId);
                        try{
                            const enriched=await window.MindNookEntryLayers.enrich({supabaseUrl:SUPABASE_URL,accessToken:session.access_token,text:textContent,analysis,temporalTrend,entryId:savedEntryId,consent});
                            if(enriched){
                                if(enriched.pragmatic){pragmatic=enriched.pragmatic;analysis.pragmatic=enriched.pragmatic;}
                                if(enriched.goal?.label){goalAlignment=enriched.goal;analysis.goalAlignment=enriched.goal;}
                                if(enriched.layer5_action){utilityScore=enriched.layer5_action;analysis.utilityScore=enriched.layer5_action;}
                                if(enriched.layer5_action?.breakdown)analysis.utilityScoreBreakdown=enriched.layer5_action.breakdown;
                                mnStore.setItem('latestAnalysis',JSON.stringify(analysis));
                                const lowConfidenceGoal=enriched.goal?.lowConfidenceGoal;
                                if(lowConfidenceGoal&&window.MindNookGoalClarification){
                                    await window.MindNookGoalClarification.renderClarificationPrompt(lowConfidenceGoal,{
                                        supabaseUrl:SUPABASE_URL,accessToken:session.access_token
                                    });
                                }
                            }
                        }catch(e){}
                    }
                }catch(dbErr){
                    console.warn('Entry save failed:',dbErr.message);
                    quill.enable();
                    saveBtn.innerText='Save & Analyze ✓';
                    saveBtn.disabled=false;
                    hasUnsavedProgress=true;
                    saveDraft();
                    showToast('Your entry was not saved. Your draft is kept on this device, so please try again.',{warn:true,duration:8000});
                    return;
                }

                mnStore.setItem('mindnook_last_entry_content',textContent);
                mnStore.setItem('mindnook_last_entry_sentiment',analysis.sentiment||'');
                clearDraft();

                showPostSaveExplanation({
                    l1:{sentiment:analysis.sentiment,confidence:analysis.sentimentConfidence},
                    l2:pragmatic,
                    l3:temporalTrend,
                    l4:goalAlignment,
                    l5:utilityScore,
                    entryId:savedEntryId,
                    userId:session.user.id,
                    accessToken:session.access_token
                });
            };
        }

        function showPostSaveExplanation(ctx){
            hasUnsavedProgress=false;
            document.getElementById('editor-view').style.display='none';
            const explainView=document.getElementById('explain-view');
            explainView.style.display='flex';
            const container=document.getElementById('explain-panel-container');
            container.innerHTML='';
            if(window.MindNookExplanation){
                window.MindNookExplanation.renderExplanationPanel(container,{l1:ctx.l1,l2:ctx.l2,l3:ctx.l3,l4:ctx.l4,l5:ctx.l5},{
                    supabaseClient:supabaseClient,
                    userId:ctx.userId,
                    entryId:ctx.entryId
                });
            }
            if(patternPending&&window.MindNookCrisisBanner){window.MindNookCrisisBanner.renderPatternCard('explain-panel-container',()=>{});patternPending=false;}
            document.getElementById('explain-continue-btn').onclick=()=>{
                window.location.href='sentiment.html';
            };
        }

        async function handleAcuteRisk(acuteResult){
            const session=window.__session;
            const countryCode=await window.mnGetCountry();
            const resource=window.MindNookCrisisBanner?await window.MindNookCrisisBanner.loadResource(countryCode):{name:'International Association for Suicide Prevention',number:'',url:'https://www.iasp.info/resources/Crisis_Centres/'};
            if(window.MindNookCrisisBanner){
                window.MindNookCrisisBanner.renderAcuteBanner(resource,async()=>{
                    if(session&&supabaseClient){
                        try{await supabaseClient.from('escalation_events').update({acknowledged:true}).eq('user_id',session.user.id).eq('type','acute').eq('acknowledged',false);}catch(e){}
                    }
                });
            }
            if(session&&supabaseClient){
                try{await supabaseClient.from('escalation_events').insert([{user_id:session.user.id,type:'acute',confidence:acuteResult.confidence,acknowledged:false}]);}catch(e){}
            }
        }

        let patternPending=false;
        async function checkPatternEscalation(l3,l5,session){
            if(!l3||!l5||!session||!supabaseClient)return;
            const decliningPattern=l3.label==='declining';
            const safetyLow=l5.breakdown&&l5.breakdown.safety!=null&&l5.breakdown.safety<0.4;
            if(!decliningPattern||!safetyLow)return;
            const throttleKey=`mindnook_pattern_escalation_${session.user.id}`;
            const last=parseInt(mnStore.getItem(throttleKey)||'0');
            const now=Date.now();
            if(now-last<14*86400000)return;
            try{
                const since=new Date(now-14*86400000).toISOString();
                const{data}=await supabaseClient.from('escalation_events').select('id').eq('user_id',session.user.id).eq('type','pattern').gte('created_at',since).limit(1);
                if(data&&data.length)return;
            }catch(e){}
            mnStore.setItem(throttleKey,String(now));
            try{await supabaseClient.from('escalation_events').insert([{user_id:session.user.id,type:'pattern',confidence:null,acknowledged:false}]);}catch(e){}
            patternPending=true;
        }

        async function checkAuthAndInit(){
            const{data:{session}}=await supabaseClient.auth.getSession();
            if(!session){window.location.href='login.html';return;}
            window.__session=session;
            window.__user=session.user;
            if(window.MindNookBaseline){
                try{await window.MindNookBaseline.loadConsentScopes(supabaseClient,session.user.id);}catch(e){}
                try{await window.MindNookBaseline.syncGoalsFromSupabase(supabaseClient,session.user.id);}catch(e){}
            }
            initCanvas();
        }

        checkAuthAndInit();
