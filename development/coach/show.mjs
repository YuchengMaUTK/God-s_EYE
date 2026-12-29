import {FACES,home,turn,play,levels,cn,names,fmt,colors,tracks,targetFaces,stageOf,plan,checkState,locate,palette} from './cube.mjs'
import {$,centerView,dialog,close,icon,ic,net,renderer,tiny,notify,safe} from './ui.mjs'
import {settings,logHint,save} from './profile.mjs'
const rateHtml=()=>'<select id="demoRate" aria-label="示范速度">'+[.5,.75,1,1.5,2].map(a=>'<option value="'+a+'" '+(settings.hintRate===a?'selected':'')+'>'+a+'×</option>').join('')+'</select>'
export function demo(read,onStart){
  const {s,p,method,source,following}=read()
  if(p<0)return notify('魔方已经复原。')
  const route=plan(s,method)
  if(!route.parts.length)return
  if(source!=='sample')logHint(p)
  let stageOnly=false,frame,pose,position=0,moving=false,t0,steps,states,focus,stageLast=-1
  const first=route.parts[0],total=route.moves.length,one=first.moves.length
  const segmented=total>one
  const title=tracks[method][p].label
  dialog('动作示范 · '+title,
    (segmented?'<div class="mode demo-mode"><button id="one" class="active">先看这一组 · '+one+' 步</button><button id="all">完成本阶段 · '+total+' 步</button></div>':'')+
    '<div class="demoStage"><div class="cube-stage" id="demoCube"></div><button class="icon" id="demoReset" title="重置视角" aria-label="重置视角">'+icon('orient')+'</button></div>'+
    '<div class="barline guide-label"><h3 id="desc"></h3><small id="demoIndex"></small></div><div id="demoTokens" class="tokens"></div>'+
    '<div class="playline">'+ic('rewind','restart','从头播放')+ic('moveBack','prev','前一步')+ic('animate','play','播放')+ic('moveAhead','next','后一步')+rateHtml()+'</div>'+
    '<div class="actions"><small>示范不会改动你的魔方</small><button id="follow" class="primary">'+icon('hand')+'跟着练</button></div>','demo',()=>{
      cancelAnimationFrame(frame);pose?.close()
    })
  pose=renderer($('demoCube'))
  const act=x=>$('dialog').querySelector('[data-action="'+x+'"]')
  const index=()=>Math.min(steps.length-1,Math.floor(position))
  function face(){
    centerView(pose,states[Math.floor(position)],focus[index()])
  }
  function draw(force=false){
    const i=index(),done=position===steps.length
    const t=done?1:Math.min(1,Math.max(0,(position-i-.18)/.66))
    const state=states[i],m=steps[i]
    pose.render({state,levels:levels(state,focus[i],true,false),move:m,amount:t*t*(3-2*t)})
    if(stageLast===i&&!force)return
    stageLast=i
    $('demoTokens').querySelectorAll('button').forEach((b,n)=>b.classList.toggle('on',n===i))
    const tok=$('demoTokens').children[i]
    $('demoTokens').scrollTop=Math.max(0,tok.offsetTop-16)
    $('desc').textContent=done?'示范完成':fmt(m)+'　'+names[m[0]]+'色中心所在的面'+cn(m).slice(2)
    $('demoIndex').textContent=(i+1)+' / '+steps.length+' 步'
    act('moveBack').disabled=position===0
    act('moveAhead').disabled=done
  }
  function stop(){
    moving=false;cancelAnimationFrame(frame)
    act('animate').innerHTML=icon('play')
    act('animate').title='播放';act('animate').setAttribute('aria-label','播放')
  }
  function jump(i){
    stop();position=Math.max(0,Math.min(i,steps.length))
    draw(true)
  }
  function animate(t){
    position=Math.min(steps.length,position+Math.max(0,Math.min(100,t-t0))*settings.hintRate/1320)
    t0=t
    if(position>=steps.length){stop();draw(true);return}
    draw()
    frame=requestAnimationFrame(animate)
  }
  function start(){
    if(position>=steps.length)position=0
    stop();moving=true;t0=performance.now()
    act('animate').innerHTML=icon('pause')
    act('animate').title='暂停';act('animate').setAttribute('aria-label','暂停')
    draw(true)
    frame=requestAnimationFrame(animate)
  }
  function show(all){
    stageOnly=all;position=0
    if(segmented){
      $('one').classList.toggle('active',!all)
      $('all').classList.toggle('active',all)
    }
    const parts=all?route.parts:[first]
    steps=parts.flatMap(part=>part.moves)
    focus=parts.flatMap(part=>part.moves.map(()=>part.focus))
    states=[s];for(const step of steps)states.push(turn(states.at(-1),step))
    $('demoTokens').innerHTML=steps.map((m,i)=>'<button data-step="'+i+'" class="token" title="定位到第 '+(i+1)+' 步">'+fmt(m)+'</button>').join('')
    face();start()
  }
  act('moveBack').onclick=()=>jump(Math.max(0,Math.ceil(position)-1))
  act('moveAhead').onclick=()=>jump(Math.floor(position)+1)
  act('animate').onclick=()=>moving?stop():start()
  act('rewind').onclick=()=>{jump(0);face();start()}
  $('demoRate').onchange=e=>{settings.hintRate=Number(e.target.value);save()}
  $('demoReset').onclick=face
  $('demoTokens').onclick=e=>{if(e.target.tagName==='BUTTON'){jump(Number(e.target.dataset.step));start()}}
  if(segmented){$('one').onclick=()=>show(false);$('all').onclick=()=>show(true)}
  $('follow').onclick=()=>{
    const path=steps.slice(),targets=focus.slice()
    close();onStart({origin:s,path,targets,n:0,stage:p,expected:states})
  }
  show(false)
}
export function inspect(read,goal=false){
  const {s,p,method,focus:auto,selected}=read()
  const focus=selected?[selected]:auto
  const meta=tracks[method][p]
  let scene
  const current=goal&&meta?targetFaces(p,method):s
  dialog(goal?'阶段目标 · '+(meta?.label||'完整复原'):'我的魔方',
    '<div id="inspectCube" class="cube-stage"></div>'+
    (goal?'<p>'+(meta?.goal||'六面都已经复原。')+'</p><small>灰格表示这一阶段暂时不用关注的贴纸。</small>':
      '<div class="context-net">'+net(s,focus)+'</div><small>以白顶绿前展开。拖动上方魔方可以改变视角。</small>')+
    '<div class="actions"><button class="light" id="inspectClose">返回</button>'+(p>=0?'<button class="primary" data-action="hint">'+icon('playCircle')+'查看下一步</button>':'')+'</div>',
    'inspect',()=>scene?.close())
  scene=renderer($('inspectCube'))
  if(goal&&meta?.i>=3)scene.reset('D',[.7,-.57])
  if(!goal)centerView(scene,s,focus)
  const shade=levels(s,focus,!goal)
  if(goal){
    // 目标展示使用单独的逐贴纸遮色，中心块保持原色。
    scene.render({state:current,levels:shade})
  }else scene.render({state:s,levels:shade})
  $('inspectClose').onclick=close
}
// 点击贴纸时先让学员看见一整块，再由学员主动打开两种位置的对照。
export function placement(read){
  const {s,selected,p}=read()
  if(!selected)return
  const a=locate(s,selected),b=locate(home,selected)
  const type=['','中心块','棱块','角块'][selected.length]
  const title=colors(selected)+type
  const position=x=>[...x.slot].map(f=>'<span><i style="--t:'+palette[f]+'"></i>'+names[f]+'</span>').join('')
  const panel=(cube,label,x)=>'<section><strong>'+label+'</strong><div class="cube-stage" id="'+cube+'"></div><div class="beside">'+position(x)+'</div></section>'
  const how=selected.length===1?'中心块决定这一面的颜色。无论怎样转层，它都留在这一面中央。':
    a.i===b.i?b.cells.every(i=>s[i]===home[i])?'这块已经归位了，每张贴纸都对准了同色中心。':'位置已经对了，再看一下贴纸的方向。每张贴纸都要朝向同色中心。':
    '顺着中心块找位置。'+title+'要放在'+[...selected].map(f=>names[f]+'色').join('、')+'中心之间，每张贴纸都和同色中心朝向一致。'
  const previews=[]
  dialog(title+' · 位置对照',
    '<div class="pair">'+panel('pieceNow','现在的位置',a)+icon('right')+panel('pieceTarget','归位后',b)+'</div>'+
    '<p>'+how+'</p><small>两边分别对准这块。下方颜色表示它所在面的中心，拖动魔方可以换个角度看。</small>'+
    '<div class="actions"><button class="light" id="keepLooking">返回观察</button>'+(p>=0?'<button class="primary" data-action="hint">'+icon('playCircle')+'看本阶段示范</button>':'')+'</div>',
    'placement',()=>previews.forEach(v=>v.close()))
  for(const [node,state] of [['pieceNow',s],['pieceTarget',home]]){
    const v=renderer($(node)),found=locate(state,selected)
    previews.push(v)
    centerView(v,state,[selected])
    const sheet=Array.from(state,(color,i)=>found.cells.includes(i)||i%9===4?color:'-').join('')
    v.render({state:sheet,levels:levels(state,[selected],true,false)})
  }
  $('keepLooking').onclick=close
}
