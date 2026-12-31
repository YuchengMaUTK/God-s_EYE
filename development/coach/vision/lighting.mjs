// Camera coordinates: x right, y down, z towards the camera. Only directional
// hypotheses are persisted within this camera session, never bitmaps or IDs.
const clip=v=>Math.min(1,Math.max(0,v))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=v=>{
  const len=Math.hypot(...v)
  return len>1e-7?v.map(x=>x/len):null
}
export function reflected(normal,x,y,c){
  const v=unit([(c[9]-x)*c[12]/c[11],(c[10]-y)*c[12]/c[11],1])
  const n=unit(normal)
  if(!n||!v||dot(n,v)<.28)return null
  const k=2*dot(n,v)
  return n.map((a,i)=>k*a-v[i])
}
const min=c=>Math.min(...c)
const max=c=>Math.max(...c)
const sat=c=>(max(c)-min(c))/Math.max(1,max(c))
const mid=a=>a.sort((a,b)=>a-b)[a.length>>1]

// A brighter but less saturated observation of the same coloured material.
// Pure white and a uniform clipped red channel alone are not evidence.
export function wash(base,c){
  if(max(base)<58||sat(base)<.29||max(c)+10<max(base))return 0
  return clip((min(c)-min(base)-10)/55)*clip((sat(base)-sat(c)-.04)/.26)
}

// A/B tests use identical projected sample sites. Inspect coherent RGB pixels
// before computing channel medians. Reject small isolated glints and dark seams.
export function inspect(ch){
  const n=ch[0].length
  const floor=[]
  for(let j=0;j<n;j++)floor.push(Math.min(ch[0][j],ch[1][j],ch[2][j]))
  const sorted=floor.slice().sort((a,b)=>a-b)
  const lo=sorted[Math.floor(.22*n)],hi=sorted[Math.floor(.91*n)]
  const rgb=ch.map(a=>mid(a.slice()))
  if(hi<68||hi-lo<21)return {rgb,glare:0,signal:0}
  const low=[[],[],[]],high=[[],[],[]]
  const bound=lo+.38*(hi-lo)
  for(let j=0;j<n;j++){
    const g=floor[j]<=bound?low:floor[j]>=hi?high:null
    if(g)for(let k=0;k<3;k++)g[k].push(ch[k][j])
  }
  const base=low.map(mid),bright=high.map(mid)
  const evidence=wash(base,bright)*clip((max(bright)-160)/60)
  if(evidence<.08)return {rgb,glare:0,signal:0}
  // A glint should brighten the interior. White along a single boundary is
  // usually a neighbouring sticker, a logo, or a corner entering the ROI.
  let core=0
  const side=Math.sqrt(n)
  if(Number.isInteger(side)){
    for(let y=1;y<side-1;y++)for(let x=1;x<side-1;x++){
      if(floor[x+side*y]>bound)core++
    }
  }
  const signal=core>=2&&min(bright)>80&&max(bright)>211&&
    (max(bright)>max(base)+8||max(bright)>=250)?evidence:0
  const coverage=1-low[0].length/n
  return {rgb:evidence>=.23?base:rgb,glare:evidence*Math.min(1,coverage*1.6),signal}
}

// Estimate peaks on the sphere. Each exposure can vote at most once per
// direction. Multiple LEDs/windows may coexist. Never infer from a single frame.
export class Lighting {
  sources=[]
  peaks=[]
  last=-Infinity
  constructor(mode='C'){this.directional=mode==='C'}
  resume(){
    // Attaching the same MediaStream to the practice <video> may restart
    // its media clock after manual review. Rebase only established sources.
    this.rebase=true
  }
  begin(t,image){
    this.t=t
    if(!this.directional)return
    if(this.rebase){
      this.peaks=this.peaks.filter(p=>p.confirmed)
      for(const p of this.peaks){p.at+=t-this.last;p.start+=t-this.last}
      this.sceneAt=undefined
      this.rebase=false
    }else if(t<this.last||t-this.last>45)this.clear()
    this.last=t
    // Slow background sample: only used to detect a changed exposure/room.
    // Ignore the centre of the image where the cube normally sits.
    if(image&&!(t-this.sceneAt<1)){
      this.sceneAt=t
      this.ctx??=new OffscreenCanvas(24,16).getContext('2d',{willReadFrequently:true,alpha:false})
      const ctx=this.ctx
      ctx.drawImage(image,0,0,24,16)
      const pix=ctx.getImageData(0,0,24,16).data,avg=[0,0,0]
      let count=0
      for(let j=0;j<384;j++){
        if(j>=72&&j<312&&j%24>=4&&j%24<20)continue
        for(let k=0;k<3;k++)avg[k]+=pix[4*j+k]
        count++
      }
      const scene=avg.map(x=>x/count)
      if(this.scene&&Math.hypot(...scene.map((x,i)=>x-this.scene[i]))>86)this.clear()
      this.scene=scene
    }
    this.peaks=this.peaks.filter(p=>t-p.at<18)
    this.sources=this.peaks.filter(p=>p.confirmed)
      .sort((p,q)=>q.mass-p.mass).slice(0,3).map(p=>({l:p.l,strength:clip(p.mass/3)*clip(1-(t-p.at)/18)}))
  }
  clear(){this.peaks=[];this.sources=[];this.scene=null;this.sceneAt=undefined}
  rate(observation,normal,x,y,c,weight){
    if(!this.directional)return 0
    if(!this.sources.length&&(observation.signal<.30||weight<.58))return 0
    const l=reflected(normal,x,y,c)
    if(!l)return 0
    let risk=0
    for(const s of this.sources)risk=Math.max(risk,s.strength*clip((dot(s.l,l)-.88)/.105))
    if(weight>=.58&&observation.signal>=.30){
      const m=observation.signal*weight
      let near=null,d=.952
      for(const p of this.peaks){
        const v=dot(p.l,l)
        if(v>d){near=p;d=v}
      }
      if(near&&near.at!==this.t){
        // Isolated flashes several turns apart don't establish a light.
        // Require one locally continuous observation before retaining a peak.
        if(!near.confirmed&&this.t-near.at>.35){
          near.start=this.t;near.frames=0;near.mass=0
        }
        const prev=Math.min(7,near.mass)*Math.exp(-(this.t-near.at)/12)
        near.l=unit(l.map((x,i)=>x*m+prev*near.l[i]))
        near.mass=prev+m;near.frames++;near.at=this.t
        if(near.frames>=3&&near.at-near.start>=.09&&near.mass>=1.25)near.confirmed=true
      }else if(!near&&this.peaks.length<18){
        this.peaks.push({l,at:this.t,start:this.t,frames:1,mass:m})
      }
    }
    return risk
  }
}

// Relative evidence only inside a geometrically stable burst. Hold full
// weight if there is no better observation, even at a predicted specular angle.
export function preferred(items){
  if(items.length<2||!items.some(c=>c.glare!=null))return items
  const viable=items.filter(c=>c.w>=.25&&max(c.rgb)>60)
  if(!viable.length)return items
  const base=viable.slice().sort((a,b)=>min(a.rgb)-min(b.rgb))[Math.floor(.2*viable.length)].rgb
  const loss=items.map(c=>{
    const relative=wash(base,c.rgb)
    const risk=c.risk||0
    return clip(Math.max(relative,c.glare||0)*(1+.7*risk)+risk*.16*clip((min(c.rgb)-min(base))/24))
  })
  const best=Math.min(...loss)
  if(Math.max(...loss)-best<.055)return items
  return items.map((c,i)=>({...c,keep:Math.max(.035,(1-loss[i])/(1-best))**2}))
}

// In live mode anonymous cube axes can change at each fit. Match by screen
// position and normal, never by array index. History consists of raw samples
// only. Never replace a current vote by an older prediction of a turn.
export class LiveColours {
  clear(){this.history=[]}
  constructor(){this.clear()}
  apply(items,t){
    const previous=this.history.at(-1)
    if(!previous||t<=previous.t||t-previous.t>.16)this.clear()
    const match=(a,b)=>dot(a.n,b.n)>.994&&Math.abs(a.size/b.size-1)<.10&&
      Math.hypot(a.x-b.x,a.y-b.y)<.21*Math.min(a.size,b.size)
    const stable=(a,b)=>a.p.indexOf(max(a.p))===b.p.indexOf(max(b.p))||
      (Math.min(max(a.p),max(b.p))<.8&&a.p[1]+a.p[4]>.7&&b.p[1]+b.p[4]>.7)
    if(this.history.length){
      let aligned=0,changed=0
      for(const c of items){
        const prev=previous.items.find(p=>match(c,p))
        if(!prev)continue
        aligned++
        if(!stable(prev,c)&&max(prev.p)>.68&&max(c.p)>.68)changed++
      }
      if(changed||aligned<Math.max(5,.78*Math.max(items.length,previous.items.length)))this.clear()
    }
    this.history=this.history.filter(h=>t-h.t<.23).slice(-3)
    for(const c of items){
      let bad=c.glare
      const earlier=[]
      for(const h of this.history){
        const old=h.items.find(p=>match(c,p))
        if(!old||old.w<.35||!stable(c,old))continue
        const relative=wash(old.rgb,c.rgb)
        bad=Math.max(bad,relative)
        if(old.glare<.12&&relative>.16&&old.p[1]+old.p[4]>.74&&c.p[1]+c.p[4]>.74)earlier.push(old)
      }
      // The tracker will still calibrate and verify THIS frame's network
      // probabilities. Do not count a previous prediction a second time.
      if(earlier.length>=2){
        const clean=earlier.map(a=>a.rgb)
        c.point.rgb=[0,1,2].map(i=>mid(clean.map(x=>x[i])))
      }else if(c.glare>.18)c.point.rgb=c.rgb
      if(bad>.08)c.point.w*=1-.68*clip(bad*(1+.7*c.risk))
    }
    this.history.push({t,items:items.map(({point,...rest})=>rest)})
  }
}
