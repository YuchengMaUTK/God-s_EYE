// Red (R) and orange (L) are the only two labels this module can exchange.
// Fit once per physical cube. No state, face order, other clips or persistent
// palette is consulted. In particular, a guessed centre is not a class label.
const median=a=>{
  const n=a.length
  if(!n)return 0
  a.sort((x,y)=>x-y)
  return (a[(n-1)>>1]+a[n>>1])/2
}
const mad=(a,x)=>median(a.map(v=>Math.abs(v-x)))
const bound=(x,r)=>Math.max(-r,Math.min(r,x))
const warm=f=>f==='R'||f==='L'
function label(p){return p.indexOf(Math.max(...p))}
function ambient(c){
  if(!c.rgb||c.w<.25)return
  const k=label(c.p)
  if(k===1||k===4||c.p[k]<.72)return
  const v=Math.max(...c.rgb)
  if(v>48&&v<250)return [k,Math.log(v)]
}
function whiteLevels(faces){
  const groups=Array.from({length:6},()=>[])
  for(const cells of faces)for(const c of cells){
    const a=ambient(c)
    if(a)groups[a[0]].push(a[1])
  }
  return groups.map(a=>a.length>=3?median(a):null)
}
// Compare a green to other greens, a white to other whites, etc. Never
// estimate exposure from the red/orange ratio on the face being classified.
export function exposure(cells,levels){
  const delta=[]
  for(const c of cells){
    const a=ambient(c)
    if(a&&levels[a[0]]!=null)delta.push(a[1]-levels[a[0]])
  }
  return delta.length>=2?bound(median(delta),.30)*Math.min(1,delta.length/4):0
}

function feature(cell,shift){
  if(!cell.rgb||cell.p[1]+cell.p[4]<.64)return
  const [r,g,b]=cell.rgb
  if(r<52||g>.86*r||b>.67*r)return
  const hue=(g-b)/(r-Math.min(g,b))
  if(hue<-.48||hue>.84)return
  // Use the logarithm so an exposure change has the same meaning in a dark
  // and a bright room. Retain a small green contribution for clipped red.
  return {h:hue,l:Math.log(r+.35*g)-shift}
}

function describe(rows){
  const h=rows.map(x=>x.h),l=rows.map(x=>x.l)
  const a=median(h),b=median(l)
  return {h:a,l:b,sh:mad(h,a),sl:mad(l,b)}
}

// Split near the middle of the observed population. Missing/misread tiles
// are normal. Neither this split nor the final classifier imposes 9 + 9.
function split(points,key){
  const sorted=points.slice().sort((a,b)=>a[key]-b[key])
  const n=points.length,min=Math.max(5,Math.ceil(n*.36))
  let best
  for(let i=min;i<=n-min;i++){
    const gap=sorted[i][key]-sorted[i-1][key]
    const value=gap/(1+Math.abs(i-n/2)*.25)
    if(!best||best.value<value)best={value,groups:[sorted.slice(0,i),sorted.slice(i)]}
  }
  return best?.groups
}

export function relativePalette(shots){
  if(shots.length!==6||shots.some(s=>s.cells?.length!==9))return
  const levels=whiteLevels(shots.map(s=>s.cells))
  const points=[],reviewed=shots.every(s=>s.confirmed)
  for(const [face,s] of shots.entries()){
    const shift=exposure(s.cells,levels)
    for(const [i,c] of s.cells.entries()){
      const v=feature(c,shift)
      if(!v||c.w<.22)continue
      const fixed=s.confirmed?s.colors[i]:s.edits?.[i]
      if(fixed&&!warm(fixed))continue
      points.push({...v,face,fixed})
    }
  }
  if(points.length<13||points.length>21)return
  const fromLabels=reviewed?['R','L'].map(f=>points.filter(q=>q.fixed===f)):null
  for(const key of ['h','l']){
    const sets=fromLabels||split(points,key)
    if(!sets||sets.some(s=>s.length<5))continue
    const [red,orange]=sets.map(describe)
    const dh=orange.h-red.h,dl=orange.l-red.l
    const hue=dh>=Math.max(.13,3.5*Math.max(red.sh,orange.sh))
    const light=dl>=Math.max(.21,3.6*Math.max(red.sl,orange.sl))
    if(key==='h'&&!hue)continue
    // Two dim faces and two bright faces alone are not a pair of colours.
    // Require interleaved groups on multiple faces for a brightness split.
    if(key==='l'){
      if(!light||dh<-.055)continue
      const mixed=new Set(sets[0].filter(a=>sets[1].some(b=>a.face===b.face)).map(a=>a.face))
      if(!reviewed&&mixed.size<2)continue
    }
    if(sets.some((g,i)=>g.some(c=>c.fixed&&c.fixed!=='RL'[i])))continue
    return {levels,red,orange,hue,light,reviewed}
  }
}

// Signed distance from the colour boundary. Confident hue is more portable
// across face rotations. A brightness-only pair is local to its exposure.
export function relativeScore(c,ref,shift=0){
  if(!ref)return
  const q=feature(c,shift)
  if(!q)return
  const {red:r,orange:o,hue,light}=ref
  const h=q.h-(o.h+r.h)/2,l=q.l-(o.l+r.l)/2
  if(!hue&&Math.abs(h)>.18)return
  if(!hue&&Math.abs(l)>(o.l-r.l)/2+.19)return
  if(hue&&Math.abs(h)>(o.h-r.h)/2+.23)return
  const a=hue?bound(h/(o.h-r.h),1):bound(h/.25,.5)
  const b=light?bound(l/(o.l-r.l),1):0
  return hue?a+(light?.2*b:0):b+.35*a
}

export function relativeVote(p,cell,ref,shift){
  if(!ref||p[1]+p[4]<.64||Math.max(p[1],p[4])<Math.max(...p))return p
  const score=relativeScore(cell,ref,shift)
  if(score==null||Math.abs(score)<.15)return p
  const out=p.slice(),mass=p[1]+p[4]
  const strength=Math.min(.96,.52+Math.abs(score))
  out[1]=strength*mass/(1+Math.exp(12*score))+(1-strength)*p[1]
  out[4]=mass-out[1]
  return out
}
