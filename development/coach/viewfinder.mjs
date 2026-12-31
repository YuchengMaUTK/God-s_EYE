import {$} from './ui.mjs'
import {Framing} from './vision/framing.mjs'

// Only the preview changes size. Recognition always reads the original frame.
const directions={left:'→ 往画面右边移',right:'← 往画面左边移',top:'↓ 往下移一点',bottom:'↑ 往上移一点'}
export function viewfinder(video){
  const bounds=new Framing(),dock=$('cameraDock'),button=$('lensToggle')
  const note=$('frameNote'),outline=$('frameBox')
  function resize(){
    if(video.videoWidth&&video.videoHeight)dock.style.setProperty('--ar',video.videoWidth/video.videoHeight)
  }
  function enlarge(on){
    dock.classList.toggle('expanded',on)
    button.setAttribute('aria-expanded',String(on))
    button.title=on?'缩回取景画面':'放大取景画面'
    button.setAttribute('aria-label',button.title)
  }
  function escape(e){
    if(e.key==='Escape'&&dock.classList.contains('expanded')&&!$('dialog').open){
      e.stopPropagation()
      enlarge(false)
    }
  }
  function draw({side,box}){
    if(dock.dataset.side!==side){
      dock.dataset.side=side
      note.hidden=!side
      note.textContent=directions[side]||''
    }
    outline.hidden=!box
    if(!box)return
    const [left,top,right,bottom]=box.map(v=>Math.max(0,Math.min(1,v)))
    outline.style.inset=[top,1-right,1-bottom,left].map(v=>(v*100).toFixed(1)+'%').join(' ')
  }
  function reset(){
    bounds.reset()
    draw({side:'',box:null})
  }
  reset()
  resize()
  video.addEventListener('resize',resize)
  document.addEventListener('keydown',escape,true)
  button.onclick=()=>enlarge(!dock.classList.contains('expanded'))
  return {
    read:frame=>draw(bounds.read(frame)),reset,
    stop(){
      video.removeEventListener('resize',resize)
      document.removeEventListener('keydown',escape,true)
      button.onclick=null
      enlarge(false)
      reset()
      dock.style.removeProperty('--ar')
    }
  }
}
