import {FACES,names,palette,checkState,home} from './cube.mjs'
import {icon,$,dialog,close,renderer,net,notify} from './ui.mjs'
import example from 'coach-demo'
import {cameraStage} from './acquire.mjs'
const faces='FRBLUD'
const order=f=>FACES.indexOf(f)
const swatch=f=>'<i style="--t:'+palette[f]+'"></i>'+names[f]
export function scan({media,state,onFinish,method=0,onScreen,onContinue}){
  let scene,loop,picked='U',sampled,mode,release=()=>{}
  const d=dialog('扫描魔方',
    '<div class="mode scanModes"><button data-tab="cam">逐面拍摄</button><button data-tab="hand">手动填色</button><button data-tab="demo">示例</button></div><div id="scanBody"></div>'+
    '<div id="screenPractice"><button id="screenStart" class="text-link" hidden>用屏幕魔方练习</button>'+
    '<button id="continueLast" class="text-link" hidden>继续上次练习</button></div>',
    'scanDialog',()=>release())
  const body=$('scanBody'),nav=d.querySelector('.scanModes')
  $('quit').insertAdjacentHTML('beforebegin','<label id="scanRoute"><span>复原课程</span><select aria-label="选择复原课程" id="scanCourse">'+
    '<option value="0">入门 · 层先法</option><option value="1">进阶 · CFOP</option></select></label>')
  const course=$('scanCourse')
  course.value=String(method)
  if(onScreen){
    $('screenStart').hidden=false
    $('screenStart').onclick=()=>{close();onScreen(Number(course.value))}
  }
  if(onContinue){
    $('continueLast').hidden=false
    $('continueLast').onclick=()=>{close();onContinue()}
  }
  const dismiss=d.onclick
  // Do not discard photographs on an accidental click against the backdrop.
  d.onclick=e=>{if(!nav.hidden)dismiss(e)}
  function finish(s,stream,context){
    if(checkState(s)){notify('请先核对颜色。');return}
    close();onFinish(s,stream,context,Number(course.value))
  }
  function badgeRow(s){
    return '<div class="thumbs">'+[...faces].map((f,i)=>'<button class="thumbnail" data-side="'+i+'">'+thumb(f,s)+'</button>').join('')+'</div>'
  }
  function thumb(f,s){
    const a=s?.slice(order(f)*9,order(f)*9+9)||'---------'
    return '<div class="mini-grid">'+[...a].map(c=>'<i style="background:'+(palette[c]||'#e0e6f1')+'"></i>').join('')+'</div><small>'+names[f]+'面</small>'
  }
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
  function paintEditor(initial){
    sampled=Array.from(initial,(v,i)=>i%9===4?home[i]:v).join('')
    body.innerHTML='<div class="edit-label"><h3>核对六面颜色</h3><span id="legality"></span></div>'+
      '<div class="colorEditor"><div id="editNet"></div><div class="palette"><p>选择颜色，再点击要修改的格子。中心块固定。</p><div id="chips"></div><small id="legibility"></small></div></div>'+
      '<div class="scanActions"><button class="light" id="useExample">载入实拍初态</button><button class="light" id="clearEdit">清空</button>'+
      '<button class="primary" id="startMine">开始练习 '+icon('right')+'</button></div>'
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
    if(!media)$('useExample').textContent='载入示例'
    $('useExample').onclick=()=>{sampled=example.start;refresh()}
    $('clearEdit').onclick=()=>{sampled=Array.from(home,(f,i)=>i%9===4?f:'-').join('');refresh()}
    $('startMine').onclick=()=>finish(sampled)
  }
  function tab(value){
    release();release=()=>{}
    mode=value
    delete body.dataset.step
    nav.hidden=false
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.tab===mode))
    if(mode==='demo')demo()
    else if(mode==='cam')release=cameraStage({body,nav,start:finish})
    else paintEditor(state)
  }
  nav.onclick=e=>{if(e.target.dataset.tab&&e.target.dataset.tab!==mode)tab(e.target.dataset.tab)}
  nav.querySelector('[data-tab=demo]').hidden=!media
  tab('cam')
}
