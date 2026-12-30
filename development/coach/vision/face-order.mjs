// Each string is a photograph, left to right, top to bottom. Its centre
// names the face. A photograph may be rotated, never reflected or recoloured.
import {FACES,cubies,names,checkState} from '../cube.mjs'

export const rotateFace=(s,n=1)=>{
  for(let i=0;i<(n&3);i++)s=[6,3,0,7,4,1,8,5,2].map(k=>s[k]).join('')
  return s
}
export const splitFaces=s=>Array.from(FACES,(_,i)=>s.slice(i*9,i*9+9))
const around=Array.from(FACES,(_,i)=>[1,5,7,3].map(k=>{
  const edge=cubies.find(b=>b.cells.includes(i*9+k))
  return FACES[Math.floor(edge.cells.find(v=>v!==i*9+k)/9)]
}))

export function assemble(photos){
  if(!Array.isArray(photos)||photos.length!==6||photos.some(s=>typeof s!=='string'||s.length!==9))
    throw Error('请先确认六张完整的照片。')
  const centres=photos.map(s=>s[4])
  const total=photos.join('')
  const counts=Array.from(FACES,f=>[...total].filter(x=>x===f).length)
  const complete=/^[URFDLB]{54}$/.test(total)
  const matched=complete&&new Set(centres).size===6
  const balanced=counts.every(n=>n===9)
  // Without six distinct centres, retain photo order for the legality check.
  // No rotation can repair a missing centre, and checkState verifies all six.
  const order=matched?Array.from(FACES,f=>centres.indexOf(f)):[0,1,2,3,4,5]
  const turns=photos.map(s=>[0,1,2,3].map(n=>rotateFace(s,n)))
  const states=new Map()
  let tried=0
  // Do not stop at the first legal state. Symmetric patterns can give the
  // same state from many rotations. Check each distinct result once.
  for(let i=0;i<4096;i++){
    tried++
    let candidate=''
    for(const p of order)candidate+=turns[p][(i>>(2*p))&3]
    if(!states.has(candidate))states.set(candidate,!checkState(candidate))
  }
  const solutions=Array.from(states).filter(r=>r[1]).map(r=>r[0])
  let issue='',suspect=[]
  if(!complete){
    issue='还有未确认的颜色，请点开带标记的照片。'
    suspect=photos.map((s,i)=>/[^URFDLB]/.test(s)?i:-1).filter(i=>i>=0)
  }else if(!matched){
    suspect=centres.map((c,i)=>centres.indexOf(c)!==centres.lastIndexOf(c)?i:-1).filter(i=>i>=0)
    issue='有两张照片的中心颜色相同。请对照照片改色，或用缺少的'+Array.from(FACES).filter(f=>!centres.includes(f)).map(f=>names[f]).join('、')+'色中心面替换重复的一面。'
  }else if(!balanced){
    const excess=Array.from(FACES).filter((_,i)=>counts[i]>9)
    issue=Array.from(FACES).flatMap((f,i)=>counts[i]===9?[]:[names[f]+'色 '+counts[i]+' 格']).join('，')+'。每种应有 9 格，先看标记的面。'
    suspect=photos.flatMap((s,i)=>excess.some(f=>(s.slice(0,4)+s.slice(5)).includes(f))?[i]:[])
  }else if(!solutions.length)issue='请对照照片再看一遍颜色。如果拍摄中拧动过一层，请先把它转回去，或重新拍摄受影响的面。'
  return {solutions,tried,issue,suspect}
}

// When two real cubes could produce the same six photos, ask which coloured
// centre sits above one pictured face. Symmetry means a state can allow more
// than one answer. Pick a question that narrows the set for every answer.
export function nextNeighbour(photos,solutions){
  let best=null
  for(const [photo,s] of photos.entries()){
    const f=FACES.indexOf(s[4])
    const groups={}
    for(let k=0;k<4;k++){
      const rotated=rotateFace(s,k)
      const compatible=solutions.filter(state=>state.slice(f*9,f*9+9)===rotated)
      if(compatible.length)groups[around[f][k]]=compatible
    }
    const largest=Math.max(...Object.values(groups).map(a=>a.length))
    if(largest>0&&largest<solutions.length&&(!best||largest<best.largest))best={photo,groups,largest}
  }
  return best
}
