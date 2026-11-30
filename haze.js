'use strict';
/* F-021 "Islamic Conquest": the spread of Muslim rule as a soft haze on a globe, one wave at a time.
   Data: data/haze.json (written by tools/sheet-to-haze.py once Dataset's anchor table and wave cards are signed off; until then a MOCK file).
   Look (Jeffrey, 2026-10-31): haze colour E (moss green, provisional), cool land, punchy edge, organic shapes, camera follows the haze.
   The slider position is a wave index (0 to n-1) so every wave gets the same room; the year readout is interpolated between wave years. */
const $=id=>document.getElementById(id);
const D2R=Math.PI/180;
const CFG=document.body.dataset;   // F-166: a page may set data-data (JSON file), data-haze (r,g,b 0 to 1), data-draft-label, data-noun; the Islam page sets none and behaves as before
const FLAT=CFG.flat==='1';   // F-166 (Jeffrey 5 Nov, 1a): a flat world map in place of the globe, so the whole land shows when zoomed out
const HAZE=CFG.haze?CFG.haze.split(',').map(Number):[0.306,0.439,0.282];            // #4E7048, deep moss (Creative Design, 2026-10-31)
let DATA=null,SNAP=[],ANCH=[],pos=0,auto=true,timer=null,cover=true;   // cover: the opening state (bare globe, green glow, title, Play) until Play, a drag or the slider is touched
const view={lon:40,lat:28,deg:30,R:0,baseR:0,cx:0,cy:0,zoom:1,sc:1};   // sc: flat map only, pixels per degree   // zoom below 1 shrinks the globe so a wide spread fits (used at Today)

/* ---------- globe (copied from app.js and haze-test.html; see the feasibility note on why it is copied, not shared) ---------- */
const VS='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS=`precision highp float;
uniform vec2 uC;uniform float uR;uniform vec2 uCen;uniform float uK;uniform sampler2D uW;uniform sampler2D uG;uniform vec4 uGB;uniform float uDpr;uniform vec2 uSize;uniform sampler2D uWash;uniform vec3 uHaze;uniform sampler2D uFill;uniform sampler2D uBord;uniform float uFin;uniform float uFlat;
void main(){
 vec2 px=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)/uDpr;
 vec2 d=(px-uC)/uR;float r=length(d);float LON,LAT;float fl=uFlat;
 if(fl>.5){LON=degrees(uCen.x)+d.x;LAT=degrees(uCen.y)-d.y;if(abs(LAT)>84.){gl_FragColor=vec4(0.);return;}}   // flat map: uR is pixels per degree
 else{
 if(r>1.0){gl_FragColor=vec4(0.);return;}
 float dp=asin(min(r,1.0));float del=dp/uK;float th=atan(d.x,-d.y);
 float p0=uCen.y,l0=uCen.x;
 float lat=asin(sin(p0)*cos(del)+cos(p0)*sin(del)*cos(th));
 float lon=l0+atan(sin(th)*sin(del)*cos(p0),cos(del)-sin(p0)*sin(lat));
 LON=degrees(lon);LAT=degrees(lat);}
 LON=mod(LON+180.,360.)-180.;
 vec3 col;
 if(LON>=uGB.x&&LON<=uGB.y&&LAT>=uGB.z&&LAT<=uGB.w){col=texture2D(uG,vec2((LON-uGB.x)/(uGB.y-uGB.x),(uGB.w-LAT)/(uGB.w-uGB.z))).rgb;}
 else{col=texture2D(uW,vec2((LON+180.)/360.,(90.-LAT)/180.)).rgb;}
 float land=smoothstep(0.07,0.0,col.b-col.r);
 float wa=texture2D(uWash,vec2(gl_FragCoord.x/uSize.x,1.-gl_FragCoord.y/uSize.y)).a;
 float lum=dot(col,vec3(.3,.59,.11));col=mix(col,vec3(lum),land*.32);col*=mix(vec3(1.),vec3(.96,.99,1.02),land);   // cool land on this page only (Creative Design: 32 percent toward grey, then x0.96, x0.99, x1.02)
 vec2 muv=vec2((LON+180.)/360.,(90.-LAT)/180.);
 vec3 fm=uFin>0.?texture2D(uFill,muv).rgb:vec3(0.);                                         // final map: R = Muslim-majority state, G = Arab League member
 float fz=fm.r*.88*uFin;                                                                    // same green at 88 percent (Creative Design)
 float ha=wa*land*(1.-uFin);float hs=clamp(ha*1.05+fz,0.,0.88);col=mix(col,uHaze,hs);      // the haze caps at 0.8 (Jeffrey); the haze fades out as the final map fades in
 float L2=dot(col,vec3(.3,.59,.11));col=clamp(mix(vec3(L2),col,1.+1.1*hs),0.,1.);           // punchy: keep the green saturated
 float nz=fract(sin(dot(floor(gl_FragCoord.xy/(uDpr*2.)),vec2(12.9898,78.233)))*43758.5453);
 if(nz<max(ha,fz)*0.35)col+=0.05;                                                           // fine dot texture: meaning does not rest on colour alone
 float stripe=step(fract((gl_FragCoord.x+gl_FragCoord.y)/(7.*uDpr)),.3);
 col=mix(col,vec3(1.,.98,.94),stripe*fm.g*fm.r*uFin*.85);                                   // Arab League: cream diagonal hatch inside the green, no second colour
 if(uFin>0.){float bc=texture2D(uBord,muv).r;vec3 lc=bc>.85?vec3(1.,.98,.94):(bc>.55?vec3(.11,.14,.16):vec3(.19,.29,.34));col=mix(col,lc,(bc>.2?1.:0.)*uFin*.8);}   // land borders: cream beside green, ink round Israel, slate elsewhere
 vec3 n=vec3(d.x,-d.y,sqrt(max(0.,1.-r*r)));
 vec3 L=normalize(vec3(-.45,.55,.75));
 float diff=.62+.48*max(dot(n,L),0.);
 float limb=1.-.55*pow(r,3.2);
 if(fl>.5){diff=1.;limb=1.;}
 col*=diff*limb;
 float spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),24.)*(fl>.5?0.:.10);
 col+=spec;
 float a=fl>.5?1.:clamp((1.-r)*uR*uDpr,0.,1.);
 gl_FragColor=vec4(col*a,a);
}`;
let gl,uni={},texReady=0,washTex;const wc=document.createElement('canvas'),wx=wc.getContext('2d');
function initGL(){
  const c=$('gl');gl=c.getContext('webgl',{premultipliedAlpha:true,antialias:true});if(!gl)throw new Error('WebGL is not available in this browser.');
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);gl.useProgram(p);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(p,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  for(const n of ['uC','uR','uCen','uK','uW','uG','uGB','uDpr','uSize','uWash','uHaze','uFill','uBord','uFin','uFlat'])uni[n]=gl.getUniformLocation(p,n);
  gl.uniform1i(uni.uW,0);gl.uniform1i(uni.uG,1);gl.uniform1i(uni.uWash,2);gl.uniform1i(uni.uFill,3);gl.uniform1i(uni.uBord,4);gl.uniform1f(uni.uFin,0);gl.uniform4f(uni.uGB,-20,80,0,60);
  for(const u of [3,4]){gl.activeTexture(gl.TEXTURE0+u);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);}
  washTex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  loadTex('images/m1/tex-world.jpg',0,true);loadTex('images/m1/tex-region.jpg',1,false);
}
function loadTex(src,unit,wrap,tries){tries=tries||0;const img=new Image();img.onerror=()=>{if(tries<3)setTimeout(()=>loadTex(src,unit,wrap,tries+1),1500*(tries+1));};
  img.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);texReady++;draw();};img.src=src;}
function project(lon,lat){
  if(FLAT){const dx=((lon-view.lon+540)%360+360)%360-180;return {x:view.cx+dx*view.sc,y:view.cy-(lat-view.lat)*view.sc,vis:true};}
  const l0=view.lon*D2R,p0=view.lat*D2R,l=lon*D2R,p=lat*D2R;
  const cosd=Math.sin(p0)*Math.sin(p)+Math.cos(p0)*Math.cos(p)*Math.cos(l-l0);
  const d=Math.acos(Math.max(-1,Math.min(1,cosd)));
  const th=Math.atan2(Math.sin(l-l0)*Math.cos(p),Math.cos(p0)*Math.sin(p)-Math.sin(p0)*Math.cos(p)*Math.cos(l-l0));
  const dp=d*90/view.deg,r=Math.sin(Math.min(dp,Math.PI/2));
  return {x:view.cx+view.R*r*Math.sin(th),y:view.cy-view.R*r*Math.cos(th),vis:dp<Math.PI/2};
}

/* ---------- haze: anchors interpolated between waves, drawn as clusters of soft lobes ---------- */
const ease=t=>t*t*(3-2*t);
function stateAt(a,p){
  const i=Math.max(0,Math.min(SNAP.length-2,Math.floor(p))),t=ease(Math.max(0,Math.min(1,p-i))),A=a.s[i],B=a.s[i+1];
  const rA=A[1]?A[0]:B[0],rB=B[1]?B[0]:A[0];   // an anchor on only one side keeps that side's radius and fades in place
  return {km:rA+(rB-rA)*t,k:(A[1]+(B[1]-A[1])*t)/5};
}
function rng(n){return()=>{n|=0;n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function lobesFor(a,i){if(a._lobes)return a._lobes;const r=rng(i*7919+13),L=[],tilt=r()*Math.PI,wide=.85+r()*.5;
  L.push({dx:0,dy:0,r:.62+r()*.12,sx:1.1+r()*.4,rot:tilt});
  for(let k=0;k<5;k++){const ang=r()*Math.PI*2,d=.28+r()*.4;L.push({dx:Math.cos(ang)*d*wide,dy:Math.sin(ang)*d/wide,r:.38+r()*.34,sx:.7+r()*.8,rot:r()*Math.PI});}
  a._lobes=L;return L;}
function lobe(x,y,rad,sx,rot,m){const r=Math.max(2,rad);wx.save();wx.translate(x,y);wx.rotate(rot);wx.scale(sx,1);
  const g=wx.createRadialGradient(0,0,0,0,0,r);for(const [o,f] of [[0,1],[.5,.92],[.8,.5]])g.addColorStop(o,`rgba(255,255,255,${m*f})`);g.addColorStop(1,'rgba(255,255,255,0)');
  wx.fillStyle=g;wx.fillRect(-r,-r,r*2,r*2);wx.restore();}
function drawWash(p){
  const c=$('gl'),w=Math.round(c.clientWidth/2),h=Math.round(c.clientHeight/2);if(wc.width!==w||wc.height!==h){wc.width=w;wc.height=h;}
  wx.clearRect(0,0,w,h);wx.globalCompositeOperation='lighter';
  ANCH.forEach((a,i)=>{
    const s=stateAt(a,p);if(s.k<=0.005)return;const q=project(a.lon,a.lat);if(!q.vis)return;
    const rad=Math.max(34,FLAT?view.sc*s.km/111:view.R*Math.sin(Math.min(Math.PI/2,s.km/6371*90/view.deg)))/2;   // km to half-size canvas px; 34 is the minimum on-screen softness
    const x=q.x/2,y=q.y/2,m=.8*Math.min(1,s.k/.2)*(.4+.6*s.k);                                // a present anchor starts at 40 percent strength
    for(const l of lobesFor(a,i))lobe(x+l.dx*rad,y+l.dy*rad,l.r*rad*1.25,l.sx,l.rot,m*.42);
  });
}
/* ---------- final map (present-day sovereign states, current borders): loaded only when the slider nears "Today" ---------- */
const FIN={ready:false,loading:false,states:null,outlines:null};
function loadFinTex(src,unit,smooth,cb){const img=new Image();img.onerror=()=>{FIN.loading=false;};
  img.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);const fmt=smooth?gl.RGB:gl.LUMINANCE;gl.texImage2D(gl.TEXTURE_2D,0,fmt,fmt,gl.UNSIGNED_BYTE,img);
    const f=smooth?gl.LINEAR:gl.NEAREST;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,f);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,f);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);cb();};img.src=src;}
function loadFinal(){if(FIN.ready||FIN.loading||!gl||gl.getParameter(gl.MAX_TEXTURE_SIZE)<4096)return;FIN.loading=true;let n=0;const done=()=>{if(++n===3){FIN.ready=true;setPos(pos);}};
  loadFinTex('images/final-fill.png',3,true,done);loadFinTex('images/final-border.png',4,false,done);
  fetch('data/states.json').then(r=>r.json()).then(j=>{FIN.states=j.states;FIN.outlines=j.outlines;done();}).catch(()=>{FIN.loading=false;});}
const finAt=p=>FIN.ready&&TODAY(SNAP.length-1)?Math.max(0,Math.min(1,p-(SNAP.length-2))):0;
function drawOverlay(fin){
  const c=$('ov'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
  if(cover&&!FLAT){const R=view.R,g=x.createRadialGradient(view.cx,view.cy,R*0.9,view.cx,view.cy,R*1.28);   // soft green shadow round the rim of the bare globe
    g.addColorStop(0,'rgba(110,168,100,.55)');g.addColorStop(.3,'rgba(78,112,72,.34)');g.addColorStop(1,'rgba(78,112,72,0)');x.fillStyle=g;x.fillRect(0,0,w,h);}
  if(!FIN.ready||fin<=0.02)return;
  x.save();x.globalAlpha=Math.min(1,fin);x.setLineDash([4,3]);x.lineWidth=1.2;x.strokeStyle='#183B4B';   // West Bank and Gaza, Western Sahara: thin dashed outline, no fill, no label, no wording
  for(const k in FIN.outlines)for(const ring of FIN.outlines[k]){x.beginPath();let pen=false;for(const [lo,la] of ring){const q=project(lo,la);if(q.vis){if(!pen){x.moveTo(q.x,q.y);pen=true;}else x.lineTo(q.x,q.y);}else pen=false;}x.stroke();}
  x.restore();
  if(fin>0.6){x.save();x.globalAlpha=Math.min(1,(fin-0.6)/0.4);x.font='italic 500 14px "Cormorant Garamond", Georgia, serif';x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';const boxes=[];
    for(const s of FIN.states){if(view.deg>60&&s.area<20&&!s.star)continue;   // wide view: small states are unlabelled, but Kosovo always is (it carries the footnote asterisk)
     const q=project(s.lon,s.lat);if(!q.vis||q.x<10||q.x>w-10||q.y<10||q.y>h-10)continue;
      const t=s.name+(s.star?'*':''),tw=x.measureText(t).width,b={l:q.x-tw/2-3,r:q.x+tw/2+3,t:q.y-8,bt:q.y+8};if(boxes.some(o=>b.l<o.r&&b.r>o.l&&b.t<o.bt&&b.bt>o.t))continue;boxes.push(b);
      x.strokeStyle='#FFFAF0';x.lineWidth=3;x.strokeText(t,q.x,q.y);x.fillStyle='#183B4B';x.fillText(t,q.x,q.y);}x.restore();}
}
function dismissCover(){if(!cover)return;cover=false;$('stage').classList.remove('cover-on');draw();}
function draw(){
  if(!gl||texReady<2||!SNAP.length)return;const c=$('gl'),dpr=Math.min(2,window.devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;
  if(cover){if(FLAT){view.sc=Math.max(w/360,Math.min(w/300,h/170));view.lon=10;view.lat=22;}else{view.deg=84;view.zoom=Math.min(1,Math.min(w,h)*0.40/Math.max(w*0.95,h*0.62));}}   // cover: the whole globe, rim in view
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  view.cx=w/2;view.cy=h/2;view.baseR=Math.max(w*0.95,h*0.62);view.R=FLAT?view.sc:view.baseR*view.zoom;
  drawWash(pos);
  gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(uni.uC,view.cx,view.cy);gl.uniform1f(uni.uR,view.R);gl.uniform2f(uni.uCen,view.lon*D2R,view.lat*D2R);gl.uniform1f(uni.uK,90/view.deg);gl.uniform1f(uni.uFlat,FLAT?1:0);gl.uniform1f(uni.uDpr,dpr);gl.uniform2f(uni.uSize,c.width,c.height);
  gl.uniform3fv(uni.uHaze,HAZE);const fin=finAt(pos);gl.uniform1f(uni.uFin,fin);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,washTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wc);
  gl.drawArrays(gl.TRIANGLES,0,6);
  drawOverlay(fin);
}

/* ---------- follow camera: centre on the strong anchors, widen until every one is on screen (limit 84 degrees) ---------- */
function camTarget(p){
  if(FLAT){   // fit the haze so far (it only grows), with room round it; never tighter than 3 px per degree, never wider than the whole world
    const act=ANCH.filter(a=>stateAt(a,p).k>0.3);if(!act.length)return null;const c=$('gl'),w=c.clientWidth||390,h=c.clientHeight||420;
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const a of act){x0=Math.min(x0,a.lon);x1=Math.max(x1,a.lon);y0=Math.min(y0,a.lat);y1=Math.max(y1,a.lat);}
    const padX=22,padY=16,spanX=Math.max(30,x1-x0+2*padX),spanY=Math.max(20,y1-y0+2*padY);
    const sc=Math.max(w/360,Math.min(6,w/spanX,(h-30)/spanY));
    return {lon:(x0+x1)/2,lat:Math.max(-60,Math.min(70,(y0+y1)/2)),sc};
  }
  const act=[];if(FIN.ready&&FIN.states&&p>=SNAP.length-1.5){for(const s of FIN.states)if(s.area>=3)act.push({lon:s.lon,lat:s.lat});}   // at Today, frame the states
  else for(const a of ANCH){const s=stateAt(a,p);if(s.k>0.3)act.push(a);}
  if(!act.length)return null;
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const a of act){x0=Math.min(x0,a.lon);x1=Math.max(x1,a.lon);y0=Math.min(y0,a.lat);y1=Math.max(y1,a.lat);}
  const lon=(x0+x1)/2,lat=Math.max(-60,Math.min(70,(y0+y1)/2)),sv={lon:view.lon,lat:view.lat,deg:view.deg,R:view.R},c=$('gl'),w=c.clientWidth||390,h=c.clientHeight||420;let m=36;
  if(!view.baseR){view.cx=w/2;view.cy=h/2;view.baseR=Math.max(w*0.95,h*0.62);}
  const fits=()=>{for(const a of act){const q=project(a.lon,a.lat);if(!q.vis||q.x<m||q.x>w-m||q.y<m||q.y>h-m-30)return false;}return true;};
  let deg=84,zoom=1;view.lon=lon;view.lat=lat;
  const finalView=FIN.ready&&FIN.states&&p>=SNAP.length-1.5;
  if(!finalView){m=HAZE_PAD;view.R=view.baseR;let ok=false;for(let d=MIN_DEG;d<=84;d+=2){view.deg=d;if(fits()){deg=d;ok=true;break;}}
    if(!ok){deg=84;view.deg=84;zoom=MIN_ZOOM;for(let z=1;z>=MIN_ZOOM;z-=0.05){view.R=view.baseR*z;if(fits()){zoom=z;break;}}}}   // wide first, then shrink the globe a little if the spread is still wider than the screen
  else{view.deg=84;zoom=0.7;for(let z=1;z>=0.7;z-=0.05){view.R=view.baseR*z;if(fits()){zoom=z;break;}}}   // at Today: widest view, then shrink the globe (to 70 percent at most, so it stays readable) until every state fits; drag for the far edges
  view.lon=sv.lon;view.lat=sv.lat;view.deg=sv.deg;view.R=sv.R;
  return {lon,lat,deg,zoom};
}
const HAZE_PAD=96,MIN_ZOOM=0.78;   // each haze place sits at least 96 px inside the frame (the haze reaches well past its centre), and the globe may shrink to 78 percent when 84 degrees is not wide enough
const MIN_DEG=50;   // widest-first: never zoom in tighter than this (degrees across the globe), so the early waves show the whole region round the Middle East, not just the first places
let lastF=0;
function frame(t){const dt=Math.min(.1,(t-lastF)/1000);lastF=t;
  if(auto&&FLAT){const g=camTarget(pos);if(g){const k=1-Math.exp(-dt*3),nl=view.lon+(g.lon-view.lon)*k,nla=view.lat+(g.lat-view.lat)*k,ns=view.sc*Math.pow(g.sc/view.sc,k);
    if(Math.abs(nl-view.lon)+Math.abs(nla-view.lat)+Math.abs(Math.log(ns/view.sc))*50>0.002){view.lon=nl;view.lat=nla;view.sc=ns;draw();}}}
  else if(auto){const g=camTarget(pos);if(g){const k=1-Math.exp(-dt*3),dl=((g.lon-view.lon+540)%360)-180,nl=view.lon+dl*k,nla=view.lat+(g.lat-view.lat)*k,nd=view.deg+(g.deg-view.deg)*k,nz=view.zoom+(g.zoom-view.zoom)*k;
    if(Math.abs(nl-view.lon)+Math.abs(nla-view.lat)+Math.abs(nd-view.deg)+Math.abs(nz-view.zoom)*50>0.002){view.lon=nl;view.lat=nla;view.deg=nd;view.zoom=nz;draw();}}}
  requestAnimationFrame(frame);}

/* ---------- controls and card ---------- */
const yearAt=p=>{const i=Math.max(0,Math.min(SNAP.length-2,Math.floor(p))),t=Math.max(0,Math.min(1,p-i));return SNAP[i].year+(SNAP[i+1].year-SNAP[i].year)*t;};
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
let shown=-1;
const TODAY=i=>!!(SNAP[i]&&SNAP[i].hold);   // the closing card is the present-day map: its slider stop reads "Today"
function setKey(mode){$('key').innerHTML=mode==='final'?'<b>Muslim-majority states</b><div class="sw"><i class="hi"></i>Muslim-majority state</div><div class="sw"><i class="ar"></i>Arab League member</div><div class="fn">* Kosovo: recognized by many states, not all.</div>':'';}   // the key appears only in the present-day view (solid green = Muslim-majority state; green with white lines = Arab League member); the haze waves have no key
function showCard(){const i=Math.max(0,Math.min(SNAP.length-1,Math.round(pos)));if(i===shown)return;shown=i;const s=SNAP[i];
  $('cap').textContent=TODAY(i)?'Present-day states':s.label;
  $('card').innerHTML='<div class="k">Wave '+(i+1)+' of '+SNAP.length+' · '+esc(s.period)+'</div><h2>'+esc(s.title||s.label)+'</h2><p>'+esc(s.summary)+'</p>'+(s.note?'<p class="nbc">'+esc(s.note)+'</p>':'')+(s.spread&&s.spread.text?'<h3>How Islam spread</h3><p>'+esc(s.spread.text)+'</p>':'')+'<h3>What it meant for Jewish communities</h3><p>'+esc(s.jewish)+'</p>'+(CFG.draftLabel?'<p class="draftlab">'+esc(CFG.draftLabel)+'</p>':'');   // no sources on the cards (Jeffrey, 2026-11-01): they stay in the Master Sheet, not in the page or its data
  document.querySelectorAll('.tick').forEach((t,k)=>t.setAttribute('aria-current',k===i?'true':'false'));}
let keyMode='haze';
function setPos(p,fromUser){pos=Math.max(0,Math.min(SNAP.length-1,p));if(TODAY(SNAP.length-1)&&pos>=SNAP.length-2.5)loadFinal();const km=finAt(pos)>0.5?'final':'haze';if(km!==keyMode){keyMode=km;setKey(km);}$('sl').value=pos;if($('prev')){$('prev').disabled=Math.round(pos)<=0;$('next').disabled=Math.round(pos)>=SNAP.length-1;}$('yr').textContent=(TODAY(SNAP.length-1)&&pos>=SNAP.length-1-1e-6)?'Today':String(Math.round(yearAt(pos)));showCard();draw();}
function stop(){if(timer){cancelAnimationFrame(timer);timer=null;}$('play').textContent='Play';}
const PLAY_MS=20000,HOLD_MS=1500;   // same pace as the Events page Play (app.js startTour): 20 seconds of travel end to end, and a 1.5 second hold each time a card comes up so it can be read
let holdUntil=0;
function tick(t){const dt=Math.min(.1,(t-last)/1000);last=t;
  if(t<holdUntil){timer=requestAnimationFrame(tick);return;}
  let p=pos+dt*(SNAP.length-1)/(PLAY_MS/1000);
  if(p>=SNAP.length-1){setPos(SNAP.length-1);stop();return;}
  const w=Math.floor(p+1e-9);if(w>Math.floor(pos+1e-9)){p=w;holdUntil=t+HOLD_MS;}   // arriving at a wave: stop on it for the hold
  setPos(p);timer=requestAnimationFrame(tick);}
let last=0;
function wire(){
  const n=SNAP.length,LABELLED=new Set(n<8?SNAP.map((_,i)=>i):[0,Math.round((n-1)/3),Math.round((n-1)*2/3),Math.round((n-1)*5/6),n-1]);   // first, last and a few between, so the labels never crowd
  $('sl').max=SNAP.length-1;
  const mk=()=>{const W=$('ticks').clientWidth||250,max=Math.max(2,Math.floor(W/48)),pick=new Set([0,n-1]);for(let k=1;k<max-1;k++)pick.add(Math.round(k*(n-1)/(max-1)));document.querySelectorAll('.tick').forEach((t,i)=>{t.textContent=pick.has(i)?(TODAY(i)?'Today':SNAP[i].year):'·';});};
  $('ticks').innerHTML=SNAP.map((s,i)=>'<button type="button" class="tick" data-i="'+i+'" style="left:'+(i/(SNAP.length-1)*100)+'%" aria-label="Wave '+(i+1)+': '+(TODAY(i)?'Today':s.year)+'">'+(LABELLED.has(i)?(TODAY(i)?'Today':s.year):'·')+'</button>').join('');
  mk();window.addEventListener('resize',mk);
  $('ticks').addEventListener('click',e=>{const b=e.target.closest('.tick');if(!b)return;dismissCover();stop();auto=true;setPos(+b.dataset.i);});
  $('sl').addEventListener('input',e=>{dismissCover();stop();auto=true;setPos(+e.target.value);});
  $('coverPlay').addEventListener('click',()=>$('play').click());
  const stepTo=d=>{dismissCover();stop();auto=true;setPos(Math.max(0,Math.min(SNAP.length-1,Math.round(pos)+d)));};   // Previous and Next (Jeffrey, 5 Nov): one wave at a time, by hand; stop Play first; Next ends on the last wave
  if($('prev'))$('prev').addEventListener('click',()=>stepTo(-1));if($('next'))$('next').addEventListener('click',()=>stepTo(1));
  $('play').addEventListener('click',()=>{dismissCover();if(timer){stop();return;}if(pos>=SNAP.length-1)pos=0;auto=true;$('play').textContent='Pause';last=performance.now();holdUntil=Math.abs(pos-Math.round(pos))<1e-6?last+HOLD_MS:0;timer=requestAnimationFrame(tick);});
  const cv=$('gl'),ptrs=new Map();let pinch=0;
  cv.addEventListener('pointerdown',e=>{dismissCover();cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});pinch=0;});
  cv.addEventListener('pointermove',e=>{const p=ptrs.get(e.pointerId);if(!p)return;auto=false;
    if(FLAT){const w2=$('gl').clientWidth||390,mn=w2/360;if(ptrs.size===1){view.lon-=(e.clientX-p.x)/view.sc;view.lat=Math.max(-70,Math.min(80,view.lat+(e.clientY-p.y)/view.sc));p.x=e.clientX;p.y=e.clientY;}
      else{p.x=e.clientX;p.y=e.clientY;const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)view.sc=Math.max(mn,Math.min(10,view.sc*d/pinch));pinch=d;}draw();return;}
    if(ptrs.size===1){const dpp=1/(view.R*90/view.deg)/D2R;view.lon-=(e.clientX-p.x)*dpp/Math.max(.2,Math.cos(view.lat*D2R));view.lat=Math.max(-70,Math.min(80,view.lat+(e.clientY-p.y)*dpp));p.x=e.clientX;p.y=e.clientY;}
    else{p.x=e.clientX;p.y=e.clientY;const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)view.deg=Math.max(14,Math.min(84,view.deg*pinch/d));pinch=d;}
    draw();});
  const up=e=>{ptrs.delete(e.pointerId);pinch=0;};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{e.preventDefault();dismissCover();auto=false;if(FLAT){view.sc=Math.max(($('gl').clientWidth||390)/360,Math.min(10,view.sc*(e.deltaY<0?1.1:1/1.1)));}else view.deg=Math.max(14,Math.min(84,view.deg*(e.deltaY<0?1/1.1:1.1)));draw();},{passive:false});
  window.addEventListener('resize',draw);
}
function fail(m){const e=$('msg');e.hidden=false;e.textContent=m;$('hz').hidden=true;}
function check(d){   // reports problems, never fixes them (same stance as the loaders)
  if(!d||!Array.isArray(d.snapshots)||d.snapshots.length<2||!Array.isArray(d.anchors))throw new Error('haze.json is missing snapshots or anchors');
  for(const s of d.snapshots){if(!s.label||!s.summary||!s.jewish)throw new Error('Wave '+s.year+' is missing card text');}
  for(const a of d.anchors){if(!(a.lat>=-90&&a.lat<=90&&a.lon>=-180&&a.lon<=180))throw new Error('Bad latitude or longitude on '+a.id);if(!Array.isArray(a.s)||a.s.length!==d.snapshots.length)throw new Error('Anchor '+a.id+' does not have one entry per wave');}
}
(async()=>{
  try{
    const r=await fetch(CFG.data||'data/haze.json');if(!r.ok)throw new Error('Could not load '+(CFG.data||'data/haze.json'));DATA=await r.json();check(DATA);
    SNAP=DATA.snapshots;ANCH=DATA.anchors;
    if(DATA.mock||DATA.draft){$('mock').hidden=false;$('mock').textContent=DATA.mock?'MOCKUP: invented data':(CFG.draftLabel||'DRAFT: Dataset\u2019s placements, not signed off');}
    $('version').textContent=window.SITE_FOOTER;   // the one data version, from version.js
    setKey('haze');wire();initGL();const g=camTarget(0);if(g){view.lon=g.lon;view.lat=g.lat;if(FLAT)view.sc=g.sc;else{view.deg=g.deg;view.zoom=g.zoom;}}setPos(0);requestAnimationFrame(frame);
    try{document.fonts.load('italic 500 14px "Cormorant Garamond"').then(()=>document.fonts.ready).then(()=>draw());}catch(x){}   // 3.7.2: the country names on the canvas are Cormorant; draw again once the font is ready so the first paint is never in the fallback face
  }catch(e){fail('This page could not load: '+e.message);}
})();
