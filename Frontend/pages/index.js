const html=document.documentElement;
const saved=localStorage.getItem('mindnook_theme')||'dark';
html.setAttribute('data-theme',saved);
const moonIcon=document.getElementById('theme-icon-moon');
const sunIcon=document.getElementById('theme-icon-sun');
function updateThemeIcon(theme){if(theme==='dark'){moonIcon.style.display='';sunIcon.style.display='none';}else{moonIcon.style.display='none';sunIcon.style.display='';}}
updateThemeIcon(saved);
document.getElementById('theme-toggle').addEventListener('click',()=>{const current=html.getAttribute('data-theme');const next=current==='dark'?'light':'dark';html.setAttribute('data-theme',next);localStorage.setItem('mindnook_theme',next);updateThemeIcon(next);});

(function(){
  const titleA=document.getElementById('hero-title-a');
  const titleB=document.getElementById('hero-title-b');
  let showingA=true;
  function swapTitles(){
    if(showingA){titleA.classList.add('out');setTimeout(()=>{titleA.style.display='none';titleA.classList.remove('out');titleB.style.display='';requestAnimationFrame(()=>requestAnimationFrame(()=>titleB.classList.add('in')));},900);}
    else{titleB.classList.remove('in');setTimeout(()=>{titleB.style.display='none';titleA.style.display='';requestAnimationFrame(()=>requestAnimationFrame(()=>titleA.classList.remove('out')));},900);}
    showingA=!showingA;
  }
  titleB.style.display='none';
  setInterval(swapTitles,5000);
})();

const observer=new IntersectionObserver((entries)=>{entries.forEach(e=>{if(e.isIntersecting)e.target.classList.add('in');});},{threshold:0.07});
document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));

const nav=document.querySelector('nav');
window.addEventListener('scroll',()=>{nav.style.borderBottomColor=window.scrollY>40?'rgba(217,197,178,0.15)':'rgba(217,197,178,0.12)';},{passive:true});

let sb=null;
try{
  if(!window._env||!window._env.SUPABASE_URL||!window._env.SUPABASE_ANON_KEY){
    throw new Error('env.js did not load, or SUPABASE_URL / SUPABASE_ANON_KEY are missing.');
  }
  const{createClient}=supabase;
  sb=createClient(window._env.SUPABASE_URL,window._env.SUPABASE_ANON_KEY,{auth:{flowType:'pkce'}});
}catch(e){
  console.error('MindNook: Supabase client failed to initialize —',e.message);
}

if(sb){
  (async function(){
    const{data:{session}}=await sb.auth.getSession();
    if(session){
      const user=session.user;
      const name=user.user_metadata?.first_name||user.user_metadata?.full_name?.split(' ')[0]||user.email?.split('@')[0]||'';
      const area=document.getElementById('nav-auth-area');
      const wrap=document.createElement('div');
      wrap.className='nav-user-area';
      const label=document.createElement('span');
      label.className='nav-user-name';
      label.textContent=`Hi, ${name}`;
      const out=document.createElement('button');
      out.className='nav-signout';
      out.textContent='Sign Out';
      out.addEventListener('click',()=>window.signOut());
      wrap.append(label,out);
      area.replaceChildren(wrap);
      const heroBtn=document.getElementById('hero-begin-btn');
      if(heroBtn){heroBtn.href='dashboard.html';heroBtn.firstChild.textContent='Go to Dashboard ';}
      const ctaBtn=document.getElementById('cta-begin-btn');
      if(ctaBtn){ctaBtn.href='dashboard.html';ctaBtn.firstChild.textContent='Go to Dashboard ';}
      const footerLogin=document.getElementById('footer-login-link');
      if(footerLogin){footerLogin.href='dashboard.html';footerLogin.textContent='Dashboard';}
    }
  })();
}
window.signOut=async function(){
  if(sb){
    const{data:{session}}=await sb.auth.getSession();
    const userId=session?.user?.id;
    if(userId){
      localStorage.setItem('mn_explicit_signout',JSON.stringify({id:userId,at:Date.now()}));
      Object.keys(localStorage).filter(key=>key.startsWith('mn:'+userId+':')).forEach(key=>localStorage.removeItem(key));
    }
    await sb.auth.signOut();
  }
  window.location.href='index.html';
};