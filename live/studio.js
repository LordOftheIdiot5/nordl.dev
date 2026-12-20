/* Original presenters. One portrait atlas projected onto articulated 3-D
   busts. Orthographic news camera, independent cranium and jaw pivots,
   curved mouth interior, eye sockets, lids, cheeks and breathing. */
(()=>{
  const actors=[
    {x:459,y:297,half:36,eyes:[[414,208],[496,205]],tilt:-.04,arc:2},
    {x:444,y:289,half:37,eyes:[[398,197],[485,197]],tilt:0,arc:0}
  ];
  const vs=`
  attribute vec3 pos;
  attribute vec3 uv;
  uniform vec4 rig;
  uniform float gesture;
  uniform vec3 camera;
  uniform vec4 face;
  uniform vec3 mouth;
  varying vec3 tex;
  varying float shade;
  mat2 rotate(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  void main(){
    vec3 p=pos;
    float t=rig.w;
    float jaw=face.x,roundLip=face.y,blink=face.z,brow=face.w;
    float x=p.x-mouth.x,y=p.y-mouth.y;
    float head=1.-smoothstep(347.,429.,p.y);
    float lip=exp(-pow(abs(y)/17.,2.))*max(0.,1.-x*x/(mouth.z*mouth.z));
    float fold=exp(-abs(y)/45.)*(1.-smoothstep(34.,74.,abs(x)));
    float hinge=(1.-smoothstep(34.,88.,abs(x)))*smoothstep(0.,41.,y)*(1.-smoothstep(44.,83.,y));
    float weight=max(hinge,uv.z*fold*(1.-smoothstep(18.,mouth.z,abs(x))));
    vec2 joint=vec2(mouth.y-55.,21.);
    p.yz=joint+rotate(-.108*jaw*weight)*(p.yz-joint);
    p.y+=lip*jaw*(uv.z*7.-3.);
    p.x-=x*fold*roundLip*.29;
    p.z+=lip*roundLip*6.;
    float socket=exp(-pow(abs(abs(x)-43.)/24.,2.));
    p.y-=socket*exp(-pow(abs(y+111.)/12.,2.))*brow*2.7;
    p.z+=blink*socket*exp(-pow(abs(y+92.)/16.,2.))*2.;
    // Shoulder breath decays to zero at the desk. Forearms turn at the
    // elbow with a separate wrist flex during a spoken accent.
    float upper=1.-smoothstep(430.,715.,p.y);
    p.y-=upper*2.*sin(t*1.72);
    p.x+=upper*3.2*sin(t*.71);
    float rightHand=smoothstep(696.,815.,p.y)*smoothstep(45.,110.,x);
    vec3 elbow=vec3(mouth.x+320.,747.,40.);
    p-=elbow;
    p.yz=rotate(rightHand*gesture*.104)*p.yz;
    p.xy=rotate(rightHand*gesture*.039)*p.xy;
    p+=elbow;
    p.x+=gesture*rightHand*4.;
    vec3 pivot=vec3(mouth.x,mouth.y-15.,-16.);
    p-=pivot;
    p.xz=rotate(rig.x*head)*p.xz;
    p.yz=rotate(rig.y*head)*p.yz;
    p.xy=rotate(rig.z*head)*p.xy;
    p+=pivot;
    shade=1.+.22*rig.x*x/150.-.11*jaw*fold*(1.-lip);
    // Two dolly positions and a shallow turn around the presenter's head.
    // The tight shot crops the hands below the desk edge.
    vec3 cam=p-vec3(443.5,90.,81.);
    cam.xz=rotate(camera.x)*cam.xz;
    float lens=camera.y/(1.-camera.z*cam.z/3800.);
    gl_Position=vec4(cam.x*lens/443.5,1.-(90.+cam.y*lens)/443.5,-cam.z/400.,1.);
    tex=uv;
  }`;
  const fs=`
  precision highp float;
  uniform sampler2D skin;
  uniform vec4 eyes;
  uniform vec4 face;
  uniform vec3 mouth;
  uniform float origin;
  varying vec3 tex;
  varying float shade;
  vec3 sampleAt(vec2 v){return texture2D(skin,vec2(v.x+origin,v.y)/vec2(1774.,887.)).rgb;}
  void main(){
    vec2 v=tex.xy;
    vec2 center=v.x<mouth.x?eyes.xy:eyes.zw;
    vec2 d=(v-center)*2.;
    float a=1.-d.x*d.x/1849.;
    vec3 col=sampleAt(v);
    float blink=face.z;
    float green=col.g-max(col.r,col.b);
    float alpha=1.-smoothstep(.07,.82,green);
    if(alpha<.015)discard;
    col.g=min(col.g,max(col.r,col.b)+.022);
    if(a>0.&&d.y>-19.*a&&d.y<14.*a){
      float top=-18.*a+blink*30.*a;
      if(d.y<top){
        col=sampleAt(vec2(v.x,center.y-11.-(top-d.y)*.135));
        col*=.94-.61*smoothstep(-3.,0.,d.y-top);
      }else if(d.y>14.*a-blink*3.*a){
        col=sampleAt(vec2(v.x,center.y+9.));
      }
    }
    if(tex.z>.001&&tex.z<.999){
      // A recessed oral cavity, upper incisors and tongue between lip rims.
      float u=(v.x-mouth.x)/mouth.z;
      float tooth=1.-smoothstep(.22,.315,tex.z+.145*u*u+.026*cos(18.*u));
      col=mix(vec3(.107,.032,.029),vec3(.39,.14,.15),smoothstep(.48,.91,tex.z));
      col=mix(col,vec3(.86,.81,.76)*(.90-.39*u*u-.20*pow(abs(cos(9.*u)),16.)-.29*(1.-smoothstep(.0,.13,tex.z))),tooth*smoothstep(.15,.55,face.x));
    }
    gl_FragColor=vec4(col*shade*alpha,alpha);
  }`;
  function mesh(a){
    const verts=[],indices=[],cols=212,rows=216;
    const gauss=(x,y)=>Math.exp(-x*x-y*y);
    for(let i=0;i<=rows+1;i++){
      const side=i<=90?0:1;
      for(let j=0;j<=cols;j++){
        const X=j*887/cols,x=X-a.x,u=x/a.half;
        const cut=a.y+a.tilt*x-a.arc*Math.min(1,u*u);
        const Y=side?cut+(i-91)/126*(887-cut):cut*i/90;
        const y=Y-a.y;
        const skull=Math.sqrt(Math.max(.02,1-(x/131)**2-((Y-202)/180)**2));
        let z=102*skull+21*gauss(x/18,(y+51)/31)+12*gauss(x/21,(y+37)/11)
          +8*gauss(x/37,y/12)+11*gauss(x/50,(y-35)/25);
        for(const [ex,ey] of a.eyes)z+=9*gauss((X-ex)/32,(Y-ey-33)/28)-9*gauss((X-ex)/30,(Y-ey)/20);
        const body=Math.max(0,Math.min(1,(Y-350)/72));
        const arm=Math.max(0,Math.min(1,(Y-700)/155));
        z=z*(1-body)+body*(64-53*(x/310)**2+arm*(182-90*(x/370)**2));
        verts.push(X,Y,z,X,Y,side);
        const n=i*(cols+1)+j;
        if(i&&j)indices.push(n-cols-2,n-cols-1,n,n,n-1,n-cols-2);
      }
    }
    return [new Float32Array(verts),new Uint16Array(indices)];
  }
  let box,canvas,gl,program,index,actor,ready=false,still=false,visible=false;
  let playing=false,words="",cursor=0,stamp=0,rate=1,pulse=0;
  let spans=[],locked=false,tempo=1;
  let hand=0,nextBlink=0,last=0,opening=0,purse=0;
  const reduced=()=>still||matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setup(){
    box=document.createElement("aside");box.id="studioHost";box.hidden=true;
    box.innerHTML='<canvas aria-hidden="true" width="800" height="800"></canvas><i class="led"></i><i class="desk"></i><div><span>AI PRESENTER</span><strong></strong></div>';
    canvas=box.firstChild;
    gl=canvas.getContext("webgl",{alpha:true,antialias:true,preserveDrawingBuffer:false});
    if(!gl)return;
    const shader=(type,s)=>{
      const part=gl.createShader(type);gl.shaderSource(part,s);gl.compileShader(part);
      if(!gl.getShaderParameter(part,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(part));
      gl.attachShader(program,part);
    };
    program=gl.createProgram();shader(gl.VERTEX_SHADER,vs);shader(gl.FRAGMENT_SHADER,fs);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer=(target,data)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b;};
    for(const a of actors){
      const [v,idx]=mesh(a);
      a.buffer=buffer(gl.ARRAY_BUFFER,v);
      if(!index){index=idx;buffer(gl.ELEMENT_ARRAY_BUFFER,idx);}
    }
    const atlas=new Image();
    atlas.onload=()=>{
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
      gl.enable(gl.DEPTH_TEST);ready=true;mount();requestAnimationFrame(frame);
    };
    canvas.addEventListener("webglcontextlost",()=>{ready=false;box.remove();});
    atlas.src="studio-cast.png?v=3y";
  }
  let cut=0,anchor=false,angle=0;
  // Ease the camera through a short shoulder move. A late speech start
  // keeps the wider framing until the reader has delivered the first line.
  const ease=t=>t*t*(3-2*t);
  function mount(){
    if(!ready)return;
    const scene=document.getElementById("stage").dataset.scene;
    visible=["world","weather","forecast"].includes(scene)&&!document.getElementById("hideHost")?.checked;
    if(!visible){box.remove();return;}
    const role=scene==="world"||anchor?0:1;
    if(role!==actor||box.dataset.set!==scene||!box.isConnected){
      cut=performance.now();opening=0;purse=0;hand=0;angle=role&&!anchor?1:0;
      if(!reduced())canvas.animate?.([{opacity:.78},{opacity:1}],{duration:280,easing:"ease-out"});
    }
    actor=role;
    box.dataset.anchor=String(anchor);
    document.getElementById("scene-"+scene).append(box);
    box.querySelector("strong").textContent=actor?"Elias  /  Weather":"Ingrid  /  World";
    box.dataset.set=scene;box.hidden=false;
    const a=actors[actor];
    gl.bindBuffer(gl.ARRAY_BUFFER,a.buffer);
    for(const [k,p] of ["pos","uv"].entries()){
      const loc=gl.getAttribLocation(program,p);gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,k*12);
    }
    gl.uniform4fv(uniform("eyes"),a.eyes.flat());
    gl.uniform3f(uniform("mouth"),a.x,a.y,a.half);
    gl.uniform1f(uniform("origin"),887*actor);
    nextBlink=performance.now()+1650;
  }
  const uniform=name=>gl.getUniformLocation(program,name);
  function frame(t){
    if(!ready)return;
    requestAnimationFrame(frame);
    if(!visible||document.hidden||t-last<32)return;
    const dt=Math.min(.09,(t-last)/1000);last=t;
    if(t>nextBlink+155)nextBlink=t+2600+1900*Math.random();
    const blinkTime=t-nextBlink;
    const blink=blinkTime<0||blinkTime>=155?0:ease(blinkTime<55?blinkTime/55:(155-blinkTime)/100);
    const [target,round]=playing?NordlArticulation.pose(spans,(t-stamp)*rate*tempo,locked):[0,0];
    opening+=(target-opening)*(1-Math.exp(-dt*39));
    purse+=(round-purse)*(1-Math.exp(-dt*27));
    const s=reduced()?0:t/1000;
    const emphasis=playing&&!reduced()?Math.exp(-Math.max(0,t-pulse)/360):0;
    const nod=playing&&!reduced()?Math.sin(Math.min(1,(t-pulse)/620)*Math.PI*2)*emphasis:0;
    const yaw=.022*Math.sin(s*.82)+.014*Math.sin(s*1.65)+(actor?-1:1)*.025*hand;
    const pitch=.013*Math.sin(s*1.31)+.029*nod+.008*opening;
    const beat=(t-pulse)/810;
    const lift=playing&&!reduced()&&beat>0&&beat<1?Math.sin(beat*Math.PI)**2:0;
    hand+=(lift-hand)*(1-Math.exp(-dt*17));
    const age=Math.max(0,t-cut);
    const close=!reduced()&&!anchor&&(actor===0?age>5200:age<4300);
    const shot=close?"tight":"wide";
    if(box.dataset.shot!==shot)box.dataset.shot=shot;
    const dolly=reduced()?0:Math.min(1,age/12000);
    angle=reduced()?0:angle+((close?1:0)-angle)*(1-Math.exp(-dt*4.6));
    gl.uniform3f(uniform("camera"),reduced()?0:(actor?1:-1)*(.064*angle-.018*dolly),
      1+angle*(.26+.034*dolly),angle);
    gl.uniform1f(uniform("gesture"),hand);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(uniform("rig"),yaw,pitch,.012*Math.sin(s*.9),s);
    gl.uniform4f(uniform("face"),opening,purse,reduced()?0:blink,emphasis);
    gl.drawElements(gl.TRIANGLES,index.length,gl.UNSIGNED_SHORT,0);
  }
  window.NordlStudio={
    start(frozen){
      still=frozen;
      try{setup();}catch{box?.remove();}
      document.getElementById("hideHost").onchange=mount;
    },
    mount,
    handover(on){
      if(anchor===on)return;
      anchor=on;mount();
    },
    speak(u){cut=performance.now();playing=true;stamp=pulse=performance.now();rate=u.rate||1;words=u.text;cursor=0;spans=NordlArticulation.score(words);locked=false;tempo=1;if(box)box.dataset.speaking="true";},
    word(i,name){if(name==="sentence"||!playing||!Number.isInteger(i)||i<cursor)return;
      const now=performance.now(),next=spans.findIndex(s=>s.i>=i);
      if(next<0||spans[next].i!==i)return;
      if(locked&&next>0&&now>stamp+70){
        const expected=spans.slice(0,next).reduce((n,s)=>n+s.duration,0);
        tempo=.66*tempo+.34*Math.min(1.7,Math.max(.4,expected/((now-stamp)*rate)));
      }
      spans=spans.slice(next);locked=true;cursor=i;stamp=now;
      if(stamp-pulse>1350&&(/[,.:!?]\s+$/.test(words.slice(0,i))||/^\d/.test(words.slice(i))||stamp-pulse>3600))pulse=stamp;
    },
    stop(){playing=false;this.handover(false);if(box)box.dataset.speaking="false";}
  };
})();
