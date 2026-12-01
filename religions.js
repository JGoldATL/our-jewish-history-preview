'use strict';
/* 3.8.0 Religions page ("The Growth of Religion"): Judaism, Christianity and Islam as soft layers on a FLAT world map (Jeffrey 1 Dec: back to the flat map), one shared timeline.
   Spec: Design's section 3 (19 Nov) with Design to Build, 30 Nov, on top:
   * Data: data/religions.json (tools/sheet-to-religions.py): LOCKED anchors only, every snapshot year to the present day (Jeffrey 1 Dec, 3b).
   * Levels 5 / 3 / 1 come with their own radius (600 / 300 / 150 km); depth = level / 5. Level 0 = ended: keeps its size and shrinks away.
   * Between data years each piece grows, shrinks, deepens and fades. A year with no row carries the last state forward (Jeffrey 1 Dec); level 0 shrinks away. After the last data year the layer holds to today.
   * Each piece is three soft rings (outer, middle, core), clipped to land; water stays clear. No borders, no outlines, no labels.
   * Colours: Judaism #0038B8, Christianity #E8B923 (one gold layer), Islam #4E7048. Stack, bottom to top: Christianity, Islam, Judaism (Jeffrey 1 Dec).
   * Back and Next step from one data year to the next; Play runs forward and holds on each. Dragging or Back / Next pause Play.
   The globe shader is copied from haze.js (cool land), with Design's water recolour added. haze.js itself is untouched. */
const $=id=>document.getElementById(id);
const D2R=Math.PI/180;
const LAYERS=[   // channel in the wash texture: r = Judaism, g = Christianity, b = Islam
  {id:'judaism',name:'Judaism',hex:'#0038B8',ch:0},
  {id:'christianity',name:'Christianity',hex:'#E8B923',ch:1},
  {id:'islam',name:'Islam',hex:'#4E7048',ch:2},
];
const WASH_OP=.5;           // wash strength (Build's starting value, to tune with Jeffrey)
/* Jeffrey 1 Dec (1a, second ruling): Jewish coverage is community-sized, not the data's region-sized Radius km (600 / 300 / 150, Design's level scale):
   level 5 = 150 km, 3 = 100 km, 1 = 60 km, with the soft edge kept close to the city. A Jewish level 0 is a true zero: the place shrinks away. */
const JEW_KM=lv=>lv>=3?100+(150-100)*(lv-3)/2:60+(100-60)*(lv-1)/2;
function jewKm(a,s){if(!a._mk)a._mk=Math.max(...Object.values(a.e).filter(Array.isArray).map(v=>v[0]),1);return JEW_KM(s.d*5)*Math.min(1,s.km/a._mk);}   // keeps the grow-in and shrink-away motion
const kmOf=(ch,a,s)=>ch===0?jewKm(a,s):s.km;
const JEW_OP=.72;           // Judaism is drawn on top, a little lighter, so the Christian or Muslim land under a Jewish community still shows
const TRAVEL_MS=40000;       // Play: one continuous run, about 40 s end to end, no pauses at the stops (Jeffrey 1 Dec: "don't make pauses")
const T0=-2000,T1=new Date().getFullYear();   // Jeffrey 1 Dec (3b): the timeline runs to today, each layer holding its last data year; arc labels 2000 BCE, 200, 1898, Today
let DATA=null,STOPS=[],year=0,timer=null,dragging=false;
const on=[true,true,true];
const view={lon:28,lat:33,sc:4,cx:0,cy:0,x0:0,y0:0,x1:0,y1:0};   // flat map: sc is pixels per degree; x0..y1 is the map's box in the stage

/* ---------- year <-> arc position: every gap between stops gets the same room; the long run-in before the first stop and the run-out after the last get less ---------- */
let KN=[],KW=[];
function buildKnots(){KN=[T0,...STOPS,T1];KW=KN.slice(1).map((_,i)=>i===0||i===KN.length-2?.45:1);const s=KW.reduce((a,b)=>a+b,0);KW=KW.map(w=>w/s);}
function u2y(u){let acc=0;for(let i=0;i<KW.length;i++){if(u<=acc+KW[i]||i===KW.length-1){const t=Math.max(0,Math.min(1,(u-acc)/KW[i]));return KN[i]+(KN[i+1]-KN[i])*t;}acc+=KW[i];}return T1;}
function y2u(y){let acc=0;for(let i=0;i<KW.length;i++){if(y<=KN[i+1]||i===KW.length-1){const t=Math.max(0,Math.min(1,(y-KN[i])/(KN[i+1]-KN[i])));return acc+KW[i]*t;}acc+=KW[i];}return 1;}
const yLabel=y=>{y=Math.round(y);return y<0?(-y)+' BCE':String(y);};

/* ---------- one anchor at one year ----------
   Jeffrey 1 Dec: a missing year never shrinks anything: a year with no row carries the last state forward.
   When a record gives a place a lower level (Alexandria, Christianity, 5 in 400 to 1 in 700) it shrinks to that level's size (Jeffrey 1 Dec, 1a).
   Level 0 means the religion was removed there: it shrinks away. Each data year's effective state is worked out first (prepare). */
const ease=t=>t*t*(3-2*t);
function prepare(L){for(const a of L.anchors){let prev=null;a.e={};for(const y of L.years){const r=a.s[y];
  if(r&&r[1]===0){a.e[y]=prev?0:null;prev=null;continue;}
  if(r){prev=[r[0],r[1]];}   // a record sets the state, up or down
  a.e[y]=prev?prev.slice():null;}}}
function stateAt(a,L,y){
  const Y=L.years;if(!Y.length)return null;
  if(y<Y[0]){   /* before a religion's first data year it grows in from the previous stop (Christianity from 70 to 400, Islam from 400 to 700), never popping in full (Jeffrey 1 Dec) */
    const B=a.e[Y[0]];let p=null;for(const s of STOPS)if(s<Y[0])p=s;if(!Array.isArray(B)||p===null||y<=p)return null;
    const t=ease((y-p)/(Y[0]-p));return{km:B[0]*(.25+.75*t),d:B[1]/5,al:t};}
  if(y>=Y[Y.length-1]){const s=a.e[Y[Y.length-1]];return Array.isArray(s)?{km:s[0],d:s[1]/5,al:1}:null;}   // hold the last data year to today
  let i=0;while(i<Y.length-2&&y>=Y[i+1])i++;
  const A=a.e[Y[i]],B=a.e[Y[i+1]],t=ease((y-Y[i])/(Y[i+1]-Y[i]));
  const a1=Array.isArray(A),b1=Array.isArray(B);
  if(a1&&b1)return{km:A[0]+(B[0]-A[0])*t,d:(A[1]+(B[1]-A[1])*t)/5,al:1};   // grows or shrinks to what the record says
  if(a1&&B===0)return{km:A[0]*(1-t),d:A[1]/5,al:1-t*.6};                    // removed (level 0): shrinks away
  if(b1)return{km:B[0]*(.35+.65*t),d:B[1]/5,al:t};                           // appears: grows in and fades up
  return null;
}

/* ---------- globe ---------- */
const VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS=`precision highp float;
uniform vec2 uC;uniform float uR;uniform vec2 uCen;uniform float uK;uniform sampler2D uW;uniform sampler2D uG;uniform vec4 uGB;uniform float uDpr;uniform vec2 uSize;uniform sampler2D uWash;
uniform vec3 uJ;uniform vec3 uX;uniform vec3 uI;uniform vec3 uOn;uniform vec4 uBox;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){return .5*vn(p)+.27*vn(p*2.03+7.1)+.15*vn(p*4.1+3.7)+.08*vn(p*8.3+1.3);}
void main(){
 vec2 px=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)/uDpr;
 vec2 q=abs(px-(uBox.xy+uBox.zw)*.5)-(uBox.zw-uBox.xy)*.5+14.;float bd=length(max(q,0.))+min(max(q.x,q.y),0.)-14.;   // the map's box, corners rounded 14 px
 if(bd>0.){gl_FragColor=vec4(0.);return;}
 vec2 d=(px-uC)/uR;float LON=mod(degrees(uCen.x)+d.x+180.,360.)-180.,LAT=degrees(uCen.y)-d.y;
 if(abs(LAT)>84.){gl_FragColor=vec4(.055,.094,.133,1.);return;}
 vec3 col;
 col=texture2D(uW,vec2((LON+180.)/360.,(90.-LAT)/180.)).rgb;
 float gw=clamp(min(min(LON-uGB.x,uGB.y-LON),min(LAT-uGB.z,uGB.w-LAT))/5.,0.,1.);                  // the detailed region picture fades into the world picture over 5 degrees: no seam on the flat map
 if(gw>0.)col=mix(col,texture2D(uG,vec2((LON-uGB.x)/(uGB.y-uGB.x),(uGB.w-LAT)/(uGB.w-uGB.z))).rgb,gw);
 float land=smoothstep(0.07,0.0,col.b-col.r);
 /* Jeffrey 1 Dec: the same colours as Our Journeys and the Our History globe: their sand-and-teal pictures as they are (no cool land, no water recolour). */                                              // water recolour: #2B526C at the pixel's own brightness (Design 3a)
 vec3 w=texture2D(uWash,vec2(gl_FragCoord.x/uSize.x,1.-gl_FragCoord.y/uSize.y)).rgb;
 float nz=.6*fbm(vec2(LON,LAT)*.22)+.4*fbm(vec2(LON,LAT)*.9+11.);                                                             // noise fixed to the ground, so edges do not swim as the globe turns
 vec3 e=clamp((w-.14+(nz-.5)*.9)/.38,0.,1.);e=e*e*(3.-2.*e);                                   // ragged, organic edges where the wash thins out
 w=.84*e*(.55+.45*min(vec3(1.),w*1.5))*land*uOn;                                               // stronger where the presence is deeper; clipped to land: water stays clear
 col=mix(col,uX,w.g);col=mix(col,col*.7,w.b*.4);col=mix(col,uI,w.b);   /* Jeffrey 1 Dec: green on top of gold. Bottom to top: Christianity, Islam (the land darkened a little first so the green reads), Judaism */col=mix(col,uJ,w.r*.8);                         // Islam, Christianity, then Judaism on top, a little see-through       // bottom to top: Islam, Christianity, Judaism
 float a=clamp(-bd*uDpr,0.,1.);
 gl_FragColor=vec4(col*a,a);
}`;
let gl,uni={},texReady=0,washTex;const wc=document.createElement('canvas'),wx=wc.getContext('2d');
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
function initGL(){
  const c=$('gl');gl=c.getContext('webgl',{premultipliedAlpha:true,antialias:true});if(!gl)throw new Error('WebGL is not available in this browser.');
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);gl.useProgram(p);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(p,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  for(const n of ['uC','uR','uCen','uW','uG','uGB','uDpr','uSize','uWash','uJ','uX','uI','uOn','uBox'])uni[n]=gl.getUniformLocation(p,n);
  gl.uniform1i(uni.uW,0);gl.uniform1i(uni.uG,1);gl.uniform1i(uni.uWash,2);gl.uniform4f(uni.uGB,-20,80,0,60);
  gl.uniform3fv(uni.uJ,rgb(LAYERS[0].hex));gl.uniform3fv(uni.uX,rgb(LAYERS[1].hex));gl.uniform3fv(uni.uI,rgb(LAYERS[2].hex));
  washTex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  loadTex('images/tex-world.jpg',0,true);loadTex('images/tex-region.jpg',1,false);   // the Our History globe's sand-and-teal pictures, as Our Journeys uses
}
function loadTex(src,unit,wrap,tries){tries=tries||0;const img=new Image();img.onerror=()=>{if(tries<3)setTimeout(()=>loadTex(src,unit,wrap,tries+1),1500*(tries+1));};
  img.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);texReady++;draw();};img.src=src;}
function project(lon,lat){const dx=((lon-view.lon+540)%360+360)%360-180;return{x:view.cx+dx*view.sc,y:view.cy-(lat-view.lat)*view.sc,vis:true};}
const kmPx=km=>view.sc*km/111.32;   // km to screen pixels on the flat map
/* Jeffrey 1 Dec, replacing Design's three rings: all three religions are organic coverage, each place a cluster of soft overlapping
   lobes (the Islamic Rule page's shapes) that melt into one another; depth (level) sets how strong. Judaism sits on top, slightly see-through. */
function rng(n){return()=>{n|=0;n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function lobesFor(a){if(a._lobes)return a._lobes;const r=rng(hash(a.id)),L=[],tilt=r()*Math.PI,wide=.85+r()*.5;
  L.push({dx:0,dy:0,r:.5+r()*.12,sx:1.2+r()*.5,rot:tilt});
  for(let k=0;k<8;k++){const ang=tilt+(k/8)*Math.PI*2+(r()-.5)*.9,d=.35+r()*.6;L.push({dx:Math.cos(ang)*d*wide,dy:Math.sin(ang)*d/wide,r:.26+r()*.36,sx:.6+r()*1.1,rot:r()*Math.PI});}   // eight lobes spread unevenly: no place reads as a circle
  a._lobes=L;return L;}
function lobe(x,y,rad,sx,rot,m,ch){const r=Math.max(2,rad),c=['255,0,0','0,255,0','0,0,255'][ch];wx.save();wx.translate(x,y);wx.rotate(rot);wx.scale(sx,1);
  const g=wx.createRadialGradient(0,0,0,0,0,r);for(const [o,f] of [[0,1],[.45,.85],[.75,.4],[1,0]])g.addColorStop(o,`rgba(${c},${m*f})`);
  wx.fillStyle=g;wx.fillRect(-r,-r,r*2,r*2);wx.restore();}
function drawWash(){
  const c=$('gl'),w=Math.round(c.clientWidth/2),h=Math.round(c.clientHeight/2);if(wc.width!==w||wc.height!==h){wc.width=w;wc.height=h;}
  wx.globalCompositeOperation='source-over';wx.clearRect(0,0,w,h);wx.globalCompositeOperation='lighter';
  for(const L of DATA.layers){const ly=LAYERS.find(x=>x.id===L.id);if(!ly||!on[ly.ch])continue;   // all three are organic coverage (Jeffrey 1 Dec)
    for(const a of L.anchors){const s=stateAt(a,L,year);if(!s)continue;const q=project(a.lon,a.lat);if(!q.vis)continue;
      const km=kmOf(ly.ch,a,s),rad=Math.max(ly.ch===0?3:5,kmPx(km))/2;   // km to half-size canvas px
      if(q.x+rad*4<view.x0||q.x-rad*4>view.x1||q.y+rad*4<view.y0||q.y-rad*4>view.y1)continue;
      const m=WASH_OP*(.45+.55*s.d)*s.al*(ly.ch===0?JEW_OP:1);
      const sp=ly.ch===0?.55:1;for(const l of lobesFor(a))lobe(q.x/2+l.dx*rad*sp,q.y/2+l.dy*rad*sp,l.r*rad*(ly.ch===0?1.1:1.3),l.sx,l.rot,m,ly.ch);   /* Jewish lobes stay close to the city */}}
}
const ARC_H=64;   // room under the map for the timeline
function size(){const st=$('stage'),w=st.clientWidth,h=st.clientHeight,kh=($('keys')?.offsetHeight||0)+8;
  view.x0=0;view.y0=0;view.x1=w;view.y1=Math.max(120,h-kh-ARC_H);view.cx=w/2;view.cy=view.y1/2;}
function minSc(){return Math.max((view.x1-view.x0)/360,(view.y1-view.y0)/168);}   // never smaller than the whole world
function clampView(){view.sc=Math.max(minSc(),Math.min(40,view.sc));const hh=(view.y1-view.y0)/2/view.sc;view.lat=Math.max(-84+hh,Math.min(84-hh,view.lat));view.lon=((view.lon+540)%360)-180;}
function draw(){
  if(!gl||texReady<2||!DATA)return;const c=$('gl'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  size();clampView();drawWash();
  gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uni.uC,view.cx,view.cy);gl.uniform1f(uni.uR,view.sc);gl.uniform2f(uni.uCen,view.lon*D2R,view.lat*D2R);gl.uniform4f(uni.uBox,view.x0,view.y0,view.x1,view.y1);gl.uniform1f(uni.uDpr,dpr);gl.uniform2f(uni.uSize,c.width,c.height);
  gl.uniform3f(uni.uOn,on[0]?1:0,on[1]?1:0,on[2]?1:0);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wc);
  gl.drawArrays(gl.TRIANGLES,0,6);
  drawArc();
}

/* ---------- the timeline under the flat map: a gentle curve, no tick marks, no new marks; labels 2000 BCE, 200, 1898 ---------- */
const NS='http://www.w3.org/2000/svg';
function arcGeo(){const xL=view.x0+28,xR=view.x1-28,yb=view.y1+18;return{xL,xR,yb,sag:16};}
function arcPt(u,off){const g=arcGeo(),x=g.xL+(g.xR-g.xL)*u,y=g.yb+g.sag*(1-(2*u-1)*(2*u-1))+(off||0);return[x,y];}   // dips gently in the middle
function el(n,at,p){const e=document.createElementNS(NS,n);for(const k in at)e.setAttribute(k,at[k]);if(p)p.appendChild(e);return e;}
function arcPath(u0,u1){let d='';const n=Math.max(2,Math.round(64*(u1-u0)));for(let k=0;k<=n;k++){const [x,y]=arcPt(u0+(u1-u0)*k/n);d+=(k?'L':'M')+x.toFixed(1)+','+y.toFixed(1);}return d;}
let arcKey='';
function drawArc(){
  const s=$('arc'),k=[view.x0,view.x1,view.y1].map(Math.round).join(',');
  if(k!==arcKey){arcKey=k;s.innerHTML='';
    el('path',{d:arcPath(0,1),class:'arcHalo'},s);el('path',{d:arcPath(0,1),class:'arcTrack'},s);el('path',{d:arcPath(0,1e-6),class:'arcFill',id:'arcFill'},s);
    for(const y of [T0,200,1898,T1]){const u=y2u(y),[x,yy]=arcPt(u,20);const t=el('text',{x,y:yy,class:'tick','text-anchor':u<.05?'start':u>.95?'end':'middle','dominant-baseline':'middle'},s);t.textContent=y===T1?'Today':yLabel(y);}
    el('path',{d:arcPath(0,1),class:'arcHit',id:'arcHit'},s);el('circle',{r:9,class:'bead',id:'bead'},s);}
  const u=y2u(year),[bx,by]=arcPt(u);$('bead').setAttribute('cx',bx);$('bead').setAttribute('cy',by);$('arcFill').setAttribute('d',arcPath(0,Math.max(1e-6,u)));
}
function uFromPointer(e){const r=$('arc').getBoundingClientRect(),g=arcGeo();return Math.max(0,Math.min(1,(e.clientX-r.left-g.xL)/(g.xR-g.xL)));}

/* ---------- stops, controls ---------- */
function setYear(y){year=Math.max(T0,Math.min(T1,y));
  $('year').innerHTML=year<0?Math.round(-year)+'<span>BCE</span>':String(Math.round(year));
  const ty=glide&&target!==null?target:year;$('back').disabled=ty<=STOPS[0]+.5;$('next').disabled=ty>=STOPS[STOPS.length-1]-.5;
  $('arcSlider').setAttribute('aria-valuenow',Math.round(year));$('arcSlider').setAttribute('aria-valuetext',yLabel(year));
  draw();}
function pause(){if(timer){cancelAnimationFrame(timer);timer=null;}run=null;$('play').setAttribute('aria-pressed','false');$('playLbl').textContent='Play';$('playIco').setAttribute('d','M3.5,1.5 L13.5,8 L3.5,14.5 Z');}
let glide=null;
function glideTo(y){pause();if(glide)cancelAnimationFrame(glide);const y0=year,u0=y2u(y0),u1=y2u(y),t0=performance.now(),ms=matchMedia('(prefers-reduced-motion: reduce)').matches?0:600;   // Back and Next glide the handle 0.6 s
  const f=t=>{const k=ms?Math.min(1,(t-t0)/ms):1;setYear(u2y(u0+(u1-u0)*ease(k)));if(k<1)glide=requestAnimationFrame(f);else{glide=null;setYear(y);}};glide=requestAnimationFrame(f);}
let target=null;
function step(d){const from=glide&&target!==null?target:year;let j;if(d>0)j=STOPS.findIndex(s=>s>from+.5);else{j=-1;for(let k=0;k<STOPS.length;k++)if(STOPS[k]<from-.5)j=k;}if(j>=0&&j<STOPS.length){target=STOPS[j];glideTo(STOPS[j]);}}   // quick presses keep stepping from where the handle is going
/* Play (Jeffrey 1 Dec: smooth, no pauses): one continuous run from here to today. It speeds up gently at the start and slows gently at the end;
   in between the handle moves at an even pace through every stop without stopping. */
let run=null;
function prof(k,r){if(k<r)return k*k/(2*r*(1-r));if(k>1-r)return 1-(1-k)*(1-k)/(2*r*(1-r));return (k-r/2)/(1-r);}   // gentle start and end, even pace between
function tick(t){if(!run)run={u0:y2u(year),t0:t,dur:Math.max(4000,TRAVEL_MS*(1-y2u(year)))};
  const k=Math.min(1,(t-run.t0)/run.dur),r=Math.min(.12,1600/run.dur);setYear(u2y(run.u0+(1-run.u0)*prof(k,r)));
  if(k>=1){run=null;pause();return;}timer=requestAnimationFrame(tick);}
function play(){if(timer){pause();return;}if(glide){cancelAnimationFrame(glide);glide=null;}if(year>=T1-.5)setYear(STOPS[0]);
  auto=true;run=null;$('play').setAttribute('aria-pressed','true');$('playLbl').textContent='Pause';$('playIco').setAttribute('d','M3.5,2 H6.5 V14 H3.5 Z M9.5,2 H12.5 V14 H9.5 Z');
  timer=requestAnimationFrame(tick);}

/* Camera (Jeffrey 1 Dec: zoom in and out and around). Two frames for every stretch between stops:
   the overview frames everything on the map at that year; the focus frames only what is new or growing in that stretch.
   During Play the camera swings in toward the focus in the middle of each stretch and back out to the overview at each stop,
   turning the globe as it goes. Not playing: it rests on the overview. It eases toward its target every frame.
   Dragging or zooming by hand hands the camera to the visitor until Play, Back, Next or the timeline is used. */
let auto=true;const camCache=new Map(),OVER_MAX=16,FOCUS_MAX=22;   // pixels per degree: how far the overview and the focus may zoom in
function ptsAt(y){const pts=[];for(const L of DATA.layers){const ly=LAYERS.find(x=>x.id===L.id);if(!ly||!on[ly.ch])continue;
  for(const a of L.anchors){const st=stateAt(a,L,y);if(st&&st.al>.3)pts.push({lon:a.lon,lat:a.lat,km:kmOf(ly.ch,a,st)});}}return pts;}
function fitPts(pts,maxSc){
  if(!pts.length)return null;
  const lons=pts.map(p=>p.lon).sort((a,b)=>a-b);let gap=0,gi=0;for(let i=0;i<lons.length;i++){const g=(i?lons[i]-lons[i-1]:lons[0]+360-lons[lons.length-1]);if(g>gap){gap=g;gi=i;}}
  const spanX=360-gap,lon=((lons[gi]+spanX/2+540)%360)-180;   // the narrowest stretch of longitude that holds every place
  const la=pts.map(p=>p.lat),lat0=Math.min(...la),lat1=Math.max(...la),pad=Math.max(...pts.map(p=>p.km))/111.32*.8+3;
  const w=view.x1-view.x0,h=view.y1-view.y0,sc=Math.max(minSc(),Math.min(maxSc,w/(spanX+2*pad),h/(lat1-lat0+2*pad)));
  return{lon,lat:(lat0+lat1)/2,sc};}
function cached(k,f){const key=k+'|'+on.join()+'|'+Math.round(view.x1)+'x'+Math.round(view.y1);if(!camCache.has(key)){if(camCache.size>400)camCache.clear();camCache.set(key,f());}return camCache.get(key);}
const overviewAt=y=>cached('o'+Math.round(y/5)*5,()=>fitPts(ptsAt(Math.round(y/5)*5),OVER_MAX));
function focusFor(i){return cached('f'+i,()=>{const y0=STOPS[i],y1=STOPS[i+1],pts=[];
  for(const L of DATA.layers){const ly=LAYERS.find(x=>x.id===L.id);if(!ly||!on[ly.ch])continue;
    for(const a of L.anchors){const A=a.e[y0],B=a.e[y1];if(!Array.isArray(B))continue;if(!Array.isArray(A)||B[0]>A[0]||B[1]>A[1])pts.push({lon:a.lon,lat:a.lat,km:ly.ch===0?JEW_KM(B[1]):B[0]});}}
  return fitPts(pts,FOCUS_MAX);});}
function camTarget(){
  const o=overviewAt(year);if(!o||!timer)return o;
  let i=-1;for(let k=0;k<STOPS.length-1;k++)if(year>=STOPS[k]&&year<STOPS[k+1])i=k;if(i<0)return o;
  const f=focusFor(i);if(!f||f.sc<=o.sc*1.15)return o;
  const k=(y2u(year)-y2u(STOPS[i]))/(y2u(STOPS[i+1])-y2u(STOPS[i])),b=Math.pow(Math.sin(Math.PI*Math.max(0,Math.min(1,k))),1.2)*.85;   // in toward the change mid-stretch, back out at each stop
  const dl=((f.lon-o.lon+540)%360)-180;return{lon:((o.lon+dl*b+540)%360)-180,lat:o.lat+(f.lat-o.lat)*b,sc:o.sc*Math.pow(f.sc/o.sc,b)};}
let lastF=0;
function frame(t){const dt=Math.min(.1,(t-(lastF||t))/1000);lastF=t;
  if(auto&&DATA&&view.x1){const g=camTarget();if(g){const k=matchMedia('(prefers-reduced-motion: reduce)').matches?1:1-Math.exp(-dt*1.4);
    const dl=((g.lon-view.lon+540)%360)-180,nl=view.lon+dl*k,nla=view.lat+(g.lat-view.lat)*k,ns=view.sc*Math.pow(g.sc/view.sc,k);
    if(Math.abs(dl)*k+Math.abs(nla-view.lat)+Math.abs(Math.log(ns/view.sc))*40>.002){view.lon=((nl+540)%360)-180;view.lat=nla;view.sc=ns;draw();}}}
  requestAnimationFrame(frame);}
function wire(){
  $('back').addEventListener('click',()=>{auto=true;step(-1);});$('next').addEventListener('click',()=>{auto=true;step(1);});$('play').addEventListener('click',play);
  const s=$('arc');s.addEventListener('pointerdown',e=>{if(!e.target.closest('#arcHit,#bead'))return;e.preventDefault();pause();auto=true;dragging=true;s.setPointerCapture(e.pointerId);setYear(u2y(uFromPointer(e)));});
  s.addEventListener('pointermove',e=>{if(dragging)setYear(u2y(uFromPointer(e)));});
  const up=()=>{dragging=false;};s.addEventListener('pointerup',up);s.addEventListener('pointercancel',up);
  $('arcSlider').addEventListener('keydown',e=>{let n=null;if(e.key==='ArrowRight'||e.key==='ArrowUp')n=year+(e.shiftKey?25:1);if(e.key==='ArrowLeft'||e.key==='ArrowDown')n=year-(e.shiftKey?25:1);if(e.key==='PageUp'){e.preventDefault();step(1);return;}if(e.key==='PageDown'){e.preventDefault();step(-1);return;}if(e.key==='Home')n=T0;if(e.key==='End')n=T1;if(n!==null){e.preventDefault();pause();setYear(n);}});
  document.querySelectorAll('#keys [data-ch]').forEach(b=>b.addEventListener('click',()=>{const ch=+b.dataset.ch;on[ch]=!on[ch];b.setAttribute('aria-pressed',on[ch]?'true':'false');draw();}));
  const cv=$('gl'),ptrs=new Map();let pinch=0;
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});pinch=0;pause();});
  cv.addEventListener('pointermove',e=>{const p=ptrs.get(e.pointerId);if(!p)return;auto=false;
    if(ptrs.size===1){view.lon-=(e.clientX-p.x)/view.sc;view.lat+=(e.clientY-p.y)/view.sc;p.x=e.clientX;p.y=e.clientY;}
    else{p.x=e.clientX;p.y=e.clientY;const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)view.sc*=d/pinch;pinch=d;}
    draw();});
  const up2=e=>{ptrs.delete(e.pointerId);pinch=0;};cv.addEventListener('pointerup',up2);cv.addEventListener('pointercancel',up2);
  cv.addEventListener('wheel',e=>{e.preventDefault();auto=false;view.sc*=e.deltaY<0?1.1:1/1.1;draw();},{passive:false});
  window.addEventListener('resize',()=>{arcKey='';draw();});
  if(window.OJJShare)OJJShare.attach($('shareSlot'),{kind:'religions',label:false,getTitle:()=>'The Growth of Religion | Our Jewish Journey',getUrl:()=>location.origin+location.pathname});
}
/* INTERIM (Jeffrey 1 Dec, "a"): until Dataset fills the gaps in Islam Presence (North Africa first), the Islam layer is drawn from the
   Islamic Rule page's data (data/haze.json, the LOCKED Islam Haze Anchors: 77 regional places, waves 600 to 2020). In that file a 0 before a
   place's first wave means "not yet" (no row); a 0 after it means the place ended (level 0, it shrinks away). Remove this when Islam Presence is filled. */
async function useRuleIslam(){
  try{const r=await fetch('data/haze.json');if(!r.ok)return;const h=await r.json();const years=h.snapshots.map(x=>x.year);
    const anchors=h.anchors.map(a=>{const s={};let on=false;let last=0;a.s.forEach((v,i)=>{if(v[1]>0){s[years[i]]=[v[0],v[1]];on=true;last=v[0];}else if(on){s[years[i]]=[last,0];on=false;}});   // each end is a level 0; a place that comes back starts again
      return{id:'HZ-'+a.id,name:a.name,lat:a.lat,lon:a.lon,s};}).filter(a=>Object.keys(a.s).length);
    const i=DATA.layers.findIndex(L=>L.id==='islam');if(i>=0)DATA.layers[i]={id:'islam',name:'Islam',years,anchors,source:'data/haze.json (interim)'};
  }catch(e){console.warn('Islamic Rule data not loaded; Islam Presence kept',e);}
}
(async()=>{
  try{
    const r=await fetch('data/religions.json');if(!r.ok)throw new Error('Could not load data/religions.json');DATA=await r.json();
    if(!Array.isArray(DATA.layers)||DATA.layers.length!==3)throw new Error('data/religions.json needs three layers');
    STOPS=[...new Set(DATA.layers.flatMap(L=>L.years))];   // Back / Next stops come from religions.json (Jewish, Christian and Islam Presence years)
    await useRuleIslam();
    DATA.layers.forEach(prepare);STOPS=STOPS.filter(y=>y<=T1).sort((a,b)=>a-b);buildKnots();
    if($('version'))$('version').textContent=window.SITE_FOOTER||'';
    initGL();wire();setYear(STOPS[0]);size();{const g=camTarget();if(g){view.lon=g.lon;view.lat=g.lat;view.sc=g.sc;}}requestAnimationFrame(frame);   // the page opens at the first stop, framed
  }catch(e){const m=$('error');if(m){m.hidden=false;m.textContent='This page could not load: '+e.message;}}
})();
