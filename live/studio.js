/* Original presenters. One portrait atlas projected onto articulated 3-D
   busts. Orthographic news camera, independent cranium and jaw pivots,
   curved mouth interior, eye sockets, lids, cheeks and breathing. */
(()=>{
  const actors=[
    {x:341,y:598,half:72,eyes:[[253,421],[416,413]],tilt:-.044,cheek:193},
    {x:327,y:589,half:72,eyes:[[234,400],[410,398]],tilt:-.012,cheek:193}
  ];
  const vs=`
  attribute vec3 pos;
  attribute vec3 uv;
  uniform vec4 rig;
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
    float head=1.-smoothstep(696.,852.,p.y);
    float lip=exp(-pow(abs(y)/33.,2.))*max(0.,1.-x*x/5800.);
    float fold=exp(-abs(y)/85.)*(1.-smoothstep(68.,148.,abs(x)));
    float lower=uv.z<0.?0.:uv.z;
    // The mandible opens around the joint below the ears.
    float hinge=(1.-smoothstep(68.,181.,abs(x)))*smoothstep(-2.,82.,y)*(1.-smoothstep(98.,176.,y));
    float weight=max(hinge,lower*fold*(1.-smoothstep(52.,74.,abs(x))));
    vec2 joint=vec2(495.,42.);
    p.yz=joint+rotate(-.097*jaw*weight)*(p.yz-joint);
    p.y+=lip*jaw*(lower*12.-5.);
    p.x-=x*fold*roundLip*.22;
    p.z+=lip*roundLip*9.;
    float socket=exp(-pow(abs(abs(x)-85.)/42.,2.));
    float lid=exp(-pow(abs(y+182.)/31.,2.))*socket;
    p.y-=socket*exp(-pow(abs(y+220.)/24.,2.))*brow*5.;
    p.z+=blink*lid*3.;
    p.y+=1.55*sin(t*1.93)*smoothstep(690.,900.,p.y);
    p.y-=1.7*sin(t*1.93)*head;
    vec3 pivot=vec3(mouth.x,562.,-38.);
    p-=pivot;
    p.xz=rotate(rig.x*head)*p.xz;
    p.yz=rotate(rig.y*head)*p.yz;
    p.xy=rotate(rig.z*head)*p.xy;
    p+=pivot;
    p.x+=sin(t*.72)*3.*head;
    shade=1.+.22*rig.x*x/160.-.13*jaw*fold*(1.-lip);
    gl_Position=vec4((p.x-313.5)/313.5,1.-p.y/627.,-p.z/600.,1.);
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
  vec3 sampleAt(vec2 v){return texture2D(skin,vec2(v.x+origin,v.y)/1254.).rgb;}
  void main(){
    vec2 v=tex.xy;
    vec2 center=v.x<mouth.x?eyes.xy:eyes.zw;
    vec2 d=v-center;
    float a=1.-d.x*d.x/1849.;
    vec3 col=sampleAt(v);
    float blink=face.z;
    if(a>0.&&d.y>-19.*a&&d.y<14.*a){
      float top=-18.*a+blink*30.*a;
      if(d.y<top){
        col=sampleAt(vec2(v.x,center.y-22.-(top-d.y)*.27));
        col*=.94-.61*smoothstep(-3.,0.,d.y-top);
      }else if(d.y>14.*a-blink*3.*a){
        col=sampleAt(vec2(v.x,center.y+18.));
      }
    }
    if(tex.z>.001&&tex.z<.999){
      // A recessed oral cavity, upper incisors and tongue between lip rims.
      float u=(v.x-mouth.x)/mouth.z;
      float tooth=1.-smoothstep(.19,.28,tex.z+.105*u*u+.018*cos(26.*u));
      col=mix(vec3(.107,.032,.029),vec3(.39,.14,.15),smoothstep(.48,.91,tex.z));
      col=mix(col,vec3(.84,.80,.74)*(.92-.4*u*u),tooth*smoothstep(.15,.55,face.x));
    }
    gl_FragColor=vec4(col*shade,1.);
  }`;
  function mesh(a){
    const verts=[],indices=[],cols=128,rows=168;
    const gauss=(x,y)=>Math.exp(-x*x-y*y);
    for(let i=0;i<=rows+1;i++){
      const side=i<=84?0:1;
      for(let j=0;j<=cols;j++){
        const X=j*627/cols,x=X-a.x,u=x/a.half;
        const cut=a.y+a.tilt*x-4*Math.min(1,u*u);
        const Y=side?cut+(i-85)/84*(1254-cut):cut*i/84;
        const y=Y-a.y;
        const skull=Math.sqrt(Math.max(.02,1-(x/260)**2-((Y-400)/365)**2));
        let z=205*skull+42*gauss(x/35,(y+103)/62)+23*gauss(x/42,(y+74)/22)
          +12*gauss(x/74,y/23)+19*gauss(x/99,(y-70)/50);
        for(const [ex,ey] of a.eyes)z+=17*gauss((X-ex)/65,(Y-ey-67)/55)-18*gauss((X-ex)/60,(Y-ey)/39);
        const body=Y>730?Math.min(1,(Y-730)/130):0;
        z=z*(1-body)+body*(110-62*(x/310)**2);
        verts.push(X,Y,z,X,Y,side);
        const n=i*(cols+1)+j;
        if(i&&j)indices.push(n-cols-2,n-cols-1,n,n,n-1,n-cols-2);
      }
    }
    return [new Float32Array(verts),new Uint16Array(indices)];
  }
  let box,canvas,gl,program,index,actor,ready=false,still=false,visible=false;
  let playing=false,words="",cursor=0,stamp=0,rate=1,pulse=0;
  let nextBlink=0,last=0,opening=0,purse=0;
  const reduced=()=>still||matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setup(){
    box=document.createElement("aside");box.id="studioHost";box.hidden=true;
    box.innerHTML='<canvas aria-hidden="true" width="486" height="972"></canvas><div><span>AI PRESENTER</span><strong></strong></div>';
    canvas=box.firstChild;
    gl=canvas.getContext("webgl",{alpha:false,antialias:true,preserveDrawingBuffer:false});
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
    atlas.src="presenters.png?v=3x";
  }
  function mount(){
    if(!ready)return;
    const scene=document.getElementById("stage").dataset.scene;
    visible=["world","weather","forecast"].includes(scene)&&!document.getElementById("hideHost")?.checked;
    if(!visible){box.remove();return;}
    actor=scene==="world"?0:1;
    document.getElementById("scene-"+scene).append(box);
    box.querySelector("strong").textContent=actor?"Elias  /  Weather":"Ingrid  /  World";
    box.hidden=false;
    const a=actors[actor];
    gl.bindBuffer(gl.ARRAY_BUFFER,a.buffer);
    for(const [k,p] of ["pos","uv"].entries()){
      const loc=gl.getAttribLocation(program,p);gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,k*12);
    }
    gl.uniform4fv(uniform("eyes"),a.eyes.flat());
    gl.uniform3f(uniform("mouth"),a.x,a.y,a.half);
    gl.uniform1f(uniform("origin"),627*actor);
    nextBlink=performance.now()+1650;
  }
  const uniform=name=>gl.getUniformLocation(program,name);
  function frame(t){
    if(!ready)return;
    requestAnimationFrame(frame);
    if(!visible||document.hidden||t-last<32)return;
    const dt=Math.min(.09,(t-last)/1000);last=t;
    if(t>nextBlink+155)nextBlink=t+2600+1900*Math.random();
    const blink=Math.max(0,1-Math.abs(t-nextBlink-78)/77);
    const elapsed=(t-stamp)*rate;
    const offset=Math.floor(elapsed/69);
    const char=playing?words[cursor+offset]||" ":" ";
    const sound=playing&&!/\s|[.,?!;:]/.test(char);
    const target=!sound||/[mbp]/i.test(char)?0:/[aeiouy]/i.test(char)?.9:.34;
    opening+=(target-opening)*(1-Math.exp(-dt*26));
    purse+=((sound&&/[ouwq]/i.test(char)?.95:0)-purse)*(1-Math.exp(-dt*18));
    const s=reduced()?0:t/1000;
    const emphasis=playing&&!reduced()?Math.exp(-Math.max(0,t-pulse)/360):0;
    const yaw=.023*Math.sin(s*.82)+.014*Math.sin(s*1.65);
    const pitch=.013*Math.sin(s*1.31)+.032*emphasis+.011*opening;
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
    speak(u){playing=true;stamp=pulse=performance.now();rate=u.rate||1;words=u.text;cursor=0;if(box)box.dataset.speaking="true";},
    word(i){if(!playing||!Number.isInteger(i)||i<cursor)return;
      cursor=i;stamp=performance.now();
      if(stamp-pulse>1250&&(/[,.:!?] $/.test(words.slice(0,i))||i%4===0))pulse=stamp;
    },
    stop(){playing=false;if(box)box.dataset.speaking="false";}
  };
})();
