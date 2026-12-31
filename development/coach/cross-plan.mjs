import {home,slot,locate,inverse,back} from './cube.mjs'
import {permutation} from '../src/adapters/puzzles/333/review/view-math.js'

export const crossIds=['UF','UR','UB','UL']
export const crossReady=(s,id)=>slot(id).cells.every(i=>s[i]===home[i])

// For each named edge the position of its white sticker fixes both its
// location and its flip. Store four sticker indices in 4 x 6 bits; zero is
// a corner index so it can safely stand for an unconstrained edge.
function encode(state,required){
  let code=0
  for(const id of required){
    const i=crossIds.indexOf(id)
    if(i<0)throw Error('请选择带白色的棱块')
    const edge=locate(state,id)
    if(!edge)throw Error('未找到白色棱块，请核对魔方')
    code|=edge.cells[edge.colors.indexOf('U')]<<(6*i)
  }
  return code
}
const goal=encode(home,crossIds)
const fields=crossIds.map((_,i)=>63<<(6*i))
// Prefer the front and right layers when several shortest paths tie.
function transfer(word){
  const map=permutation(word).slice()
  map[0]=0
  return map
}
const moves=Array.from('FRLDBU',f=>[f,f+"'",f+'2']).flat().map(word=>
  ({word,forward:transfer(inverse(word)),reverse:transfer(word)}))
function shift(v,p){
  return p[v&63]|(p[v>>>6&63]<<6)|(p[v>>>12&63]<<12)|(p[v>>>18]<<18)
}
function pathTo(v,visited){
  const path=[]
  for(let m=visited.get(v);m;m=visited.get(v)){
    path.push(m.word)
    v=shift(v,m.reverse)
  }
  return path.reverse()
}

// BFS over just the requested stickers. Each node stores the incoming move
// instead of copying the entire path, including when the user goes off course.
function walk(start,options,accept,maxDepth=Infinity){
  const visited=new Map([[start,null]])
  const queue=[start]
  for(let i=0,depth=0;i<queue.length&&depth<maxDepth;depth++){
    const end=queue.length
    for(;i<end;i++){
      const v=queue[i]
      for(const move of options){
        const next=shift(v,move.forward)
        if(visited.has(next))continue
        visited.set(next,move)
        if(accept(next))return {at:next,visited}
        queue.push(next)
      }
    }
  }
  return {visited}
}

// A hint may need to rebuild the entire cross after arbitrary exploration.
// Meet a small reverse search so the browser needn't traverse all 190,080
// arrangements. Cache by target subset only, never by a user's cube.
const near=new Map()
export function crossPath(state,required){
  const start=encode(state,required),dest=encode(home,required)
  if(start===dest)return []
  if(!near.has(dest))near.set(dest,walk(dest,moves,()=>false,4).visited)
  const reverse=near.get(dest)
  if(reverse.has(start))return back(pathTo(start,reverse))
  const {at,visited}=walk(start,moves,v=>reverse.has(v))
  if(at===undefined)throw Error('无法拼合白色十字，请核对魔方')
  return [...pathTo(at,visited),...back(pathTo(at,reverse))]
}

export function crossNext(state){
  const keep=crossIds.filter(id=>crossReady(state,id))
  if(keep.length===4)return null
  const start=encode(state,crossIds)
  const fixed=fields.filter(f=>(start&f)===(goal&f)).reduce((a,b)=>a|b,0)
  const todo=fields.filter(f=>!(fixed&f))
  function single(v){
    if((v&fixed)!==(goal&fixed))return false
    let n=0
    for(const f of todo)if((v&f)===(goal&f))n++
    return n===1
  }
  // Look for one new edge without disturbing completed ones, even midway.
  // Some flips require a detour, so relax that constraint for intermediate
  // states only. Never relax the final check on the previously solved edges.
  const safe=moves.filter(m=>(shift(goal,m.forward)&fixed)===(goal&fixed))
  let leg=walk(start,safe,single,4)
  if(leg.at===undefined){
    if(keep.length===3)return {target:crossIds.find(id=>!keep.includes(id)),keep,path:crossPath(state,crossIds)}
    leg=walk(start,moves,single)
  }
  const target=crossIds.find((_,i)=>!(fixed&fields[i])&&((leg.at^goal)&fields[i])===0)
  return {target,keep,path:pathTo(leg.at,leg.visited)}
}
