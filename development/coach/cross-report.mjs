import {fmt,names} from './cube.mjs'
import {readCross} from './learner.mjs'
import {prettyTime} from './ui.mjs'
import {notes} from './course-content.mjs'
import {grouped} from './course-plan.mjs'

const duration=ms=>ms>0&&ms<1000?'不到 1 秒':prettyTime(Math.floor(ms/1000))
const centre=m=>names[m[0]]+'色中心'
const cell=(title,value)=>'<div><dt>'+title+'</dt><dd>'+value+'</dd></div>'

// Only guided attempts have an expected answer. A different path during
// exploration is legitimate and never contributes to these confusions.
function observations(r,errors,method,stage){
  const lines=[]
  if(errors.length){
    const {target,move,count}=errors[0]
    const pair=fmt(target)+' 有 '+count+' 次拧成了 '+fmt(move)+'。'
    if(target[0]!==move[0]){
      const sameLayer=errors.filter(e=>e.move[0]===move[0]&&e.target[0]!==move[0])
      const repeat=sameLayer.length>1?'有 '+sameLayer.reduce((n,e)=>n+e.count,0)+' 次误转了'+centre(move)+'所在层。':''
      lines.push(pair+repeat+'下次看到 '+fmt(target)+'，先找到'+centre(target)+'，再转这一层。')
    }else if(target.endsWith('2')||move.endsWith('2')){
      lines.push(pair+'看清字母后有没有 2。带 2 转半圈，没带时只转四分之一圈。')
    }else{
      const direction=target.endsWith("'")?'逆时针':'顺时针'
      lines.push(pair+'正对'+centre(target)+'看，'+fmt(target)+' 要'+direction+'转四分之一圈。')
    }
  }
  if(r.broken)lines.push('探索中有 '+r.broken+' 次碰乱了已完成的部分。做完一组后，看看前面的目标是否还保留。')
  else if(r.loops)lines.push('探索中有 '+r.loops+' 次回到了刚才的状态。'+notes(method,stage).tip)
  if(!lines.length){
    if(stage)lines.push(notes(method,stage).tip)
    else if(r.hints)lines.push('下次先想好白色贴纸朝哪边，再试着少用一次提示。')
    else if(r.faces)lines.push('下次先凭字母找到中心面，再点提示核对。')
    else if(r.tasks)lines.push('下一次先观察两条白棱，试着在第一条归位前就找到第二条。')
    else lines.push('白色十字已经对齐。试着找出一个带白色的角块。')
  }
  return lines.map(text=>'<p>'+text+'</p>').join('')
}

// Shared by the completion dialog and the learner archive. Revalidate data
// read directly from localStorage as well as data restored from a file.
export function crossReport(report,method=0,stage=0){
  let r
  try{r=readCross(report)}catch{return ''}
  const errors=Object.entries(r.mistakes).flatMap(([target,group])=>
    Object.entries(group).map(([move,count])=>({target,move,count}))).sort((a,b)=>b.count-a.count)
  const missed=errors.reduce((n,e)=>n+e.count,0)
  const right=r.attempts-missed
  const accuracy=r.attempts?right+' / '+r.attempts:'—'
  const average=r.tasks?duration(r.exploreTime/r.tasks):'—'
  const notes=[]
  const unit=grouped(method,stage)?'题':stage===1?(method?'组':'个'):'条'
  if(r.initial)notes.push('开始时已对齐 '+r.initial+' '+unit)
  notes.push('探索 '+r.exploreMoves+' 步','求助 '+r.hints+' 次','查看中心面 '+r.faces+' 次')
  return '<div class="crossReport"><dl>'+
    cell('阶段用时',duration(r.time))+cell('独立完成',r.tasks?r.independent+' / '+r.tasks+' '+unit:'—')+
    cell('指定动作答对',accuracy)+cell('平均探索用时',average)+'</dl>'+
    '<small>'+notes.join(' · ')+'</small><div class="crossAdvice">'+observations(r,errors,method,stage)+'</div></div>'
}
