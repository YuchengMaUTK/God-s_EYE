import {orientations,permutations} from './last-patterns.mjs'

// Last-layer decisions are single lookups. For OLL only yellow sticker
// positions matter. For PLL all the stickers, including side colours, matter.
// Rotate the algorithm around the white/yellow axis, never the user's cube.
const orientation=s=>s.replace(/[^D]/g,'-')
const adjust=[[],['D'],["D'"],['D2']]
const cost=moves=>moves.length*20+moves.reduce((n,m)=>n+Number(m[0]==='B')*2+Number(m[0]==='L'),0)

export function lastLayerLibrary({home,play,list,back,around}){
  const lookup=[new Map(),new Map()],examples=[[],[]]
  function register(which,moves,name,index,setup=0,finish=0){
    const state=play(home,back(moves)),key=which?state:orientation(state)
    const item={state,moves,name,index,setup,finish}
    const previous=lookup[which].get(key)
    if(!previous||cost(moves)<cost(previous.moves))lookup[which].set(key,item)
    return item
  }
  function prepare(which){
    if(lookup[which].size)return
    const entries=which?Object.entries(permutations):orientations.map(text=>['',text])
    for(const step of which?adjust:[[]])register(which,step,'AUF',-1,0,step.length)
    for(const [i,[name,text]] of entries.entries()){
      const base=list(text)
      examples[which].push(register(which,base,name,i))
      for(let k=0;k<4;k++){
        const seq=base.map(m=>around(m,k))
        for(const a of adjust)for(const b of which?adjust:[[]]){
          register(which,[...a,...seq,...b],name,i,a.length,b.length)
        }
      }
    }
    // 2^3 * 3^3 orientations and (4! * 4!) / 2 legal permutations,
    // including states requiring only a final alignment.
    if(lookup[which].size!==(which?288:216))throw Error('请检查顶层公式覆盖范围')
  }
  function match(s,stage){
    const which=Number(stage===3)
    prepare(which)
    const hit=lookup[which].get(which?s:orientation(s))
    if(!hit)throw Error('请先完成前两层，并核对黄色面的朝向')
    return hit
  }
  function cases(stage){
    const which=Number(stage===3)
    prepare(which)
    return examples[which].slice()
  }
  return {match,cases}
}
