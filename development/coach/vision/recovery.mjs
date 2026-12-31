// A regrip can expose stickers hidden in the previous view. Collect only
// repeated readings in the physical centre frame, never image coordinates.
import {FACES} from '../cube.mjs'
import {permutation} from '../../src/adapters/puzzles/333/review/view-math.js'

export const moves=Array.from(FACES,f=>[f,f+"'",f+'2']).flat()
let table
function index(){
  // Allocate only after sustained disagreement. Reuse the same permutations
  // for every cube state. Opposite layers commute; keep one equivalent order.
  const perms=moves.map(permutation)
  const capacity=1+18*(1+15+15**2+15**3)
  const maps=new Uint8Array(54*capacity),codes=new Uint32Array(capacity)
  let count=1
  for(let i=0;i<54;i++)maps[i]=i
  function visit(parent,prev,depth){
    for(let m=0;m<moves.length;m++){
      const f=Math.floor(m/3)
      if(f===prev||prev===f+3)continue
      const n=count++,p=perms[m]
      codes[n]=19*codes[parent]+m+1
      for(let i=0;i<54;i++)maps[n*54+i]=maps[parent*54+p[i]]
      if(depth<4)visit(n,f,depth+1)
    }
  }
  visit(0,-1,1)
  return {maps,codes,count}
}
function match(labels,cells){
  table??=index()
  const {maps,codes,count}=table
  let winner=0,best=Infinity,runner=Infinity
  // Compare against all shorter explanations too, including no move.
  for(let k=0;k<count;k++){
    let misses=0
    for(let i=0;i<cells.length&&misses<runner;i++){
      const cell=cells[i]
      if(labels[maps[k*54+cell.id]]!==cell.label)misses++
    }
    if(misses<best){runner=best;best=misses;winner=k}
    else if(misses<runner)runner=misses
  }
  if(!winner||runner-best<2||best>(cells.length>=22?1:0))return null
  const path=[]
  for(let code=codes[winner];code;code=Math.floor(code/19))path.unshift(moves[code%19-1])
  if(path.length===4&&cells.length<16)return null
  return path
}

export class Recovery{
  samples=new Map()
  checked=-Infinity
  count=0
  anchored=false
  observe({views,cells},t,labels,search){
    // Two different known centres uniquely fix a cube's orientation.
    const anchors=views.filter(v=>v.good>=2&&!v.bad)
    this.anchored=anchors.length===1
    if(!this.anchored)return
    const view=anchors[0],visible=[]
    for(const {i,p,w,d=0} of cells){
      if(w<.32||d>.17)continue
      const peak=Math.max(...p)
      if(peak<.6)continue
      const id=view.ids[i],label=p.indexOf(peak)
      visible.push({id,label})
    }
    if(visible.length<5)return
    for(const [id,x] of this.samples)if(t-x.last>4)this.samples.delete(id)
    const differs=({id,label})=>this.samples.has(id)&&this.samples.get(id).label!==label
    // Another layer moved during recovery. Do not assemble a hybrid of two cubes.
    if(visible.filter(differs).length>=2)this.samples.clear()
    for(const {id,label} of visible){
      const old=this.samples.get(id)
      if(!old||old.label!==label)this.samples.set(id,{id,label,first:t,last:t,n:1})
      else {old.n++;old.last=t}
    }
    const stable=[...this.samples.values()].filter(x=>x.n>=2&&x.last-x.first>=.065)
    this.count=stable.length
    if(!search||this.count<12||t-this.checked<.28)return
    this.checked=t
    const path=match(labels,stable)
    if(!path)return
    // A recent change must never be ignored in favour of earlier stable cells.
    const candidate=Uint8Array.from(labels)
    for(const m of path){
      const before=candidate.slice(),perm=permutation(m)
      for(let i=0;i<54;i++)candidate[i]=before[perm[i]]
    }
    if(visible.some(x=>candidate[x.id]!==x.label))return
    return {path,view}
  }
}
