import {home,fmt,names,palette,colors,locate,cubies,BLOCKS} from './cube.mjs'
import {crossIds,crossReady} from './cross-plan.mjs'
import {$,icon,renderer,centerView} from './ui.mjs'

const phaseNames={guide:'跟练',rewind:'回退',explore:'独立探索'}
const messages={
  right:'这一步对了，继续。',aligned:'已按当前画面同步。',rewind:'两色都对齐了！现在倒着拧回去。',
  explore:'已回到原题，54 格全部一致。',restored:'已回到上一步，继续。',half:'半圈已完成一半，继续同向转。',
  uncertain:'刚才识别到多步。先跟着提示回到上一步。',undo:'继续回到刚才的位置。',
  wrong:'刚才的转动不同。先按下方字母撤回，再试一次。',next:'上一条已完成，试试这一条。',continue:'这一步提示结束，接下来自己试试。',
  protect:'之前对齐的白棱有变化，过关前记得放回去。'
}
const dot=f=>'<i class="crossDot" style="--dot:'+palette[f]+'"></i>'
const at=id=>Array.from(id,c=>names[c]).join('、')+'中心之间'
// Show the two actual neighbouring centres for context. Only outline the
// two stickers on the edge. They can be flipped even in the correct slot.
const dim=where=>cubies.map(piece=>piece.slot===where?3:
  piece.slot.length===1&&where.includes(piece.slot)?1:0)

// No layer cues (including the pad legend) until specifically requested.
// The small comparison always shows an edge, never the instructed turn.
export function crossHighlight(c,enabled=true){
  const target=enabled?locate(c.state,c.task.target).i:-1
  const layer=c.reveal&&c.expected[0]
  return BLOCKS.map((b,i)=>i===target?3:layer&&b.cells.some(cell=>cell.face===layer)?2:1)
}
export function crossView(lesson,{exit,paint,hint,locked,lookAt}){
  const panel=$('crossLesson'),dock=$('crossDock'),body=document.body
  body.classList.add('in-cross')
  panel.hidden=dock.hidden=false
  const from=renderer($('crossFrom')),to=renderer($('crossTo'))
  const offer=$('crossOffer'),feedback=$('crossFeedback')
  let last=performance.now(),hidden=document.hidden,shown='',previous='',cueFace=''
  function clock(){
    const now=performance.now()
    if(!hidden&&!document.hidden&&!$('dialog').open&&!body.classList.contains('cross-chat'))lesson.advance(now-last)
    last=now
    offer.hidden=!lesson.offer||document.hidden||$('dialog').open||body.classList.contains('cross-chat')
  }
  function visible(){clock();hidden=document.hidden}
  const timer=setInterval(clock,200)
  document.addEventListener('visibilitychange',visible)
  function chat(on){
    body.classList.toggle('cross-chat',on)
    panel.hidden=on
    $('crossReturn').hidden=!on
    if(on)$('question').focus()
    else $('crossChat').focus({preventScroll:true})
  }
  $('crossChat').onclick=()=>chat(true)
  $('crossReturn').onclick=()=>chat(false)
  $('crossExit').onclick=()=>{if(!locked())exit()}
  $('crossDismiss').onclick=()=>{lesson.dismiss();clock()}
  $('crossFace').onclick=()=>{
    if(locked()||!lesson.showFace())return
    hint();refresh();paint()
  }
  $('crossCue').onclick=()=>{lesson.reveal=false;refresh();paint()}
  dock.onclick=e=>{
    const help=e.target.closest('[data-help]')?.dataset.help
    if(help===undefined||locked()||!lesson.assistWith(help))return
    if(help)hint()
    refresh('help');paint()
  }
  function refresh(result){
    const {task,state,phase,expected,assist,index,route,extra,reveal}=lesson
    if(!task)return
    const {target:id,keep}=task
    const exploring=phase==='explore',here=locate(state,id).slot
    const action=extra.length?'先撤回':assist==='one'?'提示一步':assist?'跟到完成':phaseNames[phase]
    Object.assign(panel.dataset,{phase,expected,target:id})
    $('crossStep').textContent=action
    $('crossCount').textContent=extra.length?'还有 '+extra.length+' 步':exploring&&!assist?'自己试一遍':assist==='one'?'用完即收起':'第 '+(index+1)+' / '+route.length+' 步'
    $('crossLetter').textContent=fmt(expected)
    $('crossLetter').hidden=!expected
    $('crossHelp').hidden=!!expected
    $('crossCancel').hidden=!assist
    $('crossFace').hidden=!expected||reveal
    $('crossCue').hidden=!reveal
    $('crossCue').innerHTML=reveal?dot(expected[0])+names[expected[0]]+'色中心面':''
    if(reveal||cueFace){
      cueFace=reveal?expected[0]:''
      lookAt(cueFace)
    }
    $('edgeTrack').innerHTML=crossIds.map(item=>{
      const kind=item===id?'current':keep.includes(item)?'done':'pending'
      const check=kind==='done'&&crossReady(state,item)
      return '<span class="'+kind+'">'+(check?icon('check'):dot(item[1]))+colors(item)+'</span>'
    }).join('')
    $('crossTally').textContent='已完成 '+keep.length+' / 4 条'
    $('crossTitle').textContent='第 '+(keep.length+1)+' 条 · '+colors(id)+'棱'
    const side=names[id[1]]
    $('crossGoal').textContent='把'+colors(id)+'棱放到白色中心和'+side+'色中心之间，两张贴纸分别对准同色中心。'
    if(previous!==state||shown!==id){
      $('crossAt').textContent=at(here)
      $('crossDest').textContent=at(id)
      from.render({state,levels:dim(here)})
      centerView(from,state,[id])
      if(shown!==id){
        to.render({state:home,levels:dim(locate(home,id).slot)})
        centerView(to,home,[id])
      }
      previous=state;shown=id
    }
    $('crossPhases').querySelectorAll('span').forEach((el,n)=>{
      if(n===Object.keys(phaseNames).indexOf(phase))el.setAttribute('aria-current','step')
      else el.removeAttribute('aria-current')
    })
    $('crossTip').textContent=phase==='guide'?'看下方字母，每次拧一步。忘了就点「哪个中心面？」':
      phase==='rewind'?'照下方的逆序动作，把魔方退回这道题的起点，再自己做一遍。':
      assist==='one'?'只提示这一步，拧完后继续自己探索。':assist?'按现在的状态继续跟练，随时可以自己接着试。':
      '试着自己让这条棱归位。'+(keep.length?'之前对齐的 '+keep.length+' 条白棱也要保持对齐。':'用自己的方法也能过关。')
    if(result||!feedback.textContent){
      const flipped=exploring&&!assist&&here.split('').sort().join('')===id.split('').sort().join('')&&!crossReady(state,id)
      feedback.textContent=flipped?'位置对了，检查一下两种颜色的朝向。':messages[result]||''
      feedback.dataset.kind=['wrong','undo','uncertain','protect'].includes(result)||flipped?'warn':'ok'
    }
    clock()
  }
  refresh('start')
  return {lesson,refresh,clock,close(){
    document.removeEventListener('visibilitychange',visible)
    clearInterval(timer)
    from.close();to.close()
    body.classList.remove('in-cross','cross-chat')
    panel.hidden=dock.hidden=offer.hidden=$('crossReturn').hidden=true
    for(const el of [dock,$('crossChat'),$('crossReturn'),$('crossExit'),$('crossDismiss'),$('crossFace'),$('crossCue')])el.onclick=null
  }}
}
