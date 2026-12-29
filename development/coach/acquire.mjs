import {FACES,names,palette} from './cube.mjs'
import {$,icon,renderer} from './ui.mjs'
import {Scanner} from './vision/scan-state.mjs'
import {Vision,watch} from './vision/camera.mjs'

export function cameraStage({body,drawFaces,start,edit}){
  let stream,vision,model,stopWatch,scanner,current,disposed=false,committed=false
  let generation=0
  const dispose=()=>{
    if(disposed)return
    disposed=true;generation++
    window.removeEventListener('pagehide',dispose)
    stopWatch?.();model?.close()
    if(!committed){
      vision?.close()
      stream?.getTracks().forEach(t=>t.stop())
    }
  }
  window.addEventListener('pagehide',dispose)
  const fail=message=>{
    if(disposed)return
    generation++;stopWatch?.();stopWatch=null
    vision?.close();model?.close();model=null
    stream?.getTracks().forEach(t=>t.stop())
    stream=null;vision=null
    welcome(message)
  }
  function welcome(msg=''){
    body.innerHTML='<div class="scanWelcome"><div class="camera-symbol">'+icon('scan')+'</div>'+
      '<h2>转一圈，记住你的魔方</h2><p>从能看见两个相邻中心的角度开始。慢慢转动整颗魔方，中途向上、向下倾斜，露出顶面和底面。扫描时先别拧单层。</p>'+
      '<div class="how"><span>'+icon('cube')+'任意打乱</span>'+icon('right')+'<span>'+icon('orient')+'展示六面</span>'+icon('right')+'<span>'+icon('check')+'自动建模</span></div>'+
      '<p id="autoError" class="warn" role="alert" hidden></p>'+
      '<button class="primary" id="begin360">'+icon('cam')+'打开摄像头</button>'+
      '<small>标准三阶配色 · 图像仅在本机处理，不录制、不上传</small></div>'
    if(msg){$('autoError').hidden=false;$('autoError').textContent=msg}
    $('begin360').onclick=enable
  }
  async function enable(){
    const btn=$('begin360')
    btn.disabled=true;btn.textContent='正在加载识别模型，请先别转动…'
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器没有开放摄像头，请在 Chrome 或 Edge 中直接打开本页。')
      // Finish the one-time CPU model setup before the user starts presenting
      // the cube. Otherwise the first two faces can be lost during startup.
      vision=new Vision()
      await vision.start()
      if(disposed)return
      btn.textContent='等待摄像头授权…'
      const src=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},audio:false})
      if(disposed){src.getTracks().forEach(t=>t.stop());return}
      stream=src
      const initiating=++generation
      stream.getVideoTracks()[0].onended=()=>{if(!disposed&&initiating===generation)fail('摄像头已断开，请重新连接。')}
      body.innerHTML='<div class="scan-split autoView"><div class="realFrame"><video autoplay muted playsinline id="autoVideo"></video><canvas id="scanOverlay"></canvas><span class="glass" id="frameBadge">正在加载本机模型</span></div>'+
        '<div class="scan-right"><div class="cube-stage" id="scanCube"></div><div class="barline"><strong id="autoTitle">等候画面</strong><b id="autoCount">0 / 54</b></div><progress id="scanProgress" value="0" max="54"></progress>'+drawFaces()+'</div></div>'+
        '<div id="scanHint" role="status">魔方放在画面中央，至少露出两个相邻的中心。</div>'+
        '<div class="scanActions"><small>灰色格子还需补拍 · 自动检查六面后进入练习</small><button id="restart360" class="light">'+icon('restart')+'重扫</button><button class="light" id="edit360">手动核对</button></div>'
      const video=$('autoVideo')
      video.srcObject=stream
      model=renderer($('scanCube'))
      $('restart360').disabled=true
      $('restart360').onclick=async()=>{
        stopWatch?.();reset()
        const restart=$('restart360')
        restart.disabled=true
        try{
          await vision.reset()
          if(disposed||initiating!==generation||!vision)return
          stopWatch=watch(video,vision,accept,err=>fail('识别中断。'+err.message))
          restart.disabled=false
        }catch(err){if(!disposed)fail(err.message)}
      }
      $('edit360').onclick=()=>{
        const state=current.state
        dispose();edit(state)
      }
      reset()
      await video.play()
      if(disposed||initiating!==generation)return
      $('restart360').disabled=false
      stopWatch=watch(video,vision,accept,err=>fail('识别中断。'+err.message))
    }catch(err){
      if(disposed)return
      const explain={NotAllowedError:'没有获得摄像头权限。请允许访问后重试，或选手动填色。',NotFoundError:'找不到摄像头，请检查连接。',NotReadableError:'无法打开摄像头，可能有其他应用正在使用。'}
      fail(explain[err.name]||err.message||'摄像头暂不可用。')
    }
  }
  function reset(){
    scanner=new Scanner();current=scanner.status()
    model.reset()
    $('scanHint').textContent='慢慢转动整颗魔方，不要单独拧层。'
    refresh(current,true)
  }
  function refresh(info,force=false){
    if(force||info.state!==current.state){
      model.render({state:info.state})
      for(const i of body.querySelectorAll('.thumbnail')){
        const f='FRBLUD'[+i.dataset.side],k=FACES.indexOf(f)
        i.disabled=true
        i.classList.toggle('has',info.counts[k]===9)
        i.querySelectorAll('i').forEach((v,j)=>v.style.background=palette[info.state[9*k+j]]||'#d6e1f1')
      }
      $('autoCount').textContent=info.seen+' / 54'
      $('scanProgress').value=info.seen
    }
    $('autoTitle').textContent=info.verifying?'核对六面…':info.accepted?'已看到 '+info.counts.filter(n=>n===9).length+' 面':'找两个相邻中心'
    current=info
  }
  function accept(frame){
    if(disposed||committed)return
    const info=scanner.add(frame)
    refresh(info)
    const tracking=frame.points?.length&&scanner.prev?.t===frame.t
    $('frameBadge').textContent=tracking?'识别中 · '+frame.points.length+' 格':frame.points?.length?'确认朝向中':'寻找魔方'
    const canvas=$('scanOverlay'),video=$('autoVideo')
    if(canvas.width!==video.videoWidth||canvas.height!==video.videoHeight){
      canvas.width=video.videoWidth;canvas.height=video.videoHeight
    }
    const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height
    g.clearRect(0,0,w,h)
    if(tracking){
      const {roi}=frame
      for(const {x,y,id} of scanner.mapped){
        const cx=w*(roi.x+((x+.5)/192-.5)*roi.w),cy=h*(roi.y+((y+.5)/192-.5)*roi.h)
        const r=Math.max(3,Math.min(w,h)*.009)
        g.beginPath();g.arc(cx,cy,r,0,Math.PI*2)
        g.lineWidth=r*.69;g.strokeStyle='#0d1b36b0';g.stroke()
        g.lineWidth=r*.34;g.strokeStyle='#ffffff';g.stroke()
        g.fillStyle=palette[info.state[id]]||'#95baf9';g.fill()
      }
    }
    const note=info.changed?'扫描途中可能转动了单层。请把层对齐，点「重扫」。':info.note||(
      !info.accepted?'从两个相邻中心入镜的角度开始。':
      info.verifying?'六面齐了，正在检查棱块和角块。':
      info.issue?info.issue+' 可以继续展示可疑的面。':
      info.accepted<9?'请慢慢转动整颗魔方，同时露出相邻的面。':
      '请再露出'+names[info.target]+'色中心所在的一面，注意别用手遮住角。')
    if($('scanHint').textContent!==note)$('scanHint').textContent=note
    if(info.done){
      committed=true;stopWatch?.()
      stream.getVideoTracks()[0].onended=null
      start(info.state,stream,{vision,reference:scanner.reference,prior:scanner.prev})
    }
  }
  welcome()
  return dispose
}
