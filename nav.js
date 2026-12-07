/* Site nav: a small collapsible menu at the bottom left. Loaded by index.html, quiz.html, strategy.html, roadmap.html and feedback.html.
   To add a page later (Feedback, Roadmap), add one line to PAGES. Nothing else changes. */
(function(){
  var PAGES=[
    {label:'Feedback',href:'feedback.html'},
    {label:'Merchandise',href:'merch.html'},
    {label:'Roadmap',href:'roadmap.html'},
    {label:'Strategy',href:'strategy.html'}
  ];
  if(!PAGES.length)return;
  /* v0.8.0 (F-085): the glass sliding-pill navigation. On for everyone from 0.8.3; ?nav=old turns it off (remembered for this tab).
     Until the CEO says "push it" for the cut-over, visitors see the old nav. */
  var GLASS=(function(){var m=/[?&]nav=(glass|old)\b/.exec(location.search);try{if(m)sessionStorage.setItem('ojj-nav',m[1]);return sessionStorage.getItem('ojj-nav')!=='old';}catch(e){return !(m&&m[1]==='old');}})();
  if(GLASS)PAGES=[{label:'Roadmap',href:'roadmap.html'},{label:'Strategy',href:'strategy.html'},{label:'Feedback',href:'feedback.html'},{label:'Merchandise',href:'merch.html'},{label:'Sources',href:'events.html?sources=1',sources:true}];
  function stamp(){if(document.getElementById('version')||document.getElementById('siteVer'))return;var v=document.createElement('div');v.id='siteVer';v.textContent=window.SITE_FOOTER||'';v.style.cssText='position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));font:11.5px system-ui,sans-serif;color:#A9B4B8;opacity:.8;pointer-events:none;z-index:20';document.body.appendChild(v);}
  function loadPill(cb){if(window.OJJPill){cb();return;}var me=document.querySelector('script[src*="nav.js"]'),src=me?me.getAttribute('src').replace(/nav\.js.*$/,'pill.js'):'pill.js';
    var s=document.createElement('script');s.src=src;s.onload=cb;document.head.appendChild(s);}
  var here=(location.pathname.split('/').pop()||'index.html');
  var css=
  '.sn{position:relative;display:inline-block;font:inherit;z-index:30}'+
  '.sn.fixed{position:fixed;left:max(12px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom))}'+
  '@media (min-width:901px){.foot>.sn .sn-btn{min-height:24px;font-size:11.5px}}'+
  '.foot>.sn{margin-right:12px}.foot>.sn+span{margin-right:auto}'+
  '.sn-btn{font:inherit;font-size:12px;line-height:1;color:#EFE6D3;background:rgba(14,24,34,.92);border:1px solid rgba(239,230,211,.28);border-radius:999px;min-height:32px;padding:0 14px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}'+
  '.sn-btn:hover{background:rgba(239,230,211,.14)}'+
  '.sn-btn:focus-visible,.sn-menu a:focus-visible{outline:2px solid #f2a65a;outline-offset:2px}'+
  '.sn-btn svg{flex:none}'+
  '.sn-menu{position:absolute;left:0;bottom:calc(100% + 8px);min-width:150px;padding:6px;border-radius:14px;background:rgba(18,30,41,.97);border:1px solid rgba(239,230,211,.18);box-shadow:0 14px 36px rgba(0,0,0,.5);display:grid;gap:2px}'+
  '.sn-menu[hidden]{display:none}'+
  '.sn-menu a{display:flex;align-items:center;min-height:40px;padding:0 12px;border-radius:10px;color:#EFE6D3;font-size:14px;text-decoration:none}'+
  '.sn-menu a:hover{background:rgba(239,230,211,.1)}'+
  '.sn-menu a[aria-current="page"]{color:#f2a65a;font-weight:600}'+
  '.sn-bad{margin-left:8px;font-size:11.5px;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid rgba(239,230,211,.3);color:#A9B4B8}'+
  '.sn-bad.new{background:#f2a65a;border-color:#f2a65a;color:#0E1822;font-weight:700}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  var box=document.createElement('div');box.className='sn';box.id='siteNav';
  var btn=document.createElement('button');btn.type='button';btn.className='sn-btn';btn.id='siteNavBtn';
  btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','siteNavMenu');
  btn.innerHTML='<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 3h10M1 6h10M1 9h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>More';
  var menu=document.createElement('nav');menu.className='sn-menu';menu.id='siteNavMenu';menu.hidden=true;menu.setAttribute('aria-label','More pages');
  PAGES.forEach(function(p){var a=document.createElement('a');a.href=p.href;if(p.sources)a.setAttribute('data-sources','1');a.textContent=p.label;a.setAttribute('data-nav',p.label);if(p.href===here)a.setAttribute('aria-current','page');menu.appendChild(a);});
  /* F-081: admin only. With an admin token in this tab, show new/total next to Feedback and Roadmap. Visitors have no token, so nothing is fetched or shown. */
  function ss(k){try{return sessionStorage.getItem(k)||'';}catch(e){return '';}}
  var BADGE_ROOTS=[menu];
  function badge(label,n,t){BADGE_ROOTS.forEach(function(root){var a=root.querySelector('[data-nav="'+label+'"]');if(!a)return;var b=a.querySelector('.sn-bad');if(!b){b=document.createElement('span');b.className='sn-bad';a.appendChild(b);}
    b.textContent=n+'/'+t;b.className='sn-bad'+(n>0?' new':'');b.setAttribute('aria-label',n+' new of '+t+' total');});}
  function counts(){var g=ss('ojj-gate-token'),ad=ss('ojj-admin-token');if(!g||!ad||!window.fetch)return;
    fetch('https://patient-sound-f420journeysquiz-log.jeffreyagold-bbd.workers.dev/roadmap/counts',{headers:{'X-Gate-Token':g,'X-Admin-Token':ad}}).then(function(r){return r.ok?r.json():null;}).then(function(d){
      if(!d)return;badge('Feedback',d.feedback.fresh,d.feedback.total);badge('Roadmap',d.comment.fresh+d.suggestion.fresh,d.comment.total+d.suggestion.total);}).catch(function(){});}
  window.OJJ_NAV_COUNTS=counts;
  box.appendChild(btn);box.appendChild(menu);

  function set(open){menu.hidden=!open;btn.setAttribute('aria-expanded',open?'true':'false');}
  btn.addEventListener('click',function(e){e.stopPropagation();set(menu.hidden);});
  document.addEventListener('click',function(e){if(!box.contains(e.target))set(false);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!menu.hidden){set(false);btn.focus();}});

  var CSS_G=
  '.gn{position:sticky;top:0;z-index:45;display:flex;justify-content:center;align-items:flex-start;padding:10px 16px 0;padding-top:max(10px,env(safe-area-inset-top));min-height:54px;pointer-events:none;transition:transform .3s ease}'+
  '.gn>*{pointer-events:auto}.gn.tuck{transform:translateY(-140%)}'+
  /* the bottom-left More (hamburger) is the original control, in glass */
  'html.nav-glass .sn-btn{background:linear-gradient(180deg,rgba(255,255,255,.12),rgba(255,255,255,.05));border:1px solid rgba(255,255,255,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 8px 24px rgba(0,0,0,.35);font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.35);transition:opacity .35s ease}'+
  'html.nav-glass .sn-btn:hover{background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(255,255,255,.09))}'+
  'html.nav-glass .sn-menu{background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.07)),rgba(18,27,46,.92);border:1px solid rgba(255,255,255,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 14px 36px rgba(0,0,0,.5)}'+
  'html.nav-glass .sn-menu a{font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.35)}'+
  'html.nav-glass .sn-menu a[aria-current="page"]{color:#F0BA62}'+
  'html.gp-moving .sn-btn{opacity:.25}'+
  '@media (prefers-reduced-transparency:reduce){html.nav-glass .sn-btn,html.nav-glass .sn-menu{background:rgba(18,27,46,.96)}}'+
  'html.nav-glass #quizLink,html.nav-glass #moveLink,html.nav-glass #globeLink,html.nav-glass #backGlobe{display:none!important}'+
  /* the quiz footer keeps a stray separator when its Movements link is hidden */
  'html.nav-glass .foot #moveLink{display:none!important}html.nav-glass #backLink::after{content:none}'+
  '@media (min-width:901px){html.nav-glass #stage{height:calc(100svh - 164px)}}';
  var CSS_DOCK=
  '.dock,.dockLinks,.omore,.omscrim{display:none}'+
  '@media (max-width:620px) and (orientation:portrait){'+
  'html.has-dock .gn{display:none}html.has-dock .sn{display:none}'+
  'html.has-dock body{padding-bottom:calc(56px + env(safe-area-inset-bottom))}'+
  'html.has-dock body.sheet-full{padding-bottom:0}'+
  'html.has-dock .dock{display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;position:fixed;left:0;right:0;bottom:0;z-index:44;height:calc(56px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:rgba(14,24,34,.86);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-top:1px solid rgba(239,230,211,.18);box-shadow:0 -14px 36px rgba(0,0,0,.5);transition:transform .3s ease}'+
  'html.has-dock body.sheet-full .dock{transform:translateY(110%)}'+
  '.dk{flex:0 0 16.6667%;min-width:0;scroll-snap-align:none;position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;padding-top:9px;color:#D2CABB;text-decoration:none;font:600 10px/1.2 "Instrument Sans",system-ui,sans-serif;letter-spacing:-.025em;-webkit-tap-highlight-color:transparent}'+
  '.dk svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}'+
  '.dk span{white-space:nowrap}'+
  '.dk[aria-current="page"]{color:#F3C894;font-weight:700}'+
  '.dk[aria-current="page"]::before{content:"";position:absolute;top:0;left:50%;width:30px;height:3px;margin-left:-15px;background:#E8B27A;border-radius:0 0 3px 3px}'+
  '.dk.q::after{content:"";position:absolute;inset:6px;border:1.5px solid #C9A34D;border-radius:999px;pointer-events:none}'+
  '.dk.q[aria-current="page"]::after{background:rgba(201,163,77,.22)}'+
  '.dk:focus-visible{outline:2px solid #F2A65A;outline-offset:-3px}'+
  '@media (max-width:374px){.dk{font-size:9.2px}}'+
  'html.has-dock .foot,html.has-dock #siteVer{display:none!important}'+
  '.dock .dk:nth-child(-n+2){scroll-snap-align:start}'+
  '.dk.hb{background:none;border:0;padding:14px 0 0;font:inherit;cursor:pointer;align-items:center}'+
  '.dk.hb i{display:block;width:20px;height:1.8px;margin:0 0 4.4px;border-radius:1px;background:rgba(253,248,241,.62)}'+
  '.dk.hb[aria-expanded="true"] i{background:#fdf8f1}'+
  'html.has-dock .omscrim:not([hidden]){display:block;position:fixed;left:0;right:0;top:0;bottom:calc(56px + env(safe-area-inset-bottom));background:rgba(5,10,18,.5);z-index:43}'+
  'html.has-dock .omore:not([hidden]){display:block;position:fixed;right:max(10px,env(safe-area-inset-right));bottom:calc(64px + env(safe-area-inset-bottom));width:220px;background:#fdf8f1;color:#1d2b3a;border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,.5);z-index:45;overflow:hidden}'+
  '.omore a{height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font:500 15px "Instrument Sans",system-ui,sans-serif;color:#1d2b3a;text-decoration:none;border-bottom:1px solid #eee6d8;-webkit-tap-highlight-color:transparent}'+
  '.omore a:last-child{border-bottom:0}.omore a:focus-visible{outline:2px solid #1d2b3a;outline-offset:-3px}'+
  '.omore .sn-bad{margin:0;font-size:11px;font-weight:700;line-height:1;padding:3px 7px;border-radius:9px;background:#1d2b3a;border:0;color:#fdf8f1}'+
  '}'+
  '@media (prefers-reduced-motion:reduce){html.has-dock .dock{transition:none}}';
  function glassMount(){
    var P=window.OJJPill;if(!P)return;var root=document.documentElement;root.classList.add('nav-glass');
    var s=document.createElement('style');s.textContent=CSS_G;document.head.appendChild(s);
    var cur=({'events.html':'events','index.html':null,'':null,'movements.html':'movements','jewhate.html':'jewhate','jewhate-entry.html':'jewhate','archaeology.html':'archaeology','thankjews.html':'thankjews','thankjews-entry.html':'thankjews','haze.html':'haze','quiz.html':'quiz','roadmap.html':'roadmap','strategy.html':'strategy','feedback.html':'feedback'})[here];
    function go(it){if(it.value===cur){if(cur==='quiz')location.reload();return;}location.href=it.href;}
    var main=[{label:'Our History',value:'events',href:'events.html'},{label:'Our Journeys',value:'movements',href:'movements.html'},{label:'JewHate',value:'jewhate',href:'jewhate.html'},{label:'Thank Jews',value:'thankjews',href:'thankjews.html'},{label:'Archaeology',value:'archaeology',href:'archaeology.html'},{label:'Quiz',value:'quiz',href:'quiz.html'}];
    var bar=document.createElement('div');bar.className='gn';bar.id='gnBar';
    var pMain=P.create({label:'Pages',items:main,value:main.some(function(m){return m.value===cur;})?cur:null,always:true,scroll:true,cue:true,cls:'gp-nav',onSelect:go});
    bar.appendChild(pMain.el);document.body.insertBefore(bar,document.body.firstChild);pMain.refresh();
    /* 3.7.3 (F-154, Jeffrey 7 Dec): on portrait phones up to 620 px wide a six-item bottom dock replaces the top pill (Roadmap and Strategy keep the pill). The dock reads the same `main` array. */
    var ICON={events:'<path d="M7 3h10M7 21h10M8 3c0 5 3 6 4 9-1 3-4 4-4 9M16 3c0 5-3 6-4 9 1 3 4 4 4 9"/>',movements:'<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h8a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h8"/>',jewhate:'<path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z"/>',thankjews:'<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',archaeology:'<path d="M9 3h6M10 3v3c-3 1-4 4-4 7 0 4 2 8 6 8s6-4 6-8c0-3-1-6-4-7V3"/>',quiz:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7"/><circle cx="12" cy="17" r=".6"/>'};
    var NODOCK={'roadmap.html':1,'strategy.html':1};
    if(!NODOCK[here]){
      root.classList.add('has-dock');
      var dst=document.createElement('style');dst.id='dockCss';dst.textContent=CSS_DOCK;document.head.appendChild(dst);
      var dock=document.createElement('nav');dock.className='dock';dock.id='oDock';dock.setAttribute('aria-label','Pages');
      main.forEach(function(it){var a=document.createElement('a');a.className='dk'+(it.value==='quiz'?' q':'');a.href=it.href;
        a.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(ICON[it.value]||'')+'</svg><span></span>';a.lastChild.textContent=it.label;
        if(it.value===cur)a.setAttribute('aria-current','page');
        a.addEventListener('click',function(e){if(it.value===cur){e.preventDefault();if(cur==='quiz')location.reload();}});dock.appendChild(a);});
      document.body.appendChild(dock);
      /* 3.7.3 (F-154 More, Jeffrey 7 Dec): a seventh dock slot, hidden. Six pages show at rest; swiping the dock left slides one slot and shows the hamburger past Quiz. It opens a list above the dock. No cue before the swipe. It is a real button in the tab order named More, so keyboard and screen-reader users can reach it (the browser scrolls the dock to it on focus). */
      var hb=document.createElement('button');hb.type='button';hb.className='dk hb';hb.id='oMoreBtn';hb.setAttribute('aria-label','More');hb.setAttribute('aria-haspopup','true');hb.setAttribute('aria-expanded','false');hb.setAttribute('aria-controls','oMore');hb.innerHTML='<i></i><i></i><i></i>';dock.appendChild(hb);
      var more=document.createElement('nav');more.className='omore';more.id='oMore';more.hidden=true;more.setAttribute('aria-label','More pages');
      [{label:'Feedback',href:'feedback.html'},{label:'Merchandise',href:'merch.html'},{label:'Roadmap',href:'roadmap.html'},{label:'Strategy',href:'strategy.html'},{label:'Sources',href:'events.html?sources=1',sources:true}].forEach(function(p){var a=document.createElement('a');a.href=p.href;if(p.sources)a.setAttribute('data-sources','1');a.textContent=p.label;a.setAttribute('data-nav',p.label);if(p.href===here)a.setAttribute('aria-current','page');more.appendChild(a);});
      var scrim=document.createElement('div');scrim.className='omscrim';scrim.hidden=true;scrim.setAttribute('aria-hidden','true');
      document.body.appendChild(scrim);document.body.appendChild(more);BADGE_ROOTS.push(more);
      function moreSet(open){more.hidden=!open;scrim.hidden=!open;hb.setAttribute('aria-expanded',open?'true':'false');}
      hb.addEventListener('click',function(e){e.stopPropagation();moreSet(more.hidden);});
      scrim.addEventListener('click',function(){moreSet(false);});
      document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!more.hidden){moreSet(false);hb.focus();}});
      window.addEventListener('pagehide',function(){moreSet(false);});
      more.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-sources]');if(a){var sl=document.getElementById('sourcesLink');if(sl){e.preventDefault();moreSet(false);sl.click();}}});
    }
    // More (hamburger, bottom left) is the original control; the Sources entry opens the Sources dialog on the globe
    menu.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-sources]');if(a){var sl=document.getElementById('sourcesLink');if(sl){e.preventDefault();set(false);sl.click();}}});
    var foot=document.querySelector('footer.foot');
    if(foot){foot.insertBefore(box,foot.firstChild);}else{box.classList.add('fixed');document.body.appendChild(box);document.body.style.paddingBottom='56px';}
    var bl=document.getElementById('backLink');if(bl&&bl.nextSibling&&bl.nextSibling.nodeType===3)bl.nextSibling.textContent='';   // quiz footer: drop the separator left by the hidden Movements link
    P.fadeOn(document.getElementById('stage'));
    // pages that scroll: the pill tucks away on scroll down and returns on scroll up
    var last=window.scrollY||0;window.addEventListener('scroll',function(){var y=window.scrollY||0;if(y>last+6&&y>60)bar.classList.add('tuck');else if(y<last-6||y<=60)bar.classList.remove('tuck');last=y;},{passive:true});
    var sv=document.getElementById('sourcesVer');if(sv)sv.textContent=window.SITE_FOOTER||'';
    stamp();counts();
  }
  function mount(){
    if(GLASS){loadPill(glassMount);return;}
    var foot=document.querySelector('footer.foot');
    if(foot){foot.insertBefore(box,foot.firstChild);}   /* globe page: sits in the footer, bottom left */
    else{box.classList.add('fixed');document.body.appendChild(box);document.body.style.paddingBottom='56px';}
    stamp();counts();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
