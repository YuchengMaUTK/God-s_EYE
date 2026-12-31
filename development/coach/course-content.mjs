import {tracks,colors,locate,progress,slot,home} from './cube.mjs'

// Goal, observation tip and end-of-stage feedback are about pieces and
// centres. Never expose the next turn's layer until the learner requests it.
const beginner=[
  ['条','棱','白色十字和四个侧面的中心都对齐了。','先看白棱的另一种颜色，再找它应该靠近的侧面中心。'],
  ['个','角','白色整面和四周第一排都对齐了。','白色角块有两个侧色。先找两个同色中心相交的角位，再检查白色朝向。'],
  ['条','棱','前两层已经连成完整的色带。','只找没有白色、黄色的棱。看两种侧色交界处，判断它要进左槽还是右槽。'],
  ['条','棱','黄心周围的四格都翻成黄色了。','先看黄心周围是点、折角还是直线。暂时不用管四个角。'],
  ['个','角','整个黄色面都翻正了。','数一数有几个角露出黄色，再看其他角的黄色贴纸朝哪边。'],
  ['个','角','四个黄角都回到了各自的两色中心之间。','观察同一侧的两个角。侧色相同的两个角可以一起对准中心。'],
  ['条','棱','最后的棱块也已归位，六面全部同色。','先找侧色已经对齐的那一面，再看剩下几条棱应该向哪边换位。']
]
const advanced=[
  beginner[0],
  ['组','角棱对','四组角棱各自归位，前两层已完成。','先找两种侧色相同的白角和中棱，再看它们是相连、分开还是卡在槽里。'],
  ['块','棱角','黄面已翻正，前两层也保住了。','先认黄棱的形状，再数黄角。相同的十字也可能有不同的角朝向。'],
  ['块','棱角','侧色与中心完全对齐，六面全部同色。','先看四周的同色条和成对的角，再判断最后是否只需把黄层对齐。']
]
export function notes(method,stage){
  const [unit,noun,success,tip]=(method?advanced:beginner)[stage]
  return {unit,noun,success,tip,meta:tracks[method][stage]}
}
export function shapeOf(s){
  const edge=progress(s,3,0)
  const count=edge.filter(Boolean).length
  const shape=count===4?'十字':count===0?'点':edge[0]===edge[2]?'直线':'折角'
  return {shape,edges:count,corners:progress(s,4,0).filter(Boolean).length}
}
function pairName(s,id){
  const edge=locate(s,id).slot.includes('D'),corner=locate(s,'U'+id).slot.includes('D')
  if(edge&&corner)return '角棱都在黄层'
  return edge?'角在槽内':corner?'棱在槽内':'角棱都在槽内'
}
export function kindOfCase(stage,{state,name}){
  if(stage===1)return pairName(state,'FR')
  if(stage===2){
    const {shape,corners}=shapeOf(state)
    return shape+' · '+corners+' 个黄角'
  }
  if(name==='AUF')return '只差对齐'
  if(['Ua','Ub','H','Z'].includes(name))return '只换棱'
  if(['Aa','Ab','E'].includes(name))return '只换角'
  return '角棱同换'
}
export function taskCopy({method,stage,task}){
  const {keep,target:id,start,group,pattern}=task
  const {unit,noun,meta,tip}=notes(method,stage)
  const count='第 '+(keep.length+1)+' '+unit+' · '
  const at=Array.from(id,c=>colors(c)+'色').join('、')+'中心之间'
  if(stage===0)return {title:count+colors(id)+'棱',goal:'把'+colors(id)+'棱放到白色中心和'+colors(id[1])+'色中心之间，两张贴纸分别对准同色中心。',tip}
  if(method&&stage===1)return {title:count+colors(id)+'角棱对',
    goal:'把白'+colors(id)+'角和'+colors(id)+'棱配成一对，一起放回'+at+'的槽位。',tip}
  if(!group)return {title:count+colors(id)+noun,goal:'把'+colors(id)+noun+'送到'+at+'，'+
    (stage===1?'白色朝白心，两个侧色也要对齐。':'两种侧色都要对齐，完成后保住白色一层。'),tip}
  const shape=shapeOf(start)
  if(method&&stage===2)return {title:kindOfCase(2,{state:start})+' → 整面黄',goal:meta.goal,tip}
  if(method&&stage===3)return {title:pattern.name+' · '+kindOfCase(3,pattern),
    goal:pattern.name==='AUF'?'四条同色带已经排好。只需让黄层的侧色和中心对齐。':meta.goal,tip}
  const n=progress(start,stage,0).filter(Boolean).length
  const title=[null,null,null,'从'+shape.shape+'拼成黄十字','翻正剩下的 '+(4-n)+' 个黄角','对齐四个黄角的侧色','让最后的棱回家'][stage]
  return {title,goal:meta.goal,tip}
}
export function pieceAligned(s,id){
  return slot(id).cells.every(i=>s[i]===home[i])
}
