import {FACES,names,palette,checkState,home,turn} from './cube.mjs'
import {icon,$,dialog,close,renderer,net,notify,safe} from './ui.mjs'
import example from 'coach-demo'
import {cameraStage} from './acquire.mjs'
const faces='FRBLUD',top='UUUUBF'
const centers=[...FACES].map((_,i)=>9*i+4)
const order=f=>FACES.indexOf(f)
const swatch=f=>'<i style="--t:'+palette[f]+'"></i>'+names[f]
function patch(data){
  // 单色格子中央的小块取中位数，减少镜面点光影响。
  const v=[[],[],[]]
  for(let i=0;i<data.length;i+=4)for(let k=0;k<3;k++)v[k].push(data[i+k])
  return v.map(x=>x.sort((a,b)=>a-b)[x.length>>1])
}
export function classify(rgbs){
  const norm=rgb=>rgb.map(x=>x/Math.max(20,...rgb)).concat(Math.max(...rgb)/330)
  const refs=centers.map(i=>norm(rgbs[i]))
  return rgbs.map((rgb,i)=>{
    if(i%9===4)return FACES[Math.floor(i/9)]
    const n=norm(rgb)
    const d=refs.map((v,k)=>[Math.hypot(...v.map((x,j)=>x-n[j])),FACES[k]]).sort(([a],[b])=>a-b)
    return d[0][0]>.53||d[1][0]-d[0][0]<.028?'-':d[0][1]
  }).join('')
}
export function scan({media,state,onFinish}){
  let active=true,camera,faceIndex=0,scene,loop,picked='U',sampled,mode='demo',whitelist=false
  const samples=Array(54),collected=new Set()
  const cleanup=()=>{
    active=false;release()
    if(!whitelist)camera?.getTracks().forEach(t=>t.stop())
  }
  const d=dialog('扫描魔方',
    '<div class="mode scanModes"><button data-tab="auto">自动扫描</button><button data-tab="cam">逐面拍照</button><button data-tab="hand">手动填色</button><button data-tab="demo">示例</button></div><div id="scanBody"></div>',
    'scanDialog',cleanup)
  const body=$('scanBody')
  const nav=d.querySelector('.scanModes')
  function badgeRow(s){
    return '<div class="thumbs">'+[...faces].map((f,i)=>'<button class="thumbnail" data-side="'+i+'">'+thumb(f,s)+'</button>').join('')+'</div>'
  }
  function thumb(f,s){
    const a=s?.slice(order(f)*9,order(f)*9+9)||'---------'
    return '<div class="mini-grid">'+[...a].map(c=>'<i style="background:'+(palette[c]||'#e0e6f1')+'"></i>').join('')+'</div><small>'+names[f]+'面</small>'
  }
  function finish(s,stream,context){
    if(checkState(s)){notify('请先核对颜色。');return}
    whitelist=!!stream
    close();onFinish(s,stream,context)
  }
  let release=()=>{}
  function demo(){
    body.innerHTML='<div class="scan-split"><div class="scan-vid"><video id="scanFilm" muted playsinline></video><span class="glass">内置示例</span><div id="scanHistory"></div></div><div class="scan-right"><div id="scanCube" class="cube-stage"></div><div class="barline"><strong id="scanName">展示魔方六面</strong><b id="scanN">0 / 6</b></div>'+badgeRow()+'</div></div>'+
      '<div class="scanActions"><small>用 11.17 的已知初态演示建模过程，无需开放摄像头。</small><button class="primary" id="scanGo">'+icon('play')+'开始演示</button></div>'
    const film=$('scanFilm'),blocks=[...body.querySelectorAll('.thumbnail')],btn=$('scanGo')
    film.src=media
    film.onloadedmetadata=()=>{film.currentTime=.23}
    scene=renderer($('scanCube'))
    const view=scene
    let start=0,total=5900,last=-1,complete=false
    const run=t=>{
      const elapsed=Math.max(0,t-start)
      const fraction=Math.min(elapsed/total,1),n=Math.min(6,Math.floor(fraction*6))
      const name=['绿色面','红色面','蓝色面','橙色面','白色面','黄色面']
      const views=[[.65,.43],[1.6,.15],[3.3,.25],[4.6,.11],[6.1,1.25],[6.5,-1.18],[7,.5]]
      const k=Math.min(5,n)
      const x=fraction*6-k,lerp=x*x*(3-2*x)
      const angle=views[k].map((v,i)=>v+(views[k+1][i]-v)*lerp)
      if(n!==last){
        last=n
        for(let i=0;i<6;i++){
          const face=faces[i]
          blocks[i].innerHTML=thumb(face,i<n?example.start:null)
          blocks[i].disabled=true;blocks[i].classList.toggle('has',i<n)
        }
        $('scanName').textContent=n<6?'收集'+name[n]:'六面建模完成'
        $('scanN').textContent=n+' / 6'
      }
      view.reset('D',angle)
      view.render({state:[...home].map((c,i)=>faces.indexOf(c)<n?example.start[i]:'-').join('')})
      $('scanHistory').style.width=(fraction*100)+'%'
      if(fraction<1)loop=requestAnimationFrame(run)
      else{
        film.pause();complete=true;btn.disabled=false;btn.innerHTML='开始练习 '+icon('right')
        $('scanName').textContent='初态合法 · 54 格'
      }
    }
    run(0)
    cancelAnimationFrame(loop)
    btn.onclick=()=>{
      if(complete)return finish(example.start)
      btn.disabled=true;btn.textContent='正在展示…'
      film.currentTime=.23;film.playbackRate=.88
      film.play().catch(()=>{})
      start=performance.now();loop=requestAnimationFrame(run)
    }
    release=()=>{film.pause();cancelAnimationFrame(loop);view.close();scene=null}
  }
  function paintEditor(initial,fromCam=false){
    sampled=Array.from(initial,(v,i)=>i%9===4?home[i]:v).join('')
    body.innerHTML='<div class="edit-label"><h3>核对六面颜色</h3><span id="legality"></span></div>'+
      '<div class="colorEditor"><div id="editNet"></div><div class="palette"><p>选择颜色，再点击要修改的格子。中心块固定。</p><div id="chips"></div><small id="legibility"></small></div></div>'+
      '<div class="scanActions">'+(fromCam?'<button class="light" id="retryCam">返回重拍</button>':'<button class="light" id="useExample">载入实拍初态</button><button class="light" id="clearEdit">清空</button>')+
      '<button class="primary" id="startMine">开始练习 '+icon('right')+'</button></div>'+
      (fromCam?'<small>进入练习后保留预览，转动由你按键记录。随时可以关闭相机。</small>':'')
    function refresh(){
      const issue=checkState(sampled)
      $('editNet').innerHTML=net(sampled,[],true)
      $('chips').innerHTML=Array.from(FACES,f=>'<button data-color="'+f+'" aria-pressed="'+(f===picked)+'">'+swatch(f)+' '+[...sampled].filter(t=>t===f).length+'</button>').join('')
      $('legality').textContent=issue?'等待核对':'54 格 · 状态合法'
      $('legibility').textContent=issue||'颜色数量、角块和棱块均通过检查。'
      $('legibility').className=issue?'warn':'good'
      $('startMine').disabled=!!issue
    }
    refresh()
    $('chips').onclick=e=>{const b=e.target.closest('[data-color]');if(b){picked=b.dataset.color;refresh()}}
    $('editNet').onclick=e=>{
      const b=e.target.closest('[data-cell]')
      if(!b||b.disabled)return
      const n=Number(b.dataset.cell)
      sampled=sampled.slice(0,n)+picked+sampled.slice(n+1)
      refresh()
    }
    if(fromCam)$('retryCam').onclick=()=>cameraUI()
    else{
      if(!media)$('useExample').textContent='载入示例'
      $('useExample').onclick=()=>{sampled=example.start;refresh()}
      $('clearEdit').onclick=()=>{sampled=Array.from(home,(f,i)=>i%9===4?f:'-').join('');refresh()}
    }
    $('startMine').onclick=()=>finish(sampled,fromCam?camera:null)
  }
  function cameraUI(){
    body.innerHTML='<div class="scan-split"><div class="squareCam"><video id="camVideo" muted playsinline autoplay></video><div class="guide9">'+('<i></i>'.repeat(9))+'</div></div>'+
      '<div class="scan-right"><h3 id="camLabel"></h3><p id="camTop"></p><p>把单面贴纸对准九宫格。整颗翻转，不要单独转层。拍完可以逐格改色。</p>'+badgeRow()+'</div></div>'+
      '<div class="scanActions"><small>用六个中心的实测颜色比对其余贴纸</small><button class="light" id="camCheck">核对六面</button><button class="primary" id="snap">拍下这一面</button></div>'
    const live=$('camVideo')
    live.srcObject=camera;live.play().catch(()=>{})
    const cells=body.querySelectorAll('.thumbnail')
    function show(i){
      faceIndex=i
      $('camLabel').innerHTML=swatch(faces[i])+'面朝镜头'
      $('camTop').innerHTML=swatch(top[i])+'面朝上'
      cells.forEach((b,j)=>{
        b.classList.toggle('selected',j===i)
        b.innerHTML=thumb(faces[j],collected.has(j)?sampled:null)
        if(collected.has(j)){
          const offset=9*order(faces[j])
          b.querySelectorAll('i').forEach((v,n)=>v.style.background='rgb('+samples[offset+n].join(',')+')')
        }
        b.onclick=()=>show(j)
      })
      $('camCheck').disabled=collected.size<6
    }
    show(faceIndex)
    $('snap').onclick=()=>{
      if(!live.videoWidth||live.readyState<2)return notify('请等待摄像头就绪。')
      const c=document.createElement('canvas')
      c.width=c.height=300
      const x=c.getContext('2d',{willReadFrequently:true})
      const size=Math.min(live.videoWidth,live.videoHeight)*.72
      x.drawImage(live,(live.videoWidth-size)/2,(live.videoHeight-size)/2,size,size,0,0,300,300)
      const offset=9*order(faces[faceIndex])
      for(let i=0;i<9;i++)samples[offset+i]=patch(x.getImageData(34+i%3*100,34+Math.floor(i/3)*100,32,32).data)
      collected.add(faceIndex)
      if(collected.size===6)paintEditor(classify(samples),true)
      else show([0,1,2,3,4,5].find(i=>!collected.has(i)))
    }
    $('camCheck').onclick=()=>paintEditor(classify(samples),true)
  }
  function cam(){
    body.innerHTML='<div class="cam-start">'+icon('cam')+'<h2>用摄像头逐面取色</h2><p>对准九宫格拍下六个面，核对后进入实时跟踪。画面只在本页处理，不录制也不上传。</p><p id="camError" class="warn"></p><button class="primary" id="enableCam">'+icon('cam')+'打开摄像头</button></div>'
    $('enableCam').onclick=async e=>{
      const btn=e.currentTarget
      btn.disabled=true;btn.textContent='请允许相机权限…'
      try{
        if(!navigator.mediaDevices?.getUserMedia)throw Error()
        const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:1280},height:{ideal:720},facingMode:'environment'}})
        if(!active||mode!=='cam'||!btn.isConnected){stream.getTracks().forEach(t=>t.stop());return}
        camera=stream;cameraUI()
      }catch{
        if(!btn.isConnected)return
        btn.disabled=false;btn.textContent='重新连接'
        $('camError').textContent='没有收到相机画面。请检查权限，或改用手动填色。'
      }
    }
  }
  function tab(value){
    release();release=()=>{}
    mode=value
    camera?.getTracks().forEach(t=>t.stop());camera=null
    collected.clear();faceIndex=0
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.tab===mode))
    if(mode==='auto')release=cameraStage({body,drawFaces:badgeRow,start:finish,edit:s=>{tab('hand');paintEditor(s)}})
    else if(mode==='demo')demo()
    else if(mode==='cam')cam()
    else paintEditor(state)
  }
  nav.onclick=e=>{if(e.target.dataset.tab&&e.target.dataset.tab!==mode)tab(e.target.dataset.tab)}
  nav.querySelector('[data-tab=demo]').hidden=!media
  tab('auto')
}
