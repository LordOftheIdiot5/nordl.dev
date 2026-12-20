/* Speech boundaries are the clock. Shape transitions inside a word are
   estimates, never a microphone recording or a second speech generator. */
(()=>{
 function score(text){
   const spans=[];
   for(const m of text.toLowerCase().matchAll(/[a-z0-9’']+|[.,?!;:]/g)){
     const shapes=[];
     let duration=0;
     // Approximate common silent endings, long vowels, and latch closures
     // without changing the character indices reported by the speech engine.
     const sound=m[0].replace(/^kn/,"n").replace(/^wr/,"r").replace(/tion$/,"shun")
       .replace(/ough$/,"oh").replace(/([a-z]{2,}[^aeiouy])e$/,"$1")
       .replace(/([bmpfvtls])\1/g,"$1").replace(/\d/g,n=>["ziro","wun","too","three","for","faiv","siks","seven","eit","nain"][+n]);
     for(const [unit] of sound.matchAll(/tch|sh|ch|th|ph|wh|oo|ou|ow|oa|ee|ea|ai|ay|oi|au|er|[a-z0-9.,?!;:]/g)){
       const [ms,open,lip]=/^[.,?!;:]$/.test(unit)?[235,0,0]:
        /^[mpb]$/.test(unit)?[80,0,0]:/^(ph|f|v)$/.test(unit)?[75,.13,-.1]:
        /^(oo|wh|w|u)$/.test(unit)?[95,.37,1]:/^(ou|ow|oa|o|au|oi)$/.test(unit)?[113,.69,.79]:
        /^(sh|tch|ch|j)$/.test(unit)?[90,.29,.45]:/^(ee|ea|e|i|y)$/.test(unit)?[84,.43,-.53]:
        /^(ai|ay|a|er|[0-9])$/.test(unit)?[110,.88,.03]:[57,.24,0];
       if(/^[mbp]$/.test(unit))shapes.push({at:duration+8,open:0,lip:0});
       shapes.push({at:duration+ms*.46,open,lip});duration+=ms;
     }
     if(shapes.length)spans.push({i:m.index,duration,shapes});
   }
   return spans;
 }
 function pose(spans,elapsed,locked){
   for(const [i,s] of spans.entries()){
     if(elapsed>=s.duration){
       elapsed-=s.duration;
       if(locked&&i===0)return [0,0];
       continue;
     }
     let a=s.shapes[0];
     for(const b of s.shapes.slice(1)){
       if(elapsed<=b.at){
         const t=Math.max(0,(elapsed-a.at)/(b.at-a.at));
         const blend=t*t*(3-2*t);
         return [a.open+(b.open-a.open)*blend,a.lip+(b.lip-a.lip)*blend];
       }
       a=b;
     }
     return [a.open,a.lip];
   }
   return [0,0];
 }
 window.NordlArticulation={score,pose};
})();
