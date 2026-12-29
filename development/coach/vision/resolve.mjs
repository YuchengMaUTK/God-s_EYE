import {FACES,home,slot,checkState} from '../cube.mjs'

// At each slot only consider colors actually supported by camera observations.
// The two best lawful assemblies must be separated. A missing cell is never inferred.
const sets=['UR UF UL UB DR DF DL DB FR FL BL BR','URF UFL ULB UBR DFR DLF DBL DRB'].map(x=>x.split(' '))
function solutions(names,rows){
  const radix=names[0].length
  const groups=names.map(name=>{
    const part=slot(name)
    const cells=Array.from(name,f=>part.cells[part.slot.indexOf(f)])
    const variants=[]
    for(const [id,b] of names.entries())for(let o=0;o<radix;o++){
      const colors=b.slice(o)+b.slice(0,o)
      let cost=0
      for(let j=0;j<radix;j++){
        const v=rows[cells[j]],c=FACES.indexOf(colors[j]),p=v.p[c]
        if(p<.165||p<.38*v.conf){cost=Infinity;break}
        cost+=Math.log(v.conf/p)*Math.min(3,Math.sqrt(v.mass))
      }
      if(Number.isFinite(cost))variants.push({id,colors,cells,cost,o})
    }
    return variants
  })
  // Track which physical pieces are used, permutation parity and orientation sum.
  let layer=new Map([[0,[{parity:0,twist:0,used:0,cost:0,choices:[]}]]])
  for(const variants of groups){
    const next=new Map()
    for(const pair of layer.values())for(const old of pair)for(const v of variants){
      if(old.used&(1<<v.id))continue
      let parity=old.parity
      for(let a=old.used>>(1+v.id);a;a&=a-1)parity^=1
      const twist=(old.twist+v.o)%radix,used=old.used|(1<<v.id)
      const key=(used*radix+twist)*2+parity
      const keep=next.get(key)||[],cost=v.cost+old.cost
      if(keep.length===2&&cost>=keep[1].cost)continue
      keep.push({used,parity,twist,cost,choices:old.choices.concat(v)})
      keep.sort((x,y)=>x.cost-y.cost)
      if(keep.length>2)keep.pop()
      next.set(key,keep)
    }
    if(!next.size)return []
    layer=next
  }
  return [...layer.values()].flat().filter(v=>v.twist===0)
}
export function resolve(rows){
  if(rows.length!==54||rows.some(v=>!v?.seen))return null
  for(let i=4;i<54;i+=9)if(rows[i].best!==home[i]||rows[i].conf<.7)return null
  const options=[]
  const [edges,corners]=sets.map(g=>solutions(g,rows))
  for(const e of edges)for(const c of corners){
    if(e.parity!==c.parity)continue
    const state=home.split('')
    for(const v of e.choices.concat(c.choices))v.cells.forEach((i,j)=>state[i]=v.colors[j])
    options.push({cost:e.cost+c.cost,state:state.join('')})
  }
  options.sort((x,y)=>x.cost-y.cost)
  if(!options.length||options.length>1&&options[1].cost-options[0].cost<1.5)return null
  const {state,cost}=options[0]
  if(cost>4.25||checkState(state))return null
  const changes=rows.reduce((n,v,i)=>n+(state[i]!==v.best),0)
  return changes<=3?{state,changes}:null
}
