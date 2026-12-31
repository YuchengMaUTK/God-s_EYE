import {home,fmt,names,palette,colors,locate,cubies,BLOCKS,play,tracks,progress} from './cube.mjs'
import {notes,taskCopy,pieceAligned} from './course-content.mjs'
import {howTo,diagram} from './course-view.mjs'
import {$,icon,renderer,centerView} from './ui.mjs'

const phaseNames={guide:'跟练',rewind:'回退',explore:'独立探索'}
const messages={
  right:'上一步正确。',aligned:'已按当前画面同步。',rewind:'目标已达到，接着退回起点。',
  explore:'已回到原题，54 格全部一致。',restored:'已回到上一步，继续。',half:'半圈已完成一半，继续同向转。',
  uncertain:'刚才识别到多步。先跟着提示回到上一步。',undo:'继续回到刚才的位置。',
  wrong:'刚才拧错了。按新字母撤回。',next:'上一题已完成。',continue:'提示结束，接着自己试。',
  protect:'还有之前拼好的部分需要放回去。'
}
const dot=f=>'<i class="crossDot" style="--dot:'+palette[f]+'"></i>'
const at=id=>Array.from(id,c=>names[c]).join('、')+'中心之间'
function comparison(scene,state,task){
  const where=task.focus.map(id=>locate(state,id).slot)
  const context=where.join('')
  const levels=cubies.map(piece=>where.includes(piece.slot)?3:
    piece.slot.length===1&&context.includes(piece.slot)||task.group&&piece.slot.includes('D')?1:0)
  scene.render({state,levels})
  if(task.group)scene.reset('D',[.57,-1.04])
  else centerView(scene,state,task.focus)
}

// No layer cues (including the pad legend) until specifically requested.
// The small comparison always shows target pieces, never the instructed turn.
export function crossHighlight(c,enabled=true){
  const targets=enabled?c.task.focus.map(id=>locate(c.state,id).i):[]
  const layer=c.reveal&&c.expected[0]
  return BLOCKS.map((b,i)=>targets.includes(i)?3:layer&&b.cells.some(cell=>cell.face===layer)?2:1)
}
export function crossView(lesson,{exit,paint,hint,locked,lookAt,live}){
  const panel=$('crossLesson'),dock=$('crossDock'),body=document.body
  body.classList.add('in-cross')
  panel.hidden=dock.hidden=false
  const {method,stage}=lesson
  const {meta,unit}=notes(method,stage)
  $('stageName').textContent=meta.label
  $('stageNumber').textContent='第 '+(stage+1)+' / '+tracks[method].length+' 关'
  $('edgeTrack').setAttribute('aria-label',meta.label+'进度')
  $('practiceCases').hidden=!method
  $('howCoach').onclick=()=>howTo(lesson,live())
  panel.setAttribute('aria-label',meta.label+'分步教学')
  const from=renderer($('crossFrom')),to=renderer($('crossTo'))
  const pair=$('crossPair')
  const {group}=lesson.task
  let flat=group
  function setDiagram(){
    pair.classList.toggle('map',flat)
    $('mapBar').hidden=!group
    $('lessonLook').hidden=group
    $('mapNote').textContent=flat?'正看黄面，上边是绿面':'拖动任一小魔方换角度'
    $('switchMap').textContent=flat?'切成立体图':'切成俯视图'
    $('switchMap').setAttribute('aria-pressed',String(flat))
  }
  setDiagram()
  $('switchMap').onclick=()=>{flat=!flat;setDiagram()}
  const offer=$('crossOffer'),feedback=$('crossFeedback')
  let last=performance.now(),hidden=document.hidden,shown=null,previous='',cueFace=''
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
    Object.assign(panel.dataset,{phase,expected,target:id,stage,method})
    dock.dataset.phase=extra.length?'correct':phase
    $('turnProgress').hidden=!route.length||!!extra.length||assist==='one'
    $('turnProgress').firstElementChild.style.width=(100*index/Math.max(route.length,1))+'%'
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
    const {title,goal,tip}=taskCopy(lesson)
    const status=progress(state,stage,method)
    $('edgeTrack').classList.toggle('grouped',group)
    const aligned=status.filter(Boolean).length
    $('edgeTrack').innerHTML=group?'<small>'+meta.unit+'</small>'+status.map(v=>'<b class="'+(v?'ok':'')+'"></b>').join('')+
      '<strong>'+aligned+' / '+status.length+'</strong>':meta.ids.map((item,n)=>{
      const kind=item===id?'current':keep.includes(item)?'done':'pending'
      const check=kind==='done'&&status[n]
      return '<span class="'+kind+'">'+(check?icon('check'):dot(item.at(-1)))+colors(item)+'</span>'
    }).join('')
    $('crossTally').textContent=group?'本关整组练习':'已完成 '+keep.length+' / 4 '+unit
    $('crossTitle').textContent=title
    $('crossGoal').textContent=goal
    $('lookFor').textContent=phase==='explore'?'试一试自己的转法。前面拼好的部分可以暂时打散，完成时再放回去。':tip
    if(previous!==state||shown!==task){
      $('crossAt').textContent=group?meta.unit+' '+aligned+' / '+status.length:
        method&&stage===1?colors(id)+'棱和白'+colors(id)+'角':at(here)
      $('crossDest').textContent=group?meta.unit+' '+status.length+' / '+status.length:at(id)
      comparison(from,state,task)
      if(group){
        const style=meta.i<=4?2:3
        const mask=meta.i===3?'edges':meta.i===5?'corners':''
        $('mapFrom').innerHTML=diagram(state,style,mask)
        if(shown!==task)$('mapTo').innerHTML=diagram(play(task.start,task.path),style,mask)
      }
      if(shown!==task){
        comparison(to,group?play(task.start,task.path):home,task)
        panel.scrollTop=0
      }
      previous=state;shown=task
    }
    $('crossPhases').querySelectorAll('span').forEach((el,n)=>{
      const active=Object.keys(phaseNames).indexOf(phase)
      el.classList.toggle('complete',n<active)
      if(n===active)el.setAttribute('aria-current','step')
      else el.removeAttribute('aria-current')
    })
    $('crossAction').textContent=extra.length?'先按提示退回一步':expected?
      (live()?'拧实物，停稳等确认':'点上方对应的转动键'):'自己试着完成目标'
    $('crossTip').textContent=phase==='guide'?
      (live()?'照下方字母拧实物，等相机记下一步再继续。':'照下方字母点转动键，每次做一步。')+'粉框标出本题要观察的块。':
      phase==='rewind'?'照下方的逆序动作，退回本题起点。这次是为了让你自己再做一遍。':
      assist==='one'?'只提示这一步，拧完后继续自己探索。':assist?'按现在的状态继续跟练，随时可以自己接着试。':
      tip
    if(result||!feedback.textContent){
      const flipped=!group&&exploring&&!assist&&here.split('').sort().join('')===id.split('').sort().join('')&&!pieceAligned(state,id)
      feedback.textContent=flipped?'位置对了，检查贴纸朝向。':messages[result]||
        (exploring&&!assist?'可以使用不同的转法。':'按白顶、绿前、红右读字母。')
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
    for(const el of [dock,$('howCoach'),$('switchMap'),$('crossChat'),$('crossReturn'),$('crossExit'),$('crossDismiss'),$('crossFace'),$('crossCue')])el.onclick=null
  }}
}
