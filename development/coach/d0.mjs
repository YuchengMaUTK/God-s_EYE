import {fmt,cn,faceName,palette,names,inverse,turn} from './cube.mjs'
import {$,icon} from './ui.mjs'
import {logD0,d0Stats} from './profile.mjs'
import {createLesson} from './d0-lesson.mjs'
import {demonstration} from './d0-demo.mjs'

const english={R:'Right',L:'Left',U:'Up',D:'Down',F:'Front',B:'Back'}
const rounds=[
  {from:0,to:6,title:'跟着模型转',tip:'从绿面看，R 把右列往上送，U 把顶行往左推。'},
  {from:6,to:12,title:'自己认方向',tip:'想象自己正对要转的面。背面和底面也一样。'},
  {from:12,to:16,title:'读一段公式',tip:'从左往右读。带 2 的转半圈，两次同向小转也算。'},
  {from:16,to:20,title:'倒着转回来',tip:'倒着读，顺逆换，二不变。完成后回到出题时的状态。'}
]
const chip=f=>`<i style="--t:${palette[f]}"></i>`
const action=(id,label,cl='primary')=>`<button id="${id}" class="${cl}">${label}</button>`
const label=(m,sub)=>`<div class="d0Word"><strong>${fmt(m)}</strong><div>${sub}</div></div>`
function instruction(m){
  const f=m[0]
  const tip={R:'右列向上',"R'":'右列向下',U:'顶行向左',"U'":'顶行向右',L:'左列向下',"L'":'左列向上',D:'底行向右',"D'":'底行向左'}
  return `<b>${cn(m)}</b><small>${chip(f)} ${names[f]}色中心 · ${tip[m]|| (m.endsWith('2')?'两个方向都可以':'正对'+faceName[f]+'面看')}</small>`
}
const grip='白色中心朝上，绿色中心朝自己，红色中心在右。'
const rules='转哪面，看哪面。无撇顺，有撇逆，带二转半圈。'
const chant=['R','U',"R'","U'"]
export function startD0({state,isLive,isLocked,onExit}){
  const panel=$('d0'),head=$('d0Head'),lead=$('d0Lead'),detail=$('d0Detail')
  const footer=$('d0Buttons'),feedback=$('d0Feedback'),modes=$('d0Modes'),log=$('moves')
  const buttons=[$('d0Basics'),$('d0Challenge'),$('d0Free')]
  document.body.classList.add('in-d0')
  modes.hidden=panel.hidden=$('d0Exit').hidden=false
  const demo=demonstration()
  let mode='intro',face='R',lesson,example='R',replay=-1,notice='',tone=''
  const seq=[]
  let count=0,freeCount=0,lastFree=null,phrase=0,answers=[],away=[]
  let elapsed=0,reveal=0,hinted=false,attempted=false,wrong=0
  let last=performance.now(),pendingMs=0,quietSince=last
  function flush(){
    if(pendingMs>=1){logD0({type:'time',ms:Math.round(pendingMs)});pendingMs=0}
  }
  function advanceClock(){
    const now=performance.now(),dt=Math.min(now-last,1000)
    last=now
    if(document.hidden||$('dialog').open||mode==='done')return
    // A hidden tab, reading the profile or a covered camera is not response time.
    if(isLive()&&$('trackStatus').parentNode.dataset.kind==='warning')return
    if(mode!=='intro'&&now-quietSince<90000){
      pendingMs+=dt
      if(pendingMs>=2000)flush()
    }
    if(mode!=='quiz'||lesson.done||lesson.undo.length||attempted||lesson.partial||replay>=0||now-quietSince>=90000)return
    elapsed+=dt
    const level=elapsed>=6000?2:elapsed>=3000?1:0
    if(level>reveal){
      reveal=level;hinted=true;drawQuestion()
    }
  }
  const interval=setInterval(advanceClock,200)
  const visibility=()=>{last=performance.now();if(document.hidden)flush()}
  document.addEventListener('visibilitychange',visibility)
  function setMode(next){
    advanceClock();flush()
    mode=panel.dataset.mode=next
    replay=-1;notice=tone=''
    quietSince=last=performance.now()
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===(mode==='intro'?0:mode==='free'?2:1)))
    panel.scrollTop=0
    render()
  }
  function questionStart(){
    elapsed=0;attempted=false;hinted=false
    reveal=!lesson.warmup&&lesson.index<6?3:0
    last=performance.now()
  }
  function begin(warmup){
    lesson=createLesson(state,d0Stats(),warmup)
    away=[];answers=[];wrong=0
    questionStart();setMode('quiz')
  }
  function challenge(){
    if(mode==='quiz')return
    if(!lesson||lesson.done)return begin(false)
    if(away.length)lesson.apply(away,true)
    away=[]
    setMode('quiz')
    if(lesson.undo.length){
      notice='先按示范退回出题时的状态。也可以从当前状态重新闯关。'
      tone='warn';message(notice,tone)
    }
  }
  function heading(title,small){
    head.innerHTML=`<div><span class="stars">${icon('books')}</span><h1>${title}</h1></div><small>${small}</small>`
  }
  function message(text,color=''){
    feedback.dataset.tone=color
    feedback.textContent=text
    feedback.hidden=!text
  }
  function showIntro(){
    const completed=d0Stats().completed
    heading('认识六个面',completed?'已通关 '+completed+' 次':'D0 · 入门')
    lead.innerHTML=label(example,`<b>${faceName[face]}面 · ${english[face]}</b><small>${chip(face)} ${names[face]}色中心</small>`)
    detail.innerHTML=`<div class="d0Faces">${Array.from('RLUDFB',f=>`<button data-face="${f}" aria-pressed="${f===face}" aria-label="${faceName[f]}面 ${english[f]}">${chip(f)}<b>${f}</b>${faceName[f]}</button>`).join('')}</div>
      <div class="d0Signs">${[face,inverse(face),face+'2'].map((m,i)=>`<button data-sign="${m}" aria-pressed="${m===example}"><b>${fmt(m)}</b> ${['顺转','逆转','半圈'][i]}</button>`).join('')}</div>
      <p>${rules}</p>`
    demo.show({state,face,move:example,arrow:true,caption:'动作示范 · '+cn(example)})
    message(grip)
    const resume=lesson&&!lesson.done
    footer.innerHTML=action('d0Start',(resume?'继续第 '+(lesson.index+1)+' 题':'开始 20 步闯关')+icon('right'))+
      (completed?action('d0Warm','弱项热身 · 4 步','light'):action('d0TryFree','自由探索','light'))
  }
  function showQuiz(){
    const {index,targets,warmup}=lesson
    const round=warmup?{title:'弱项热身',from:0,to:4,tip:'根据你的答题记录，复习容易混淆的转动。'}:
      rounds.find(r=>index<r.to)
    heading(round.title,`第 ${index+1} / ${targets.length} 题`)
    const word=targets.slice(round.from,round.to)
    detail.innerHTML=`<div class="d0Strip" aria-label="本组转动">${word.map((m,i)=>{
      const k=i+round.from
      return `<span class="${k===index?'now':k<index?'past':''}">${fmt(m)}</span>`
    }).join('')}</div><p>${round.tip}</p>`
    footer.innerHTML=action('d0Show',icon('playCircle')+'看这步示范','light')+action('d0Again','重新闯关','soft')
    drawQuestion()
  }
  function drawQuestion(explicit=false){
    const m=lesson.expected,undo=lesson.undo.length,half=lesson.partial
    const level=undo||half?3:reveal
    const title=undo?'先撤销 · 还需 '+undo+' 步':half?'再转四分之一圈':level>=2?'看箭头转动':level===1?'看高亮层':'试着自己转'
    lead.innerHTML=label(m,level>=2?instruction(m):`<b>${title}</b><small>${level?'再想想方向':'没有倒计时，想好再动手'}</small>`)
    demo.show({state,face:level?m[0]:null,move:level===3?m:null,arrow:level>=2,direction:m,explicit,
      caption:undo||half?title:level===3?'动作示范 · '+fmt(m):level?'目标层 · '+names[m[0]]+'色中心':'白顶绿前 · 你的魔方'})
    message(notice||(isLive()?'每转一步稍停，让镜头看清相邻两面。':'点击魔方下方的转动键，也可以用键盘。'),tone)
    $('d0Show').innerHTML=icon('playCircle')+(level===3?'再演示一次':'看这步示范')
  }
  function showFree(){
    heading('自由探索','已识别 '+freeCount+' 步')
    const entry=lastFree
    const m=entry?.move
    lead.innerHTML=m?label(m,instruction(m)):`<div class="d0First"><h2>试着拧一层</h2><p>每转一步，看看它叫什么。</p></div>`
    demo.show({state:entry?.before||state,face:m?.[0],move:m,arrow:!!m,
      caption:m?'刚刚的动作 · '+fmt(m):'白顶绿前 · 当前状态'})
    detail.innerHTML=`<section class="d0Chant"><b>试试「上左下右」</b>
      <div>${chant.map((v,i)=>`<button data-try="${v}" class="${i<phrase?'learnt':i===phrase?'next':''}"><b>${fmt(v)}</b>${['右列上','顶行左','右列下','顶行右'][i]}</button>`).join('')}</div>
      <small>点字母看示范。点下方转动记录，重看自己拧过的动作。</small></section>`
    message(notice||'整颗翻转不记步。按白顶绿前的拿法读字母。',tone)
    footer.innerHTML=action('d0Resume',(lesson&&!lesson.done?'继续闯关':'开始 20 步闯关')+icon('right'))+
      action('d0Back','认六面','light')
  }
  function showDone(){
    const right=answers.filter(r=>r.actual===r.target)
    heading(lesson.warmup?'热身完成':'闯关完成',lesson.targets.length+' / '+lesson.targets.length)
    lead.innerHTML=`<div class="d0First"><h2>${right.length} 题首次答对</h2><p>独立答对 ${right.filter(r=>!r.guided&&!r.hinted).length} 题 · 纠正 ${wrong} 次</p></div>`
    demo.show({state,caption:'当前魔方'})
    const weak=[...new Set(answers.filter(r=>r.target!==r.actual).map(r=>fmt(r.target)))]
    detail.innerHTML=`<div class="d0Result">${icon('check')}<b>${state===lesson.start?'已回到闯关前的状态':'已同步最新转动'}</b></div>
      <p>${weak.length?'下次可以重点练 '+weak.join('、')+'。':'你已经能读完这一组转动了。'}成绩已计入个人主页。</p>`
    message('可以用手上的魔方直接继续复原。','ok')
    footer.innerHTML=action('d0Continue','进入复原练习'+icon('right'))+action('d0Warm','弱项热身','light')
  }
  function history(){
    $('moveCount').textContent=count+' 步'
    log.innerHTML=seq.length?seq.map(e=>e.guessed?
      `<span class="token d0Uncertain" title="只同步状态，顺序不确定">≈${fmt(e.move)}</span>`:
      `<button data-replay="${e.id}" class="token ${e.id===(replay<0?count:replay)?'on':''}" title="回放第 ${e.id} 步 · ${cn(e.move)}">${fmt(e.move)}</button>`
    ).join(''):'<span>转动后可点字母回放</span>'
    if(replay<0)log.scrollLeft=log.scrollWidth
  }
  function render(){
    panel.dataset.index=lesson?.index||0
    panel.dataset.expected=mode==='quiz'?lesson.expected:''
    panel.dataset.undo=lesson?.undo.length||0
    if(mode==='intro')showIntro()
    if(mode==='quiz')showQuiz()
    if(mode==='free')showFree()
    if(mode==='done')showDone()
    history()
  }
  function accept(moves,next,recovered){
    advanceClock()
    const guessed=!!recovered||moves.length!==1||$('dialog').open
    quietSince=last=performance.now();replay=-1
    for(const move of moves){
      const entry={id:++count,move,before:state,guessed}
      seq.push(entry)
      state=turn(state,move)
      if(mode==='free'&&!guessed){
        phrase=move===chant[phrase]?phrase+1:Number(move===chant[0])
        lastFree=entry;freeCount++
        logD0({type:'explore',move})
      }else{lastFree=null;phrase=0}
    }
    if(state!==next)throw Error('转动与当前魔方不一致，请重新扫描。')
    if(mode!=='quiz'){
      if(lesson&&!lesson.done)away.push(...moves)
      notice=guessed?'刚才只对齐了状态，带 ≈ 的动作不计成绩。':''
      tone=guessed?'warn':''
      if(phrase===chant.length){notice='上左下右，四步连起来了！继续自由拧或点记录回看。';tone='ok'}
      if(mode==='intro'&&!guessed){face=moves[0][0];example=moves[0]}
      render()
      if(mode==='intro')message(guessed?notice:'刚刚转了 '+fmt(example)+' · '+cn(example)+'。点「闯关练习」开始答题。',tone)
      return
    }
    const previous=lesson.expected,idx=lesson.index
    const {kind,answer}=lesson.apply(moves,guessed)
    if(answer){
      const guided=!lesson.warmup&&idx<6
      logD0({type:'answer',...answer,ms:elapsed,hinted:hinted||guided})
      answers.push({...answer,hinted,guided})
      attempted=true
    }
    const m=fmt(moves[0])
    tone='warn'
    if(kind==='correct'){
      if(lesson.done){
        logD0({type:'complete',warmup:lesson.warmup})
        setMode('done');return
      }
      notice=fmt(lesson.targets[idx])+' 做对了！接着试 '+fmt(lesson.expected)+'。';tone='ok'
      questionStart()
    }else if(kind==='wrong'){
      wrong++
      const why=moves[0][0]!==previous[0]?'转错了面':moves[0]===inverse(previous)?'方向反了':'角度不对'
      notice=lesson.undo.length?why+'，刚才转了 '+m+'。先按示范撤销，再试原题。':
        '已回到出题前。请同方向转两次，完成半圈。'
    }else if(kind==='partial'){
      notice='已转一半，再沿同一方向转 90°。';tone='ok'
    }else if(kind==='retry'){
      notice='已回到出题前，再试一次 '+fmt(lesson.expected)+'。';tone='ok';reveal=3
    }else if(kind==='undo')notice='正在回到出题前，下一步转 '+fmt(lesson.expected)+'。'
    else notice='未确认逐步顺序，本次不评分。'+(lesson.undo.length?'跟着示范退回出题前。':'请重试这一题。')
    render()
  }
  function replayMove(id){
    if(isLocked())return
    // Inspect a snapshot without leaving the current question.
    const e=seq.find(x=>x.id===id)
    if(!e||e.guessed)return
    replay=e.id
    demo.show({state:e.before,face:e.move[0],move:e.move,arrow:true,explicit:true,caption:'回放 · '+fmt(e.move)})
    lead.innerHTML=label(e.move,instruction(e.move))
    message('回放第 '+e.id+' 步 · '+fmt(e.move)+'。当前状态不变。')
    feedback.innerHTML=`<span id="d0Replay">${feedback.textContent}</span> <button id="d0Return">返回</button>`
    history()
  }
  function handle(e){
    const b=e.target.closest('button')
    if(!b||isLocked())return
    quietSince=performance.now()
    if(b.dataset.face||b.dataset.sign){
      replay=-1;example=b.dataset.face||b.dataset.sign;face=example[0];render();return
    }
    if(b.dataset.try){
      const m=b.dataset.try
      replay=-1;render()
      lead.innerHTML=label(m,instruction(m))
      demo.show({state,face:m[0],move:m,arrow:true,explicit:true,caption:'示范 · '+fmt(m)})
      message(fmt(m)+' · '+cn(m)+'。在自己的魔方上试试看。')
      return
    }
    if(b.dataset.replay)return replayMove(+b.dataset.replay)
    switch(b.id){
      case 'd0Exit':case 'd0Continue':flush();onExit();break
      case 'd0Challenge':case 'd0Resume':case 'd0Start':challenge();break
      case 'd0Basics':setMode('intro');break
      case 'd0TryFree':case 'd0Free':setMode('free');break
      case 'd0Warm':begin(true);break
      case 'd0Again':begin(lesson.warmup);break
      case 'd0Return':replay=-1;render();break
      case 'd0Back':setMode('intro');break
      case 'd0Show':replay=-1;hinted=true;reveal=3;drawQuestion(true);history();break
    }
  }
  const containers=[panel,modes,$('d0Exit'),log]
  for(const node of containers)node.addEventListener('click',handle)
  setMode('intro')
  return {accept,flush,sourceChanged(){message('已停止摄像，继续用屏幕下方的转动键练习。')},close(){
    advanceClock();flush()
    clearInterval(interval);document.removeEventListener('visibilitychange',visibility)
    for(const node of containers)node.removeEventListener('click',handle)
    demo.close()
    modes.hidden=panel.hidden=$('d0Exit').hidden=true
    document.body.classList.remove('in-d0')
  }}
}
