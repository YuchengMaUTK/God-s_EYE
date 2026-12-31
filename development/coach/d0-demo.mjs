import {BLOCKS} from './cube.mjs'
import {$,renderer,icon} from './ui.mjs'

// Orbit the demonstration only. The learner's own cube keeps its view and
// is always rendered from the live state, never from the expected move.
const views={R:[1.03,.35],L:[-1.03,.35],U:[.54,1.04],D:[.54,-1.04],F:[.41,.33],B:[2.73,.33]}
const highlight=face=>BLOCKS.map(b=>b.cells.some(c=>c.face===face)?2:0)
const ease=x=>x*x*(3-2*x)
export function demonstration(){
  const model=renderer($('d0Demo')),ctrl=$('d0Play')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let raf=0,run=false,started=0,payload=null,angle=[.55,.45],pausedAt=0
  function setRunning(value){
    run=value
    ctrl.innerHTML=icon(value?'pause':'play')
    ctrl.title=value?'暂停示范':'播放示范'
    ctrl.setAttribute('aria-label',ctrl.title)
  }
  function draw(t){
    const {move,state,levels}=payload
    const len=move?.endsWith('2')?1330:950
    const amount=ease(Math.max(0,Math.min(1,((t%(len+1250))-420)/len)))
    model.render({state,move,levels,amount})
  }
  function loop(t){
    if(!run)return
    if(!$('dialog').open)draw(t-started)
    raf=requestAnimationFrame(loop)
  }
  ctrl.onclick=()=>{
    if(run){
      pausedAt=performance.now()-started
      setRunning(false);cancelAnimationFrame(raf)
    }else{
      started=performance.now()-pausedAt
      setRunning(true);raf=requestAnimationFrame(loop)
    }
  }
  function show({state,face,move,caption,arrow=false,direction=move,explicit=false}){
    cancelAnimationFrame(raf)
    angle=views[face]||[.56,.44]
    const levels=face?highlight(face):undefined
    model.reset('D',angle)
    $('d0Caption').textContent=caption
    ctrl.hidden=!move
    const indicator=$('d0Arrow')
    indicator.hidden=!arrow
    indicator.toggleAttribute('data-half',!!direction?.endsWith('2'))
    if(arrow)indicator.textContent=direction.endsWith('2')?'180°':direction.endsWith("'")?'↺':'↻'
    payload={move,state,levels}
    started=performance.now();pausedAt=0
    draw(0)
    setRunning(Boolean(move)&&(!reduced.matches||explicit))
    if(run)raf=requestAnimationFrame(loop)
  }
  return {show,close(){setRunning(false);cancelAnimationFrame(raf);model.close();ctrl.onclick=null}}
}
