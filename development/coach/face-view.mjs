import {names,palette,FACES} from './cube.mjs'
import {icon,$} from './ui.mjs'
import {chooseReading} from './vision/face-burst.mjs'

export const steps=at=>'<ol class="captureSteps">'+['拍摄六面','核对颜色','录入状态'].map((s,i)=>
  '<li class="'+(i<at?'past':i===at?'here':'')+'" '+(i===at?'aria-current="step"':'')+'><b>'+
    (i<at?icon('check'):i+1)+'</b>'+s+'</li>').join('')+'</ol>'
export const slotOrder='UDFBRL'
export function captureSlots(shots,target){
  return '<div class="shotStrip colourSlots" aria-label="按中心色收集六面">'+Array.from(slotOrder,f=>{
    const i=shots.findIndex(s=>s.colors[4]===f),shot=shots[i]
    const state=target===i?'重拍中':shot?'已拍':'待拍'
    const editable=shot&&shots.length<6
    return '<button type="button" data-centre="'+f+'" '+(editable?'':'disabled')+
      ' aria-label="'+names[f]+'色中心，'+state+(editable?'，点击修正中心色':'')+'" class="'+
      (target===i?'current':shot?'done':'')+'"><span class="slotLabel"><b style="--centre:'+palette[f]+'"></b>'+
      names[f]+'</span><em>'+(state==='已拍'?icon('check'):'')+state+'</em></button>'
  }).join('')+'</div>'
}
export function strip(shots,current,interactive=false,flag=[]){
  return '<div class="shotStrip">'+Array.from({length:6},(_,i)=>{
    const s=shots[i],done=s&&(s.confirmed||!interactive)
    const title='第 '+(i+1)+' 面'+(done?'，已完成':s?'，待核对':'，待拍')
    return '<button type="button" data-photo="'+i+'" '+(interactive?'':'disabled')+' aria-label="'+title+
      '" class="'+[current===i?'current':'',done?'done':'',flag.includes(i)?'flag':''].join(' ')+'">'+
      '<span>'+(done?icon('check'):i+1)+'</span>'+(s?mini(s.colors):'<em>'+(current===i?'拍摄中':'待拍')+'</em>')+'</button>'
  }).join('')+'</div>'
}
const tile=f=>'--tile:'+(palette[f]||'#dae2ef')+';--text:'+('RB'.includes(f)?'#fff':'#162641')
export const mini=c=>'<span class="shotTiles">'+[...c].map(f=>'<i style="'+tile(f)+'"></i>').join('')+'</span>'
export const swatches=options=>[...options].map(f=>'<button data-paint="'+f+'" style="'+tile(f)+'"><i></i>'+names[f]+'</button>').join('')
export function showPhoto(canvas,shot){
  canvas.width=shot.photo.width;canvas.height=shot.photo.height
  canvas.getContext('2d',{alpha:false}).putImageData(shot.photo,0,0)
}

export function compareCentres({root,prior,current,free,replacing,choose,cancel}){
  const kept=prior.colors[4]
  const partner={R:'L',L:'R'}[kept]
  const quick=free.length===1?free[0]:free.includes(partner)?partner:null
  const other=free.filter(f=>f!==quick)
  const title=replacing?'请确认刚拍的中心色':quick?'哪张照片的中心是'+names[quick]+'色？':'请区分这两面的中心色'
  const note=replacing?'之前的照片会保留。只确认刚拍的这一张。':
    quick?'点一下对应的照片，另一张保留'+names[kept]+'色中心。':'在其中一张照片下选对中心色，另一张保留'+names[kept]+'色中心。'
  function card(side,caption){
    const fixed=replacing&&side==='prior'
    const photo='<canvas aria-label="'+caption+'"></canvas>'
    const pick=quick&&!fixed?'<button class="pairPick" data-paint="'+quick+'" style="'+tile(quick)+'">'+photo+
      '<span><i></i>这张是'+names[quick]+'色中心</span></button>':photo
    const options='<div class="swatchSet">'+swatches(other.join(''))+'</div>'
    const alternate=quick?'<details><summary>选择其他颜色</summary>'+options+'</details>':options
    return '<div data-side="'+side+'"><h3>'+caption+'</h3>'+pick+
      (fixed?'<p>已拍 · '+names[kept]+'色中心</p>':other.length?alternate:'')+'</div>'
  }
  root.innerHTML='<h2 tabindex="-1">'+title+'</h2><p>'+note+'</p><div class="pairPhotos">'+
    card('prior','之前拍的')+card('current','刚刚拍的')+'</div>'+
    '<button class="light" id="discardCandidate">同一面或没看清，放弃新照片</button>'
  showPhoto(root.querySelector('[data-side=prior] canvas'),prior)
  showPhoto(root.querySelector('[data-side=current] canvas'),current)
  root.onclick=e=>{
    const b=e.target.closest('[data-paint]')
    if(b)choose(b.closest('[data-side]').dataset.side,b.dataset.paint)
    else if(e.target.closest('#discardCandidate'))cancel()
  }
  root.querySelector('h2').focus({preventScroll:true})
}

export function drawOverlay(canvas,video,face,stable){
  if(canvas.width!==video.videoWidth||canvas.height!==video.videoHeight){
    canvas.width=video.videoWidth;canvas.height=video.videoHeight
  }
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas
  ctx.clearRect(0,0,w,h)
  if(!face)return
  const pts=face.grid.map(p=>[w*p[0],h*p[1]])
  const unit=Math.max(1,Math.min(w,h)/420)
  const color=face.reason?'#ffc35b':stable?'#4effcc':'#b3ecff'
  const path=(points,fg,weight)=>{
    ctx.beginPath()
    for(const p of points)ctx.lineTo(...p)
    ctx.strokeStyle='#0720399e';ctx.lineWidth=(weight+1.45)*unit;ctx.stroke()
    ctx.strokeStyle=fg;ctx.lineWidth=weight*unit;ctx.stroke()
  }
  ctx.lineJoin='round';ctx.lineCap='round'
  for(const i of [1,2]){
    path([0,1,2,3].map(j=>pts[4*i+j]),'#ffffffed',1.05)
    path([0,1,2,3].map(j=>pts[i+4*j]),'#ffffffed',1.05)
  }
  path([0,3,15,12,0].map(i=>pts[i]),color,2.1)
  for(const [p,a,b] of [[0,1,4],[3,2,7],[15,14,11],[12,13,8]]){
    const end=i=>pts[p].map((v,j)=>v+.37*(pts[i][j]-v))
    path([end(a),pts[p],end(b)],color,4)
  }
}

export function reviewFace({body,shots,index,confirm,review,retake}){
  const shot=shots[index]
  const progress=shots.filter(s=>s.confirmed).length
  let chosen=null
  body.innerHTML=steps(1)+
    '<div class="scanHeading"><h2>核对第 '+(index+1)+' 面 <small> / 6</small></h2><span id="checkedCount">已确认 '+progress+' 面</span></div>'+
    '<div class="facePair"><div><h3>拍摄原图</h3><canvas id="facePhoto" aria-label="这一面的照片"></canvas></div>'+
    '<div>'+(shot.legacy?'<select id="colourMethod" aria-label="切换取色方式"><option value="native">旧 A · 等比</option><option value="stretch">旧 A · 正方形</option><option value="coach">陪练 · 多帧</option></select>':'<h3>识别颜色</h3>')+'<div id="faceColors" class="faceColors"></div></div></div>'+
    '<div class="correction"><p id="editHelp" role="status"></p><div class="swatchSet" id="facePalette">'+swatches(FACES)+'</div></div>'+
    '<div id="reviewStrip"></div><div class="faceControls"><button class="light" id="retakeFace">'+icon('cam')+'重拍这一面</button>'+
    '<button class="primary" id="approveFace"></button></div>'
  showPhoto($('facePhoto'),shot)
  if(shot.legacy){
    const select=$('colourMethod')
    select.value=shot.mode
    select.onchange=()=>{chooseReading(shot,select.value);chosen=null;refresh()}
  }
  function refresh(){
    const unknown=shot.colors.indexOf('-')
    $('faceColors').innerHTML=[...shot.colors].map((f,i)=>'<button type="button" data-square="'+i+'" aria-pressed="'+
      (chosen===i)+'" aria-label="第 '+(Math.floor(i/3)+1)+' 行第 '+(i%3+1)+' 列，'+(names[f]||'待选色')+
      '" style="'+tile(f)+'">'+(names[f]||'？')+'</button>').join('')
    $('checkedCount').textContent='已确认 '+shots.filter(s=>s.confirmed).length+' 面'
    $('editHelp').textContent=chosen!=null?'第 '+(1+Math.floor(chosen/3))+' 行 · 第 '+(chosen%3+1)+' 列，请选实际颜色':
      shot.legacy&&!shot.legacy.score&&shot.mode!=='coach'?'旧分割没找到魔方，可切换陪练多帧或手动补色。':
      unknown>=0?'请点带问号的格子，补上实际颜色':'和照片一样就确认。改色时先点格子，再点颜色。'
    $('facePalette').querySelectorAll('button').forEach(b=>{
      b.disabled=chosen==null
      b.setAttribute('aria-pressed',String(chosen!=null&&b.dataset.paint===shot.colors[chosen]))
    })
    $('reviewStrip').innerHTML=strip(shots,index,true)
    const last=shots.every((v,i)=>i===index||v.confirmed)
    $('approveFace').innerHTML=(last?'确认并录入':'确认，下一面')+icon(last?'check':'right')
    $('approveFace').disabled=unknown>=0
  }
  $('faceColors').onclick=e=>{
    const cell=e.target.closest('button')
    if(!cell)return
    chosen=Number(cell.dataset.square)
    refresh()
    $('faceColors').children[chosen].focus({preventScroll:true})
  }
  $('facePalette').onclick=e=>{
    const b=e.target.closest('[data-paint]')
    if(!b||chosen==null)return
    const f=b.dataset.paint
    if(shot.legacy)(shot.edits??={})[chosen]=f
    if(shot.colors[chosen]!==f){
      shot.colors=shot.colors.slice(0,chosen)+f+shot.colors.slice(chosen+1)
      shot.confirmed=false
    }
    chosen=null;refresh()
  }
  $('reviewStrip').onclick=e=>{
    const b=e.target.closest('[data-photo]')
    if(b)review(+b.dataset.photo)
  }
  $('retakeFace').onclick=()=>retake(index)
  $('approveFace').onclick=e=>{
    if(e.detail>1||shot.colors.includes('-'))return
    shot.confirmed=true
    confirm()
  }
  refresh()
}
