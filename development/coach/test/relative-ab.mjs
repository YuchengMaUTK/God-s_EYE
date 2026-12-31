// Paired replay from identical observations, not two separate runs of a camera.
// Run relative-capture, relative-follow and relative-render first. No training.
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {FACES,play,home,list} from '../cube.mjs'
import {Scanner} from '../vision/scan-state.mjs'
import {frames as orientations,describe,rectify} from '../vision/evidence.mjs'
import * as next from '../vision/face-burst.mjs'
import {relativePalette} from '../vision/relative.mjs'

const root='assets/coach/relative/',path='../../../plans/GodsEye867_real_20261213/'
const load=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const virtual=load(root+'virtual.json')
const real=[]
// Load the actual baseline, including its original centre choice and live path.
const base='894f2a6'
function previous(name,remap={}){
  const src=execFileSync('git',['show',base+':development/coach/vision/'+name+'.mjs'],{encoding:'utf8'})
  const absolute=src.replace(/from '([.][^']+)'/g,(_,p)=>"from '"+(remap[p]||new URL('../vision/'+p,import.meta.url).href)+"'")
  return 'data:text/javascript;base64,'+Buffer.from(absolute).toString('base64')
}
const evidence=previous('evidence')
const old=await import(previous('face-burst',{'./evidence.mjs':evidence}))
const oldRectify=(await import(evidence)).rectify
const warm=c=>c==='L'||c==='R'
const blind=c=>warm(c)?'*':c
function follow(clip,initial){
  const {event_frames:events,solved}=load(path+'reports/full_conditioned_original/'+clip+'.json')
  const source=root+'follow/'+clip+'.json'
  if(!existsSync(source))return []
  const data=load(source).frames
  if(solved!==54||play(initial,events.map(e=>e[2]))!==home)return data.map(f=>({...f,truth:null}))
  return data.map(f=>{
    // Old turns are for scoring only. Skip transitions and unclear camera
    // orientations. Red and orange are identical for the orientation check.
    const seen=f.points?.filter(p=>p.w>=.35&&Math.max(...p.p)>.65)||[]
    if(seen.length<8||events.some(e=>Math.abs(e[1]-f.t)<.08))return {...f,truth:null}
    const state=play(initial,events.filter(e=>e[1]<f.t).map(e=>e[2]))
    const ranked=orientations.map(({ids})=>({ids,matches:seen.filter(p=>
      blind(state[ids[p.i]])===blind(describe(p.p).best)).length})).sort((a,b)=>b.matches-a.matches)
    const [x,y]=ranked
    if(x.matches<.82*seen.length||x.matches-y.matches<2)return {...f,truth:null}
    return {...f,truth:f.points.map(p=>state[x.ids[p.i]])}
  })
}
const coverage=[]
if(!process.argv.includes('--virtual')){
  const files=load(path+'local57/input.json')
  for(const file of readdirSync(root+'raw').sort()){
    const {clip,frames}=load(root+'raw/'+file)
    const sc=new Scanner()
    for(const f of frames){sc.done=null;sc.add(f)}
    const seen=sc.samples.filter(a=>a.length).length
    coverage.push({clip,seen})
    if(seen!==54)continue
    const truth=play(home,list(files[clip].scramble))
    const groups=[]
    for(let i=0;i<54;i+=9){
      // Proxy six photographs: top-weight observations per physical position,
      // with no imputation. Same number of sightings within each face.
      const samples=sc.samples.slice(i,i+9).map(a=>a.slice().sort((a,b)=>b.w-a.w))
      const n=Math.min(8,...samples.map(a=>a.length))
      groups.push({truth:truth.slice(i,i+9),rows:Array.from({length:n},(_,k)=>({cells:samples.map(a=>a[k])}))})
    }
    real.push({name:'real',id:clip,groups,checks:follow(clip,truth)})
  }
}
function scan(groups,app){
  const shots=[]
  let conflicts=0,prompts=0,reserved=0
  for(const {rows} of groups){
    const best=rows.reduce((a,b)=>a.quality<b.quality?b:a)
    const shot=app.readShot(rows,best,shots)
    const result=app.inspectFace(shot,shot.slot,shots)
    if(result.conflict||result.error){
      conflicts++
      if(app.reserveWarm?.(shot,result,shots))reserved++
      else prompts++
    }
    // A collision is counted, but allow both sides the same six inputs for
    // colour metrics. Do not feed the answer into a manual correction.
    shots.push(shot)
  }
  app.classifyBatch(shots)
  return {shots,conflicts,prompts,reserved}
}
const changes=[],stats={},timed=[]
function tally(name,stage,truth,x,y,location,centre=false){
  if(!FACES.includes(truth))return
  for(const key of [name,name==='real'?'physical':'virtual']){
    const all=stats[key]??={}
    for(const label of ['all',truth,warm(truth)?'warm':'other',...(centre?['centre']:[])]){
      const a=(all[stage]??={})[label]??={n:0,before:0,after:0,oldSwap:0,newSwap:0,oldUnknown:0,newUnknown:0,saved:0,lost:0}
      a.n++;a.before+=+(x===truth);a.after+=+(y===truth)
      a.oldSwap+=+(warm(truth)&&warm(x)&&x!==truth);a.newSwap+=+(warm(truth)&&warm(y)&&y!==truth)
      a.oldUnknown+=+(x==='-');a.newUnknown+=+(y==='-')
      a.saved+=+(x!==truth&&y===truth);a.lost+=+(x===truth&&y!==truth)
    }
  }
  if(x!==y)changes.push({name,stage,truth,x,y,location})
}
const sets=[]
for(const {name,id,groups,checks} of [...real,...virtual]){
  if(groups.length!==6||groups.some(g=>!g.rows.length))throw Error('missing face')
  const a=scan(groups,old),b=scan(groups,next)
  const ref=relativePalette(b.shots)
  const mode=!ref?'none':ref.hue?'hue':'brightness'
  let pre=0,post=0
  for(let j=0;j<6;j++)for(let i=0;i<9;i++){
    const truth=groups[j].truth[i],x=a.shots[j].colors[i],y=b.shots[j].colors[i]
    tally(name,'scan',truth,x,y,[id,j,i],i===4)
    pre+=+(x===truth);post+=+(y===truth)
  }
  // Simulate the same correct human review for both. No later frames used.
  const approved=a.shots.map((s,i)=>({...s,confirmed:true,slot:groups[i].truth[4],colors:groups[i].truth}))
  const left=old.faceReference(approved),right=next.faceReference(approved)
  for(const [j,f] of checks.entries()){
    if(!f.truth)continue
    const x=oldRectify(f,left),y=rectify(f,right)
    const label=p=>p.w>=.19&&Math.max(...p.p)>.425?describe(p.p).best:'-'
    for(let i=0;i<x.length;i++)tally(name,'live',f.truth[i],label(x[i]),label(y[i]),[id,f.t??j,i],x[i].i%9===4)
  }
  sets.push({name,id,mode,pre,post,prompts:[a.prompts,b.prompts],reserved:b.reserved,
    liveMode:right.relative?.hue?'hue':right.relative?'brightness':'none',
    observed:checks.length,verified:checks.filter(f=>f.truth).length})
  timed.push({name,groups,approved,left,right,checks:checks.filter(f=>f.points?.length)})
}
function timing(input){
  const batch=[],live=[]
  const frames=input.flatMap(row=>row.checks.map(f=>({f,row})))
  if(!frames.length)return
  const run=(fn,n)=>{
    const begin=performance.now()
    for(let i=0;i<n;i++)fn(i)
    return (performance.now()-begin)/n
  }
  for(let pass=0;pass<15;pass++){
    const b=[],l=[]
    for(const side of (pass%2?[1,0]:[0,1])){
      const api=side?next:old
      b[side]=run(k=>{
        const item=input[k%input.length]
        scan(item.groups,api)
        api.faceReference(item.approved)
      },input.length*10)
      const rows=frames.map(({f,row})=>[f,side?row.right:row.left])
      const method=side?rectify:oldRectify
      l[side]=run(k=>{const [f,r]=rows[k%rows.length];method(f,r)},rows.length*10)
    }
    if(pass>=4){batch.push(b);live.push(l)}
  }
  const med=a=>[0,1].map(i=>+a.map(b=>b[i]).sort((a,b)=>a-b)[a.length>>1].toFixed(5))
  return {frames:frames.length,scan:med(batch),live:med(live)}
}
const times=process.argv.includes('--time')?{real:timing(timed.filter(x=>x.name==='real')),virtual:timing(timed.filter(x=>x.name!=='real'))}:null
const out={base,coverage,stats,sets,changes,times}
writeFileSync(root+(times?'results':'check')+'.json',JSON.stringify(out,null,2))
for(const k of ['real','virtual','normal','warm','dim','narrow','compressed','amber','overlap']){
  if(!stats[k])continue
  const line=[k]
  for(const st of ['scan','live']){
    const a=stats[k][st]
    if(!a)continue
    const {n,oldSwap,newSwap,oldUnknown,newUnknown,saved,lost}=a.warm
    line.push(st,n,oldSwap+'->'+newSwap,'?',oldUnknown,newUnknown,'+',saved,'-',lost,'other',a.other.before+'->'+a.other.after+'/'+a.other.n)
  }
  console.log(...line)
}
console.log('changes',changes.length,'timings',times)
