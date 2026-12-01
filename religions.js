'use strict';
/* 3.8.0 Religions page ("The Growth of Religion"): Judaism, Christianity and Islam as soft layers on the globe, one shared timeline.
   Spec: Design's section 3 (19 Nov) with Design to Build, 30 Nov, on top:
   * Data: data/religions.json (tools/sheet-to-religions.py): LOCKED anchors only, snapshot years up to 1932.
   * Levels 5 / 3 / 1 come with their own radius (600 / 300 / 150 km); depth = level / 5. Level 0 = ended: keeps its size and shrinks away.
   * Between data years each piece grows, shrinks, deepens and fades. A year with no row shows nothing; nothing is carried forward. After the last data year the layer holds to 1932.
   * Each piece is three soft rings (outer, middle, core), clipped to land; water stays clear. No borders, no outlines, no labels.
   * Colours: Judaism #0038B8, Christianity #E8B923 (one gold layer), Islam #4E7048. Stack, bottom to top: Islam, Christianity, Judaism.
   * Back and Next step from one data year to the next; Play runs forward and holds on each. Dragging or Back / Next pause Play.
   The globe shader is copied from haze.js (cool land), with Design's water recolour added. haze.js itself is untouched. */
const $=id=>document.getElementById(id);
const D2R=Math.PI/180;
const LAYERS=[   // channel in the wash texture: r = Judaism, g = Christianity, b = Islam
  {id:'judaism',name:'Judaism',hex:'#0038B8',ch:0},
  {id:'christianity',name:'Christianity',hex:'#E8B923',ch:1},
  {id:'islam',name:'Islam',hex:'#4E7048',ch:2},
];
const WASH_OP=.5;           // wash strength for Christianity and Islam (Build's starting value, to tune with Jeffrey)
const HOLD_MS=3000,TRAVEL_MS=26000;   // PROPOSED pace: 3 s on each stop, 26 s of travel end to end (Design proposed 5 s and 40 s for fewer stops; Jeffrey and Build set the real timing)
const T0=-2000,T1=1932;      // timeline ends at 1932 (standing rule); arc labels 2000 BCE, 200, 1898
let DATA=null,STOPS=[],year=0,timer=null,last=0,holdUntil=0,dragging=false;
const on=[true,true,true];
const view={lon:28,lat:33,deg:82,R:0,cx:0,cy:0};

/* ---------- year <-> arc position: every gap between stops gets the same room; the long run-in before the first stop and the run-out after the last get less ---------- */
let KN=[],KW=[];
function buildKnots(){KN=[T0,...STOPS,T1];KW=KN.slice(1).map((_,i)=>i===0||i===KN.length-2?.45:1);const s=KW.reduce((a,b)=>a+b,0);KW=KW.map(w=>w/s);}
function u2y(u){let acc=0;for(let i=0;i<KW.length;i++){if(u<=acc+KW[i]||i===KW.length-1){const t=Math.max(0,Math.min(1,(u-acc)/KW[i]));return KN[i]+(KN[i+1]-KN[i])*t;}acc+=KW[i];}return T1;}
function y2u(y){let acc=0;for(let i=0;i<KW.length;i++){if(y<=KN[i+1]||i===KW.length-1){const t=Math.max(0,Math.min(1,(y-KN[i])/(KN[i+1]-KN[i])));return acc+KW[i]*t;}acc+=KW[i];}return 1;}
const yLabel=y=>{y=Math.round(y);return y<0?(-y)+' BCE':String(y);};

/* ---------- one anchor at one year ---------- */
const ease=t=>t*t*(3-2*t);
function stateAt(a,L,y){
  const Y=L.years;if(!Y.length||y<Y[0])return null;
  if(y>=Y[Y.length-1]){const s=a.s[Y[Y.length-1]];return s&&s[1]>0?{km:s[0],d:s[1]/5,al:1}:null;}   // hold the last data year to 1932
  let i=0;while(i<Y.length-2&&y>=Y[i+1])i++;
  const A=a.s[Y[i]],B=a.s[Y[i+1]],t=ease((y-Y[i])/(Y[i+1]-Y[i]));
  const a1=A&&A[1]>0,b1=B&&B[1]>0;
  if(a1&&b1)return{km:A[0]+(B[0]-A[0])*t,d:(A[1]+(B[1]-A[1])*t)/5,al:1};   // grows or shrinks, deepens or thins
  if(a1&&B&&B[1]===0)return{km:A[0]*(1-t),d:A[1]/5,al:1-t*.6};             // level 0: ended, keeps its size and shrinks away
  if(a1)return{km:A[0],d:A[1]/5,al:1-t};                                     // the next data year has no row: it fades out, never carried forward
  if(b1)return{km:B[0]*(.35+.65*t),d:B[1]/5,al:t};                           // appears: grows in and fades up
  return null;
}

/* ---------- globe ---------- */
const VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS=`precision highp float;
uniform vec2 uC;uniform float uR;uniform vec2 uCen;uniform float uK;uniform sampler2D uW;uniform sampler2D uG;uniform vec4 uGB;uniform float uDpr;uniform vec2 uSize;uniform sampler2D uWash;
uniform vec3 uJ;uniform vec3 uX;uniform vec3 uI;uniform vec3 uOn;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){return .5*vn(p)+.27*vn(p*2.03+7.1)+.15*vn(p*4.1+3.7)+.08*vn(p*8.3+1.3);}
void main(){
 vec2 px=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)/uDpr;
 vec2 d=(px-uC)/uR;float r=length(d);
 if(r>1.0){gl_FragColor=vec4(0.);return;}
 float dp=asin(min(r,1.0));float del=dp/uK;float th=atan(d.x,-d.y);
 float p0=uCen.y,l0=uCen.x;
 float lat=asin(sin(p0)*cos(del)+cos(p0)*sin(del)*cos(th));
 float lon=l0+atan(sin(th)*sin(del)*cos(p0),cos(del)-sin(p0)*sin(lat));
 float LON=mod(degrees(lon)+180.,360.)-180.,LAT=degrees(lat);
 vec3 col;
 if(LON>=uGB.x&&LON<=uGB.y&&LAT>=uGB.z&&LAT<=uGB.w){col=texture2D(uG,vec2((LON-uGB.x)/(uGB.y-uGB.x),(uGB.w-LAT)/(uGB.w-uGB.z))).rgb;}
 else{col=texture2D(uW,vec2((LON+180.)/360.,(90.-LAT)/180.)).rgb;}
 float land=smoothstep(0.07,0.0,col.b-col.r);
 float lum=dot(col,vec3(.3,.59,.11));
 vec3 sea=vec3(.169,.322,.424)*(lum/.2866);                                              // water recolour: #2B526C at the pixel's own brightness (Design 3a)
 col=mix(col,vec3(lum),land*.32);col*=mix(vec3(1.),vec3(.96,.99,1.02),land);             // cool land: 32 percent toward grey, then x0.96, x0.99, x1.02
 col=mix(clamp(sea,0.,1.),col,land);
 vec3 w=texture2D(uWash,vec2(gl_FragCoord.x/uSize.x,1.-gl_FragCoord.y/uSize.y)).rgb;
 float nz=.6*fbm(vec2(LON,LAT)*.22)+.4*fbm(vec2(LON,LAT)*.9+11.);                                                             // noise fixed to the ground, so edges do not swim as the globe turns
 vec3 e=clamp((w-.14+(nz-.5)*.9)/.38,0.,1.);e=e*e*(3.-2.*e);                                   // ragged, organic edges where the wash thins out
 w=.84*e*(.55+.45*min(vec3(1.),w*1.5))*land*uOn;                                               // stronger where the presence is deeper; clipped to land: water stays clear
 col=mix(col,col*.62,w.b*.55);col=mix(col,uI,w.b);   /* Islam: the land is darkened under the green first, so the green reads on pale green-grey land */col=mix(col,uX,w.g);                                                 // Islam, then Christianity; Judaism is drawn as points on top       // bottom to top: Islam, Christianity, Judaism
 vec3 n=vec3(d.x,-d.y,sqrt(max(0.,1.-r*r)));vec3 L=normalize(vec3(-.45,.55,.75));
 col*=(.62+.48*max(dot(n,L),0.))*(1.-.55*pow(r,3.2));
 col+=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),24.)*.10;
 float a=clamp((1.-r)*uR*uDpr,0.,1.);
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
  for(const n of ['uC','uR','uCen','uK','uW','uG','uGB','uDpr','uSize','uWash','uJ','uX','uI','uOn'])uni[n]=gl.getUniformLocation(p,n);
  gl.uniform1i(uni.uW,0);gl.uniform1i(uni.uG,1);gl.uniform1i(uni.uWash,2);gl.uniform4f(uni.uGB,-20,80,0,60);
  gl.uniform3fv(uni.uJ,rgb(LAYERS[0].hex));gl.uniform3fv(uni.uX,rgb(LAYERS[1].hex));gl.uniform3fv(uni.uI,rgb(LAYERS[2].hex));
  washTex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  loadTex('images/m1/tex-world.jpg',0,true);loadTex('images/m1/tex-region.jpg',1,false);
}
function loadTex(src,unit,wrap,tries){tries=tries||0;const img=new Image();img.onerror=()=>{if(tries<3)setTimeout(()=>loadTex(src,unit,wrap,tries+1),1500*(tries+1));};
  img.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);texReady++;draw();};img.src=src;}
function project(lon,lat){
  const l0=view.lon*D2R,p0=view.lat*D2R,l=lon*D2R,p=lat*D2R;
  const cosd=Math.sin(p0)*Math.sin(p)+Math.cos(p0)*Math.cos(p)*Math.cos(l-l0);
  const d=Math.acos(Math.max(-1,Math.min(1,cosd)));
  const th=Math.atan2(Math.sin(l-l0)*Math.cos(p),Math.cos(p0)*Math.sin(p)-Math.sin(p0)*Math.cos(p)*Math.cos(l-l0));
  const dp=d*90/view.deg,r=Math.sin(Math.min(dp,Math.PI/2));
  return {x:view.cx+view.R*r*Math.sin(th),y:view.cy-view.R*r*Math.cos(th),vis:dp<Math.PI/2};
}
/* Jeffrey 1 Dec (1a, 2a), replacing Design's three rings: Christianity and Islam are broad, organic washes, each place a cluster of soft
   overlapping lobes (the Islamic Rule page's shapes) that melt into one another; depth (level) sets how strong. Judaism is drawn as small
   blue points on top (drawPoints), so Jewish communities read as minorities living inside Christian and Muslim lands, not as equal areas. */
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
  for(const L of DATA.layers){const ly=LAYERS.find(x=>x.id===L.id);if(!ly||ly.ch===0||!on[ly.ch])continue;   // Judaism is drawn as points, not a wash
    for(const a of L.anchors){const s=stateAt(a,L,year);if(!s)continue;const q=project(a.lon,a.lat);if(!q.vis)continue;
      const rad=Math.max(10,view.R*Math.sin(Math.min(Math.PI/2,s.km/6371*90/view.deg)))/2;   // km to half-size canvas px
      const m=WASH_OP*(.45+.55*s.d)*s.al;
      for(const l of lobesFor(a))lobe(q.x/2+l.dx*rad,q.y/2+l.dy*rad,l.r*rad*1.3,l.sx,l.rot,m,ly.ch);}}
}
/* Jewish communities: small points, sized by level (5, 3, 1) and always far smaller than the washes; they grow in and fade out with the data */
const PT={5:4.6,3:3.4,1:2.4};   // small: a community, not an area
function drawPoints(){
  const c=$('ov'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);if(!on[0])return;
  const L=DATA.layers.find(l=>l.id==='judaism');if(!L)return;const k=Math.max(.8,Math.min(1.5,view.R/320));
  for(const a of L.anchors){const s=stateAt(a,L,year);if(!s)continue;const q=project(a.lon,a.lat);if(!q.vis)continue;
    const lv=s.d*5,base=lv>=3?PT[3]+(PT[5]-PT[3])*(lv-3)/2:PT[1]+(PT[3]-PT[1])*(lv-1)/2;a._mk=a._mk||Math.max(...Object.values(a.s).map(v=>v[0]));const r=base*k*Math.max(.25,Math.min(1,s.km/a._mk*1.4));   // size by level; shrinks with the piece when it ends
    x.globalAlpha=Math.max(0,Math.min(1,s.al));
    x.beginPath();x.arc(q.x,q.y,Math.max(1.5,r)+1.1,0,Math.PI*2);x.fillStyle='rgba(246,235,214,.7)';x.fill();   // thin cream halo so the blue reads on any colour
    x.beginPath();x.arc(q.x,q.y,Math.max(1.5,r),0,Math.PI*2);x.fillStyle='#0038B8';x.fill();}
  x.globalAlpha=1;}
function size(){const st=$('stage'),w=st.clientWidth,h=st.clientHeight,kh=($('keys')?.offsetHeight||0)+10;
  view.R=Math.max(80,Math.min(w*.42,(h-kh)*.40));view.cx=w/2;view.cy=Math.max(view.R+12,(h-kh)*.45);}
function draw(){
  if(!gl||texReady<2||!DATA)return;const c=$('gl'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  size();drawWash();
  gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uni.uC,view.cx,view.cy);gl.uniform1f(uni.uR,view.R);gl.uniform2f(uni.uCen,view.lon*D2R,view.lat*D2R);gl.uniform1f(uni.uK,90/view.deg);gl.uniform1f(uni.uDpr,dpr);gl.uniform2f(uni.uSize,c.width,c.height);
  gl.uniform3f(uni.uOn,on[0]?1:0,on[1]?1:0,on[2]?1:0);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wc);
  gl.drawArrays(gl.TRIANGLES,0,6);
  drawPoints();drawArc();
}

/* ---------- the arc under the globe: no tick marks, no new marks; labels 2000 BCE, 200, 1898 ---------- */
const NS='http://www.w3.org/2000/svg';
const ARC={a0:156*D2R,a1:24*D2R};   // from lower left, round the bottom, to lower right
function arcR(){return view.R*1.1;}
function arcPt(u,off){const a=ARC.a0+(ARC.a1-ARC.a0)*u,r=arcR()+(off||0);return [view.cx+r*Math.cos(a),view.cy+r*Math.sin(a)];}
function el(n,at,p){const e=document.createElementNS(NS,n);for(const k in at)e.setAttribute(k,at[k]);if(p)p.appendChild(e);return e;}
function arcPath(u0,u1){const [x0,y0]=arcPt(u0),[x1,y1]=arcPt(u1),r=arcR(),large=Math.abs(ARC.a1-ARC.a0)*(u1-u0)>Math.PI?1:0;return `M${x0},${y0}A${r},${r} 0 ${large} 0 ${x1},${y1}`;}
let arcKey='';
function drawArc(){
  const s=$('arc'),k=[view.cx,view.cy,view.R].map(Math.round).join(',');
  if(k!==arcKey){arcKey=k;s.innerHTML='';
    el('path',{d:arcPath(0,1),class:'arcHalo'},s);el('path',{d:arcPath(0,1),class:'arcTrack'},s);el('path',{d:arcPath(0,1e-6),class:'arcFill',id:'arcFill'},s);
    for(const y of [T0,200,1898]){const u=y2u(y),[x,yy]=arcPt(u,-22),a=ARC.a0+(ARC.a1-ARC.a0)*u;const t=el('text',{x,y:yy,class:'tick','text-anchor':Math.cos(a)<-.3?'start':Math.cos(a)>.3?'end':'middle','dominant-baseline':'middle'},s);t.textContent=yLabel(y);}   // labels sit inside the arc
    el('path',{d:arcPath(0,1),class:'arcHit',id:'arcHit'},s);el('circle',{r:9,class:'bead',id:'bead'},s);}
  const u=y2u(year),[bx,by]=arcPt(u);$('bead').setAttribute('cx',bx);$('bead').setAttribute('cy',by);$('arcFill').setAttribute('d',arcPath(0,Math.max(1e-6,u)));
}
function uFromPointer(e){const r=$('arc').getBoundingClientRect(),x=e.clientX-r.left-view.cx,y=e.clientY-r.top-view.cy;let a=Math.atan2(y,x);if(a<-Math.PI/2)a+=2*Math.PI;return Math.max(0,Math.min(1,(a-ARC.a0)/(ARC.a1-ARC.a0)));}

/* ---------- stops, controls ---------- */
function setYear(y){year=Math.max(T0,Math.min(T1,y));
  $('year').innerHTML=year<0?Math.round(-year)+'<span>BCE</span>':String(Math.round(year));
  const ty=glide&&target!==null?target:year;$('back').disabled=ty<=STOPS[0]+.5;$('next').disabled=ty>=STOPS[STOPS.length-1]-.5;
  $('arcSlider').setAttribute('aria-valuenow',Math.round(year));$('arcSlider').setAttribute('aria-valuetext',yLabel(year));
  draw();}
function pause(){if(timer){cancelAnimationFrame(timer);timer=null;}$('play').setAttribute('aria-pressed','false');$('playLbl').textContent='Play';$('playIco').setAttribute('d','M3.5,1.5 L13.5,8 L3.5,14.5 Z');}
let glide=null;
function glideTo(y){pause();if(glide)cancelAnimationFrame(glide);const y0=year,u0=y2u(y0),u1=y2u(y),t0=performance.now(),ms=matchMedia('(prefers-reduced-motion: reduce)').matches?0:600;   // Back and Next glide the handle 0.6 s
  const f=t=>{const k=ms?Math.min(1,(t-t0)/ms):1;setYear(u2y(u0+(u1-u0)*ease(k)));if(k<1)glide=requestAnimationFrame(f);else{glide=null;setYear(y);}};glide=requestAnimationFrame(f);}
let target=null;
function step(d){const from=glide&&target!==null?target:year;let j;if(d>0)j=STOPS.findIndex(s=>s>from+.5);else{j=-1;for(let k=0;k<STOPS.length;k++)if(STOPS[k]<from-.5)j=k;}if(j>=0&&j<STOPS.length){target=STOPS[j];glideTo(STOPS[j]);}}   // quick presses keep stepping from where the handle is going
/* Play (Jeffrey 1 Dec: smooth transitions): the handle eases out of each stop and eases into the next, holds there to read, then moves on.
   A gap gets travel time in proportion to its room on the arc (never under 1.6 s). */
let seg=null;
function nextStop(){const n=STOPS.find(s=>s>year+.5);return n===undefined?T1:n;}
function startSeg(t){const to=nextStop();seg={u0:y2u(year),u1:y2u(to),to,t0:t,dur:Math.max(1600,(y2u(to)-y2u(year))*TRAVEL_MS)};}
function tick(t){
  if(t<holdUntil){timer=requestAnimationFrame(tick);return;}
  if(!seg)startSeg(t);
  const k=Math.min(1,(t-seg.t0)/seg.dur),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;   // ease in and out
  setYear(u2y(seg.u0+(seg.u1-seg.u0)*e));
  if(k>=1){setYear(seg.to);const done=seg.to>=T1-.5;seg=null;if(done){pause();return;}holdUntil=t+HOLD_MS;}
  timer=requestAnimationFrame(tick);}
function play(){if(timer){pause();return;}if(glide){cancelAnimationFrame(glide);glide=null;}if(year>=T1-.5)setYear(STOPS[0]);
  auto=true;seg=null;$('play').setAttribute('aria-pressed','true');$('playLbl').textContent='Pause';$('playIco').setAttribute('d','M3.5,2 H6.5 V14 H3.5 Z M9.5,2 H12.5 V14 H9.5 Z');
  const t=performance.now();holdUntil=STOPS.some(s=>Math.abs(s-year)<.5)?t+1200:0;timer=requestAnimationFrame(tick);}

/* Follow camera (Jeffrey 1 Dec: zoom when appropriate and able): the globe turns and zooms to frame what is on the map at this year,
   tight when the spread is small (the early Jewish years round the Land of Israel), wide when it covers several continents.
   It eases toward its target every frame. Dragging or zooming by hand hands the camera to the visitor until Play, Back, Next or the timeline is used. */
let auto=true,camKey='',camG=null;
const MIN_DEG=24,MAX_DEG=88;
function camTarget(){
  const key=Math.round(year)+'|'+on.join()+'|'+Math.round(view.R);if(key===camKey)return camG;camKey=key;
  const pts=[];for(const L of DATA.layers){const ly=LAYERS.find(x=>x.id===L.id);if(!ly||!on[ly.ch])continue;
    for(const a of L.anchors){const st=stateAt(a,L,year);if(st&&st.al>.3)pts.push({lon:a.lon,lat:a.lat,km:ly.ch===0?0:st.km});}}
  if(!pts.length){camG=null;return null;}
  const lons=pts.map(p=>p.lon).sort((a,b)=>a-b);let gap=0,gi=0;for(let i=0;i<lons.length;i++){const g=(i?lons[i]-lons[i-1]:lons[0]+360-lons[lons.length-1]);if(g>gap){gap=g;gi=i;}}
  const w0=lons[gi],span=(360-gap),lon=((w0+span/2+540)%360)-180;   // the narrowest stretch of longitude that holds every place
  const la=pts.map(p=>p.lat),lat=Math.max(-50,Math.min(62,(Math.min(...la)+Math.max(...la))/2));
  const sv={lon:view.lon,lat:view.lat,deg:view.deg},st=$('stage'),w=st.clientWidth,h=st.clientHeight,kh=($('keys')?.offsetHeight||0)+10;let deg=MAX_DEG;
  view.lon=lon;view.lat=lat;
  for(let d=MIN_DEG;d<=MAX_DEG;d+=2){view.deg=d;let ok=true;
    for(const p of pts){const q=project(p.lon,p.lat);const rpx=p.km?view.R*Math.sin(Math.min(Math.PI/2,p.km/6371*90/d))*.6:8;
      if(!q.vis||q.x-rpx<view.cx-view.R*.92||q.x+rpx>view.cx+view.R*.92||q.y-rpx<view.cy-view.R*.92||q.y+rpx>view.cy+view.R*.92){ok=false;break;}}
    if(ok){deg=d;break;}}
  view.lon=sv.lon;view.lat=sv.lat;view.deg=sv.deg;
  camG={lon,lat,deg};return camG;}
let lastF=0;
function frame(t){const dt=Math.min(.1,(t-(lastF||t))/1000);lastF=t;
  if(auto&&DATA&&view.R){const g=camTarget();if(g){const k=matchMedia('(prefers-reduced-motion: reduce)').matches?1:1-Math.exp(-dt*1.6);
    const dl=((g.lon-view.lon+540)%360)-180,nl=view.lon+dl*k,nla=view.lat+(g.lat-view.lat)*k,nd=view.deg+(g.deg-view.deg)*k;
    if(Math.abs(dl)*k+Math.abs(nla-view.lat)+Math.abs(nd-view.deg)>.002){view.lon=((nl+540)%360)-180;view.lat=nla;view.deg=nd;draw();}}}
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
    if(ptrs.size===1){const dpp=1/(view.R*90/view.deg)/D2R;view.lon-=(e.clientX-p.x)*dpp/Math.max(.2,Math.cos(view.lat*D2R));view.lat=Math.max(-70,Math.min(80,view.lat+(e.clientY-p.y)*dpp));p.x=e.clientX;p.y=e.clientY;}
    else{p.x=e.clientX;p.y=e.clientY;const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)view.deg=Math.max(14,Math.min(88,view.deg*pinch/d));pinch=d;}
    draw();});
  const up2=e=>{ptrs.delete(e.pointerId);pinch=0;};cv.addEventListener('pointerup',up2);cv.addEventListener('pointercancel',up2);
  cv.addEventListener('wheel',e=>{e.preventDefault();auto=false;view.deg=Math.max(14,Math.min(88,view.deg*(e.deltaY<0?1/1.1:1.1)));draw();},{passive:false});
  window.addEventListener('resize',()=>{arcKey='';draw();});
  if(window.OJJShare)OJJShare.attach($('shareSlot'),{kind:'religions',label:false,getTitle:()=>'The Growth of Religion | Our Jewish Journey',getUrl:()=>location.origin+location.pathname});
}
(async()=>{
  try{
    const r=await fetch('data/religions.json');if(!r.ok)throw new Error('Could not load data/religions.json');DATA=await r.json();
    if(!Array.isArray(DATA.layers)||DATA.layers.length!==3)throw new Error('data/religions.json needs three layers');
    STOPS=[...new Set(DATA.layers.flatMap(L=>L.years))].filter(y=>y<=T1).sort((a,b)=>a-b);buildKnots();
    if($('version'))$('version').textContent=window.SITE_FOOTER||'';
    initGL();wire();setYear(STOPS[0]);size();{const g=camTarget();if(g){view.lon=g.lon;view.lat=g.lat;view.deg=g.deg;}}requestAnimationFrame(frame);   // the page opens at the first stop, framed
  }catch(e){const m=$('error');if(m){m.hidden=false;m.textContent='This page could not load: '+e.message;}}
})();
