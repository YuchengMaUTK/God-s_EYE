// 与原版复盘器共用物理坐标、贴纸置换和转动约定。此文件只读引用原组件。
import {BLOCKS,FACELETS,FACES,identity} from '../src/adapters/puzzles/333/review/model-state.js'
import {permutation} from '../src/adapters/puzzles/333/review/view-math.js'
import {home,palette,names} from '../src/adapters/puzzles/333/blind/bld-cube.js'
import {lastLayerLibrary} from './last-layer.mjs'
export {BLOCKS,FACES,home,palette,names,identity}
export const list=s=>s.trim().split(/\s+/).filter(Boolean)
export const inverse=m=>m.endsWith('2')?m:m.endsWith("'")?m[0]:m+"'"
export const back=seq=>seq.slice().reverse().map(inverse)
export const fmt=m=>m?.replace("'","′")||''
export const faceName={U:'顶',R:'右',F:'前',D:'底',L:'左',B:'后'}
export const cn=m=>m?faceName[m[0]]+'面'+(m[1]==='2'?'转半圈':m[1]==="'"?'逆时针转 90°':'顺时针转 90°'):''
export const turn=(s,m)=>Array.from(permutation(m),i=>s[i]).join('')
export const play=(s,path)=>path.reduce(turn,s)
// For a half turn either direction is valid. Keep the current lesson and show
// just the remaining quarter even when the camera resolves two separate moves.
export function guideStep(group,state){
  const {expected,path,n}=group
  const at=expected.indexOf(state,Math.max(0,n-1))
  if(at>=0)return {...group,n:at,partial:null}
  const word=path[n]
  if(word?.endsWith('2')){
    for(const quarter of [word[0],word[0]+"'"]){
      if(turn(expected[n],quarter)===state)return {...group,partial:quarter}
    }
  }
  return null
}
export const colors=id=>Array.from(id,v=>names[v]).join('')
export const cubies=BLOCKS.map(({cells},i)=>({i,cells:cells.map(c=>c.index),slot:cells.map(c=>c.face).join('')}))
const slots=new Map(cubies.map(x=>[identity(x.slot),x]))
export const slot=id=>slots.get(identity(id))
function pieces(s){
  const map=new Map()
  for(const b of cubies){
    const colors=b.cells.map(i=>s[i]).join('')
    map.set(identity(colors),{...b,colors})
  }
  return id=>map.get(identity(id))
}
export const locate=(s,id)=>pieces(s)(id)
export const where=(s,id)=>Array.from(locate(s,id).slot,f=>faceName[f]).join('')
const edgeOrder='UR UF UL UB DR DF DL DB FR FL BL BR'.split(' ')
const cornerOrder='URF UFL ULB UBR DFR DLF DBL DRB'.split(' ')
// 六面手工扫描的独立检查。允许同块循环换位，拒绝镜像、奇偶矛盾或不可能的单块翻转。
export function checkState(s){
  if(s.length!==54||/[^URFDLB]/.test(s))return '还有格子没填完，请补齐六面。'
  for(const f of FACES){
    const n=[...s].filter(x=>x===f).length
    if(n!==9)return names[f]+'色有 '+n+' 格，应为 9 格。请核对用色。'
    if(s[4+9*FACES.indexOf(f)]!==f)return '请核对六个中心块的位置。'
  }
  let parity=0
  for(const order of [edgeOrder,cornerOrder]){
    const n=order[0].length,used=[]
    let twist=0
    for(const loc of order){
      const b=slot(loc)
      const value=[...loc].map(f=>s[b.cells[b.slot.indexOf(f)]]).join('')
      const p=order.findIndex(x=>identity(x)===identity(value))
      const at=colors(loc)+(n===2?'棱位':'角位')
      if(p<0)return at+'的颜色组合不成立，请检查这几个面。'
      if(used.includes(p))return colors(value)+(n===2?'棱块':'角块')+'重复了，请检查 '+at+'。'
      const j=(value+value).indexOf(order[p])
      if(j<0)return at+'的颜色顺序异常，请核对拍摄朝向。'
      twist+=j
      parity+=used.filter(k=>k>p).length
      used.push(p)
    }
    if(twist%n)return n===2?'棱块翻转方向不一致。请检查每面上边的朝向。':'角块朝向不一致。请检查每面上边的朝向。'
  }
  return parity%2?'棱块和角块的位置不相容，请核对识别结果。':''
}

const cross=['UF','UR','UB','UL'],white=['UFR','URB','UBL','ULF'],mid=['FR','RB','BL','LF']
const yellow=['DF','DR','DB','DL'],corners=['DFR','DRB','DBL','DLF']
const ready=(s,id)=>slot(id).cells.every(i=>s[i]===home[i])
const onTop=(s,id)=>s[slot(id).cells.find(i=>home[i]==='D')]==='D'
const stages=[
  ['白色十字',cross,'棱块归位','白色面四条棱拼成十字，每条棱的侧色也要对齐对应中心。'],
  ['底层角块',white,'角块归位','把带白色的四个角块放回三个同色中心之间，完成白色一层。'],
  ['中层棱块',mid,'棱块归位','把不带白色和黄色的四条棱分别放回中层。'],
  ['黄色十字',yellow,'黄面朝外','让黄色中心周围的四格都露出黄色，先不要求侧色对齐。'],
  ['黄色顶面',corners,'角块翻色','翻正四个带黄色的角块，让黄色铺满整面。'],
  ['顶角归位',corners,'角块归位','检查每个黄色角块的两个侧色，让它们与中心相符。'],
  ['顶棱归位',yellow,'棱块归位','将余下的黄色棱块送回对应位置，六面恢复同色。']
].map(([label,ids,unit,goal],i)=>({label,ids,unit,goal,i}))
const advanced=[
  {...stages[0],label:'Cross 十字'},
  {i:1,label:'F2L 前两层',unit:'配对归位',ids:mid,goal:'观察角块和对应的棱块，将四组角棱对分别送回槽位。'},
  {i:4,label:'OLL 顶层朝向',unit:'黄色朝外',ids:yellow.concat(corners),goal:'观察黄色贴纸的分布，用一组公式翻正整个黄面，前两层保持完整。'},
  {i:6,label:'PLL 顶层排列',unit:'位置正确',ids:corners.concat(yellow),goal:'根据四周侧色辨认排列，交换顶层棱角，最后对齐侧面中心。'}
]
export const tracks=[stages,advanced]
export const courseNames=['三阶入门 · 层先法','三阶进阶 · CFOP']
export const indexOfPhase=(phase,c)=>c?[0,1,1,2,2,3,3,4][phase]:phase
export function progress(s,stage,c=0){
  const meta=tracks[c][stage]
  if(!meta)return []
  return meta.ids.map(id=>c&&stage===1?ready(s,id)&&ready(s,'U'+id):
    (c?stage===2:stage===3||stage===4)?onTop(s,id):ready(s,id))
}
export function stageOf(s,c=0){
  return tracks[c].findIndex((_,i)=>progress(s,i,c).includes(false))
}
const side='FRBL'
const around=(m,k)=>side.includes(m[0])?side[(side.indexOf(m[0])+k)%4]+m.slice(1):m
export const lastLayer=lastLayerLibrary({home,play,list,back,around})
const action=seq=>{
  const fwd=Array.from({length:54},(_,i)=>i)
  for(const m of seq){
    const src=permutation(m),[...dest]=src
    src.forEach((v,i)=>dest[v]=i)
    for(let j=0;j<54;j++)fwd[j]=dest[fwd[j]]
  }
  return {seq,fwd}
}
const moves=[...'FRULBD'].flatMap(f=>['',"'",'2'].map(end=>action([f+end])))
const down=moves.filter(x=>x.seq[0][0]==='D')
const rotateAlgs=(...templates)=>{
  const res=down.slice()
  for(const template of templates)for(let k=0;k<4;k++){
    const a=list(template).map(m=>around(m,k))
    for(const seq of [a,back(a)])if(!res.some(r=>r.seq.join()==seq.join()))res.push(action(seq))
  }
  return res
}
const cornerActions=rotateAlgs("R D R'","R' D R","R D2 R'","R' D2 R")
const midActions=rotateAlgs("D L D' L' D' F' D F","D' R' D R D F D' F'")
const eo=rotateAlgs("F L D L' D' F'")
const co=rotateAlgs("L D L' D L D2 L'")
const cp=rotateAlgs("L D L' D' L' F L2 D' L' D' L D L' F'")
const ep=rotateAlgs("L D' L D L D L D' L' D' L2").filter(a=>a.seq.length>1)
const allActions=[moves,cornerActions,midActions,eo,co,cp,ep]
const flat=(a,b)=>a.concat(b)
const marker=(s,piece,id)=>piece.cells.find(i=>s[i]===id[0])
const stamp=v=>String.fromCharCode(...v)
function search(initial,actions,good,limit=12000){
  const nodes=[{v:initial,path:[]}],seen=new Set([stamp(initial)])
  for(let k=0;k<nodes.length&&k<limit;k++){
    const {v,path}=nodes[k]
    for(const step of actions){
      const nv=v.map(i=>step.fwd[i]),key=stamp(nv)
      if(seen.has(key))continue
      seen.add(key)
      const next=flat(path,step.seq)
      if(good(nv))return next
      nodes.push({v:nv,path:next})
    }
  }
  throw Error('暂时无法从这个状态找到练习手序')
}
function solvePart(s,i){
  const {ids}=stages[i],find=pieces(s),flip=i===3||i===4
  const orig=ids.map(id=>marker(s,find(id),id)),dest=ids.map(id=>marker(home,slot(id),id))
  const ok=(pos,j)=>flip?home[pos]==='D':pos===dest[j]
  const keep=orig.map(ok)
  const path=search(orig,allActions[i],v=>flip?v.every(ok):
    v.every((x,j)=>!keep[j]||ok(x,j))&&v.some((x,j)=>!keep[j]&&ok(x,j)))
  const result=play(s,path),to=pieces(result)
  const focus=ids.filter((id,j)=>!keep[j]&&ok(marker(result,to(id),id),j))
  return {moves:path,focus,phase:i,result}
}
function pairBlock(s,wanted){
  const locked=mid.filter(id=>ready(s,id)&&ready(s,'U'+id)),find=pieces(s)
  const opts=mid.filter(id=>!locked.includes(id)&&(!wanted||wanted===id)).map(id=>{
    const ids=[...locked,id].flatMap(x=>['U'+x,x])
    const orig=ids.map(x=>marker(s,find(x),x)),dest=ids.map(x=>marker(home,slot(x),x))
    const preserve=cornerActions.filter(a=>dest.slice(0,-2).every(i=>a.fwd[i]===i))
    const path=search(orig,preserve,v=>v.every((x,i)=>x===dest[i]),10000)
    return {moves:path,focus:[id,'U'+id],phase:1,result:play(s,path)}
  })
  return opts.sort((a,b)=>a.moves.length-b.moves.length)[0]
}

// During exploration the learner may disturb other slots. Only rebuild
// the ones required for this question, keeping already correct slots intact.
export function slotPath(s,c,stage,required){
  if(c&&stage===1){
    const path=[]
    for(const id of required){
      if(ready(s,id)&&ready(s,'U'+id))continue
      const step=pairBlock(s,id)
      s=step.result;path.push(...step.moves)
    }
    return path
  }
  if(c||![1,2].includes(stage))throw Error('请选择底角或中棱练习')
  const ids=stages[stage].ids.filter(id=>required.includes(id)||ready(s,id))
  const find=pieces(s),orig=ids.map(id=>marker(s,find(id),id)),dest=ids.map(id=>marker(home,slot(id),id))
  const exact=v=>v.every((p,j)=>p===dest[j])
  return exact(orig)?[]:search(orig,allActions[stage],exact)
}

// Build a finite drill set for the last F2L slot. There are 150 ordered
// corner/edge positions with the other slots solved. Grouping the four
// D-layer setups leaves 41 unsolved patterns and the completed slot.
let pairs
export function pairCases(){
  if(pairs)return pairs.slice()
  const protect=mid.slice(1).flatMap(id=>['U'+id,id]).map(id=>marker(home,slot(id),id))
  const options=cornerActions.filter(a=>protect.every(i=>a.fwd[i]===i))
  const tag=s=>['UFR','FR'].map(id=>marker(s,locate(s,id),id)).join('/')
  const queue=[{state:home,moves:[]}],seen=new Set([tag(home)])
  for(const node of queue)for(const option of options){
    const state=play(node.state,option.seq),key=tag(state)
    if(seen.has(key))continue
    seen.add(key)
    queue.push({state,moves:[...back(option.seq),...node.moves]})
  }
  const cases=new Map()
  for(const item of queue){
    const key=[tag(item.state),...down.map(a=>tag(play(item.state,a.seq)))].sort()[0]
    if(!cases.has(key)||cases.get(key).moves.length>item.moves.length)cases.set(key,item)
  }
  if(queue.length!==150||cases.size!==42)throw Error('请检查角棱槽位覆盖范围')
  pairs=[...cases.values()].filter(item=>item.moves.length).sort((a,b)=>a.moves.length-b.moves.length)
  return pairs.slice()
}

export function nextPart(s,c,stage){
  if(c&&stage===1)return pairBlock(s)
  if(c&&stage>=2){
    const pattern=lastLayer.match(s,stage),moves=pattern.moves
    const ids=tracks[c][stage].ids
    const focus=ids.filter(id=>stage===3?!ready(s,id):home[marker(s,locate(s,id),id)]!=='D')
    return {phase:stage===2?4:6,moves,focus,result:play(s,moves),pattern}
  }
  return solvePart(s,stage)
}
// 换阶段之前，检查之前完成的部分在本组手序结束时仍然成立。
export function plan(s,c=0){
  const stage=stageOf(s,c),parts=[]
  if(stage<0)return {parts,moves:[],focus:[]}
  let state=s
  for(let i=0;i<9&&stageOf(state,c)===stage;i++){
    const group=nextPart(state,c,stage)
    state=group.result
    parts.push(group)
  }
  const next=stageOf(state,c)
  if(next>=0&&next<=stage)throw Error('请检查输入的六个面')
  return {parts,focus:parts[0].focus,moves:parts.flatMap(p=>p.moves),result:state}
}
const sampleSeeds=[[],cornerActions[3].seq,midActions[3].seq,eo[3].seq,co[3].seq,cp[3].seq,ep[3].seq]
export function stageSample(i,c,base){
  if(i===0)return base
  const phase=c?[0,1,3,5][i]:i
  let state=home
  for(let j=6;j>=phase;j--)state=play(state,back(sampleSeeds[j]))
  return state
}
export function levels(s,focus,enabled=true,centers=true){
  const lit=focus.map(identity)
  const simple=focus.length<3
  return cubies.map(({cells})=>{
    if(!enabled)return 1
    const id=identity(cells.map(i=>s[i]))
    return lit.includes(id)||(centers&&simple&&id.length===1&&focus[0]?.includes(id))?2:1
  })
}
export function targetFaces(stage,c){
  const meta=tracks[c][stage]
  if(!meta)return home
  const i=meta.i
  return cubies.reduce((s,p)=>{
    const u=p.slot.includes('U'),d=p.slot.includes('D'),edge=p.slot.length===2
    for(const j of p.cells){
      if(p.cells.length===1||(u&&(i>0||edge))||(!u&&!d&&(i>=2||c&&stage===1))||(d&&((i>=3&&home[j]==='D'&&(i>=4||edge))||(i>=5&&!edge)||i>=6)))s[j]=home[j]
    }
    return s
  },Array(54).fill('-')).join('')
}
