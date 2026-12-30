import {names} from './cube.mjs'
import {$,icon} from './ui.mjs'
import {Vision,watch} from './vision/camera.mjs'
import {FaceBurst,classifyBatch,chooseReading,faceReference,duplicate} from './vision/face-burst.mjs'
import {assemble,nextNeighbour} from './vision/face-order.mjs'
import {supportedState} from './vision/face-match.mjs'
import {drawOverlay,reviewFace,showPhoto,steps,strip,swatches,mini} from './face-view.mjs'

const seconds=3
const healthy=s=>s?.getVideoTracks().some(t=>t.readyState==='live')
const hint='只翻整颗魔方，不拧单层。哪条边朝上都可以。'
const closeTracks=s=>s?.getTracks().forEach(t=>{t.onended=null;t.stop()})

export function cameraStage({body,nav,start}){
  let stream,vision,stopWatch,closed=false,handoff=false,revision=0,delay,tick
  let shots=[],paused=false,phase='intro',target=0
  const clear=()=>{
    ++revision
    stopWatch?.();stopWatch=null
    clearTimeout(delay);cancelAnimationFrame(tick)
  }
  function dispose(){
    if(closed)return
    closed=true;clear()
    window.removeEventListener('pagehide',dispose)
    document.removeEventListener('visibilitychange',background)
    if(!handoff){vision?.close();closeTracks(stream)}
    shots=[]
    body.replaceChildren()
  }
  function background(){
    if(document.hidden&&phase==='capture'&&!paused)$('pauseShot')?.click()
  }
  window.addEventListener('pagehide',dispose)
  document.addEventListener('visibilitychange',background)
  function change(next){
    clear();phase=next;body.dataset.step=phase;nav.hidden=phase!=='intro'
    $('dialog').scrollTop=0
    return revision
  }
  function intro(msg=''){
    change('intro')
    body.innerHTML='<div class="scanWelcome"><div class="camera-symbol">'+icon('scan')+'</div>'+
      '<h2>每 3 秒拍一面</h2><p>任选一面正对镜头。看见绿色对勾，再翻到另一种中心颜色。<br>'+hint+'</p>'+
      steps(0)+'<p id="camError" class="warn" role="alert" hidden></p>'+
      '<button class="primary" id="enableCam">'+icon('cam')+'开始拍摄</button>'+
      '<small>标准三阶 · 仅在本机识别，照片核对后释放</small></div>'
    if(msg){$('camError').hidden=false;$('camError').textContent=msg}
    $('enableCam').onclick=()=>connect(0)
  }
  function failure(msg){
    if(closed)return
    closeTracks(stream);vision?.close()
    stream=null;vision=null
    if(!shots.length){intro(msg);return}
    if(['review','correction','checking','captured','enter'].includes(phase))return
    if(phase==='neighbour')return
    change('disconnect')
    body.innerHTML=steps(0)+'<div class="scanWelcome"><h2>照片已保留</h2><p id="camError" class="warn"></p>'+
      '<button class="primary" id="enableCam">重新连接</button>'+
      (shots.length===6?'<button class="light" id="returnReview">返回核对</button>':'')+'</div>'
    $('camError').textContent=msg
    $('enableCam').onclick=()=>connect(target)
    if($('returnReview'))$('returnReview').onclick=()=>review(target)
  }
  async function connect(index){
    target=index
    const button=$('enableCam')
    if(button){button.disabled=true;button.textContent='正在准备识别模型…'}
    const rev=revision
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器没有开放摄像头，请使用新版 Chrome 或 Edge。')
      vision=new Vision()
      await vision.start()
      if(closed||revision!==rev)return
      if(button)button.textContent='等待摄像头授权…'
      const src=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},audio:false})
      if(closed||revision!==rev){closeTracks(src);return}
      stream=src
      stream.getVideoTracks()[0].onended=()=>failure('摄像头已断开。请重新连接。')
      await capture(index)
    }catch(err){
      if(closed||revision!==rev)return
      const explain={NotAllowedError:'没有获得摄像头权限。允许访问后重试，或选手动填色。',NotFoundError:'找不到摄像头，请检查连接。',NotReadableError:'摄像头正忙，请关闭其他使用相机的应用后重试。'}
      failure(explain[err.name]||err.message||'摄像头暂不可用。')
    }
  }

  async function capture(index){
    if(!healthy(stream))return connect(index)
    const rev=change('capture'),replacing=shots.length===6
    target=index;paused=false
    let deadline=0,burst,round=0,feedback=0,pending=null,checkingColour=false
    const alive=()=>!closed&&rev===revision
    function waitForPicture(){
      clearTimeout(delay)
      delay=setTimeout(()=>{
        if(alive()&&!paused&&!deadline)failure('相机没有传来画面，请检查它是否被其他应用占用。')
      },10000)
    }
    body.innerHTML=steps(0)+
      '<div class="scanHeading"><h2 id="faceTitle"></h2><span id="shotCount"></span></div>'+
      '<div class="captureLayout"><div class="realFrame" id="faceFrame"><video autoplay muted playsinline id="camVideo"></video>'+
      '<canvas id="scanOverlay"></canvas><span class="glass" id="frameBadge">正在寻找魔方</span></div>'+
      '<div id="shotPanel" data-tone="wait"><div class="countRing"><b id="shotCountdown" aria-label="倒计时">'+icon('focus')+'</b></div>'+
      '<div id="shotSignal" role="status" aria-live="polite"><strong id="shotVerdict"></strong><p id="shotNote"></p></div></div></div>'+
      '<div id="captureStrip"></div><div class="faceControls"><small>'+hint+'</small>'+
      (replacing?'<button class="light" id="cancelShot">取消重拍</button>':'')+
      '<button class="light" id="pauseShot">'+icon('pause')+'暂停</button></div>'
    const video=$('camVideo'),canvas=$('scanOverlay'),panel=$('shotPanel'),badge=$('frameBadge')
    video.srcObject=stream
    function progress(){
      body.dataset.slot=target
      $('faceTitle').textContent=(replacing?'重拍第 ':'拍摄第 ')+(target+1)+' 面'
      $('shotCount').textContent='已拍 '+shots.length+' / 6'
      $('captureStrip').innerHTML=strip(shots,target)
    }
    function status(tone,text,note){
      panel.dataset.tone=tone
      $('faceFrame').dataset.tone=tone
      $('shotVerdict').innerHTML=(tone==='ok'?icon('check'):tone==='bad'?icon('restart'):'')+text
      $('shotNote').textContent=note
    }
    function readyNote(){
      status('wait',replacing?'请展示原来那一面':target?'请换一面':'请展示第一面',
        replacing?'只替换第 '+(target+1)+' 面，其他照片和改色会保留。':target?'换一种中心颜色，停稳等对勾。':'正对镜头，网格会自动跟随。')
    }
    function resetTimer(now){
      burst=new FaceBurst(vision.legacy);round++;deadline=now+seconds*1000
      $('shotCountdown').textContent=seconds
      panel.style.setProperty('--remaining','100%')
    }
    async function advance(now){
      const old=target
      // Judge freshness at shutter time. Do not use a late image taken after
      // the signal, or old data after a long stall.
      const result=burst.finish(now-deadline<burst.waitMs+60?deadline:now,shots.map((s,i)=>i===target?null:s))
      if(result.shot?.captureId!=null){
        const seq=++round
        checkingColour=true
        badge.textContent='画面已锁定'
        status('wait','正在用旧 A 取色','拍摄已完成，正在检查这九格。')
        $('shotCountdown').innerHTML=icon('focus')
        try{
          result.shot.legacy=await vision.recolour(result.shot.captureId)
          chooseReading(result.shot,'native')
        }catch(e){
          if(alive()&&seq===round)failure(e.message)
          return false
        }finally{checkingColour=false}
        if(!alive()||paused||seq!==round)return false
        now=performance.now()
      }
      resetTimer(now)
      badge.classList.remove('goodFace')
      if(result.error){
        badge.textContent='请重新对准'
        status('bad','重拍第 '+(old+1)+' 面',result.error)
        feedback=now+1800
        return
      }
      badge.textContent=shots.length===5||replacing?'拍摄完成':'请换一面'
      shots[old]=result.shot
      target=shots.length===6?old:shots.length
      progress()
      status('ok','第 '+(old+1)+' 面拍好了',shots.length===6?(replacing?'已替换，返回核对':'六面已拍齐，准备核对'):'请换一个中心颜色')
      if(shots.length===6){
        stopWatch?.();stopWatch=null
        phase='captured';body.dataset.step=phase
        $('pauseShot').disabled=true
        if($('cancelShot'))$('cancelShot').disabled=true
        $('shotCountdown').innerHTML=icon('check')
        classifyBatch(shots)
        delay=setTimeout(()=>{if(alive())review(replacing?old:0)},1000)
      }else feedback=now+1190
    }
    async function frame(now){
      if(!alive()||paused||phase!=='capture')return
      // A slow device can still be reading the last frame at the signal.
      // Wait only for a frame captured before the countdown expired.
      // Clear shots keep their normal three-second cadence.
      if(pending?.seq===round&&burst.needsLastFrame(deadline,pending.at,now)){
        panel.style.setProperty('--remaining','0%')
        tick=requestAnimationFrame(frame)
        return
      }
      if(now>=deadline){
        if(await advance(now)===false||!alive()||paused||phase!=='capture')return
        now=performance.now()
      }
      if(feedback&&now>=feedback){feedback=0;readyNote()}
      const left=Math.max(1,Math.min(seconds,Math.ceil((deadline-now)/1000)))
      if($('shotCountdown').textContent!==String(left))$('shotCountdown').textContent=left
      panel.style.setProperty('--remaining',Math.min(100,(deadline-now)/(seconds*10))+'%')
      tick=requestAnimationFrame(frame)
    }
    function run(){
      // Initialising the model / decoding the first camera frame can be slow.
      // Give every user a full countdown after the first result is available.
      deadline=0;feedback=0
      $('shotCountdown').innerHTML=icon('focus')
      status('wait','相机准备中','看到数字 3 后开始倒数。')
      const reader={read:async(v,t)=>{
        if(checkingColour)return {seq:-1}
        const at=performance.now(),seq=round
        const token=pending={at,seq}
        try{
          const message=await vision.read(v,t,deadline&&deadline-at<1050?'photo':'face')
          return {face:message.face,at,seq}
        }finally{if(pending===token)pending=null}
      }}
      stopWatch=watch(video,reader,({face,at,seq})=>{
        if(!alive()||paused||seq!==round||deadline&&at>deadline)return
        if(!deadline){
          clearTimeout(delay)
          resetTimer(performance.now())
          readyNote()
          tick=requestAnimationFrame(frame)
        }
        burst.add(face,at)
        const repeat=burst.ready?shots.findIndex((s,i)=>i!==target&&duplicate(face,s)):-1
        const stable=burst.ready&&repeat<0
        drawOverlay(canvas,video,repeat<0?face:{...face,reason:'duplicate'},stable)
        const text=repeat>=0?'这是第 '+(repeat+1)+' 面，请换一面':stable?'已对准 · 保持不动':burst.note
        if(badge.textContent!==text)badge.textContent=text
        badge.classList.toggle('goodFace',stable)
      },e=>{if(alive())failure(e.message)},14)
    }
    progress();status('wait','相机准备中','看到数字 3 后开始倒数。')
    $('pauseShot').disabled=true
    $('pauseShot').onclick=()=>{
      if(paused&&document.hidden)return
      paused=!paused
      $('pauseShot').innerHTML=paused?icon('play')+'继续':icon('pause')+'暂停'
      if(paused){
        stopWatch?.();cancelAnimationFrame(tick);clearTimeout(delay);round++
        drawOverlay(canvas,video,null,false)
        badge.textContent='已暂停';badge.classList.remove('goodFace')
        status('wait','已暂停','继续后重新倒数 3 秒。')
        $('shotCountdown').innerHTML=icon('pause')
      }else{waitForPicture();run()}
    }
    if(replacing)$('cancelShot').onclick=()=>review(index)
    try{
      waitForPicture()
      await Promise.all([vision.reset(),video.play()])
      if(!alive())return
      $('pauseShot').disabled=false
      run()
      if(document.hidden)$('pauseShot').click()
    }catch(err){if(alive())failure(err.message)}
  }

  function review(index){
    change('review')
    body.dataset.slot=index
    reviewFace({body,shots,index,review,retake:capture,confirm:()=>{
      const rest=Array.from({length:6},(_,i)=>(index+i+1)%6).find(k=>!shots[k].confirmed)
      if(rest!=null)review(rest)
      else check()
    }})
  }
  function check(){
    if(!shots.every(s=>s.confirmed)||shots.length!==6)return
    const rev=change('checking')
    body.innerHTML=steps(2)+'<div class="scanWelcome"><div class="camera-symbol">'+icon('orient')+'</div><h2>正在拼合六面</h2><p>正在核对每一面可能的朝向…</p></div>'
    delay=setTimeout(()=>{
      if(closed||revision!==rev)return
      const result=assemble(shots.map(s=>s.colors))
      if(!result.solutions.length)correction(result)
      else if(result.solutions.length>1)neighbour(result.solutions)
      else enter(result.solutions[0])
    },60)
  }
  function correction(result){
    change('correction')
    body.innerHTML=steps(2)+'<div class="scanHeading"><h2>请再看一下颜色</h2><span>六张照片都已保留</span></div>'+
      '<div class="repairMessage"><strong>已检查全部 '+result.tried.toLocaleString('zh-CN')+' 种朝向，暂时没有拼合成功。</strong><p id="reason"></p></div>'+
      '<div class="fixFaces">'+shots.map((s,i)=>'<button data-fix="'+i+'" class="'+(result.suspect.includes(i)?'flag':'')+'">'+
        '<canvas aria-label="第 '+(i+1)+' 面照片"></canvas>'+mini(s.colors)+'<span>第 '+(i+1)+' 面</span></button>').join('')+'</div>'+
      '<p class="scanFootnote">点开一面就能改色，确实没拍清时再单独重拍。</p>'
    $('reason').textContent=result.issue
    body.querySelectorAll('[data-fix]').forEach((b,i)=>{
      showPhoto(b.querySelector('canvas'),shots[i])
      b.onclick=()=>review(i)
    })
  }
  function neighbour(solutions,previous=[]){
    const rev=change('neighbour')
    const {photo,groups}=nextNeighbour(shots.map(s=>s.colors),solutions)
    const shot=shots[photo],options=Object.keys(groups)
    body.innerHTML=steps(2)+'<div class="scanHeading"><h2>最后，看一下相邻的颜色</h2><span>无需重拍</span></div>'+
      '<div class="neighbourLayout"><div class="hintPhoto"><strong>上方的中心是什么颜色？</strong><canvas id="facePhoto"></canvas></div>'+
      '<div><p id="extraHint">把'+names[shot.colors[4]]+'色中心的这一面摆成照片的样子，看看它上面那一面的中心。点一下对应的颜色。</p>'+
      '<div class="swatchSet" id="adjacent">'+swatches(options.join(''))+'</div>'+
      (healthy(stream)?'<div class="angleAssist"><video id="angleCam" autoplay muted playsinline></video><small>也可以让镜头同时看清两个面，程序会自动核对。</small></div>':'')+
      '</div></div><div class="faceControls"><button class="light" id="backFaces">返回核对</button>'+
      (previous.length?'<button class="light" id="beforeChoice">上一步</button>':'')+'</div>'
    showPhoto($('facePhoto'),shot)
    $('backFaces').onclick=()=>review(photo)
    if(previous.length)$('beforeChoice').onclick=()=>neighbour(previous.at(-1),previous.slice(0,-1))
    $('adjacent').onclick=e=>{
      const color=e.target.closest('[data-paint]')?.dataset.paint
      if(!color)return
      const choices=groups[color]
      if(choices.length===1)enter(choices[0])
      else neighbour(choices,[...previous,solutions])
    }
    const video=$('angleCam')
    if(!video)return
    video.srcObject=stream
    const ref=faceReference(shots)
    let candidate=null,since=0,count=0,last=-Infinity
    const failed=()=>{if(!closed&&revision===rev)video.parentElement.hidden=true}
    Promise.all([vision.reset(),video.play()]).then(()=>{
      if(closed||revision!==rev)return
      stopWatch=watch(video,vision,f=>{
        const best=supportedState(f,solutions,ref)
        if(!best||best!==candidate||f.t-last>.45){
          candidate=best;since=f.t;count=0
        }
        last=f.t
        if(best&&++count>=3&&f.t-since>=.22)enter(best)
      },failed,12)
    }).catch(failed)
  }
  async function enter(state){
    const rev=change('enter')
    const active=healthy(stream)
    body.innerHTML=steps(2)+'<div class="scanWelcome"><div class="camera-symbol readyCheck">'+icon('check')+'</div><h2>六面已录入</h2>'+
      '<p>'+(active?'请让镜头看到两个面，开始实时跟踪。':'相机已断开，可以用按键练习。')+'</p></div>'
    if(active)try{await vision.reset()}catch{closeTracks(stream)}
    if(closed||revision!==rev)return
    delay=setTimeout(()=>{
      if(closed||revision!==rev)return
      handoff=!!healthy(stream)
      if(handoff)stream.getVideoTracks()[0].onended=null
      start(state,handoff?stream:null,handoff?{vision,reference:faceReference(shots)}:undefined)
    },720)
  }
  intro()
  return dispose
}
