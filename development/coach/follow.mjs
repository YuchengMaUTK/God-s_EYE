import {$,notify,centerView} from './ui.mjs'
import {names,colors,palette,locate} from './cube.mjs'
import {mul,viewBasis} from '../src/adapters/puzzles/333/review/view-math.js'
import {PoseStream,eyeMap,desk,cameraMode,grip,rowsOf,faceVisible,whiteTop} from './vision/orientation.mjs'

const namesOf={eye:'我的视角',camera:'镜头视角',fixed:'固定视角'}
const describe=f=>'<i style="--ink-face:'+palette[f]+'"></i>'+names[f]
const degree=180/Math.PI
const time=()=>performance.now()
const nowLabel=(slot)=>colors(slot)+(slot.length===2?'棱':slot.length===3?'角':'中心')

// This component is display-only. Its controls cannot commit a turn, change
// the reference frame for notation, or put a suggested move into the tracker.
export function setupFollow(scene){
  const menu=$('followChoices'),bar=$('gripBar'),toggle=$('followMode'),canvas=$('cube').querySelector('canvas')
  const focusKey=$('seeTarget'),readout=$('gripNames'),hz=$('followHz'),back=$('followBack')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let active=false,mode='eye',stream,map,peek=null,drag,frame=0,motion=null,prevTime=0
  let image,target,slot,shown,lastGood=-Infinity,lastStable=-Infinity,count=0,rateAt=0,watchdog,restore
  const align=$('alignEyes')
  let calibration=null
  function cancelCalibration(){
    clearTimeout(calibration)
    calibration=null
    align.disabled=false
  }
  function choices(on){
    cancelCalibration()
    menu.hidden=!on
    toggle.setAttribute('aria-expanded',String(on))
    if(on){
      $('followNote').textContent='只调整屏幕视角，字母始终按白顶绿前读。'
      menu.querySelectorAll('button[data-pov]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pov===mode))
    }
  }
  toggle.onclick=()=>choices(menu.hidden)
  $('hideChoices').onclick=()=>choices(false)
  document.addEventListener('pointerdown',e=>{
    if(!menu.hidden&&!menu.contains(e.target)&&!toggle.contains(e.target))choices(false)
  })
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)choices(false)})
  function choose(next){
    mode=next
    $('followLabel').textContent=namesOf[next]
    choices(false)
    resume()
  }
  menu.querySelectorAll('button[data-pov]').forEach(b=>b.onclick=()=>choose(b.dataset.pov))
  function calibrate(){
    if(!active||document.hidden||!stream.target||stream.steady<3||time()-lastStable>260||time()-lastGood>220)return false
    map=eyeMap(stream.target)
    choose('eye')
    notify('已对齐我的视角。白色中心在上，绿色中心朝自己。')
    return true
  }
  // A slow renderer can leave a gap between reliable samples. Wait briefly
  // for fresh observations rather than relaxing the stability criteria.
  align.onclick=()=>{
    if(calibrate())return
    align.disabled=true
    $('followNote').textContent='正在校准，请保持白顶绿前，让镜头看到相邻两面。'
    calibration=setTimeout(()=>{
      cancelCalibration()
      $('followNote').textContent='暂时看不稳。让镜头看到相邻两面，停半秒再点。'
    },2400)
  }
  function readGrip(r){
    const next=grip(r,shown)
    if(next===shown)return
    shown=next
    readout.innerHTML='上 '+describe(next.top)+'<span></span>前 '+describe(next.front)
    readout.dataset.grip=next.top+next.front
  }
  function setPeek(r,ms){
    if(!active)return
    peek={r,end:time()+ms}
    choices(false)
    clearTimeout(restore)
    if(Number.isFinite(ms))restore=setTimeout(()=>{if(!drag)resume()},ms)
    draw()
  }
  function resume(){
    clearTimeout(restore)
    peek=null;drag=null;shown=null
    if(active)draw()
  }
  back.onclick=resume
  function inspect(){
    if(!target||!image)return
    if(!active){centerView(scene,image.state,[target]);return}
    const side=['FR','RB','BL','LF']
    const score=s=>[...s].reduce((v,f)=>v+3*Number(slot.includes(f))+Number(target.includes(f)),0)
    side.sort((a,b)=>score(b)-score(a))
    const yaw={FR:38,RB:142,BL:218,LF:-38}[side[0]]
    setPeek(viewBasis('front',slot.includes('D')?-34:34,yaw),3500)
  }
  focusKey.onclick=inspect
  function hint(angles){
    if(angles)setPeek(viewBasis('front',angles[1]*degree,angles[0]*degree),Infinity)
    else resume()
  }
  function draw(now=time()){
    if(!image)return
    let r=null
    if(active){
      r=peek?.r||cameraMode(mode,stream.current,map)||whiteTop
      if(mode==='fixed'&&!peek)r=viewBasis('front',25,32)
      readGrip(r)
      back.hidden=!peek
      hz.hidden=!!peek
      toggle.dataset.peek=peek?'1':'0'
    }
    const rows=r?rowsOf(r):undefined
    let pose=image
    if(motion){
      const u=(now-motion.at)/motion.duration
      if(u>=1)motion=null
      else pose={...motion.before,move:motion.m,amount:Math.max(0,1-(1-u)**2)}
    }
    scene.render({...pose,rows})
    if(target){
      const hidden=r&&[...slot].every(f=>!faceVisible(r,f))
      focusKey.hidden=!!peek
      const text=(hidden?'背面 · ':'')+'看'+nowLabel(target)
      if(text!==focusKey.textContent)focusKey.textContent=text
      focusKey.classList.toggle('behind',!!hidden)
    }else focusKey.hidden=true
  }
  function queue(){
    if(active&&!frame)frame=requestAnimationFrame(loop)
  }
  function loop(now){
    frame=0
    if(!active)return
    const updated=stream.step(now-prevTime)
    prevTime=now
    if((updated&&!peek&&mode!=='fixed')||motion)draw(now)
    if(stream.target!==stream.current||motion)queue()
  }
  function receive(r,t,status){
    if(!active)return
    const now=time()
    if(rateAt&&now-rateAt<2200){
      count++
      if(now-rateAt>=1000){
        hz.textContent=Math.round(count*1000/(now-rateAt))+' Hz'
        count=0;rateAt=now
      }
    }else{rateAt=now;count=0}
    const old=stream.current
    if(!stream.accept(r,t))return
    lastGood=now
    if(status==='steady')lastStable=now
    if(calibration!==null&&status==='steady')calibrate()
    if(bar.dataset.held==='true'){shown=null;bar.dataset.held='false'}
    if(!frame&&(old!==stream.current||!shown))draw(now)
    if(stream.current!==stream.target)queue()
  }
  // Drag the displayed cube freely for a few seconds without changing the
  // learner's physical pose. Reading a hidden target is always reversible.
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button||!e.isPrimary)return
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,r:scene.camera().rows.flat()}
  },true)
  canvas.addEventListener('pointermove',e=>{
    if(!active||!drag||drag.id!==e.pointerId)return
    e.stopImmediatePropagation()
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(Math.hypot(dx,dy)<5)return
    setPeek(mul(viewBasis('front',dy*.65,-dx*.65),drag.r),3500)
  },true)
  const release=()=>{drag=null;if(peek&&time()>=peek.end)resume()}
  canvas.addEventListener('lostpointercapture',release)
  canvas.addEventListener('pointercancel',release)
  canvas.addEventListener('dblclick',()=>{if(active)resume()})
  canvas.addEventListener('keydown',e=>{
    if(!active)return
    if(e.key==='Home')return resume()
    const rot={ArrowUp:[-12,0],ArrowDown:[12,0],ArrowLeft:[0,-12],ArrowRight:[0,12]}[e.key]
    if(!rot)return
    e.preventDefault();e.stopImmediatePropagation()
    setPeek(mul(viewBasis('front',...rot),scene.camera().rows.flat()),3500)
  },true)
  function start(){
    active=true;mode='eye';map=desk;stream=new PoseStream()
    shown=null;count=rateAt=0;lastStable=lastGood=-Infinity
    toggle.hidden=bar.hidden=false
    $('followLabel').textContent=namesOf[mode]
    hz.textContent=''
    readout.textContent='等待朝向'
    bar.dataset.held='true'
    watchdog=setInterval(()=>{
      const now=time()
      if(now-rateAt>2200)hz.textContent='— Hz'
      if(mode!=='fixed'&&!peek&&now-lastGood>650){
        readout.textContent=stream.current?'朝向暂留':'等待朝向'
        delete readout.dataset.grip
        shown=null
        bar.dataset.held='true'
      }
    },300)
  }
  function stop(){
    active=false;choices(false)
    clearInterval(watchdog)
    clearTimeout(restore)
    if(frame)cancelAnimationFrame(frame)
    frame=0;motion=peek=stream=drag=null
    toggle.hidden=bar.hidden=focusKey.hidden=true
    image=slot=target=null
  }
  function turning(moves,recovered){
    if(!active)return
    clearTimeout(restore)
    peek=drag=null
    motion=!reduced.matches&&image&&moves.length===1&&!recovered?
      {at:time(),before:image,m:moves[0],duration:moves[0].endsWith('2')?155:108}:null
    if(motion)queue()
  }
  function render(next,id){
    image=next
    target=id
    slot=target?locate(image.state,target)?.slot:''
    if(!slot)target=null
    draw()
  }
  return {start,stop,receive,turning,render,inspect,resume,hint}
}
