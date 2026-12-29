import {FACES,home,faceName,palette,names,colors,identity,slot,locate,BLOCKS} from './cube.mjs'
import {renderer} from '../src/adapters/puzzles/333/review/model-renderer.js'
export {renderer}
export const $=id=>document.getElementById(id)
const paths={
 stats:'M4 20V13M11 20V4M18 20V9',
 scan:'M3 9V6q0-3 3-3h3m6 0h3q3 0 3 3v3M3 15v3q0 3 3 3h3m6 0h3q3 0 3-3v-3M3 12h18',
 settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m5 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 books:'M3 3.5h3.7v17H3zM9.5 3.5h3v17h-3zM15 5l3.1-.6 3 15-3.1.6z',
 down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',up:'M6 15l6-6 6 6',
 cube:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
 focus:'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
 expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
 shrink:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
 dots:'M9 5h.05M15 5h.05M9 12h.05M15 12h.05M9 19h.05M15 19h.05',
 orient:'M3 12a9 9 0 1 0 3-6.7L3.5 8M3 3v5h5',
 open:'M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7',
 playCircle:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M10 8.5l5 3.5-5 3.5z',
 play:'M6.5 4.5q0-1.4 1.25-.7l12.3 7.45q1.1.8 0 1.5L7.75 20.2q-1.25.7-1.25-.7z',
 pause:'M6 5h3v14H6zM15 5h3v14h-3z',
 prev:'M6 5v14m12-13L8.5 12l9.5 6z',next:'M18 5v14M6 6l9.5 6L6 18z',
 pip:'M3 6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2zM12 11h6v6h-6z',
 motion:'M5 6h15M5 12h11M5 18h8M2 6h.01M2 12h.01M2 18h.01',
 undo:'M9 5l-6 6 6 6M3 11h10q7 0 7 8',
 redo:'M15 5l6 6-6 6m6-6H11q-7 0-7 8',
 hand:'M7.5 13V5a1.5 1.5 0 0 1 3 0v6m0-7.6a1.55 1.55 0 0 1 3.1 0V11m0-6a1.55 1.55 0 0 1 3.1 0v6m0-3.5c0-2.1 3-2.1 3 0v7c0 4.7-2.6 7.5-7.2 7.5-4.4 0-5.85-3.07-9.4-9.1-.95-1.65.95-3.03 2.33-1.9l2.07 2.1',
 spark:'M10 3C8.6 9 7.9 9.7 2 11c5.9 1.4 6.6 2.1 8 8 1.3-5.9 2-6.6 8-8-6-1.3-6.7-2-8-8ZM18 1v6m-3-3h6m-3.5 11v6m-3-3h6',
 compose:'M12 4H6a2 2 0 0 0-2 2v12q0 2 2 2h12a2 2 0 0 0 2-2v-6M19 2l3 3-10 10-4 1 1-4z',
 mic:'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6',
 send:'M12 20V4m-7 7 7-7 7 7',
 check:'M4 12l5 5L20 6',close:'M5 5l14 14M19 5 5 19',arrow:'M5 19 19 5M6 5h13v13',
 book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 cam:'M5 6h9q2 0 2 2v8q0 2-2 2h-9q-2 0-2-2V8q0-2 2-2zm11 4 5-3v10l-5-3',
 clock:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
 bulb:'M9 17c0-3-4-3-4-8a7 7 0 0 1 14 0c0 5-4 5-4 8zM10 21h4',
 view:'M2 12C8 2 16 2 22 12 16 22 8 22 2 12zM9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
 grid:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 swap:'M3 7h17l-4-4M21 17H4l4 4',restart:'M3 9a9 9 0 1 1 .5 7M3 3v6h6',
 shuffle:'M3 6h2q3 0 6.5 6T18 18h3l-4-4m4 4-4 4M3 18h2q2.5 0 4-2.8M14 8q2-2 4-2h3l-4 4m4-4-4-4',
 formula:'M8 6 2 12l6 6m8-12 6 6-6 6M14 4l-4 16',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',stop:'M5 5h14v14H5z',
 info:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 11v6m0-10v.1'
}
function graphic(n){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(['play','pause','stop'].includes(n)?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(n==='dots'?3.2:['send','stats'].includes(n)?2.1:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>'
}
export const icon=n=>'<i data-i="'+n+'">'+graphic(n)+'</i>'
export const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const fillIcons=(root=document)=>root.querySelectorAll('i[data-i]').forEach(q=>q.innerHTML=graphic(q.dataset.i))
export const ic=(action,what,label)=>'<button class="icon" data-action="'+action+'" title="'+label+'" aria-label="'+label+'">'+icon(what)+'</button>'
export function format(t){
  return [Math.floor(t/60),Math.floor(t)%60].map(n=>String(n).padStart(2,0)).join(':')
}
export const prettyTime=t=>t>=3600?Math.floor(t/3600)+'时 '+Math.floor(t/60)%60+'分':t>=60?Math.floor(t/60)+'分 '+Math.floor(t%60)+'秒':Math.floor(t)+'秒'
export function tiny(s,flip=false,mute=false){
  const transforms=['matrix(1 .447 -1 .447 38 2)','matrix(1 .448 0 1 5 16.8)','matrix(1 -.448 0 1 38 31.58)']
  const paint={...palette,U:'#ffffff','-':'#d9e2f0'}
  let html='<svg class="face" aria-hidden="true" viewBox="0 0 76 69">'
  for(const [f,side] of (flip?['D','F','L']:['U','F','R']).entries()){
    html+='<g transform="'+transforms[f]+'"><rect width="33" height="33" x="0" y="0" fill="'+(mute?'#b8c3d4':'#8599b6')+'" rx="1.5"/>'
    for(let i=0;i<9;i++){
      const v=s[9*FACES.indexOf(side)+(flip?8-i:i)]
      const color=paint[v]
      html+='<rect x="'+(i%3*11+.55)+'" y="'+(Math.floor(i/3)*11+.55)+'" width="9.9" height="9.9" fill="'+color+'" opacity="'+(v==='-'&&f>0?.79:1)+'" rx="1.05"/>'
    }
    html+='</g>'
  }
  return html+'</svg>'
}
export function net(s,focus=[],editor=false){
  const lit=new Set(focus.flatMap(id=>locate(s,id)?.cells||[]))
  return '<div class="net">'+[...FACES].map((f,i)=>'<div class="side face-'+f+'">'+[...s.slice(i*9,i*9+9)].map((v,k)=>{
    const j=i*9+k
    return '<'+(editor?'button':'span')+' aria-label="'+names[f]+'面 第'+(k+1)+'格 '+(names[v]||'未知')+'" style="--c:'+(palette[v]||'#cbd7ed')+'" '+(editor?'data-cell="'+j+'"'+(k===4?' disabled':''):'')+(lit.has(j)?' class="lit"':'')+'>'+(k===4?names[f]:v==='-'?'?':'')+'</'+(editor?'button':'span')+'>'
  }).join('')+'</div>').join('')+'</div>'
}
let toastID
export function notify(text){
  const n=$('toast')
  n.hidden=false;n.textContent=text
  clearTimeout(toastID)
  toastID=setTimeout(()=>n.hidden=true,3200)
}
let cleanup=null
export function close(){
  const d=$('dialog')
  if(d.open)d.close()
  cleanup?.();cleanup=null
  d.replaceChildren()
}
export function dialog(title,body,css='',done=null){
  close()
  const d=$('dialog')
  cleanup=done
  d.className=css
  d.innerHTML='<header class="dialog-head"><h2 id="dialogTitle">'+safe(title)+'</h2><button class="icon" id="quit" title="关闭" aria-label="关闭">'+icon('close')+'</button></header><div class="dialog-body">'+body+'</div>'
  d.showModal();$('quit').onclick=close
  d.oncancel=e=>{e.preventDefault();close()}
  d.onclick=e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}
  return d
}
// 选一个固定的观察方向，同时让重点块和目标中心尽量可见。不会改变物理状态。
export function centerView(scene,state,focus){
  if(!focus.length)return scene.reset()
  const here=locate(state,focus[0])?.slot||''
  const candidates=['FR','RB','BL','LF']
  const score=x=>[...x].reduce((v,f)=>v+Number(here.includes(f))*3+Number(focus[0].includes(f)),0)
  const side=candidates.sort((a,b)=>score(b)-score(a))[0]
  const down=here.includes('D')||(!here.includes('U')&&focus[0].startsWith('D'))
  const yaw={FR:.67,RB:2.49,BL:3.83,LF:-.67}[side]
  scene.reset('D',[yaw,down?-.54:.52])
}
// 由点击位置反投影到六个外表面。沿用复盘器的透视、视角和缩放，不靠贴纸颜色推断身份。
export function pickBlock(scene,canvas,event){
  const {rows,zoom}=scene.camera()
  const {x:left,y:top,width:w,height:h}=canvas.getBoundingClientRect()
  const k=.348*zoom*Math.min(w,h)/2
  const x=(event.clientX-left-w/2)/k,y=(top+h/2-event.clientY)/k
  let closest=null,depth=-Infinity
  for(const {cells} of BLOCKS)for(const {n,pos} of cells){
    const [a,b,c]=rows.map(r=>n[0]*r[0]+n[1]*r[1]+n[2]*r[2])
    const at=a*x+b*y,facing=c-.038*at
    if(facing<=0)continue
    const z=(1.495-at)/facing
    if(z<=depth||Math.abs(z)>2.62)continue
    const hit=pos.every((v,i)=>Math.abs((x*rows[0][i]+y*rows[1][i])*(1-.038*z)+z*rows[2][i]-v-.495*n[i])<.49)
    if(hit){closest=cells;depth=z}
  }
  return closest
}
export const actionButton=(title,id,cl='primary')=>'<button data-action="'+id+'" class="'+cl+'">'+title+'</button>'
