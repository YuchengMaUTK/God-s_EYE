// Read-only re-score of the frozen real-front benchmark. Usage from development:
// node coach/test/warm-real.mjs [path/to/colour-real-v1] [python-with-opencv]
// The cache contains JPEG review crops and model probabilities, not temporal
// bursts or detector weights. This checks colour decisions only, not tracking.
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {warmPair,calibrated} from '../vision/evidence.mjs'

const folder=process.argv[2]||'assets/coach/colour-real-v1'
const load=name=>readFileSync(join(folder,name),'utf8').replace(/^\uFEFF/,'')
const baseline=JSON.parse(load('coach.json'))
const packed=load('report.html').match(/const faces=(\[.*\])\r?\n/)
assert(packed,'Expected the frozen report with embedded photographic crops')
// Never execute embedded scripts, never pass its reference labels to sampling.
const photos=JSON.parse(packed[1]).map(({idx,clip,time,corners,img})=>({idx,clip,time,corners,img}))
assert.equal(new Set(photos.map(f=>f.idx)).size,photos.length)
assert.equal(photos.length,Object.keys(baseline).length)

const extract=String.raw`
import os
for key in ('OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS'):
    os.environ[key]='1'
import base64,cv2,json,sys,numpy as np
cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)
src=np.float32([[0,0],[3,0],[3,3],[0,3]])
pixels=[]
for shot in json.load(sys.stdin):
    img=cv2.imdecode(np.frombuffer(base64.b64decode(shot['img']),dtype=np.uint8),cv2.IMREAD_COLOR)
    H=cv2.getPerspectiveTransform(src,np.float32(shot['corners']))
    rgb=[]
    for cell in range(9):
        # Same 7x7 stencil as face-grid.patch, omitting the logo on centre stickers.
        step=.105 if cell==4 else .068
        pts=np.float32([[cell%3+.5+i*step,cell//3+.5+j*step]
              for j in range(-3,4) for i in range(-3,4)
              if cell!=4 or max(abs(i),abs(j))==3])
        u,v=np.floor(cv2.perspectiveTransform(pts[None],H)[0]+.5).astype(int).T
        assert min(u)>=0 and min(v)>=0 and max(u)<img.shape[1] and max(v)<img.shape[0]
        s=img[v,u,::-1]
        rgb.append(np.sort(s,axis=0)[len(s)//2].tolist())
    pixels.append(rgb)
json.dump(pixels,sys.stdout)
`
const decoded=spawnSync(process.argv[3]||'python',['-B','-c',extract],{
  input:JSON.stringify(photos),encoding:'utf8',maxBuffer:8*1024*1024
})
if(decoded.error)throw decoded.error
assert.equal(decoded.status,0,decoded.stderr)
const rgb=JSON.parse(decoded.stdout)
const observations=photos.map(({idx,clip,time},i)=>{
  const {p,colors}=baseline[idx]
  assert.equal(p.length,9)
  return {idx,clip,time,colors,cells:p.map((v,j)=>({p:v,rgb:rgb[i][j],w:1}))}
})
const videoCount=rows=>new Set(rows.map(x=>x.clip)).size
const known='WRGYOB'
function predict(row,reference){
  // Each group contains exactly one observation of an independent cell.
  const samples=reference.flatMap(r=>r.cells.map(cell=>[cell]))
  const ref=Array(6).fill(null)
  ref.warm=warmPair(samples)
  const after=!ref.warm?row.colors:row.cells.map(({p,rgb},j)=>{
    const v=calibrated([...p],rgb,ref)
    if(v.every((x,i)=>x===p[i]))return row.colors[j]
    const c=Math.max(...v)
    return c>.4?known[v.indexOf(c)]:'?'
  }).join('')
  return {idx:row.idx,clip:row.clip,time:row.time,other:reference.some(r=>r!==row),
    used:!!ref.warm,before:row.colors,after}
}
const protocols={
  single:(x,y)=>x===y,
  earlierOnly:(x,y)=>y.time<x.time,
  currentPlusEarlier:(x,y)=>x===y||y.time<x.time,
  // Non-causal upper-coverage diagnostic, never used in the online variant.
  offlineOtherOnly:(x,y)=>x!==y
}
const predictions=Object.entries(protocols).map(([mode,include])=>[mode,
  observations.map(x=>predict(x,observations.filter(y=>y.clip===x.clip&&include(x,y))))])

// Reference data enters only here, after all predictions are fixed.
const truth=new Map(JSON.parse(load('cohort.json')).map(({id,truth})=>[String(id),truth]))
function score(rows,field){
  const correct=rows.filter(r=>r[field]===r.truth).length
  const rejected=rows.filter(r=>r[field]==='?').length
  return {correct,wrong:rows.length-correct-rejected,rejected}
}
function summarize(rows){
  const before=score(rows,'before'),after=score(rows,'after')
  const rescued=rows.filter(x=>x.before!==x.truth&&x.after===x.truth).length
  const regressed=rows.filter(x=>x.before===x.truth&&x.after!==x.truth).length
  const changes=rows.filter(x=>x.after!==x.before).length
  const confusion=field=>[rows.filter(x=>x.truth==='R'&&x[field]==='O').length,rows.filter(x=>x.truth==='O'&&x[field]==='R').length]
  return {n:rows.length,before,after,changes,rescued,regressed,redOrangeBefore:confusion('before'),redOrangeAfter:confusion('after')}
}
function coverage(rows){return {faces:rows.length,clips:videoCount(rows)}}
const output={input:coverage(observations),source:'240px report JPEG, cached coach.json p, unit weights, no temporal duplicates',confusionOrder:['R->O','O->R']}
for(const [mode,rows] of predictions){
  const valid=rows.flatMap(r=>{
    const label=truth.get(String(r.idx))
    assert.equal(label?.length,9)
    return [...label].map((t,j)=>({idx:r.idx,clip:r.clip,time:r.time,used:r.used,cell:j+1,
      before:r.before[j],after:r.after[j],truth:t})).filter(x=>x.truth!=='?')
  })
  const warm=valid.filter(x=>'RO'.includes(x.truth))
  const covered=rows.filter(x=>x.used)
  output[mode]={hasOtherFace:coverage(rows.filter(x=>x.other)),calibrated:coverage(covered),
    calibratedWithOtherFace:coverage(covered.filter(x=>x.other)),all:summarize(valid),
    red:summarize(warm.filter(x=>x.truth==='R')),orange:summarize(warm.filter(x=>x.truth==='O')),
    warmCentres:summarize(warm.filter(x=>x.cell===5)),warmCovered:summarize(warm.filter(x=>x.used)),
    changed:valid.filter(x=>x.after!==x.before)}
}
console.log(JSON.stringify(output,null,2))
