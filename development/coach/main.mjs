import clip from 'coach-demo'
import {FACES,home,turn,play,levels,cn,names,palette,fmt,colors,tracks,courseNames,targetFaces,stageOf,progress,plan,stageSample,checkState,inverse,locate,guideStep} from './cube.mjs'
import {$,renderer,dialog,close,fillIcons,icon,ic,notify,tiny,format,centerView,net,safe,pickBlock} from './ui.mjs'
import {settings,save,logHint,logMove,archive,duration,record,newSession,detach,unpack,tick,pending} from './profile.mjs'
import {setupChat,clearChat,suggest,dictate} from './chat.mjs'
import {watchTutor,forgetTutor,usingAI} from './assistant.mjs'
import {demo,inspect,placement} from './show.mjs'
import {scan} from './scan.mjs'
import {livePractice} from './live.mjs'
import {startD0} from './d0.mjs'
import {StageLesson} from './cross-lesson.mjs'
import {crossView,crossHighlight} from './cross-view.mjs'
import {crossReport} from './cross-report.mjs'
import {notes} from './course-content.mjs'
import {library,lastFormula} from './course-view.mjs'
import {setupFollow} from './follow.mjs'
const $all=(s,root=document)=>Array.from(root.querySelectorAll(s))
const film=$('film'),workspace=$('scene'),model=$('model'),scrub=$('timeline')
const history=clip.events.map(e=>e[1]),states=[clip.start]
for(const m of history)states.push(turn(states.at(-1),m))
const hasDemo=history.length>0
if(hasDemo&&states.at(-1)!==home)throw Error('示例记录不完整')
const bytes=Uint8Array.from(atob($('videoData').textContent),c=>c.charCodeAt(0))
const media=hasDemo?URL.createObjectURL(new Blob([bytes],{type:'video/mp4'})):null
$('videoData').remove()
const clockEnd=17.03
let method=settings.method===1?1:0,source='sample',s=clip.start,steps=[],focus=[],p=0,scene,decor,selected=''
let playhead=0,stepIndex=0,raf,anim,locked=false,follow,manualStart=s,undo=[],redo=[],actual=null,updating=false,lastPhase,doneNote
const sample=()=>source==='sample'
const live=()=>source==='live'
const preparing=()=>!d0&&!cross&&!!record()?.preparing
let tracking=null,d0=null,suspended=null,cross=null,pov
const sceneName=()=>sample()?'实拍示例':live()?'实时陪练':'自主练习'
const read=()=>({s,p,method,steps:steps.slice(),focus:focus.slice(),following:!!follow||!!cross?.lesson.expected,source,selected,
  lesson:cross?{stage:cross.lesson.stage,phase:cross.lesson.phase}:undefined})
function view(){
  if(live())return pov.resume()
  if(d0||cross)return scene.reset('D',[.59,cross?.lesson.task?.group?-.77:.46])
  centerView(scene,s,selected?[selected]:focus)
}
function paint(){
  if(locked)return
  if(d0){pov.render({state:s});return}
  if(cross){
    const id=cross.lesson.task.target
    pov.render({state:s,levels:crossHighlight(cross.lesson,settings.light)},settings.light?id:null)
    return
  }
  decor=selected?levels(s,[selected],true,false).map(x=>x===2?3:0):levels(s,focus,settings.light)
  if(!sample()&&settings.light&&!selected)for(const id of focus){
    const point=locate(s,id)
    if(point)decor[point.i]=3
  }
  pov.render({state:s,levels:decor},live()?(selected||settings.light&&focus[0]):null)
}
function choose(id='',orient=true){
  selected=id
  watchTutor()
  $('modelLabel').hidden=!!id
  model.classList.toggle('isolating',!!id)
  const btn=$('selectedBlock')
  btn.hidden=!id
  btn.innerHTML=id?colors(id)+['','中心块','棱块','角块'][id.length]+icon('close'):''
  promptText()
  if(orient){paint();view()}
}
function enableSelection(){
  const canvas=$('cube').querySelector('canvas')
  canvas.title='点击贴纸观察整块，拖动旋转视角，双击重置'
  let start=null
  canvas.addEventListener('pointerdown',e=>{
    if(e.button||locked||d0||cross||!e.isPrimary)return
    start=[e.clientX,e.clientY,e.pointerId]
    if(sample())pause()
  })
  canvas.addEventListener('pointerup',e=>{
    if(!start||start[2]!==e.pointerId||locked||d0||cross)return
    const [x,y]=start;start=null
    if(Math.hypot(x-e.clientX,y-e.clientY)>5)return
    const cells=pickBlock(scene,canvas,e)
    const id=cells?.map(c=>s[c.index]).join('')||''
    if(selected||id)choose(id===selected?'':id)
  })
  canvas.addEventListener('dblclick',()=>{if(!d0&&!cross)choose()})
}
function focusNow(){
  if(cross)return cross.lesson.task.focus.slice()
  if(s===home||preparing())return []
  if(follow)return follow.targets[follow.n]||[]
  return plan(s,method).focus
}
function updateTarget(){
  if(locked||cross)return
  const point=focusNow()
  if(point.join(',')!==focus.join(',')){focus=point;paint()}
}
function rail(){
  const names=tracks[method]
  $('rail').innerHTML=names.map(({label},i)=>{
    const ok=p<0||i<p
    return '<button class="stage" data-stage="'+i+'" '+(p===i?'aria-current="step"':'')+' data-done="'+ok+'" title="练习'+label+'">'+
      (ok?icon('check'):tiny(targetFaces(i,method),names[i].i>=3,i!==p))+'<span>'+label+'</span></button>'
  }).join(icon('right'))
  $('rail').classList.toggle('long',!method)
  const active=$('rail').querySelector('[aria-current]')
  if(active)$('rail').scrollLeft=active.offsetLeft-$('rail').offsetLeft-10
  $('courseLabel').textContent=method?'CFOP':'层先法'
  $('caseEntry').hidden=!method
  if(lastPhase!==p||updating)suggest()
  lastPhase=p
}
function goal(){
  const stage=tracks[method][p],v=progress(s,p,method)
  $('goal').innerHTML=tiny(stage?targetFaces(p,method):home,stage?.i>=3)+
    '<div class="details"><small class="barline">阶段目标 '+icon('open')+'</small><div class="goal-title"><b>'+(stage?.label||'六面已复原')+'</b>'+
    '<span class="goal-n">'+(stage?v.filter(Boolean).length+' / '+v.length:'54 / 54')+'</span></div>'+
    '<div class="progress">'+(stage?v:[1,1,1,1]).map(ok=>'<b class="'+(ok?'ok':'')+'"></b>').join('')+'</div></div>'
  $('goal').title=stage?.goal||'六面已复原'
}
function promptText(){
  if(preparing()){
    $('prompt').dataset.action='startLesson'
    $('prompt').innerHTML=icon(s===home?'shuffle':'playCircle')+(s===home?'请先自己打乱几步':'打乱好了，开始跟练')
    return
  }
  $('prompt').dataset.action=selected?'placement':'hint'
  $('prompt').innerHTML=selected?icon('view')+'对照归位位置':icon(p<0?'check':'playCircle')+(p<0?'查看复原状态':'查看下一步')
}
function sync(force=false,reorient=false){
  if(d0){syncD0();return}
  if(selected)choose('',false)
  const old=p
  p=cross?cross.lesson.stage:follow?follow.stage:stageOf(s,method)
  if(old!==p||force)rail()
  goal()
  focus=focusNow()
  watchTutor()
  paint()
  if(reorient)view()
  $('modelLabel').textContent=sample()?'同步魔方':live()?'我的魔方':'观察魔方'
  promptText()
  $('contextName').textContent=p<0?'已复原':'当前魔方'
  $('sourceName').textContent=sceneName()
  $('moveCount').textContent=steps.length+' 步'
  const log=$('moves')
  const offset=Math.max(0,steps.length-40)
  const alone=cross?.lesson.phase==='explore'
  log.innerHTML=alone?'<span>探索中，记录已收起</span>':steps.length?(offset?'<span>…</span>':'')+steps.slice(offset).map((m,i)=>{
    const content=fmt(m),cls='token'+(i+offset===steps.length-1?' on':'')
    return sample()?'<button class="'+cls+'" data-frame="'+(i+offset+1)+'" title="第 '+(i+offset+1)+' 步 · '+cn(m)+'">'+content+'</button>':
      '<span class="'+cls+'" title="第 '+(i+offset+1)+' 步 · '+(cross?content:cn(m))+'">'+content+'</span>'
  }).join(''):'<span>'+(sample()?'播放示例，逐步查看转动':'试着转动一面')+'</span>'
  log.scrollLeft=log.scrollWidth
  $('edit').hidden=sample()||live()||!!cross
  $('edit').querySelector('[data-action=undo]').disabled=!undo.length||p<0
  $('edit').querySelector('[data-action=redo]').disabled=!redo.length||p<0
  $('practice').innerHTML=cross?icon('stop')+'保存进度':sample()?icon('hand')+'接手练习':!record()?icon('hand')+'开始练习':record().done?icon('restart')+'再练一次':icon('stop')+'结束练习'
  $('solo-tools').hidden=sample()
  $('trackPanel').hidden=!live()
  $('pad').hidden=live()
  $('player').hidden=!sample()
  $('film').hidden=!sample()
  $('live').hidden=!live()
  $('camOff').hidden=!live()
  if(sample())drawTime(film.currentTime)
  else $('reticle').hidden=true
  workspace.dataset.source=source
  if(!sample())renderPad()
  $('scene').querySelector('[data-action=highlight]').setAttribute('aria-pressed',settings.light)
}
function removeCustomBox(){
  for(const prop of ['left','top','right','bottom'])model.style[prop]=''
}
function stopAnim(){
  cancelAnimationFrame(anim)
  locked=false
}
function cleanup(){
  closeCross()
  closeD0()
  forgetTutor()
  pause();stopAnim();close();hideMenu()
  releaseCamera()
  workspace.classList.remove('zoom')
  model.hidden=false
  workspace.classList.remove('guided')
  $('player').querySelector('[data-action=pip]').setAttribute('aria-pressed','true')
  removeCustomBox()
  clearTimeout(doneNote)
  follow=null
}
function enterSample(){
  cleanup()
  detach();source='sample';updating=true
  seek(stepIndex,true);sync(true,true);updating=false
}
function enterPractice(state,label,options={}){
  if(checkState(state)){notify('魔方状态有误，请检查六个面。');return}
  const stream=options.stream
  cleanup()
  method=options.method??method
  settings.method=method
  source=stream?'live':'manual'
  s=state;steps=[];undo=[];redo=[];manualStart=state
  if(stream){
    actual=stream
    pov.start()
    $('live').srcObject=stream
    actual.getVideoTracks()[0].onended=()=>{if(actual===stream)endCamera('相机已断开，可以继续手动练习。')}
  }
  if(options.resume){
    steps=unpack(options.resume.seq)
    s=play(state,steps)
  }
  if(options.basics)openD0(label,true)
  else{
    newSession(state,method,label,options.resume,options.defer)
    if(!options.standard&&(options.resume||options.cross||!options.defer))openCross(options.resume)
    rail();sync(true,true)
  }
  if(stream){
    tracking=livePractice({video:$('live'),state:s,context:options.context,onMoves:cameraMoves,onView:pov.receive,
      onError:e=>{if(actual===stream)endCamera('实时识别暂停。'+e.message)}})
  }else if(!d0&&!cross&&s===home)notify('这是复原状态。可以点击「打乱」开始练习。')
}
// D0 borrows the live stream and the current state. It does not send the
// target move to the recognizer or mix course turns into the solve record.
function syncD0(){
  workspace.dataset.source=source
  $('player').hidden=$('film').hidden=$('reticle').hidden=$('edit').hidden=true
  $('solo-tools').hidden=false
  $('trackPanel').hidden=$('live').hidden=$('camOff').hidden=!live()
  $('pad').hidden=live()
  $('modelLabel').textContent='我的魔方'
  $('sourceName').textContent=live()?'实时识别':'屏幕练习'
  renderPad()
  paint()
}
function openD0(label='转动入门后练习',fresh=false){
  if(d0||locked)return
  closeCross()
  clearTimeout(doneNote)
  if(document.body.classList.contains('big'))toggleFull()
  pause();close();hideMenu();forgetTutor()
  if(selected)choose('',false)
  suspended={label,at:s,session:fresh?null:record()}
  detach()
  if(sample())source='manual'
  model.hidden=false;removeCustomBox()
  workspace.classList.remove('zoom')
  follow=null
  d0=startD0({state:s,isLive:live,onExit:exitD0,isLocked:()=>locked})
  syncD0();view()
}
function closeD0(){
  if(!d0)return
  d0.close()
  d0=null;suspended=null
}
function exitD0(){
  if(locked||!d0)return
  const {label,session,at}=suspended
  closeD0()
  removeCustomBox();workspace.classList.remove('zoom')
  if(session&&!session.done&&at===s){
    newSession(session.start,method,session.label,session)
  }else{
    steps=[];undo=[];redo=[];manualStart=s
    newSession(s,method,label)
  }
  openCross(session&&session===record()?session:null)
  sync(true,true)
  if(!cross&&s===home)notify(live()?'魔方已复原。可以自己拧几步再练习。':'已经是复原态。可以点击「换个打乱」开始练习。')
}
function practiceStage(i){
  if(d0||i<0||i>=tracks[method].length)return
  if(cross?.lesson.stage===i){
    if(document.body.classList.contains('cross-chat'))$('crossReturn').click()
    else $('howCoach').click()
    return
  }
  if(!cross&&!sample()&&stageOf(s,method)===i&&!record()?.done){
    if(!record())newSession(s,method,tracks[method][i].label+'练习')
    openCross();sync(true,true);return
  }
  // Never silently swap live camera input for a canned demonstration.
  if(live())return notify('实物练习跟随手里的魔方。请先完成当前目标，或关闭相机再切换到屏幕专项练习。')
  const state=stageSample(i,method,clip.start)
  const start=()=>enterPractice(state,tracks[method][i].label+'练习')
  if(!cross||!record()?.seq)return start()
  dialog('切换到「'+tracks[method][i].label+'」？','<p>这会保存并结束当前练习，载入专门用于这一关的屏幕魔方。</p><div class="actions">'+
    '<button class="light" data-action="dismiss">继续当前题</button><button class="primary" id="switchStage">开始专项练习</button></div>')
  $('switchStage').onclick=start
}
function crossSave(){
  if(!cross||!record())return false
  record().guided=true
  record().crossDraft=cross.lesson.snapshot()
  return save()
}
function closeCross(){
  if(!cross)return
  crossSave()
  cross.close()
  cross=null
}
function openCross(resume){
  if(d0||cross||record()?.done||resume?.preparing||resume&&!resume.crossDraft&&!resume.guided)return
  const lesson=StageLesson.resume(s,resume?.crossDraft,method)||StageLesson.current(s,method)
  if(!lesson?.task){
    if(record()){record().guided=true;record().preparing=true;save()}
    return
  }
  if(record())delete record().preparing
  if(document.body.classList.contains('big'))toggleFull()
  follow=null
  cross=crossView(lesson,{
    locked:()=>locked,paint,live,hint:()=>{logHint(lesson.stage);crossSave()},
    lookAt:face=>{
      const angles={U:[.45,1.13],R:[1.18,.36],F:[.39,.36],D:[.45,-1.13],L:[-1.18,.36],B:[2.76,.36]}
      if(live())pov.hint(angles[face])
      else if(angles[face])scene.reset('D',angles[face])
      else view()
    },
    exit:()=>{
      closeCross()
      if(record()){delete record().crossDraft;delete record().guided;save()}
      sync(true,true)
    }
  })
  crossSave()
}
function crossMove(moves,recovered=false){
  if(!moves.length)return
  cross.clock()
  const c=cross.lesson
  const task=c.task
  const result=c.observe(moves,recovered||$('dialog').open)
  s=c.state
  const complete=c.phase==='done'
  for(const [i,m] of moves.entries()){
    steps.push(m)
    logMove(m,c.stage,complete&&s===home&&i===moves.length-1)
  }
  if(!complete){
    cross.refresh(result);crossSave();sync()
    return
  }
  const r=record()
  if(c.stage===0)r.cross=c.stats
  else (r.reports??={})[c.stage]=c.stats
  closeCross()
  delete r.crossDraft
  const solved=s===home
  if(solved&&live())endCamera('')
  sync(true,true);save()
  const {meta,success}=notes(method,c.stage)
  const next=tracks[method][p]
  const recap=solved?'<p class="courseResult">'+(method?'CFOP':'层先法')+' · '+steps.length+' 次转动（含跟练和回退） · '+format(duration())+'</p>':''
  const heading=solved?'54 / 54 · 六面已复原':meta.label+'已完成'
  dialog(meta.label+' · 阶段总结',
    '<div class="summary-hero">'+tiny(solved?home:targetFaces(c.stage,method),meta.i>=3)+'<div><h2>'+heading+'</h2><p>'+success+'</p></div></div>'+
    recap+crossReport(c.stats,method,c.stage)+lastFormula(task)+
    (next?'<div class="nextPreview">'+tiny(targetFaces(p,method),next.i>=3)+'<div><b>下一关 · '+next.label+'</b><p>'+next.goal+'</p></div></div>':'')+
    '<div class="actions"><button class="light" id="crossProfile">查看个人主页</button><button class="primary" id="nextLesson" data-action="dismiss">'+
    (solved?'完成练习':'继续 · '+next.label)+'</button></div>','summary crossSummary',()=>{
      if(!solved&&record()===r&&!d0){
        openCross()
        sync(true,true)
      }
    })
  $('crossProfile').onclick=()=>{close();actions.archive()}
}
function togglePlay(){
  if(!sample())return
  if(!film.paused)return pause()
  if(selected)choose('',true)
  if(film.ended||film.currentTime>clockEnd-.04)film.currentTime=.23
  film.playbackRate=settings.rate
  film.play().then(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(frame)}).catch(()=>notify('当前浏览器无法播放示例。可以按上一步或下一步查看魔方。'))
}
function pause(){film.pause();cancelAnimationFrame(raf)}
function playerIcon(){
  const stopped=film.paused
  $('play').innerHTML=icon(stopped?'play':'pause')
  $('play').title=stopped?'播放示例 · 空格':'暂停 · 空格'
  $('play').setAttribute('aria-label',stopped?'播放示例':'暂停示例')
}
function drawTime(t){
  scrub.value=t
  $('seekBar').style.setProperty('--pos',100*t/clockEnd+'%')
  $('clock').innerHTML=format(t)+' <em>/ '+format(clockEnd)+'</em>'
  $('reticle').hidden=!sample()||t>0.39||t<.08
  $('jump').hidden=!sample()||t>clip.events[0][0]-.55
  if(!$('reticle').hidden){
    const w=workspace.clientWidth,h=workspace.clientHeight
    const k=Math.max(w/898,h/612)
    Object.assign($('reticle').style,{width:321*k+'px',left:((w-898*k)*.41+k*319)+'px',top:((h-612*k)*.49+k*320)+'px'})
  }
}
function frame(){
  if(!sample())return
  const t=film.currentTime
  drawTime(t)
  const n=clip.events.findIndex(e=>e[0]>t+.002)
  const pos=n<0?clip.events.length:n
  if(stepIndex!==pos){
    stepIndex=pos
    s=states[pos];steps=history.slice(0,pos)
    sync()
  }
  if(!film.paused&&!film.ended){
    const now=clip.events[pos]
    if(now){
      const len=Math.min(.11,now[0]-(clip.events[pos-1]?.[0]||0))
      if(t>now[0]-len)scene.render({state:s,levels:decor,move:now[1],amount:1-(now[0]-t)/len})
    }
    raf=requestAnimationFrame(frame)
  }
}
function seek(n,initial=false){
  pause()
  stepIndex=Math.max(0,Math.min(states.length-1,n))
  s=states[stepIndex];steps=history.slice(0,stepIndex)
  const at=stepIndex?Math.min(clockEnd-.01,clip.events[stepIndex-1][0]+.004):.23
  if(film.readyState>=1)film.currentTime=at
  sync(initial);drawTime(at)
}
function setTime(value){
  if(selected)choose('',false)
  const on=!film.paused
  cancelAnimationFrame(raf)
  film.currentTime=value
  frame()
  if(!on)paint()
}
const button=m=>'<button data-move="'+m+'" title="'+names[m[0]]+'面 · '+cn(m)+'" aria-label="'+cn(m)+'">'+fmt(m)+'</button>'
function renderPad(){
  const pad=$('pad')
  $('guidebar').hidden=!follow
  $('axes').innerHTML='<span>'+format(duration())+'</span>'+ic('controls','info','操作说明')+ic('shuffle','shuffle','换个打乱')
  if(!pad.innerHTML)pad.innerHTML=[...'URFDLB'].map(f=>'<div class="padGroup"><span><i style="--t:'+palette[f]+'"></i>'+names[f]+'面</span><div>'+button(f)+button(f+"'")+button(f+'2')+'</div></div>').join('')
  if(follow){
    const m=follow.partial||follow.path[follow.n]
    $('guidebar').innerHTML='<span>跟练 '+(follow.n+1)+' / '+follow.path.length+'</span><b>'+fmt(m)+' · '+names[m[0]]+'面'+cn(m).slice(2)+'</b>'+(live()?'':'<button class="text-link" data-action="assist">试转这一步</button>')+ic('endFollow','close','结束跟练')
  }
  for(const b of $all('button[data-move]',pad)){
    const move=b.dataset.move
    b.title=cross?'':names[move[0]]+'面 · '+cn(move)
    b.setAttribute('aria-label',cross?fmt(move):cn(move))
    b.classList.toggle('wanted',(follow?.partial||follow?.path[follow.n])===b.dataset.move)
    b.disabled=s===home&&record()?.done
  }
  workspace.classList.toggle('guided',!!follow)
}
function applyMove(m,type,finish){
  if(cross)return crossMove([m])
  const order=Math.max(0,p)
  s=turn(s,m);steps.push(m)
  if(follow){
    follow=guideStep(follow,s)
    if(!follow)notify('转法发生变化。已保留你的操作，示范会按新状态计算。')
    else if(follow.n===follow.path.length){follow=null;if(s!==home)notify('这一组完成了，试着自己找下一块。')}
  }
  const setup=preparing()
  logMove(m,order,!setup&&finish&&s===home,type==='assist')
  if(!setup&&finish&&s!==home&&record()?.guided&&!follow)openCross()
  sync()
  if(!setup&&finish&&s===home){
    if(live())endCamera('')
    doneNote=setTimeout(()=>summary(true),450)
  }
}
function cameraMoves(moves,next,recovered){
  if(!live()||locked||record()?.done)return false
  if(play(s,moves)!==next)throw Error('画面与当前练习不同步，请重扫。')
  pov.turning(moves,recovered)
  if(d0){
    s=next;paint()
    d0.accept(moves,next,recovered)
    return true
  }
  const modal=$('dialog'),covered=modal.open
  if(modal.open&&modal.matches('.demo,.placement,.inspect,.summary'))close()
  if(recovered&&record())(record().inferred??=[]).push([steps.length+1,steps.length+moves.length])
  if(cross)crossMove(moves,recovered||covered)
  else moves.forEach((m,i)=>applyMove(m,'camera',i===moves.length-1))
  return live()
}
function turnBy(m,type='own'){
  if(locked||sample()||live()||!m||record()?.done)return
  if(selected)choose('',false)
  const start=s,startingFocus=focus
  const now=performance.now(),ms=(m.endsWith('2')?490:300)
  locked=true
  const highlighted=d0?undefined:cross?crossHighlight(cross.lesson,settings.light):levels(s,startingFocus,settings.light,false)
  const animate=t=>{
    const u=Math.max(0,Math.min(1,(t-now)/ms))
    if(u<1){scene.render({state:start,move:m,levels:highlighted,amount:u*u*(3-2*u)});anim=requestAnimationFrame(animate);return}
    locked=false
    if(d0){
      s=turn(start,m);paint()
      d0.accept([m],s,false)
      return
    }
    if(type==='undo')redo.push(undo.pop())
    else if(type==='redo')undo.push(redo.pop())
    else{undo.push(m);redo=[]}
    applyMove(m,type,true)
  }
  anim=requestAnimationFrame(animate)
}
function followSteps(group){
  if(group.origin!==s)return notify('魔方已经转动，请按新状态查看下一步。')
  if(sample())enterPractice(s,'从实拍接手',{standard:true})
  follow=group;sync(true,true)
}
function askForHint(){
  if(locked)return
  if(cross){
    if($('dialog').open)close()
    if(document.body.classList.contains('cross-chat'))$('crossReturn').click()
    if(!cross.lesson.expected)$('crossHelp').querySelector('[data-help=one]').click()
    else if(!cross.lesson.reveal)$('crossFace').click()
    return
  }
  pause()
  if(selected)choose()
  if(p<0)return inspect(read)
  try{demo(read,followSteps)}catch(e){notify('示范暂时不可用，请重试。');console.error(e)}
}
function summary(done=false){
  if(sample()||locked)return
  const r=record()
  if(!r)return
  dialog(done?'六面全部复原':'本次练习已保存',
    '<div class="summary-hero">'+tiny(s)+'<div><h2>'+(done?'54 / 54':tracks[method][p]?.label||'已复原')+'</h2><p>'+safe(r.label)+'</p></div></div>'+
    '<div class="metrics short"><div><small>练习用时</small><strong>'+format(duration())+'</strong></div><div><small>累计转动</small><strong>'+steps.length+' 步</strong></div><div><small>查看示范</small><strong>'+r.hints+' 次</strong></div></div>'+
    '<p>'+(done?'可以在个人主页查看本次练习的动作和用时。':'本次进度可以在个人主页找回。开始新的练习前，你可以继续转动当前魔方。')+'</p>'+
    '<div class="actions"><button class="light" data-action="returnSample">'+(hasDemo?'返回实拍示例':'扫描魔方')+'</button><button class="primary" id="continue">'+(done?'再练一次':'继续练习')+'</button></div>','summary')
  $('continue').onclick=()=>{close();if(done)enterPractice(manualStart,r.label)}
}
function hideMenu(){$('menu').hidden=true}
function menu(which){
  const menu=$('menu')
  if(!menu.hidden&&menu.dataset.id===which){hideMenu();return}
  if(which==='source')pause()
  const items=which==='source'?
    [...(hasDemo?[['returnSample','实拍示例','playCircle',sample()]]:[]),['desk','自主练习','cube',source==='manual'],['scan','扫描魔方','scan',live()]]:
    [.25,.5,.75,1,1.5,2].map(v=>['rate'+v,v+'×','',v===settings.rate])
  menu.innerHTML=items.map(([id,label,symbol,on])=>'<button class="pop-row '+(on?'chosen':'')+'" data-action="'+id+'">'+(symbol?icon(symbol):'')+label+(on?icon('check'):'')+'</button>').join('')
  menu.dataset.id=which;menu.hidden=false
}
function controls(){
  dialog('怎样转动数字魔方','<div class="explain">'+tiny(home)+'<p>默认按白顶绿前记步。无论从哪边观察，字母对应的中心颜色固定。拖动魔方只改变视角。</p></div>'+
  '<div class="faceKeys">'+[...FACES].map(f=>'<div><i style="--t:'+palette[f]+'"></i><b>'+f+'</b>'+faceNameShort(f)+' · '+names[f]+'面</div>').join('')+'</div>'+
  '<p>正对要转的面看，R 表示顺时针转 90°，R′ 表示逆时针转 90°，R2 表示转半圈。</p>'+
  '<p>键盘按字母顺时针转动，按住 Shift 再按字母可逆时针转。用方向键或鼠标拖动观察，双击重置视角。</p>'+
  '<div class="actions"><button data-action="dismiss" class="primary">知道了</button></div>')
}
const faceNameShort=f=>'上右前下左后'[FACES.indexOf(f)]
function lessons(){
  dialog('选择练习路线','<div class="courses">'+courseNames.map((title,c)=>'<button class="choice '+(c===method?'chosen':'')+'" data-method="'+c+'">'+tiny(targetFaces(c?1:0,c))+
    '<span><strong>'+title+'</strong><small>'+(c?'Cross、四组 F2L、完整 OLL 和 PLL。':'从白色十字开始，七关练到六面复原。')+'</small></span>'+icon(c===method?'check':'right')+'</button>').join('')+'</div>'+
    '<button class="practiceBank" data-action="library">'+icon('books')+'CFOP 专项练习 · 119 题'+icon('right')+'</button>'+
    '<small>切换路线会保留当前魔方，从尚未完成的关卡开始。每题先跟练，再拧回起点，最后自己做一遍。</small>','lessons')
}
function preferences(){
  dialog('陪练设置',
    '<div class="setting"><div><strong>自动高亮</strong><small>随转动更新，每 3 秒复查一次重点块。</small></div><input type="checkbox" id="checkLight" '+(settings.light?'checked':'')+'></div>'+
    '<div class="setting"><div><strong>实拍回放速度</strong><small>只影响内置示例。</small></div><select id="rateChoice">'+[.25,.5,.75,1,1.5,2].map(x=>'<option '+(settings.rate===x?'selected':'')+' value="'+x+'">'+x+'×</option>').join('')+'</select></div>'+
    '<div class="note"><b>本机识别</b><p>扫描后相机自动记步。请尽量让两个面入镜，转完稍停。换握不会记步，长时间遮挡可能需要重新扫描。关闭相机后可以手动记步。</p><p>'+(usingAI()?'AI 教练已开启。点击教练旁的按钮可以切回本地。':'当前使用本地教练，根据魔方状态回答常见问题。')+'</p></div>'+
    '<div class="actions"><button data-action="controls" class="light">转动说明</button><button id="savePrefs" class="primary">保存设置</button></div>')
  $('savePrefs').onclick=()=>{settings.light=$('checkLight').checked;settings.rate=Number($('rateChoice').value);setRate();paint();sync();close()}
}
function setRate(){
  film.playbackRate=settings.rate
  $('speed').textContent=settings.rate+'×'
  save()
}
function setMethod(c){
  close()
  if(method===c)return
  closeCross()
  method=c;settings.method=method;save()
  if(live()){
    follow=null;steps=[];undo=[];redo=[];manualStart=s
    newSession(s,method,courseNames[c])
    openCross()
    sync(true,true)
  }else if(!sample())enterPractice(s,courseNames[c])
  else sync(true,true)
  clearChat()
}
function daily(){
  const inProject=location.protocol==='file:'&&/\/development\/dist\//i.test(location.pathname)
  dialog('日常练习','<p>日常练习继续使用原版 GodsEYE，两个页面的练习记录互相独立。</p><div class="actions">'+(inProject?'<a class="light" href="../../GodsEYE.html" target="_blank" rel="noopener">在新窗口打开原版</a>':'')+'<button data-action="dismiss" class="primary">留在陪练</button></div>')
}
function toggleFull(){
  document.body.classList.toggle('big')
  const b=workspace.querySelector('[data-action=full]'),yes=document.body.classList.contains('big')
  b.innerHTML=icon(yes?'shrink':'expand')
  b.title=yes?'还原练习区':'放大练习区'
  b.setAttribute('aria-label',b.title)
  removeCustomBox()
}
function releaseCamera(){
  pov.stop()
  tracking?.stop();tracking=null
  if(!actual)return
  for(const track of actual.getTracks()){track.onended=null;track.stop()}
  actual=null;$('live').srcObject=null
}
function endCamera(note='已关闭摄像头，保留当前魔方和练习记录。'){
  if(!actual)return
  releaseCamera()
  source='manual';removeCustomBox();cross?.refresh();sync(true)
  d0?.sourceChanged()
  if(note)notify(note)
}
function resumeLesson(r){
  if(r!==record())enterPractice(r.start,r.label,{method:r.method,resume:r})
}
function showScan(){
  if(live())endCamera('')
  const last=pending()
  scan({media,state:s,method,
    onScreen:c=>enterPractice(clip.start,'屏幕练习',{basics:true,method:c}),
    onContinue:last?()=>resumeLesson(last):null,
    onFinish:(state,stream,context,c)=>{
      enterPractice(state,stream?'相机陪练':'六面建模练习',{stream,context,basics:true,method:c})
    }})
}
const actions={
  startLesson:()=>{
    if(!preparing())return
    if(s===home)return notify('先自己拧几步，打乱后再点这里开始跟练。')
    openCross();sync(true,true)
  },
  basics:()=>openD0(),
  daily,coach:()=>{if(d0)return;if(document.body.classList.contains('big'))toggleFull();else lessons()},
  archive:()=>archive(resumeLesson),
  settings:preferences,scan:showScan,course:lessons,source:()=>menu('source'),speed:()=>menu('speed'),
  library:()=>library({stage:method?p:1,live:live(),start:(state,name)=>{
    enterPractice(state,name+'专项练习',{method:1})
    clearChat()
  }}),
  highlight:()=>{settings.light=!settings.light;save();sync()},
  full:toggleFull,orient:()=>{model.hidden=false;$('player').querySelector('[data-action=pip]').setAttribute('aria-pressed','true');if(d0||cross)view();else choose()},
  deselect:()=>choose(),placement:()=>selected?placement(read):inspect(read),endCamera,
  jump:()=>{setTime(clip.events[0][0]-.45);if(film.paused)togglePlay()},
  zoom:()=>{workspace.classList.toggle('zoom');removeCustomBox()},
  pip:()=>{model.hidden=!model.hidden;workspace.querySelector('[data-action=pip]').setAttribute('aria-pressed',!model.hidden)},
  play:togglePlay,prev:()=>seek(stepIndex-1),next:()=>seek(stepIndex+1),
  practice:()=>{
    if(cross){
      if(!record())newSession(s,method,tracks[method][cross.lesson.stage].label+'练习')
      if(crossSave())notify('进度已保存在本机，可从个人主页继续练习。')
      return
    }
    if(live())endCamera('')
    return sample()?enterPractice(s,'从实拍接手'):!record()?enterPractice(s,'入门练习'):record().done?enterPractice(manualStart,record().label):summary()
  },
  undo:()=>undo.length&&turnBy(inverse(undo.at(-1)),'undo'),redo:()=>redo.length&&turnBy(redo.at(-1),'redo'),
  hint:askForHint,context:()=>inspect(read),goal:()=>inspect(read,true),chatReset:clearChat,mic:dictate,
  controls,assist:()=>follow&&turnBy(follow.partial||follow.path[follow.n],'assist'),endFollow:()=>{follow=null;sync()},
  returnSample:()=>{close();if(hasDemo)enterSample();else{endCamera();showScan()}},
  desk:()=>source!=='manual'&&enterPractice(s,'自主练习'),
  shuffle:()=>{let a=home,prev;for(let i=0;i<18;i++){const f=[...FACES].filter(x=>x!==prev)[Math.floor(Math.random()*(prev?5:6))];prev=f;a=turn(a,f+['',"'",'2'][Math.floor(Math.random()*3)])}enterPractice(a,'自由打乱')},
  dismiss:close
}
function tap(e){
  const b=e.target.closest('button')
  if(!e.target.closest('#menu,[data-action="source"],[data-action="speed"]'))hideMenu()
  if(!b||b.disabled||locked)return
  if(b.dataset.stage!==undefined)return practiceStage(Number(b.dataset.stage))
  if(b.dataset.method!==undefined)return setMethod(Number(b.dataset.method))
  if(b.dataset.move)return turnBy(b.dataset.move)
  if(b.dataset.frame)return seek(Number(b.dataset.frame))
  const id=b.dataset.action
  if(!id)return
  if(id.startsWith('rate')){settings.rate=Number(id.slice(4));setRate();hideMenu();return}
  if(!actions[id])return
  if(!['play','source','speed','highlight','full','zoom','pip','orient','chatReset','mic','jump'].includes(id))pause()
  if(!['source','speed'].includes(id))hideMenu()
  actions[id]()
}
function keyboard(e){
  if($('dialog').open||e.target.matches('textarea,input:not([type=range]),select,[contenteditable]')||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.key==='Escape'){
    if(!$('menu').hidden)hideMenu()
    else if(selected)choose()
    else if(document.body.classList.contains('big'))toggleFull()
    else if(workspace.classList.contains('zoom')){workspace.classList.remove('zoom');removeCustomBox()}
    return
  }
  if(e.key===' '&&sample()&&!e.target.closest('button')){e.preventDefault();togglePlay()}
  if(!sample()&&/^[URFDLB]$/i.test(e.key)&&!e.repeat){e.preventDefault();turnBy(e.key.toUpperCase()+(e.shiftKey?"'":''))}
}
function movable(){
  let grab=null
  const handle=$('handle')
  handle.onpointerdown=e=>{
    if(e.button||e.target.closest('button')||!sample())return
    const r=model.getBoundingClientRect()
    grab={x:e.clientX-r.x,y:e.clientY-r.y,id:e.pointerId}
    handle.setPointerCapture(e.pointerId)
  }
  handle.onpointermove=e=>{
    if(!grab||grab.id!==e.pointerId)return
    const r=workspace.getBoundingClientRect(),left=Math.max(5,Math.min(r.width-model.offsetWidth-5,e.clientX-grab.x-r.x))
    const top=Math.max(54,Math.min(r.height-model.offsetHeight-(sample()?64:116),e.clientY-grab.y-r.y))
    Object.assign(model.style,{left:left+'px',top:top+'px',right:'auto',bottom:'auto'})
  }
  handle.onlostpointercapture=()=>{grab=null}
}
fillIcons()
scene=renderer($('cube'))
pov=setupFollow(scene)
enableSelection()
setupChat(read)
$('question').addEventListener('focus',pause)
$('prompts').addEventListener('click',pause,true)
$('compose').addEventListener('submit',pause,true)
document.addEventListener('click',tap)
document.addEventListener('keydown',keyboard)
film.onpause=()=>{playerIcon();if(sample())paint()}
film.onplay=playerIcon
film.onseeked=()=>{if(sample())drawTime(film.currentTime)}
film.onended=()=>{if(sample())frame()}
film.onclick=()=>{if(!$('menu').hidden)hideMenu();else togglePlay()}
film.onloadedmetadata=()=>{if(sample())film.currentTime=stepIndex?clip.events[stepIndex-1][0]+.004:.23}
film.onerror=()=>notify('此浏览器无法播放 MP4，仍可以逐步查看数字魔方。')
if(media)film.src=media
scrub.oninput=e=>setTime(Number(e.target.value))
setRate()
if(location.hash==='#cross')enterPractice(clip.start,'白色十字练习',{method:0,defer:true,cross:true})
else if(location.hash==='#cfop')enterPractice(clip.start,'CFOP 练习',{method:1,defer:true,cross:true})
else if(location.hash==='#d0')enterPractice(clip.start,'转动入门后练习',{basics:true})
else if(hasDemo){enterSample();if(location.hash==='#scan')showScan()}
else{enterPractice(clip.start,'入门练习',{defer:true});showScan()}
movable()
new ResizeObserver(()=>{removeCustomBox();if(sample())drawTime(film.currentTime)}).observe(workspace)
setInterval(()=>{if(!d0&&!document.hidden&&!$('dialog').open)updateTarget()},3000)
setInterval(()=>{
  if(sample()||!record()||record().done)return
  tick(p)
  const t=$('axes').querySelector('span')
  if(t)t.textContent=format(duration())
  if(duration()%5===0)cross?crossSave():save()
},1000)
document.onvisibilitychange=()=>{if(document.hidden){pause();crossSave();save()}}
window.addEventListener('pagehide',()=>{pause();d0?.flush();crossSave();save();endCamera('')})
