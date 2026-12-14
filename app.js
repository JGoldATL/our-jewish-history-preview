'use strict';
const APP_VERSION=window.SITE_VERSION||'0.6.1';   // set in version.js
/* Jewish Journeys · Globe preview
   Rendering layer only. Records, validation, frame resolution and evidence rules come from engine.js,
   ported verbatim from Alpha 1.13, so historical behaviour is unchanged. */
const $=id=>document.getElementById(id);
const NS='http://www.w3.org/2000/svg';
let DATA=null,INDEX=null,GEO=null,SHEETPL=new Map();
const PREVIEW=(()=>{try{const m=/[?&]nav=(glass|old)\b/.exec(location.search);if(m)sessionStorage.setItem('ojj-nav',m[1]);return sessionStorage.getItem('ojj-nav')!=='old';}catch(e){return !/[?&]nav=old\b/.test(location.search);}})();   // v0.8.0 preview flag (same as nav.js): new Key, contested rule and nav show only with ?nav=glass until the CEO says push
const D2R=Math.PI/180;
const svgToLonLat=([x,y])=>[x/15-15,58-y*53/650];

/* ---------- globe projection: magnified orthographic ---------- */
const view={lon:35,lat:31,deg:15,R:390,baseR:390,zoom:1,cx:450,cy:420,manual:false,sc:6,fsc:6,minSc:1};
/* F-176 (Jeffrey 7 Nov, decisions 9 Nov): Events and the home page draw a FLAT lon/lat map instead of the globe (window.OJJ_FLAT). Plain equirectangular, re-scaled at every camera frame: x uses cos(latitude of the frame centre) so places keep their shape. view.sc = pixels per degree of latitude. */
const FLAT=!!window.OJJ_FLAT,COVER=!!window.OJJ_COVER;let cover=FLAT||COVER;   // COVER = Events and home: the globe with a cover, the card camera and lifted routes (LITE)
const kxOf=()=>Math.max(.4,Math.cos(view.lat*D2R));
const ZMIN=COVER?.5:1,ZMAX=3.2;
function unproject(x,y){if(FLAT)return [view.lon+(x-view.cx)/(view.sc*kxOf()),view.lat-(y-view.cy)/view.sc];const dx=(x-view.cx)/view.R,dy=(y-view.cy)/view.R,r=Math.hypot(dx,dy);if(r>=1)return null;const del=Math.asin(r)/(90/view.deg),th=Math.atan2(dx,-dy),p0=view.lat*D2R,l0=view.lon*D2R;const lat=Math.asin(Math.sin(p0)*Math.cos(del)+Math.cos(p0)*Math.sin(del)*Math.cos(th));const lon=l0+Math.atan2(Math.sin(th)*Math.sin(del)*Math.cos(p0),Math.cos(del)-Math.sin(p0)*Math.sin(lat));return [lon/D2R,lat/D2R];}
// Zoom brings the globe closer while keeping the spot under the pointer (or the screen centre) in place.
function setZoom(z,ax,ay){if(COVER&&typeof globeStop==='function')globeStop();if(FLAT){const nz=Math.max(.45,Math.min(6,z));if(ax==null){ax=view.cx;ay=view.cy;}const a=unproject(ax,ay);view.zoom=nz;view.sc=Math.max(view.minSc,Math.min(view.fsc*6,view.fsc*nz));const b=unproject(ax,ay);view.lon+=a[0]-b[0];view.lat=Math.max(-70,Math.min(80,view.lat+a[1]-b[1]));view.manual=true;flatStop();render();return;}
  const nz=Math.max(ZMIN,Math.min(ZMAX,z));if(ax==null){const st=$('stage');ax=st.clientWidth/2;ay=Math.min(view.cy,st.clientHeight/2);}
  const anchor=unproject(ax,ay);view.zoom=nz;view.R=view.baseR*nz;
  if(anchor&&nz>1.001){for(let i=0;i<3;i++){const q=project(anchor[0],anchor[1]),k=90/view.deg,dpp=1/(view.R*k)/D2R;view.lat=Math.max(-70,Math.min(80,view.lat-(q.y-ay)*dpp));view.lon+=(q.x-ax)*dpp/Math.max(.2,Math.cos(view.lat*D2R));}view.manual=true;}
  render();}
function project(lon,lat){
  if(FLAT){const dx=((lon-view.lon+540)%360+360)%360-180;return {x:view.cx+dx*view.sc*kxOf(),y:view.cy-(lat-view.lat)*view.sc,vis:true,depth:0};}
  const l0=view.lon*D2R,p0=view.lat*D2R,l=lon*D2R,p=lat*D2R;
  const cosd=Math.sin(p0)*Math.sin(p)+Math.cos(p0)*Math.cos(p)*Math.cos(l-l0);
  const d=Math.acos(Math.max(-1,Math.min(1,cosd)));
  const th=Math.atan2(Math.sin(l-l0)*Math.cos(p),Math.cos(p0)*Math.sin(p)-Math.sin(p0)*Math.cos(p)*Math.cos(l-l0));
  const k=90/view.deg,dp=d*k,vis=dp<Math.PI/2;
  const r=Math.sin(Math.min(dp,Math.PI/2));
  return {x:view.cx+view.R*r*Math.sin(th),y:view.cy-view.R*r*Math.cos(th),vis,depth:dp};
}
const P=c=>{const [lo,la]=svgToLonLat(c);return project(lo,la);};

/* ---------- WebGL globe ---------- */
let gl,prog,uni={},texReady=0,washTex=null;const washCanvas=document.createElement('canvas'),wctx=washCanvas.getContext('2d');
const VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS=`precision highp float;
uniform vec2 uC;uniform float uR;uniform vec2 uCen;uniform float uK;uniform sampler2D uW;uniform sampler2D uG;uniform vec4 uGB;uniform float uDpr;uniform vec2 uSize;uniform sampler2D uWash;uniform sampler2D uW2;uniform sampler2D uG2;uniform float uMix;uniform float uFlat;uniform float uKx;
void main(){
 vec2 px=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)/uDpr;
 vec2 d=(px-uC)/uR;float r=length(d);float LON;float LAT;bool outside=uFlat<.5&&r>1.0;
 if(uFlat>.5){r=0.;d=vec2(0.);LON=degrees(uCen.x)+(px.x-uC.x)/(uR*uKx);LAT=degrees(uCen.y)-(px.y-uC.y)/uR;}
 else{
 float dp=asin(min(r,1.0));float del=dp/uK;float th=atan(d.x,-d.y);
 float p0=uCen.y,l0=uCen.x;
 float lat=asin(sin(p0)*cos(del)+cos(p0)*sin(del)*cos(th));
 float lon=l0+atan(sin(th)*sin(del)*cos(p0),cos(del)-sin(p0)*sin(lat));
 LON=degrees(lon);LAT=degrees(lat);}
 LON=mod(LON+180.,360.)-180.;
 vec3 col;
 if(LON>=uGB.x&&LON<=uGB.y&&LAT>=uGB.z&&LAT<=uGB.w){
   vec2 gq=vec2((LON-uGB.x)/(uGB.y-uGB.x),(uGB.w-LAT)/(uGB.w-uGB.z));col=texture2D(uG,gq).rgb;
   if(uMix>0.)col=mix(col,texture2D(uG2,gq).rgb,uMix);   // M1 Satellite picture fades in from 1898
 }else{
   vec2 wq=vec2((LON+180.)/360.,(90.-LAT)/180.);col=texture2D(uW,wq).rgb;
   if(uMix>0.)col=mix(col,texture2D(uW2,wq).rgb,uMix);
 }
 float land=smoothstep(0.07,0.0,col.b-col.r);
 float wa=texture2D(uWash,vec2(gl_FragCoord.x/uSize.x,1.-gl_FragCoord.y/uSize.y)).a;
 col=mix(col,col*vec3(0.36,0.52,0.88),clamp(wa*land,0.,0.92));
 vec3 n=vec3(d.x,-d.y,sqrt(max(0.,1.-r*r)));
 vec3 L=normalize(vec3(-.45,.55,.75));
 float diff=.62+.48*max(dot(n,L),0.);
 float limb=1.-.55*pow(r,3.2);
 if(uFlat>.5){diff=1.;limb=1.;}
 col*=diff*limb;
 float spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),24.)*(uFlat>.5?0.:.10);
 col+=spec;
 float a=uFlat>.5?1.:clamp((1.-r)*uR*uDpr,0.,1.);
 gl_FragColor=outside?vec4(0.):vec4(col*a,a);
}`;
function initGL(){
  const c=$('gl');gl=c.getContext('webgl',{premultipliedAlpha:true,antialias:true});if(!gl)throw new Error('WebGL is not available in this browser.');
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  prog=gl.createProgram();gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);gl.useProgram(prog);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(prog,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  for(const n of ['uC','uR','uCen','uK','uW','uG','uGB','uDpr','uSize','uWash','uW2','uG2','uMix','uFlat','uKx'])uni[n]=gl.getUniformLocation(prog,n);
  gl.uniform1i(uni.uW,0);gl.uniform1i(uni.uG,1);gl.uniform1i(uni.uWash,2);washTex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);gl.uniform4f(uni.uGB,-20,80,0,60);
  gl.uniform1i(uni.uW2,3);gl.uniform1i(uni.uG2,4);gl.uniform1f(uni.uMix,0);for(const u of [3,4]){gl.activeTexture(gl.TEXTURE0+u);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);}
  loadTex('images/tex-world.jpg',0,true);loadTex('images/tex-region.jpg',1,false);
  setTimeout(loadM1,4000);   // the M1 pictures are loaded a few seconds after the first paint, so the 1898 crossfade never waits for them
}
/* M1 Satellite base map (Jeffrey 3 Nov): the aged pictures stay before 1898; from 1898 the Satellite pictures fade in over about 0.7 s (DECIDED 1 Nov). */
let m1Ready=0,m1Loading=false,m1Mix=0,m1Target=0,m1Raf=0,m1Last=0;const M1_FADE_S=0.7;
function loadM1(){if(m1Loading||!gl)return;m1Loading=true;loadTex('images/m1/tex-world.jpg',3,true,0,true);loadTex('images/m1/tex-region.jpg',4,false,0,true);}
function m1Want(y){const want=y>=(DATA.timeline.modernFrom||1898)?1:0;if(want)loadM1();if(want===m1Target)return;m1Target=want;m1Kick();}
function m1Kick(){if(m1Raf)return;m1Last=performance.now();m1Raf=requestAnimationFrame(m1Step);}
function m1Step(t){m1Raf=0;const dt=Math.max(0,(t-m1Last)/1000);m1Last=t;const target=m1Ready>=2?m1Target:0,dir=Math.sign(target-m1Mix);if(!dir)return;m1Mix=Math.max(0,Math.min(1,m1Mix+dir*dt/M1_FADE_S));if((dir>0&&m1Mix>=target)||(dir<0&&m1Mix<=target))m1Mix=target;drawGlobe();if(m1Mix!==target)m1Raf=requestAnimationFrame(m1Step);}

function loadTex(src,unit,wrap,tries,isM1){tries=tries||0;const img=new Image();img.onerror=()=>{if(tries<3)setTimeout(()=>loadTex(src,unit,wrap,tries+1,isM1),1500*(tries+1));};img.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const w=wrap?gl.REPEAT:gl.CLAMP_TO_EDGE;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(isM1){m1Ready++;if(m1Ready>=2)m1Kick();}else{texReady++;drawGlobe();}};img.src=src;}
function drawGlobe(){
  if(!gl||texReady<2)return;const c=$('gl'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uni.uC,view.cx,view.cy);gl.uniform1f(uni.uR,FLAT?view.sc:view.R);gl.uniform2f(uni.uCen,view.lon*D2R,view.lat*D2R);gl.uniform1f(uni.uK,90/view.deg);gl.uniform1f(uni.uDpr,dpr);gl.uniform2f(uni.uSize,c.width,c.height);gl.uniform1f(uni.uMix,m1Mix);gl.uniform1f(uni.uFlat,FLAT?1:0);gl.uniform1f(uni.uKx,kxOf());
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,washCanvas);
  gl.drawArrays(gl.TRIANGLES,0,6);
}

/* ---------- geometry helpers ---------- */
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e;}
function parseFootprint(d){const n=d.replace(/[MCZ]/g,' $& ').trim().split(/[\s,]+/);let i=0,cur=null,start=null;const pts=[];
  while(i<n.length){const t=n[i++];if(t==='M'){cur=[+n[i++],+n[i++]];start=cur;pts.push(cur);}else if(t==='C'){while(i<n.length&&!/[MCZ]/.test(n[i])){const c1=[+n[i++],+n[i++]],c2=[+n[i++],+n[i++]],e=[+n[i++],+n[i++]];for(let s=1;s<=8;s++){const u=s/8,v=1-u;pts.push([v*v*v*cur[0]+3*v*v*u*c1[0]+3*v*u*u*c2[0]+u*u*u*e[0],v*v*v*cur[1]+3*v*v*u*c1[1]+3*v*u*u*c2[1]+u*u*u*e[1]]);}cur=e;}}else if(t==='Z'){}}
  return pts;}
/* v0.8.0 (F-019): shading from the Sheet's population records (POP). Reads Concentration, Presence status and Footprint radius from the engine
   fields, and Record status from the loader. LOCKED draws for everyone; LEANING draws only with ?drafts=1; a record with no status is never drawn.
   Where one of the 10 hand-built engine footprints already covers a record's place, the Sheet record yields to it (no double shading).
   ?engine=1 turns Sheet shading off. Open-ended records (no end year) run until a later record at the same place starts. */
const SHEET_WASH_BASE={'very small':.30,'small':.45,'substantial':.70,'major':.95};
let _swRing=new Map(),_swEnd=null,_swFp=new Map();
function sheetRing(c){let r=_swRing.get(c.id);if(r)return r;const pp=SHEETPL.get(c.placeId),km=c.engine?.footprintRadiusKm;if(!Number.isFinite(pp?.lat)||!Number.isFinite(km)||km<=0){_swRing.set(c.id,null);return null;}
  const cl=Math.max(.2,Math.cos(pp.lat*D2R));r={cx:(pp.lon+15)*15,cy:(58-pp.lat)*650/53,pts:[]};for(let k=0;k<36;k++){const t=k/36*Math.PI*2,lat=pp.lat+km/111*Math.cos(t),lon=pp.lon+km/(111*cl)*Math.sin(t);r.pts.push([(lon+15)*15,(58-lat)*650/53]);}_swRing.set(c.id,r);return r;}
// An empty end year runs until the next record at the same place. In the public view only LOCKED records count as the next record, so a LEANING record never cuts short a LOCKED shade (Dataset 2026-10-15); with ?drafts=1 LEANING counts too.
function sheetEnd(c){if(c.endYear!=null)return c.endYear;if(!_swEnd){_swEnd=new Map();const prev=/[?&]drafts=1/.test(location.search);for(const x of DATA.sheet.communities)if(x.family==='POP'&&(()=>{const st=String(x.recordStatus||'').toUpperCase();return st==='LOCKED'||(prev&&st==='LEANING');})()){const l=_swEnd.get(x.placeId)||[];l.push(x.startYear);_swEnd.set(x.placeId,l);}for(const l of _swEnd.values())l.sort((a,b)=>a-b);}
  const later=(_swEnd.get(c.placeId)||[]).find(s=>s>c.startYear);return later==null?null:later;}
function inPoly(pts,x,y){let ins=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [xi,yi]=pts[i],[xj,yj]=pts[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)ins=!ins;}return ins;}
function engineCovers(frame,x,y){for(const st of frame.populations){if(!st.visible||st.intensity<=.05)continue;const p=DATA.populations.find(r=>r.id===st.id);if(!p?.geographicFootprint)continue;let f=_swFp.get(p.id);if(!f){f=parseFootprint(p.geographicFootprint);_swFp.set(p.id,f);}if(inPoly(f,x,y))return true;}return false;}
function sheetWashes(y,frame){const S=DATA.sheet;if(!S?.communities?.length||/[?&]engine=1/.test(location.search))return [];const preview=/[?&]drafts=1/.test(location.search),out=[];
  for(const c of S.communities){if(c.family!=='POP'||!c.engine)continue;const s=String(c.recordStatus||'').toUpperCase();if(s!=='LOCKED'&&!(preview&&s==='LEANING'))continue;
    const end=sheetEnd(c),fin=Math.min(1,Math.max(0,(y-c.startYear)/10)),fout=end==null?1:1-Math.min(1,Math.max(0,(y-end)/10));const k=fin*fout;if(k<=.01)continue;
    const base=SHEET_WASH_BASE[c.engine.concentration];if(!base)continue;const r=sheetRing(c);if(!r)continue;if(engineCovers(frame,r.cx,r.cy))continue;
    out.push({pts:r.pts,a:Math.min(.95,base*k*1.15)*(c.engine.presenceStatus==='probable'?.6:1)});}
  return out;}
function smoothPath(pts){if(pts.length<3)return '';let d=`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;for(let i=1;i<pts.length;i++)d+=` L${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`;return d+' Z';}
function routePoints(m){const a=m.originCoordinates||INDEX.places.get(m.origin).coordinates,b=m.destinationCoordinates||INDEX.places.get(m.destination).coordinates,c=m.rendering?.control||[(a[0]+b[0])/2,(a[1]+b[1])/2];const out=[];for(let i=0;i<=48;i++){const t=i/48,u=1-t;out.push(P([u*u*a[0]+2*u*t*c[0]+t*t*b[0],u*u*a[1]+2*u*t*c[1]+t*t*b[1]]));}return out;}
// LITE: the arc lifts off the globe (0.15 x the angle between its ends, sine profile, both ends on the ground), is hidden past the horizon, and grows during the second half of a camera move (REVEAL).
function liftRoute(m){const g=routePoints(m);const A=svgToLonLat(m.originCoordinates||INDEX.places.get(m.origin).coordinates),B=svgToLonLat(m.destinationCoordinates||INDEX.places.get(m.destination).coordinates);
  const ang=Math.acos(Math.max(-1,Math.min(1,Math.sin(A[1]*D2R)*Math.sin(B[1]*D2R)+Math.cos(A[1]*D2R)*Math.cos(B[1]*D2R)*Math.cos((A[0]-B[0])*D2R)))),k=Math.min(2.5,90/view.deg);
  let n=g.length;if(REVEAL<1)n=Math.max(0,Math.min(n,Math.ceil(REVEAL*g.length)));
  const ground=[],pts=[];for(let i=0;i<n;i++){const q=g[i];if(!q.vis||q.depth>1.52)continue;const s=Math.sin(Math.PI*i/(g.length-1))*.15*ang*k;ground.push(q);pts.push({...q,x:view.cx+(q.x-view.cx)*(1+s),y:view.cy+(q.y-view.cy)*(1+s)});}
  return {pts,ground};}
// Tapered ribbon: wide tail, narrower neck, broad integrated head. One clean arc; no bends.
function ribbon(pts,tail,neck,headLen,headHalf){
  const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y));
  let total=L.at(-1);if(total<headLen*1.6){const f=total/(headLen*1.6)*0.95;if(f<0.3)return null;tail*=f;neck*=f;headLen*=f;headHalf*=f;}   // very short arrows (e.g. 80 km) shrink to fit instead of vanishing
  const neckAt=total-headLen;let k=L.findIndex(v=>v>=neckAt);if(k<2)k=2;
  const nrm=i=>{const p=pts[Math.max(0,i-1)],q=pts[Math.min(pts.length-1,i+1)],dx=q.x-p.x,dy=q.y-p.y,l=Math.hypot(dx,dy)||1;return [-dy/l,dx/l];};
  const left=[],right=[];for(let i=0;i<=k;i++){const w=(tail+(neck-tail)*(L[i]/neckAt))/2,n=nrm(i);left.push([pts[i].x+n[0]*w,pts[i].y+n[1]*w]);right.push([pts[i].x-n[0]*w,pts[i].y-n[1]*w]);}
  const n=nrm(k),dx=pts.at(-1).x-pts[k].x,dy=pts.at(-1).y-pts[k].y,l=Math.hypot(dx,dy)||1,tip=[pts[k].x+dx/l*headLen,pts[k].y+dy/l*headLen];
  const poly=[...left,[pts[k].x+n[0]*headHalf,pts[k].y+n[1]*headHalf],tip,[pts[k].x-n[0]*headHalf,pts[k].y-n[1]*headHalf],...right.reverse()];
  return 'M'+poly.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' L')+' Z';
}

/* ---------- timeline (same nonlinear weighting as Alpha 1.13) ---------- */
let years=[],positions=[],position=0,milestones=[],GROUPS=new Map();
function buildTimeline(){const cfg=DATA.timeline;let dist=0;years=[];positions=[];const dates=[...DATA.populations.flatMap(p=>(p.states||[]).map(s=>s.date)),...DATA.populationChanges.map(c=>c.startDate),...DATA.historicalEvents.map(e=>e.dateRange.start)];
  const movers=DATA.movements.filter(m=>canRenderMovement(m));
  // Modern era (1898 on): each card is given a fixed width on the arc, so 40 to 60 cards stay pickable (slice 1, option recommended by Build; Jeffrey has not chosen).
  const modernCards=new Map();if(cfg.modernFrom!=null)for(const c of (DATA.sheet?.cards||[])){const y=Math.round(c.startYear);if(Number.isFinite(y)&&y>=cfg.modernFrom&&y<=cfg.end)modernCards.set(y,(modernCards.get(y)||0)+1);}
  for(let y=cfg.start;y<=cfg.end;y++){years.push(y);positions.push(dist);const move=Math.max(0,...movers.map(m=>fw(y,...movementWindow(m))));const change=Math.max(0,...dates.map(d=>Math.max(0,1-Math.abs(y-d)/cfg.changeRadius)));dist+=(cfg.earlyUntil!=null&&y<cfg.earlyUntil?cfg.earlyQuietWeight:cfg.quietWeight)+cfg.movementWeight*move+cfg.changeWeight*change+(cfg.modernFrom!=null&&y>=cfg.modernFrom?(cfg.cardWeight||0)*(modernCards.get(y)||0):0);}
  const tot=positions.at(-1);positions=positions.map(p=>p/tot);}
const posForYear=y=>positions[Math.max(0,Math.min(years.length-1,Math.round(y)-DATA.timeline.start))];
function yearAt(pos){pos=Math.max(0,Math.min(1,pos));let lo=0,hi=positions.length-1;while(lo<hi){const m=(lo+hi)>>1;if(positions[m]<pos)lo=m+1;else hi=m;}if(lo===0)return years[0];const a=positions[lo-1],b=positions[lo];return years[lo-1]+(pos-a)/(b-a||1);}
// Cards come from the master Sheet (data/history.json "sheet" section: every card the loader kept, in Sheet order within a year).
// The engine records still draw the map (communities, arrows, symbols); they no longer decide which cards exist. Add ?engine=1 to the address to see the old engine card list.
let SHEETPLACES=new Map();
function sheetCardMilestones(){const sc=DATA.sheet?.cards;if(!sc?.length||/[?&]engine=1/.test(location.search))return null;
  SHEETPLACES=new Map((DATA.sheet.places||[]).map(p=>[p.id,p]));
  // A card dated before the timeline begins (Abraham, c. 2000 BCE) is placed at the first year of the timeline; its own date still shows on the card.
  return sc.map(c=>({record:c,type:'sheet',date:Math.max(DATA.timeline.start,Math.round(c.startYear))})).filter(m=>Number.isFinite(m.date)&&m.date<=DATA.timeline.end).sort((a,b)=>a.date-b.date);}
function buildMilestones(){milestones=[];GROUPS=new Map();const fromSheet=sheetCardMilestones();if(fromSheet){milestones=fromSheet;return;}const add=(col,type)=>{for(const r of col){const date=type==='movement'?(r.dateRange?.start??r.rendering?.window?.[1]):type==='event'?r.dateRange?.start:r.startDate;if(Number.isFinite(date)&&date>=DATA.timeline.start&&date<=DATA.timeline.end)milestones.push({record:r,type,date});}};
  add(DATA.populations,'population');add(DATA.movements,'movement');add(DATA.historicalEvents,'event');add(DATA.communityDestructions,'destruction');add(DATA.populationChanges,'change');milestones.sort((a,b)=>a.date-b.date);
  // One card per event. (1) Branches of one event (same title and date, e.g. the three Assyrian routes) share a single card; the card shows all branches.
  // (2) A destruction card replaces the community-change card about the same event (same title): destruction, murder and exile come first.
  GROUPS=new Map();const destroyed=new Set(milestones.filter(m=>m.type==='destruction').map(m=>m.record.title)),first=new Map();
  milestones=milestones.filter(m=>{if(m.type==='change'&&destroyed.has(m.record.title))return false;
    if(m.type==='movement'){const k=m.date+'|'+m.record.title,f=first.get(k);if(f){GROUPS.get(f.record).push(m.record);GROUPS.set(m.record,GROUPS.get(f.record));return false;}first.set(k,m);GROUPS.set(m.record,[m.record]);}return true;});
}
const sameCard=(r,q)=>!!r&&!!q&&(r===q||(GROUPS.get(r)||[]).includes(q));

/* ---------- state ---------- */
let trails=false,tour=null,selected=null,promptOpen=true,lastAutoIdx=-1;
/* F-035: tell the quiz pop-up when a person opens a card themselves (tap, pager, swipe, arrow key). Autoplay, Play and a friend's link do not call this. */
let userScrub=false;   // true while a finger or the mouse is dragging the timeline arc
function QP(id){try{if(window.OJJQuizPrompt)OJJQuizPrompt.cardOpened(id);}catch(e){}}
if(window.OJJQuizPrompt)OJJQuizPrompt.init({kind:'events',busy:()=>tour!=null||turnAnim!=null});
const currentYear=()=>yearAt(position);

/* ---------- layout ---------- */
let ARC={cx:0,cy:0,r:0,a0:0,a1:0};
function layout(){
  const stage=$('stage'),w=stage.clientWidth,h=stage.clientHeight,narrow=w<620;
  if(FLAT){const sh=narrow?54:62,mh=Math.max(120,h-sh);   // the map above, the straight timeline line under it
    view.cx=w/2;view.cy=mh/2;view.baseR=390;view.minSc=Math.max(.5,w/360);
    for(const id of ['gl','ov'])$(id).style.height=mh+'px';const ar=$('arc');ar.style.top='auto';ar.style.bottom='0';ar.style.height=sh+'px';
    ARC={flat:true,x0:20,x1:w-20,y:Math.round(sh*0.32),w,h:sh,narrow};
    $('ov').setAttribute('viewBox',`0 0 ${w} ${mh}`);ar.setAttribute('viewBox',`0 0 ${w} ${sh}`);
    flatKey='';drawArcStatic();render();return;}
  const R=narrow?Math.max(100,Math.min(w*0.42,(h-80)/2)):Math.max(150,Math.min(w*0.44,h*0.40));
  view.baseR=R;view.R=R*view.zoom;view.cx=w/2;view.cy=narrow?R+18:Math.min(h/2-18,R+44);
  ARC={cx:view.cx,cy:view.cy,r:R+(narrow?18:34),a0:162*D2R,a1:18*D2R,w,h,narrow};
  $('ov').setAttribute('viewBox',`0 0 ${w} ${h}`);$('arc').setAttribute('viewBox',`0 0 ${w} ${h}`);
  drawArcStatic();render();
}

/* ---------- arc timeline ---------- */
const arcAngle=pos=>ARC.a0+(ARC.a1-ARC.a0)*pos;
const arcPt=(pos,dr=0)=>{if(ARC.flat)return [ARC.x0+(ARC.x1-ARC.x0)*pos,ARC.y];const a=arcAngle(pos);return [ARC.cx+(ARC.r+dr)*Math.cos(a),ARC.cy+(ARC.r+dr)*Math.sin(a)];};
function arcD(p0,p1,dr=0){const a=arcPt(p0,dr),b=arcPt(p1,dr);if(ARC.flat)return `M${a[0].toFixed(1)},${a[1].toFixed(1)} L${b[0].toFixed(1)},${b[1].toFixed(1)}`;const large=Math.abs(arcAngle(p1)-arcAngle(p0))>Math.PI?1:0;return `M${a[0].toFixed(1)},${a[1].toFixed(1)} A${ARC.r+dr},${ARC.r+dr} 0 ${large} 0 ${b[0].toFixed(1)},${b[1].toFixed(1)}`;}
function drawArcStatic(){
  const g=$('arcStatic');g.replaceChildren();
  el('path',{d:arcD(0,1),class:'arcHalo'},g);el('path',{d:arcD(0,1),class:'arcTrack'},g);el('path',{d:arcD(0,1),class:'arcHit',id:'arcHit'},g);
  const seen=new Set();
  milestones.forEach((m,i)=>{if(seen.has(m.date))return;seen.add(m.date);const [x,y]=arcPt(posForYear(m.date));const c=el('circle',{cx:x,cy:y,r:3,class:'notch'},g);c.dataset.i=i;});
  if(ARC.flat){const boxes=[];const yrs=[-2000,1898,-586,-332,-63,70,200,1096,1492,1700,-1300];for(const yr of yrs){if(yr<DATA.timeline.start||yr>DATA.timeline.end)continue;const [x]=arcPt(posForYear(yr));const t=el('text',{x,y:ARC.y+(ARC.narrow?20:22),class:'tick','text-anchor':'middle','dominant-baseline':'hanging'},g);t.textContent=yearLabel(yr).replace(' / 1 CE','');let bb=t.getBBox();if(bb.x<4){t.setAttribute('x',x+4-bb.x);bb=t.getBBox();}else if(bb.x+bb.width>ARC.w-4){t.setAttribute('x',x-(bb.x+bb.width-ARC.w+4));bb=t.getBBox();}
      if(boxes.some(o=>bb.x<o.x+o.width+10&&bb.x+bb.width+10>o.x)){t.remove();continue;}boxes.push(bb);}return;}
  const placed=[];const lateYears=DATA.timeline.end>200?[...DATA.eras.filter(e=>e.startDate>200).map(e=>e.startDate)]:[];for(const yr of [-2000,200,1898,-1300,-1208,-722,-586,-539,-332,-205,-63,70,117,...lateYears]){const pos=posForYear(yr),[x,y]=arcPt(pos,ARC.narrow?16:22),a=arcAngle(pos);if(yr!==1898&&(x<44||x>ARC.w-44))continue;if(placed.some(([px,py])=>Math.hypot(px-x,py-y)<46))continue;   /* 17 Nov: no label is forced any more, so none can sit on another; 2000 BCE, 200 and 1898 are placed first and win */if(yr!==200&&yr!==1898&&Math.hypot(x-arcPt(1,22)[0],y-arcPt(1,22)[1])<46)continue;placed.push([x,y]);const t=el('text',{x,y,class:'tick','text-anchor':Math.cos(a)<-0.3?'end':Math.cos(a)>0.3?'start':'middle','dominant-baseline':Math.sin(a)>0.5?'hanging':'middle'},g);t.textContent=yearLabel(yr).replace(' / 1 CE','');const bb=t.getBBox();if(bb.x<4)t.setAttribute('x',x+4-bb.x);else if(bb.x+bb.width>ARC.w-4)t.setAttribute('x',x-(bb.x+bb.width-ARC.w+4));}
}
let SHEETSYMS=null;
function sheetSymbolRecords(){const S=DATA.sheet;if(!S||/[?&]engine=1/.test(location.search))return [];const from=DATA.timeline.modernFrom??1898,cards=new Map((S.cards||[]).map(k=>[k.id,k])),seen=new Set(),out=[];
  const add=(c,sym,label)=>{const k=sym+'|'+c.placeId+'|'+Math.round(c.startYear);if(seen.has(k))return;seen.add(k);out.push({c,sym,label,card:cards.get(c.id)||(c.links||[]).map(i=>cards.get(i)).find(Boolean)||null});};
  for(const e of S.events||[])if(e.mapSymbol?.kind==='octagon'&&e.startYear>=from)add(e,'destroyed','Pogrom or attack');
  for(const c of S.communities||[]){const k=c.mapSymbol?.kind;if(k==='blackSquare')add(c,'noLonger','Community no longer exists');else if(k==='octagon'&&c.noEngineFields)add(c,'destroyed','Pogrom or attack');}
  return out.sort((a,b)=>b.c.startYear-a.c.startYear);}   // newest first: where one place has several of the same symbol, only the newest drawn one shows
function drawArcLive(){const g=$('arcLive');g.replaceChildren();el('path',{d:arcD(0,Math.max(0.0001,position)),class:'arcFill'},g);const [x,y]=arcPt(position);el('circle',{cx:x,cy:y,r:11,class:'bead'},g);const s=$('arcSlider');s.setAttribute('aria-valuenow',Math.round(currentYear()));s.setAttribute('aria-valuetext',yearLabel(Math.round(currentYear())));}
function posFromPointer(e){const r=$('arc').getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(ARC.flat)return Math.max(0,Math.min(1,(x-ARC.x0)/(ARC.x1-ARC.x0)));let a=Math.atan2(y-ARC.cy,x-ARC.cx);if(a<-Math.PI/2)a+=2*Math.PI;const p=(a-ARC.a0)/(ARC.a1-ARC.a0);return Math.max(0,Math.min(1,p));}

/* ---------- camera ---------- */
/* F-176 (2a): in the flat map the camera frames the open card itself: its own place plus the ends of its own arrows, with room round them (not the era camera). */
let flatKey='',flatTo=null,flatRaf=0,flatLast=0;const FLATPTS=new Map();
function flatStop(){if(flatRaf){cancelAnimationFrame(flatRaf);flatRaf=0;}flatTo=null;}
function flatWide(){const w=$('stage').clientWidth,mh=view.cy*2;return {lon:10,lat:22,sc:Math.max(w/360,Math.min(w/300,mh/170))};}
function flatPts(rec,type){let r=FLATPTS.get(rec.id);if(r)return r;r=[];
  if(type==='sheet'){const p=SHEETPLACES.get(rec.placeId);if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon))r.push([p.lon,p.lat]);}else r.push(...recordLonLats(rec,type));
  for(const m of DATA.movements){if(!ownsArrow(rec,m))continue;for(const c of [m.originCoordinates||INDEX.places.get(m.origin)?.coordinates,m.destinationCoordinates||INDEX.places.get(m.destination)?.coordinates])if(c)r.push(svgToLonLat(c));}
  FLATPTS.set(rec.id,r);return r;}
function flatFrame(rec,type){const pts=flatPts(rec,type);if(!pts.length)return null;const w=$('stage').clientWidth,mh=view.cy*2;
  let lo0=1e9,lo1=-1e9,la0=1e9,la1=-1e9;for(const [lo,la] of pts){lo0=Math.min(lo0,lo);lo1=Math.max(lo1,lo);la0=Math.min(la0,la);la1=Math.max(la1,la);}
  const lat=(la0+la1)/2,lon=(lo0+lo1)/2,kx=Math.max(.4,Math.cos(lat*D2R)),pl=SHEETPLACES.get(rec.placeId),reg=pl&&pl.role==='region';
  let min=reg?22:14;if(!(lon>-20&&lon<80&&lat>0&&lat<60))min*=1.5;   // outside the region picture only the coarser world picture exists, so do not magnify as far
  const span=Math.min(120,Math.max(min,(la1-la0)*1.45+10,((lo1-lo0)*kx*1.45+10*kx)/(w/mh)));
  return {lon,lat:Math.max(-60,Math.min(70,lat)),sc:Math.max(view.minSc,mh/span)};}
function flatGo(t){flatStop();view.zoom=1;view.fsc=t.sc;
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!Number.isFinite(view.sc)||view.sc<=0){view.lon=t.lon;view.lat=t.lat;view.sc=t.sc;return;}
  flatTo=t;flatLast=performance.now();const tick=now=>{flatRaf=0;if(!flatTo)return;const dt=Math.min(.1,(now-flatLast)/1000);flatLast=now;const k=1-Math.exp(-dt*6.5),dl=((flatTo.lon-view.lon+540)%360+360)%360-180;
    view.lon+=dl*k;view.lat+=(flatTo.lat-view.lat)*k;view.sc*=Math.pow(flatTo.sc/view.sc,k);
    if(Math.abs(dl)<.02&&Math.abs(flatTo.lat-view.lat)<.02&&Math.abs(Math.log(flatTo.sc/view.sc))<.004){view.lon=flatTo.lon;view.lat=flatTo.lat;view.sc=flatTo.sc;flatTo=null;}
    render();if(flatTo)flatRaf=requestAnimationFrame(tick);};
  flatRaf=requestAnimationFrame(tick);}
function flatCamera(y){
  if(cover){if(flatKey!=='cover'){flatKey='cover';view.manual=false;const t=flatWide();flatStop();view.zoom=1;view.fsc=t.sc;view.lon=t.lon;view.lat=t.lat;view.sc=t.sc;}return;}
  const rec=activeCardRecord(y),type=rec?(selected&&selected.record===rec?selected.type:(milestones.find(m=>m.record===rec)||{}).type):null;
  const key=rec?rec.id+'|'+$('stage').clientWidth+'x'+Math.round(view.cy*2):'none';if(key===flatKey)return;
  const t=rec&&type?flatFrame(rec,type):null;if(!t&&rec)return;flatKey=key;view.manual=false;flatGo(t||flatWide());}
/* LITE (Jeffrey 10 Nov, Design brief): Events and home keep the globe. For the open card the camera pulls back as far as the card needs so that EVERY point (its place and both ends of every arrow of its own) sits inside 0.74 of the half-width and 0.70 of the half-height, then eases in 1.5 s; the route draws in the second half of the move. */
let gRaf=0,gTo=null,REVEAL=1;const GPTS=new Map();
function globeStop(){if(gRaf){cancelAnimationFrame(gRaf);gRaf=0;}gTo=null;REVEAL=1;}
function globeFits(pts,t){const keep={lon:view.lon,lat:view.lat,deg:view.deg,zoom:view.zoom,R:view.R};Object.assign(view,{lon:t.lon,lat:t.lat,deg:t.deg,zoom:t.zoom,R:view.baseR*t.zoom});
  const st=$('stage'),hw=st.clientWidth/2*.74,hh=Math.min(view.cy,st.clientHeight-view.cy)*.70;
  const ok=pts.every(([lo,la])=>{const q=project(lo,la);return q.vis&&Math.hypot(q.x-view.cx,q.y-view.cy)<=.84*view.R&&Math.abs(q.x-view.cx)<=hw&&Math.abs(q.y-view.cy)<=hh;});Object.assign(view,keep);return ok;}
function globeFrame(rec,type){const pts=flatPts(rec,type);if(!pts.length)return null;
  const [lon,la]=pts.length>1?meanLonLat(pts):pts[0],c={lon,lat:Math.max(-70,Math.min(80,la))},pl=SHEETPLACES.get(rec.placeId),reg=pl&&pl.role==='region';
  for(let d=reg?22:12;d<=90.01;d*=1.05){const t={...c,deg:Math.min(90,d),zoom:1};if(globeFits(pts,t))return t;}
  for(let z=.95;z>=ZMIN-.001;z-=.05){const t={...c,deg:90,zoom:z};if(globeFits(pts,t))return t;}
  return {...c,deg:90,zoom:ZMIN};}
function globeWide(){return {lon:22,lat:26,deg:90,zoom:.9};}
function globeGo(t){globeStop();
  const apply=(o)=>{view.lon=o.lon;view.lat=o.lat;view.deg=o.deg;view.zoom=o.zoom;view.R=view.baseR*o.zoom;};
  if(window.OJJ_FASTCAM||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){apply(t);return;}   // OJJ_FASTCAM: tests only
  const from={lon:view.lon,lat:view.lat,deg:view.deg,zoom:view.zoom},dl=(((t.lon-from.lon+180)%360)+360)%360-180,t0=performance.now(),ms=1500;gTo=t;REVEAL=0;
  const tick=now=>{gRaf=0;if(!gTo)return;const p=Math.max(0,Math.min(1,(now-t0)/ms)),e=p*p*(3-2*p);
    apply({lon:from.lon+dl*e,lat:from.lat+(t.lat-from.lat)*e,deg:from.deg+(t.deg-from.deg)*e,zoom:from.zoom+(t.zoom-from.zoom)*e});REVEAL=Math.max(0,Math.min(1,(p-.5)/.5));
    if(p>=1){gTo=null;REVEAL=1;}render();if(gTo)gRaf=requestAnimationFrame(tick);};
  gRaf=requestAnimationFrame(tick);}
function globeCamera(y){
  if(cover){if(flatKey!=='cover'){flatKey='cover';view.manual=false;globeStop();const w=globeWide();view.lon=w.lon;view.lat=w.lat;view.deg=w.deg;view.zoom=w.zoom;view.R=view.baseR*w.zoom;}return;}
  const rec=activeCardRecord(y),type=rec?(selected&&selected.record===rec?selected.type:(milestones.find(m=>m.record===rec)||{}).type):null;
  const key=rec?rec.id+'|'+$('stage').clientWidth+'x'+$('stage').clientHeight:'none';if(key===flatKey)return;
  const t=rec&&type?globeFrame(rec,type):null;if(!t&&rec)return;flatKey=key;view.manual=false;globeGo(t||globeWide());}
function followCamera(y){if(FLAT){flatCamera(y);return;}if(COVER){globeCamera(y);return;}if(view.manual)return;const s=DATA.cameraStates;let i=0;while(i+1<s.length&&s[i+1].startDate<=y)i++;const a=s[i],b=s[Math.min(i+1,s.length-1)],span=b.startDate-a.startDate,t=span>0?Math.min(1,Math.max(0,(y-a.startDate)/span)):0,e=t*t*(3-2*t),mix=k=>a[k]+(b[k]-a[k])*e;
  const [lon,lat]=svgToLonLat([mix('centerX'),mix('centerY')]);view.lon=lon;view.lat=lat;view.deg=Math.max(10,Math.min(45,26/mix('scale')));}

/* ---------- symbols ---------- */
// Community symbols (locked 2 Oct 2026, Map-Icon-Decisions): shape + color carry the meaning, never color alone.
// Murdered community = red octagon; forced conversion = purple diamond; forced conversion to Christianity = split diamond (half star, half cross).
function drawSymbol(inner,kind,record){   /* the art lives in symbols.js (Creative Design's final six-symbol set, cream halo on all six). The record-to-symbol mapping is unchanged: noLonger = black square, destroyed = red octagon, conversion to Christianity = split diamond with a cross, every other conversion = split diamond with a crescent (Jeffrey and Dataset have not yet said which records are Islam and which unknown; HOLD, Design instructions B6). */
  const type=kind==='noLonger'?'sq':kind==='destroyed'?'oct':(record?.conversionReligion==='Christianity'?'split':'splitI');inner.innerHTML=SYM_ART.box(type);}
function starPin(){const p=a=>[5.5*Math.cos(a),5.5*Math.sin(a)],t=o=>[0,2,4].map(i=>p(o+i*2*Math.PI/3).map(v=>v.toFixed(2)).join(',')).join(' ');return `<polygon points="${t(-Math.PI/2)}" fill="none" stroke="#20272B" stroke-width="1.4"/><polygon points="${t(Math.PI/2)}" fill="none" stroke="#20272B" stroke-width="1.4"/>`;}   // F-182 grouped pin star
function communitySymbol(parent,kind,size,record){const g=el('g',{class:'sym'},parent);const inner=el('g',{transform:`scale(${size/36})`},g);drawSymbol(inner,kind,record);return g;}

/* ---------- render ---------- */
const COLORS={'#a33b32':['#D2463A','#8E1F18'],'#275d9b':['#3D82D4','#174E92'],'#6d6256':['#565C60','#2C3033']};
function render(){renderCore();syncPager();}
function renderCore(){
  if(!DATA)return;const y=currentYear(),frame=computeFrame(y),dy=Math.round(y);m1Want(y);
  followCamera(y);
  const ov=$('ov'),scale=FLAT?1:(view.baseR/390)*Math.min(1.6,Math.sqrt(view.zoom));const layers={geo:$('lGeo'),route:$('lRoute'),mark:$('lMark'),label:$('lLabel')};for(const k in layers)layers[k].replaceChildren();
  const st0=$('stage'),WS=0.5;washCanvas.width=Math.max(2,Math.round(st0.clientWidth*WS));washCanvas.height=Math.max(2,Math.round(st0.clientHeight*WS));wctx.clearRect(0,0,washCanvas.width,washCanvas.height);
  const pxPerDeg=FLAT?view.sc*kxOf():view.R*(90/view.deg)*D2R,washBlur=Math.max(6,Math.min(48,pxPerDeg*0.7))*WS;
  // population wash and anchors
  const labels=[];drawGeo(layers.geo);
  for(const st of frame.populations){const p=DATA.populations.find(r=>r.id===st.id);if(!st.visible||st.intensity<=0.01)continue;
    if(p.geographicFootprint){const pts=parseFootprint(p.geographicFootprint).map(P);if(pts.some(q=>q.vis)){const a=Math.min(.95,st.intensity*1.15)*(st.uncertain?.6:1);wctx.save();wctx.shadowColor=`rgba(0,0,0,${a.toFixed(3)})`;wctx.shadowBlur=washBlur*2;wctx.shadowOffsetX=20000;wctx.beginPath();pts.forEach((q,i)=>{const x=q.x*WS-20000,y=q.y*WS;i?wctx.lineTo(x,y):wctx.moveTo(x,y);});wctx.closePath();wctx.fillStyle='#000';wctx.fill();wctx.restore();}}
    const r=p.rendering||{};if(r.node&&st.nodeOpacity>0.05&&p.coordinates){const q=P(p.coordinates);if(!q.vis)continue;const isSel=selected&&(isCardOf(p)||selected.record===p||selected.record.populationId===p.id||(selected.type==='movement'&&[selected.record.origin,selected.record.destination].includes(p.place)));const g=el('g',{class:'anchor'+(st.uncertain?' uncertain':'')+(isSel?' selected':''),transform:`translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})`,opacity:Math.max(.35,st.nodeOpacity).toFixed(2),tabindex:0,role:'button','aria-label':p.title},layers.mark);if(r.ring)el('circle',{r:9*Math.max(.8,scale),class:'ring'},g);el('circle',{r:4.6*Math.max(.8,scale),class:'dot'},g);g.addEventListener('click',()=>{if(!dragMoved)openStory(p,'population');});g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openStory(p,'population');}});
      if(r.label&&st.nodeOpacity>.08)labels.push({text:r.label,x:q.x,y:q.y,side:r.labelSide||'right',prio:['j','b','alexNode','israel'].includes(p.id)?2:1,record:p});}
  }
  for(const w of sheetWashes(y,frame)){const pts=w.pts.map(P);if(!pts.some(q=>q.vis))continue;wctx.save();wctx.shadowColor=`rgba(0,0,0,${w.a.toFixed(3)})`;wctx.shadowBlur=washBlur*2;wctx.shadowOffsetX=20000;wctx.beginPath();pts.forEach((q,i)=>{const x=q.x*WS-20000,yy=q.y*WS;i?wctx.lineTo(x,yy):wctx.moveTo(x,yy);});wctx.closePath();wctx.fillStyle='#000';wctx.fill();wctx.restore();}   // v0.8.0 F-019: Sheet shading
  // movement routes. F-173 (Events): the card that is showing (open, or auto-shown while the year is dragged or Play runs) draws only its own arrows; 'View all routes' (trails) still draws every arrow.
  const arrowCard=EVENTS_ONLY&&!trails?activeCardRecord(y):undefined;
  const defs=$('ovDefs');defs.querySelectorAll('.dyn').forEach(n=>n.remove());
  for(const fm of frame.movements){if(!fm.visible)continue;const m=DATA.movements.find(r=>r.id===fm.id);if(arrowCard!==undefined&&!ownsArrow(arrowCard,m))continue;const win=movementWindow(m),past=trails&&win[1]<=y;const op0=Math.max(fm.opacity,past?.28:0);if(op0<=.01)continue;const op=1;   /* CEO 10/20: every arrow is 100% opaque on every map; it is drawn or it is not */
    let pts=routePoints(m).filter(q=>q.vis),gpts=pts;if(COVER){const L=liftRoute(m);pts=L.pts;gpts=L.ground;}if(pts.length<6)continue;const traditional=m.evidenceStatus==='traditional account';
    const d=ribbon(pts,(traditional?13:15)*scale,7.5*scale,24*scale,15*scale);if(!d)continue;
    const g=el('g',{class:'route',opacity:op.toFixed(3),tabindex:0,role:'button','aria-label':m.title},layers.route);
    if(COVER)el('path',{d:'M'+gpts.map(q=>q.x.toFixed(1)+','+q.y.toFixed(1)).join(' L'),fill:'none',stroke:'rgba(8,14,22,.55)','stroke-width':(3.4*scale).toFixed(1),'stroke-linecap':'round','stroke-linejoin':'round',class:'routeGround'},g);   // ground shadow under the lifted arc
    if(traditional){el('path',{d,class:'routeTrad'},g);}
    else{const [c1,c2]=COLORS[fm.color]||COLORS['#6d6256'];const gid='rg-'+m.id;const lg=el('linearGradient',{id:gid,class:'dyn',x1:0,y1:0,x2:0,y2:1},defs);el('stop',{offset:0,'stop-color':c1},lg);el('stop',{offset:1,'stop-color':c2},lg);
      el('path',{d,class:'routeShadow',transform:`translate(${2*scale} ${3.5*scale})`},g);el('path',{d,fill:`url(#${gid})`,class:'routeBody'+(!PREVIEW&&m.contested?' contested':'')},g);}
    if(sameCard(selected?.record,m)||isCardOf(m))g.classList.add('selected');g.addEventListener('click',()=>{if(!dragMoved)openStory(m,'movement');});g.addEventListener('keydown',e=>{if(e.key==='Enter'){openStory(m,'movement');}});}
  // historical events (e.g. Lachish)
  for(const fe of frame.events){if(fe.opacity<=.02)continue;const e=DATA.historicalEvents.find(r=>r.id===fe.id);const pl=INDEX.places.get(e.place);const q=P(pl?.coordinates||e.rendering.position);if(!q.vis)continue;const g=el('g',{class:'event',transform:`translate(${q.x} ${q.y})`,opacity:fe.opacity.toFixed(2),tabindex:0,role:'button','aria-label':e.title},layers.mark);el('rect',{x:-5,y:-5,width:10,height:10,transform:'rotate(45)',class:'eventMark'},g);g.addEventListener('click',()=>{if(!dragMoved)openStory(e,'event');});if(e.rendering?.label)labels.push({text:e.rendering.label,x:q.x,y:q.y,side:'below',prio:0,record:e});}
  // community symbols: anchored at the community's own place
  const symSize=Math.max(30,40*scale),obstacles=[];
  for(const fd of frame.destructions){const c=DATA.communityDestructions.find(r=>r.id===fd.id),past=trails&&c.startDate<=y;if(!fd.visible&&!past)continue;const pop=DATA.populations.find(p=>p.id===c.populationId);const q=P(pop?.coordinates||INDEX.places.get(c.place).coordinates);if(!q.vis)continue;
    const g=communitySymbol(layers.mark,'destroyed',symSize);const sx=q.x+symSize*.62,sy=q.y-symSize*.62;obstacles.push({x:sx-symSize/2,y:sy-symSize/2,w:symSize,h:symSize});g.setAttribute('transform',`translate(${sx.toFixed(1)} ${sy.toFixed(1)})`);g.setAttribute('opacity',fd.visible?1:.5);g.setAttribute('tabindex',0);g.setAttribute('role','button');g.setAttribute('aria-label',c.title);if(selected?.record===c||isCardOf(c))g.classList.add('selected');g.addEventListener('click',()=>{if(!dragMoved)openStory(c,'destruction');});}
  // "Community no longer exists": black square at the place, from its year. Display window (a design choice, not history): full for 20 years, fading out by 30.
  // Sheet symbols (black squares from the Communities tab; from 1898, red octagons from the Events and Communities tabs). One symbol per kind, place and year, so two linked records do not draw twice.
  SHEETSYMS??=sheetSymbolRecords();const symDrawn=new Set();
  for(const r of SHEETSYMS){const c=r.c,pp=SHEETPL.get(c.placeId);if(!Number.isFinite(pp?.lat))continue;const age=y-c.startYear,past=trails&&age>=0;let op=age<0?0:age<=20?1:Math.max(0,1-(age-20)/10);if(past)op=Math.max(op,.5);if(op<=.01)continue;
    const q=P([(pp.lon+15)*15,(58-pp.lat)*650/53]);if(!q.vis)continue;const dk=r.sym+'|'+c.placeId;if(symDrawn.has(dk))continue;symDrawn.add(dk);const g=communitySymbol(layers.mark,r.sym,symSize);const sx=q.x+symSize*.62,sy=q.y-symSize*.62;obstacles.push({x:sx-symSize/2,y:sy-symSize/2,w:symSize,h:symSize});g.setAttribute('transform',`translate(${sx.toFixed(1)} ${sy.toFixed(1)})`);g.setAttribute('opacity',op.toFixed(2));g.setAttribute('tabindex',0);g.setAttribute('role','button');g.setAttribute('aria-label',r.label+': '+(pp.historicalName||c.placeId)+', '+c.dateDisplay);
    const card=r.card;if(card){if(selected?.record===card)g.classList.add('selected');g.addEventListener('click',()=>{if(!dragMoved)openStory(card,'sheet');});}}
  // F-047 (14 Dec 2026): the 58 camps and massacre sites of 1933 to 1945 (Records Type "Site"). Ruling 2a: a site shows only while the timeline is inside its own years; tap opens its card.
  // F-182 symbol (Design, Jeffrey 14 Dec): one yellow square with a black Magen David for every site. Sites whose centres fall within 34 px join one white pin with the count; tapping the pin zooms in so they split.
  {const vis=[];for(const s of DATA.sheet?.sites||[]){const fy=Math.floor(y),on=fy>=s.startYear&&fy<=(s.endYear??s.startYear),past=trails&&fy>s.startYear;if(!on&&!past)continue;const pp=SHEETPL.get(s.placeId);if(!Number.isFinite(pp?.lat))continue;
      const q=P([(pp.lon+15)*15,(58-pp.lat)*650/53]);if(q.vis)vis.push({s,x:q.x,y:q.y,on});}
    const groups=[];for(const v of vis){const g=groups.find(o=>Math.hypot(o.x-v.x,o.y-v.y)<34);if(g){g.m.push(v);g.x+=(v.x-g.x)/g.m.length;g.y+=(v.y-g.y)/g.m.length;}else groups.push({x:v.x,y:v.y,m:[v]});}
    const sz=Math.max(30,40*scale);
    for(const gr of groups){if(gr.m.length===1){const {s,x,y:yy,on}=gr.m[0];const g=el('g',{class:'sym site',transform:`translate(${x.toFixed(1)} ${yy.toFixed(1)})`,opacity:on?1:.5,tabindex:0,role:'button','aria-label':'Mass Murder: '+s.title+', '+s.date},layers.mark);const inner=el('g',{transform:`scale(${(sz/36).toFixed(3)})`},g);if(window.SYM_ART)inner.innerHTML=SYM_ART.box('mm');
        if(selected?.record===s)g.classList.add('selected');g.addEventListener('click',()=>{if(!dragMoved)openStory(s,'sheet');});g.addEventListener('keydown',e=>{if(e.key==='Enter')openStory(s,'sheet');});continue;}
      const n=gr.m.length,x=gr.x,yy=gr.y,g=el('g',{class:'sym sitePin',transform:`translate(${x.toFixed(1)} ${yy.toFixed(1)})`,tabindex:0,role:'button','aria-label':n+' Mass Murder sites here. Zoom in to see them.'},layers.mark);
      g.innerHTML='<path d="M0 15 l-6 -8 a 12 12 0 1 1 12 0 z" fill="#FFFFFF" stroke="#1B2328" stroke-width="1.4"/>'+(window.SYM_ART?'':'')+'<circle cx="11" cy="-11" r="8" fill="#20272B" stroke="#fff" stroke-width="1.2"/><text x="11" y="-7.5" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" style="font-family:inherit">'+n+'</text>';
      const star=el('g',{transform:'translate(0 -2)'},g);star.innerHTML=starPin();if(gr.m.some(v=>v.s===selected?.record))g.classList.add('selected');
      const zoomIn=()=>{if(dragMoved)return;setZoom(view.zoom*2,x,yy);};g.addEventListener('click',zoomIn);g.addEventListener('keydown',e=>{if(e.key==='Enter')setZoom(view.zoom*2,x,yy);});}}
  for(const c of DATA.populationChanges){if(!canRenderConversion(c))continue;const vis=activeAt(c,y),past=trails&&c.startDate<=y;if(!vis&&!past)continue;const pop=DATA.populations.find(p=>p.id===c.populationId);const q=P(pop.coordinates);if(!q.vis)continue;const g=communitySymbol(layers.mark,'converted',symSize,c);g.setAttribute('transform',`translate(${(q.x+symSize*.62).toFixed(1)} ${(q.y-symSize*.62).toFixed(1)})`);g.setAttribute('opacity',vis?1:.5);g.addEventListener('click',()=>openStory(c,'change'));}
  addSheetPlaceLabels(frame,labels,layers.mark,P,scale);
  drawGlobe();
  const boxes=placeLabels(labels,layers.label,scale,obstacles);for(const l of geoLabels()){const fs=l.kind==='waterLabel'?13:11,w=l.text.length*fs*(l.kind==='waterLabel'?0.55:0.78),h=fs*1.2,b={x:l.x-w/2,y:l.y-h,w,h};if(boxes.some(o=>b.x<o.x+o.w&&b.x+b.w>o.x&&b.y<o.y+o.h&&b.y+b.h>o.y))continue;boxes.push(b);const t=el('text',{x:l.x.toFixed(1),y:l.y.toFixed(1),'text-anchor':'middle',class:l.kind==='waterLabel'?'seaName':'regionName'},layers.label);t.textContent=l.kind==='waterLabel'?l.text:l.text.toUpperCase();}
  // panel
  const dyShow=milestones.length?Math.min(dy,milestones[milestones.length-1].date):dy;   // big year never runs past the last card (Hebron 1929), though the timeline ends 1932
  $('year').innerHTML=dyShow<0?`${Math.abs(dyShow)}<span>BCE</span>`:`${Math.abs(dyShow)}`;   // project rule: CE years are the bare year$('era').textContent=eraLabel(y,frame);
  drawArcLive();
  
  // (if the user turned the globe and then moved the timeline, turnToRecord brings the action into view)
  const idx=lastMilestoneIdx(dy);if(!selected){if(idx!==lastAutoIdx){lastAutoIdx=idx;if(idx>=0){if(tour==null&&userScrub)QP(milestones[idx].record.id);   /* F-035: dragging the timeline with a finger brings each card up in turn; that is the person's own action and counts. Play (the tour) does not. */
    fillStory(milestones[idx].record,milestones[idx].type,false);turnToRecord(milestones[idx].record,milestones[idx].type);}}}
}
function drawGeo(g){if(!GEO)return;const line=(pts,cls)=>{let d='',pen=false;for(const [lo,la] of pts){const q=project(lo,la);if(!q.vis){pen=false;continue;}d+=(pen?' L':' M')+q.x.toFixed(1)+','+q.y.toFixed(1);pen=true;}if(d)el('path',{d,class:cls},g);};
  for(const c of GEO.coast)line(c,'coast');for(const r of GEO.rivers)line(r,'river');}
function geoLabels(){if(!GEO)return [];const out=[];for(const [text,kind,lo,la] of GEO.labels){const q=project(lo,la);if(q.vis&&q.depth<1.05)out.push({text,x:q.x,y:q.y,kind});}return out;}
// Step d: names for Sheet Places. Only places that a visible arrow starts or ends at, or that the open Sheet card sits on, and only when no
// label with the same name is already queued; camera-only Places (place-cam-*) are never drawn.
function addSheetPlaceLabels(frame,labels,mark,P,scale){
  if(!SHEETPL.size)return;
  const want=new Set();for(const fm of frame.movements){if(!fm.visible||fm.opacity<.3)continue;const m=DATA.movements.find(r=>r.id===fm.id);if(!m)continue;if(EVENTS_ONLY&&!trails&&!ownsArrow(activeCardRecord(currentYear()),m))continue;for(const id of [m.origin,m.destination])if(typeof id==='string')want.add(id);}
  const sp=selected?.record?.placeId;if(typeof sp==='string')want.add(sp);
  const have=new Set(labels.map(l=>String(l.text).toLowerCase()));
  for(const id of want){const pl=SHEETPL.get(id);if(!pl||pl.cameraOnly||pl.lat==null||pl.lon==null)continue;const text=(pl.mapLabel?String(pl.mapLabel):String(pl.historicalName||'').split(/\s*[\/(]/)[0]).trim();if(!text||have.has(text.toLowerCase()))continue;
    const q=P([(pl.lon+15)*15,(58-pl.lat)*650/53]);if(!q.vis)continue;have.add(text.toLowerCase());
    el('circle',{cx:q.x.toFixed(1),cy:q.y.toFixed(1),r:(3.4*Math.max(.8,scale)).toFixed(1),fill:'#1A1410',stroke:'#FFF2DE','stroke-width':2,'pointer-events':'none'},mark);
    labels.push({text,x:q.x,y:q.y,side:'right',prio:1});}
}
function placeLabels(list,parent,scale,obstacles=[]){const boxes=[...obstacles];const fs=Math.max(14,17*Math.min(1.15,scale));list.sort((a,b)=>b.prio-a.prio);
  for(const l of list){const w=l.text.length*fs*0.56,h=fs*1.1;const cand=l.side==='left'?[['end',-12,4],['start',12,4],['middle',0,fs+10]]:l.side==='below'?[['middle',0,fs+10],['start',12,4],['end',-12,4]]:[['start',12,4],['end',-12,4],['middle',0,fs+10],['middle',0,-14]];
    let placed=null;for(const [anchor,dx,dy] of cand){const x0=anchor==='start'?l.x+dx:anchor==='end'?l.x+dx-w:l.x-w/2,y0=l.y+dy-h*.8;const b={x:x0,y:y0,w,h};if(!boxes.some(o=>b.x<o.x+o.w&&b.x+b.w>o.x&&b.y<o.y+o.h&&b.y+b.h>o.y)){placed=[anchor,l.x+dx,l.y+dy];boxes.push(b);break;}}
    if(!placed&&l.prio>=2)placed=[cand[0][0],l.x+cand[0][1],l.y+cand[0][2]];if(!placed)continue;
    const t=el('text',{x:placed[1].toFixed(1),y:placed[2].toFixed(1),'text-anchor':placed[0],class:'label','font-size':fs.toFixed(1)},parent);t.textContent=l.text;}return boxes;}
function lastMilestoneIdx(y){let idx=-1;for(let i=0;i<milestones.length;i++)if(milestones[i].date<=y)idx=i;return idx;}

/* ---------- story ---------- */
// An engine map object that has a Sheet card (DATA.cardLinks) opens that card; the object lights up while its card is open.
const isCardOf=r=>selected?.type==='sheet'&&DATA.cardLinks?.[r.id]===selected.record.id;
/* F-173: the card showing now is the open card, or else the card auto-shown for the year (dragging the year, Play). An arrow belongs to it when it is that record, in its group, or linked to it by cardLinks. */
function activeCardRecord(y){if(selected)return selected.record;if(promptOpen)return null;const i=lastMilestoneIdx(Math.round(y));return i>=0?milestones[i].record:null;}
const ownsArrow=(rec,m)=>!!rec&&!!m&&(rec===m||sameCard(rec,m)||DATA.cardLinks?.[m.id]===rec.id);
function openStory(record,type){if(type!=='sheet'&&milestones[0]?.type==='sheet'){const cid=DATA.cardLinks?.[record.id],m=cid&&milestones.find(x=>x.record.id===cid);if(m){record=m.record;type='sheet';}}QP(record.id);stopTour();dismissPrompt();selected={record,type};fillStory(record,type,true);render();if(window.innerWidth<=900)$('panel').scrollTo({top:0,behavior:'smooth'});}
function fillStory(record,type,user){const kind=type==='sheet'?record.type:{movement:'Movement',population:'Community',change:'Community',destruction:'Event',event:'Event'}[type]||'';
  $('storyKicker').textContent=kind+(type==='sheet'&&record.status==='draft'?' · Draft':'');$('storyDate').textContent=record.date||'';$('storyTitle').textContent=record.title||record.historicalPlaceName||'';$('storyText').textContent=type==='sheet'?record.description||'':record.story||'';
  let fg=$('storyFigure');if(!fg){fg=document.createElement('p');fg.id='storyFigure';fg.style.cssText='margin:8px 0 0;flex:0 0 100%;font-weight:600;color:var(--soft)';$('storyText').after(fg);}fg.hidden=!(type==='sheet'&&record.figure);fg.textContent=type==='sheet'&&record.figure?'Deaths: '+record.figure:'';
  const mw=kind==='Event'&&record.meanwhile;$('storyMeanwhile').hidden=!mw;$('storyMeanwhileText').textContent=mw?' '+record.meanwhile:'';
  $('story').classList.toggle('pinned',!!user);
  shown=type==='sheet'&&record.id?record:null;const sl=$('shareSlot');if(sl){sl.hidden=!shown;if(shown&&!sl.firstChild&&window.OJJShare)OJJShare.attach(sl,{kind:'events',label:false,getTitle:()=>(shown.title||'')+' | Our Jewish Journey',getUrl:()=>location.origin+location.pathname+'?card='+encodeURIComponent(shown.id)});}}
let shown=null;
/* The one Sources list for the whole site. The map-relief elevation credit lives here (moved from the Archaeology footer, CEO 10/30). */
const ELEVATION_SOURCE={id:'elevation-srtm',title:'NASA Shuttle Radar Topography Mission (SRTM) Global, distributed by OpenTopography',url:'https://doi.org/10.5069/G9445JDF',supports:'Elevation data for the high-resolution map relief on Movements and Archaeology. NASA SRTM, 2013, doi:10.5069/G9445JDF.'};
function openSources(){const list=$('allSources');if(!list.childElementCount){for(const src of [...DATA.sources,ELEVATION_SOURCE].sort((a,b)=>(a.title||'').localeCompare(b.title||''))){const row=document.createElement('li');const a=document.createElement(src.url?'a':'span');if(src.url){a.href=src.url;a.target='_blank';a.rel='noopener';}a.textContent=src.title||src.id;row.appendChild(a);if(src.supports){const sm=document.createElement('small');sm.textContent=src.supports;row.appendChild(sm);}list.appendChild(row);}}$('sourcesDlg').hidden=false;$('sourcesClose').focus();}
function closeStory(){selected=null;pagerOff=true;lastAutoIdx=-1;render();}
/* 3.7.1: with the X gone, a pinned card closes by Escape, by a tap on the empty map on a wide screen, and by a swipe down on the half-open phone sheet. */
window.OJJCloseCard=function(){if(selected)closeStory();};

/* ---------- playback ---------- */
function setPos(p){position=Math.max(0,Math.min(1,p));render();}
function setYearExact(y){position=posForYear(y);render();}
function startTour(){stopTour();dismissPrompt();selected=null;pagerOff=false;lastAutoIdx=-1;view.manual=false;if(!FLAT&&!COVER){view.zoom=1;view.R=view.baseR;}if(position>=0.999)position=posForYear(DATA.presentation?.openingYear??DATA.timeline.start);const from=position,dur=DATA.presentation?.tourDurationMs||20000,dwell=DATA.presentation?.cardDwellMs??1500,t0=performance.now();
  // Play moves quickly through long gaps in history, but holds still for cardDwellMs (1.5 seconds) each time a card comes up, so it can be read.
  let last=t0,prevIdx=lastMilestoneIdx(Math.round(currentYear())),dwellUntil=prevIdx>=0?t0+dwell:0;
  const step=now=>{const dt=now-last;last=now;if(now<dwellUntil){tour=requestAnimationFrame(step);return;}
    position=Math.min(1,position+dt/dur*(1-from));render();if(position>=1){stopTour();return;}
    const idx=lastMilestoneIdx(Math.round(currentYear()));if(idx>prevIdx)dwellUntil=now+dwell;prevIdx=Math.max(prevIdx,idx);
    tour=requestAnimationFrame(step);};tour=requestAnimationFrame(step);setPlayUI(true);}
function stopTour(){if(tour!=null)cancelAnimationFrame(tour);tour=null;cancelTurn();setPlayUI(false);}
// Play and Pause are drawn shapes in the same style (black, same height and weight), never text characters.
const ICO_PLAY='M3.5,1.5 L13.5,8 L3.5,14.5 Z',ICO_PAUSE='M3.5,1.5 H6.5 V14.5 H3.5 Z M9.5,1.5 H12.5 V14.5 H9.5 Z';
function setPlayUI(playing){$('playIco').setAttribute('d',playing?ICO_PAUSE:ICO_PLAY);$('playLbl').textContent=playing?'Pause':'Play';$('play').setAttribute('aria-pressed',String(playing));}

/* ---------- turn the globe to a card's place (Previous / Next) ---------- */
// Once the user has dragged or zoomed, the globe no longer follows the story by itself (view.manual). Previous / Next then
// turn it, smoothly, so the card's place is in view. The user's zoom is kept unless the place would not fit.
let turnAnim=null;
function cancelTurn(){if(turnAnim!=null)cancelAnimationFrame(turnAnim);turnAnim=null;}
function recordPlaces(record,type){const pl=id=>INDEX.places.get(id)?.coordinates;
  if(type==='movement'){const g=GROUPS.get(record)||[record];return [g[0].originCoordinates||pl(g[0].origin),...g.map(r=>r.destinationCoordinates||pl(r.destination))].filter(Boolean);}
  if(type==='event')return [pl(record.place)||record.rendering?.position].filter(Boolean);
  const pop=DATA.populations.find(p=>p.id===(type==='population'?record.id:record.populationId));
  return [type==='population'?record.coordinates||pl(record.place):pop?.coordinates||pl(pop?.place)||pl(record.place)].filter(Boolean);}
function meanLonLat(pts){let x=0,y=0,z=0;for(const [lo,la] of pts){const a=lo*D2R,b=la*D2R;x+=Math.cos(b)*Math.cos(a);y+=Math.cos(b)*Math.sin(a);z+=Math.sin(b);}return [Math.atan2(y,x)/D2R,Math.atan2(z,Math.hypot(x,y))/D2R];}
function placesFit(pts,s){const keep={lon:view.lon,lat:view.lat,zoom:view.zoom,R:view.R,deg:view.deg};Object.assign(view,{lon:s.lon,lat:s.lat,zoom:s.zoom,R:view.baseR*s.zoom,deg:s.deg});
  const st=$('stage'),w=st.clientWidth,h=st.clientHeight,m=Math.min(44,w*.08);const ok=pts.every(([lo,la])=>{const q=project(lo,la);return q.vis&&q.depth<1&&q.x>=m&&q.x<=w-m&&q.y>=m&&q.y<=h-m;});Object.assign(view,keep);return ok;}
function recordLonLats(record,type){if(type==='sheet'){const p=SHEETPLACES.get(record.placeId);return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)?[[p.lon,p.lat]]:[];}return recordPlaces(record,type).map(svgToLonLat);}
function turnToRecord(record,type){
  if(FLAT||COVER)return;   // the camera frames the open card itself (flatCamera, globeCamera)
  if(!view.manual)return;cancelTurn();                       // the story camera is still in charge and already follows the story
  const pts=recordLonLats(record,type);if(!pts.length)return;
  const [lon,lat]=pts.length>1?meanLonLat(pts):pts[0];const to={lon,lat:Math.max(-70,Math.min(80,lat)),zoom:view.zoom,deg:view.deg};
  if(!placesFit(pts,to)){while(to.zoom>ZMIN+.01&&!placesFit(pts,to))to.zoom=Math.max(ZMIN,to.zoom*.9);   // first zoom out to the default,
    while(to.deg<45&&!placesFit(pts,to))to.deg=Math.min(45,to.deg*1.12);}                                // then show more of the globe
  const from={lon:view.lon,lat:view.lat,zoom:view.zoom,deg:view.deg},dl=(((to.lon-from.lon+180)%360)+360)%360-180;
  const set=e=>{view.lon=from.lon+dl*e;view.lat=from.lat+(to.lat-from.lat)*e;view.deg=from.deg+(to.deg-from.deg)*e;view.zoom=from.zoom+(to.zoom-from.zoom)*e;view.R=view.baseR*view.zoom;render();};
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){set(1);return;}
  const t0=performance.now(),ms=800,tick=now=>{const t=Math.min(1,(now-t0)/ms);set(t*t*(3-2*t));turnAnim=t<1?requestAnimationFrame(tick):null;};turnAnim=requestAnimationFrame(tick);}
// v0.4.1: the globe opens at the first card (Abraham, c. 2000 BCE). The camera starts on Ur (presentation.openingFocus) and turns to the era camera's own view of that year,
// then hands control back to the era camera, so scrubbing the timeline behaves exactly as before. No new camera system.
function openAtStart(){
  {const cid=new URLSearchParams(location.search).get('card'),ci=cid?milestones.findIndex(m=>m.record.id===cid):-1;if(ci>=0){selectMilestone(ci,true);return;}}   // deep link from Share: ?card=ID (not counted for the quiz pop-up)
  const P=DATA.presentation||{};if(!P.openingCard||!milestones.length)return;
  const i=milestones.findIndex(m=>m.record.id===P.openingCard);if(i<0)return;
  const F=P.openingFocus,m=milestones[i];
  stopTour();dismissPrompt();position=posForYear(m.date);selected={record:m.record,type:m.type};fillStory(m.record,m.type,true);
  view.manual=false;render();                                                    // the era camera's own view of this year
  if(window.innerWidth<=900)$('panel').scrollTo({top:0,behavior:'smooth'});
  if(FLAT||COVER||!F||!Number.isFinite(F.lat)||!Number.isFinite(F.lon)||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const to={lon:view.lon,lat:view.lat,deg:view.deg,zoom:view.zoom};
  view.manual=true;view.lon=F.lon;view.lat=F.lat;view.deg=15;view.zoom=1;view.R=view.baseR;render();   // start on Ur
  const from={lon:view.lon,lat:view.lat,deg:view.deg,zoom:view.zoom},dl=(((to.lon-from.lon+180)%360)+360)%360-180;
  setTimeout(()=>{
    if(!view.manual||selected?.record!==m.record)return;
    const t0=performance.now(),ms=2200,tick=now=>{const t=Math.min(1,(now-t0)/ms),e=t*t*(3-2*t);
      view.lon=from.lon+dl*e;view.lat=from.lat+(to.lat-from.lat)*e;view.deg=from.deg+(to.deg-from.deg)*e;view.zoom=from.zoom+(to.zoom-from.zoom)*e;view.R=view.baseR*view.zoom;
      if(t<1){render();turnAnim=requestAnimationFrame(tick);}else{turnAnim=null;view.manual=false;render();}};   // any touch cancels the turn and keeps the visitor's view
    turnAnim=requestAnimationFrame(tick);},500);
}
function dismissCover(){if(!(FLAT||COVER)||!cover)return;cover=false;$('stage').classList.remove('cover-on');flatKey='';}
function dismissPrompt(){dismissCover();if(!promptOpen)return;promptOpen=false;$('prompt').hidden=true;$('panel').classList.remove('inviting');$('play').hidden=false;$('options').hidden=false;}
if(PREVIEW)window.OJJ_SUB={moved:()=>!!view.manual||view.zoom!==1,resetView(){view.manual=false;view.zoom=1;if(FLAT){flatKey='';}else view.R=view.baseR;render();}};   // F-085 subnav: Reset is the map position only
function reset(){if(FLAT||COVER){if(COVER)globeStop();stopTour();dismissPrompt();selected=null;pagerOff=true;lastAutoIdx=-1;position=0;cover=true;flatKey='';$('stage').classList.add('cover-on');view.manual=false;render();return;}stopTour();dismissPrompt();selected=null;pagerOff=true;lastAutoIdx=-1;position=0;view.manual=true;const j=svgToLonLat(INDEX.places.get('place-j').coordinates);view.lon=j[0];view.lat=j[1];view.deg=15;setZoom(1);}

/* ---------- interaction ---------- */
let dragMoved=false;
function initInteraction(){
  const stage=$('ov');const ptrs=new Map();let last=null,pinch=null;
  stage.addEventListener('pointerdown',e=>{if(e.target.closest('.route,.anchor,.sym,.event,.wash'))dragMoved=false;ptrs.set(e.pointerId,[e.clientX,e.clientY]);dragMoved=false;last=[e.clientX,e.clientY];if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),zoom:view.zoom};}});
  stage.addEventListener('pointermove',e=>{if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,[e.clientX,e.clientY]);
    if(ptrs.size===2&&pinch){if(gesture)return;const [a,b]=[...ptrs.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);dragMoved=true;stopTour();const r0=$('ov').getBoundingClientRect();setZoom(pinch.zoom*d/pinch.d,(a[0]+b[0])/2-r0.left,(a[1]+b[1])/2-r0.top);return;}
    const dx=e.clientX-last[0],dy=e.clientY-last[1];if(Math.abs(dx)+Math.abs(dy)<1)return;if(!dragMoved&&Math.hypot(e.clientX-last[0],e.clientY-last[1])<3)return;if(!dragMoved)try{stage.setPointerCapture(e.pointerId);}catch(_){}dragMoved=true;last=[e.clientX,e.clientY];
    if(FLAT){view.lat=Math.max(-70,Math.min(80,view.lat+dy/view.sc));view.lon-=dx/(view.sc*kxOf());view.manual=true;flatStop();stopTour();dismissPrompt();render();return;}
    const k=90/view.deg,degPerPx=1/(view.R*k)/D2R;view.lat=Math.max(-70,Math.min(80,view.lat+dy*degPerPx));view.lon-=dx*degPerPx/Math.max(.2,Math.cos(view.lat*D2R));view.manual=true;if(COVER)globeStop();stopTour();dismissPrompt();render();});
  stage.addEventListener('click',e=>{if(dragMoved||e.target.closest('.route,.anchor,.sym,.event'))return;if(tour==null&&selected&&window.innerWidth>900){closeStory();return;}if(tour==null)return;stopTour();const i=lastMilestoneIdx(Math.round(currentYear()));if(i<0)return;const m=milestones[i];QP(m.record.id);selected={record:m.record,type:m.type};fillStory(m.record,m.type,true);render();if(window.innerWidth<=900)$('panel').scrollTo({top:0,behavior:'smooth'});});
  let gesture=null;
  stage.addEventListener('touchmove',e=>{e.preventDefault();},{passive:false});
  stage.addEventListener('gesturestart',e=>{e.preventDefault();gesture={zoom:view.zoom};stopTour();},{passive:false});
  stage.addEventListener('gesturechange',e=>{e.preventDefault();if(!gesture)return;const r0=stage.getBoundingClientRect();dragMoved=true;setZoom(gesture.zoom*e.scale,(e.clientX||r0.width/2+r0.left)-r0.left,(e.clientY||r0.height/2+r0.top)-r0.top);},{passive:false});
  stage.addEventListener('gestureend',e=>{e.preventDefault();gesture=null;setTimeout(()=>{dragMoved=false;},0);},{passive:false});
  const up=e=>{ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;setTimeout(()=>{dragMoved=false;},0);};stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
  stage.addEventListener('wheel',e=>{e.preventDefault();stopTour();const r0=stage.getBoundingClientRect();setZoom(view.zoom*Math.exp(-e.deltaY*0.0018),e.clientX-r0.left,e.clientY-r0.top);},{passive:false});
  // arc slider
  const arc=$('arcHit');let scrubbing=false;
  const scrub=e=>{stopTour();dismissPrompt();selected=null;pagerOff=false;setPos(posFromPointer(e));};
  $('arc').addEventListener('pointerdown',e=>{if(!e.target.closest('#arcHit,.bead,.notch'))return;scrubbing=userScrub=true;$('arc').setPointerCapture?.(e.pointerId);const n=e.target.closest('.notch');if(n){selectMilestone(+n.dataset.i);return;}scrub(e);});
  $('arc').addEventListener('pointermove',e=>{if(scrubbing)scrub(e);});$('arc').addEventListener('pointerup',()=>{scrubbing=userScrub=false;});$('arc').addEventListener('pointercancel',()=>{scrubbing=userScrub=false;});
  const arcTouch=e=>{const t=e.touches[0];if(!t)return;stopTour();dismissPrompt();selected=null;pagerOff=false;setPos(posFromPointer(t));};
  $('arc').addEventListener('touchstart',e=>{if(!e.target.closest('#arcHit,.bead'))return;e.preventDefault();scrubbing=userScrub=true;arcTouch(e);},{passive:false});
  $('arc').addEventListener('touchmove',e=>{if(!scrubbing)return;e.preventDefault();arcTouch(e);},{passive:false});
  $('arc').addEventListener('touchend',()=>{scrubbing=userScrub=false;});$('arc').addEventListener('touchcancel',()=>{scrubbing=userScrub=false;});
  $('arcSlider').addEventListener('keydown',e=>{const y=Math.round(currentYear());let n=null;if(e.key==='ArrowRight'||e.key==='ArrowUp')n=y+(e.shiftKey?25:1);if(e.key==='ArrowLeft'||e.key==='ArrowDown')n=y-(e.shiftKey?25:1);if(e.key==='Home')n=DATA.timeline.start;if(e.key==='End')n=DATA.timeline.end;if(e.key==='PageUp'){step(1);e.preventDefault();return;}if(e.key==='PageDown'){step(-1);e.preventDefault();return;}if(n!=null){e.preventDefault();stopTour();dismissPrompt();selected=null;pagerOff=false;setYearExact(Math.max(DATA.timeline.start,Math.min(DATA.timeline.end,n)));}});
  $('play').addEventListener('click',()=>tour!=null?stopTour():startTour());$('introPlay').addEventListener('click',startTour);
  $('introExplore').addEventListener('click',()=>{dismissPrompt();$('arcSlider').focus();$('arcWrap').classList.add('attention');setTimeout(()=>$('arcWrap').classList.remove('attention'),2600);});
  $('reset').addEventListener('click',reset);
  if($('coverPlay'))$('coverPlay').addEventListener('click',startTour);
  if($('prev'))$('prev').addEventListener('click',()=>step(-1));if($('next'))$('next').addEventListener('click',()=>step(1));
  if($('pgHost')&&window.matchMedia){const mq=matchMedia('(max-width:900px)'),place=()=>{const pl=$('play'),yr=document.querySelector('#panel>div:first-child'),bar=document.querySelector('.mnav');if(!pl||!yr||!bar)return;if(mq.matches){if(pl.parentNode!==yr)yr.appendChild(pl);}else if(pl.parentNode!==bar)bar.appendChild(pl);};place();(mq.addEventListener?mq.addEventListener('change',place):mq.addListener(place));}   // F-147 follow-up: on phones and upright tablets Play lives beside the year, so the pager bar stays one row
  if(window.OJJPager&&$('pgHost')){OJJPager.swipe($('story'),d=>{if(shownCardIdx()>=0)step(d);});OJJPager.keys(d=>step(d),()=>shownCardIdx()>=0&&$('sourcesDlg').hidden&&document.activeElement?.id!=='arcSlider');}
  $('sourcesLink').addEventListener('click',openSources);if(/[?&]sources=1/.test(location.search))setTimeout(openSources,400);if(PREVIEW){const kk=$('key');if(kk)kk.innerHTML="<h2>Map key</h2>\n<div><svg width=\"44\" height=\"18\" aria-hidden=\"true\"><path d=\"M2,13 Q22,2 34,8 L33,3 L43,10 L31,15 L32,11 Q22,7 4,16 Z\" fill=\"#2D6CB8\" stroke=\"#FFF2DE\"/></svg>Return to the Land</div>\n<div><svg width=\"44\" height=\"18\" aria-hidden=\"true\"><path d=\"M2,13 Q22,2 34,8 L33,3 L43,10 L31,15 L32,11 Q22,7 4,16 Z\" fill=\"#B8352B\" stroke=\"#FFF2DE\"/></svg>Forced expulsion</div>\n<div><svg width=\"44\" height=\"18\" aria-hidden=\"true\"><path d=\"M2,13 Q22,2 34,8 L33,3 L43,10 L31,15 L32,11 Q22,7 4,16 Z\" fill=\"#41464A\" stroke=\"#FFF2DE\"/></svg>Voluntary migration</div>\n<div><svg width=\"44\" height=\"18\" aria-hidden=\"true\"><path d=\"M2,13 Q22,2 34,8 L33,3 L43,10 L31,15 L32,11 Q22,7 4,16 Z\" fill=\"rgba(255,242,222,.5)\" stroke=\"#3F463F\" stroke-dasharray=\"3 2\"/></svg>Biblical/Traditional Account</div>\n<div><svg width=\"44\" height=\"18\" aria-hidden=\"true\"><ellipse cx=\"22\" cy=\"9\" rx=\"20\" ry=\"8\" fill=\"#2E5AA8\" opacity=\".75\"/></svg>Jewish population. Darker means larger, not a census.</div>\n<div><svg width=\"30\" height=\"30\" viewBox=\"-18 -18 36 36\" aria-hidden=\"true\" data-sym=\"oct\"></svg>Massacred community</div>\n<div><svg width=\"30\" height=\"30\" viewBox=\"-18 -18 36 36\" aria-hidden=\"true\" data-sym=\"sq\"></svg>Community no longer exists</div>\n<div><svg width=\"30\" height=\"30\" viewBox=\"-18 -18 36 36\" aria-hidden=\"true\" data-sym=\"splitI\"></svg>Forced conversion to Islam</div>\n<div><svg width=\"30\" height=\"30\" viewBox=\"-18 -18 36 36\" aria-hidden=\"true\" data-sym=\"split\"></svg>Forced conversion to Christianity</div>\n";if(kk&&window.SYM_ART)SYM_ART.fill();}{const k2=$('key');if(k2&&DATA.sheet?.sites?.length&&window.SYM_ART&&!k2.querySelector('.siteKey'))k2.insertAdjacentHTML('beforeend','<div class="siteKey">'+SYM_ART.svg('mm',30)+'Mass Murder</div>');}   // F-182 key row
$('sourcesClose').addEventListener('click',()=>{$('sourcesDlg').hidden=true;$('sourcesLink').focus();});
  for(const b of document.querySelectorAll('[data-trails]'))b.addEventListener('click',()=>{trails=b.dataset.trails==='on';for(const o of document.querySelectorAll('[data-trails]'))o.setAttribute('aria-pressed',String(o===b));render();});
  $('keyBtn').addEventListener('click',()=>{const k=$('key');k.hidden=!k.hidden;$('keyBtn').setAttribute('aria-expanded',String(!k.hidden));});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('sourcesDlg').hidden){$('sourcesDlg').hidden=true;return;}if(!$('key').hidden){$('key').hidden=true;return;}if(promptOpen){dismissPrompt();return;}if(selected)closeStory();}});
  window.addEventListener('resize',()=>requestAnimationFrame(layout));
}
/* Shared card pager (F-147, Events): "next" is the next card in milestones order, which is the order shown on the page (by date). Shown while a card is open. */
let PG=null,pgKey='';
/* F-174: the card showing now is the open card, or the card auto-shown for the year (dragging the year, Play). Next and Previous step from it, so Next is there at every year and runs on to the last card. */
let pagerOff=false;   // true after the person closes the card with the X (F-147: no pager with no card open) or presses Reset; dragging the year, the keyboard or Play turn it off again
function shownCardIdx(){if(selected)return milestones.findIndex(m=>m.type===selected.type&&sameCard(m.record,selected.record));if(promptOpen||pagerOff)return -1;return lastMilestoneIdx(Math.round(currentYear()));}
function syncPager(){
  if(!window.OJJPager||!$('pgHost'))return;
  if(!PG)PG=OJJPager.mount($('pgHost'),{label:'card',onStep:d=>step(d),onGo:k=>selectMilestone(k)});
  const i=shownCardIdx(),key=i+'|'+milestones.length;
  if(key===pgKey)return;pgKey=key;
  if(i<0){PG.hide();return;}
  const r=milestones[i].record;PG.update({count:milestones.length,index:i,title:r.title||r.name||''});
}
function step(dir){const y=Math.round(currentYear());let i=shownCardIdx();   // from the card showing, go to the next / previous card (cards that share a year are all reached)
  if(i<0){if(dir>0){i=milestones.findIndex(m=>m.date>y);if(i<0)return;}else return;}
  else{i+=dir;if(i<0||i>=milestones.length)return;}
  selectMilestone(i);}
function selectMilestone(i,silent){const m=milestones[i];if(!m)return;if(!silent)QP(m.record.id);stopTour();dismissPrompt();position=posForYear(m.date);selected={record:m.record,type:m.type};fillStory(m.record,m.type,true);render();turnToRecord(m.record,m.type);if(window.innerWidth<=900)$('panel').scrollTo({top:0,behavior:'smooth'});}

/* ---------- boot ---------- */

// Sheet arrows: Movements with both ends ready are added to the engine's movement list so they use the same drawing, fading and timeline code.
// Movements that an engine arrow already draws (same Event ID) are skipped, so nothing is drawn twice.
// Events page (events.html sets window.OJJ_EVENTS): no arrows, except routes the Sheet labels Voluntary migration (Movement character voluntary migration, treatment exactly Charcoal; the charcoal routes).
// Relocation, Return to the Land, Forced expulsion, Biblical/Traditional Account and the 10 hand-built engine arrows are not drawn there. Two voluntary-migration rows with a qualified treatment (MOV-015, MOV-038) are left out as unsure.
const EVENTS_ONLY=!!window.OJJ_EVENTS,EV_VOL=new Set();
function addSheetMovements(){
  const S=DATA.sheet;if(!S?.movements?.length||/[?&]engine=1/.test(location.search))return;
  const pl=new Map((S.places||[]).map(p=>[p.id,p]));SHEETPL=pl;
  const covered=new Set(DATA.movements.map(m=>DATA.cardLinks?.[m.id]).filter(Boolean));
  const xy=p=>[(p.lon+15)*15,(58-p.lat)*650/53];
  const ok=m=>m.arrowEndsReady&&!covered.has(m.eventId)&&[m.originPlaceId,m.destinationPlaceId].every(id=>Number.isFinite(pl.get(id)?.lat)&&Number.isFinite(pl.get(id)?.lon));
  const ready=new Map(S.movements.filter(ok).map(m=>[m.id,m]));
  /* 3.3.6 (Jeffrey 8 Nov): the 15 Oct rule "Events draws only the Voluntary migration + Charcoal routes" was not intended for this page and is removed: Events draws any route, and F-173 still limits the map to the showing card's own arrows. EV_VOL stays as an empty set for old callers. */
  // Branch rule (dataset chat): the New Amsterdam arrow (23 refugees) draws only together with the Amsterdam, Curacao and Barbados branches.
  const needs={'MOV-055':['MOV-052','MOV-053','MOV-054']};
  for(const [id,req] of Object.entries(needs))if(ready.has(id)&&!req.every(r=>ready.has(r)))ready.delete(id);
  const sib=new Map();for(const m of ready.values()){const k=(m.eventId||m.id)+'|'+m.originPlaceId;(sib.get(k)||sib.set(k,[]).get(k)).push(m.id);}
  const added=[];
  for(const m of ready.values()){
    const a=xy(pl.get(m.originPlaceId)),b=xy(pl.get(m.destinationPlaceId)),grp=sib.get((m.eventId||m.id)+'|'+m.originPlaceId),i=grp.indexOf(m.id);
    const bend=grp.length>1?(i-(grp.length-1)/2)*0.22:0.12,dx=b[0]-a[0],dy=b[1]-a[1];
    const control=[(a[0]+b[0])/2-dy*bend,(a[1]+b[1])/2+dx*bend];
    // v0.8.0 (F-097, CEO 10/14): a contested route is drawn like any route in the colour of its cause (no dashed style, no Key entry); "Dotted (traditional)" keeps the Biblical/Traditional look.
    const t=m.arrowTreatment||'',contestedT=/^Dotted.*contested/i.test(t),tradT=/^Dotted/i.test(t)&&!contestedT,causeRed=['expulsion','deportation','persecution-driven flight','persistent flight'].includes(m.character);
    const color=/^Red/.test(t)||(PREVIEW&&contestedT&&causeRed)?'#a33b32':/^Blue/.test(t)||(PREVIEW&&contestedT&&m.character==='return/aliyah')?'#275d9b':'#6d6256';
    const o=pl.get(m.originPlaceId),d=pl.get(m.destinationPlaceId),end=m.endYear??m.startYear;
    added.push({id:m.id,sheetArrow:true,contested:PREVIEW?false:/^Dotted/i.test(t),color,title:`${o.historicalName||m.origin} to ${d.historicalName||m.destination}`,date:m.dateDisplay,dateRange:{start:m.startYear,end},origin:m.originPlaceId,destination:m.destinationPlaceId,originCoordinates:a,destinationCoordinates:b,rendering:{control},movementType:null,evidenceStatus:PREVIEW&&tradT?'traditional account':'',story:'',sourceIds:[]});
    if(m.eventId&&S.cards.some(c=>c.id===m.eventId)){DATA.cardLinks=DATA.cardLinks||{};DATA.cardLinks[m.id]=m.eventId;}
  }
  DATA.movements=DATA.movements.concat(added);
}
// Eras 4-7 and the camera from 200 CE come from the Sheet (Eras, Camera Stops, Era Assignment tabs). The loader has already turned each
// stop's frame into a zoom (viewDeg); Eras 1-3 and the camera before 200 CE are untouched. Add ?engine=1 to see the old behaviour.
let ERA_OF=new Map(),ERA_NAME=new Map();
function addSheetEras(){
  const S=DATA.sheet;if(!S?.eras?.length||/[?&]engine=1/.test(location.search))return;
  ERA_NAME=new Map(S.eras.map(e=>[e.era,e.name]));ERA_OF=new Map((S.eraAssignment||[]).map(a=>[a.id,a.era]));
  DATA.eras=DATA.eras.concat(S.eras.filter(e=>e.era>=4&&e.status==='approved').sort((a,b)=>a.startYear-b.startYear).map(e=>({startDate:e.startYear,title:e.name})));
  const stops=(S.cameraStops||[]).filter(s=>s.status==='approved');if(!stops.length)return;
  const st=DATA.cameraStates,last=st[st.length-1],T=10,xy=(lon,lat)=>[(lon+15)*15,(58-lat)*650/53];
  const mk=(s,y)=>{const [cx,cy]=xy(s.centerLon,s.centerLat);return {startDate:y,scale:26/s.viewDeg,translateX:0,translateY:0,scope:s.label,centerX:cx,centerY:cy};};
  const add=[];if(last.startDate<stops[0].startYear-30)add.push({...last,startDate:stops[0].startYear-30});   // keep the antiquity view until 30 years before the first stop
  stops.forEach((s,i)=>{add.push(mk(s,s.startYear));const n=stops[i+1];if(n&&n.startYear-s.startYear>T)add.push(mk(s,n.startYear-T));});   // hold each view, then move to the next one over its last 10 years
  DATA.cameraStates=st.concat(add);
}
// From 200 CE the era label of an open card follows the Era Assignment tab (a card on a boundary year closes the earlier era); otherwise by year.
function eraLabel(y,frame){const r=selected?.record;if(r&&ERA_OF.size){const m=milestones.find(k=>k.record===r),e=m&&Math.round(y)===m.date&&m.date>=200?ERA_OF.get(r.id):null;if(e>=3&&ERA_NAME.has(e))return ERA_NAME.get(e);}return frame.era?.title||'';}
async function boot(){
  try{
    const res=await fetch('data/history.json');DATA=plainCEDeep(await res.json());try{GEO=await (await fetch('data/geo.json')).json();}catch(_){GEO=null;}assertHistory(DATA);addSheetMovements();addSheetEras();$('arcSlider').setAttribute('aria-valuemin',DATA.timeline.start);$('arcSlider').setAttribute('aria-valuemax',DATA.timeline.end);INDEX=indexData(DATA);
    buildTimeline();buildMilestones();initGL();initInteraction();
    position=posForYear(DATA.presentation?.openingYear??-1208);$('version').textContent=window.SITE_FOOTER;   // v0.7.7 (CEO): site version; data version
    layout();
    openAtStart();
    if((FLAT||COVER)&&!/[?&]card=/.test(location.search)){cover=true;$('stage').classList.add('cover-on');flatKey='';render();}   // the cover shows over the whole map until Play, a drag, the slider or a card button is used; a shared ?card= link skips it
  }catch(err){$('error').hidden=false;$('error').textContent='The map could not load: '+err.message;console.error(err);}
}
boot();
