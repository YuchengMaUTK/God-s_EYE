import {tracks,locate,palette,cubies,pairCases,lastLayer,fmt} from './cube.mjs'
import {kindOfCase,taskCopy} from './course-content.mjs'
import {$,dialog,close,icon} from './ui.mjs'

const label=['','F2L','OLL','PLL']
const steps=['跟练','回退','独立探索']

export function howTo(lesson,live){
  const {title,goal,tip}=taskCopy(lesson)
  const phase=['guide','rewind','explore'].indexOf(lesson.phase)
  const help=[
    live?'照下方的大字母拧实物，每次只拧一步。停稳，等记录更新后再继续。':
      '在魔方下方点对应的转动键。也可按键盘字母，按住 Shift 表示逆时针。',
    '跟练完成后，按新出现的字母倒着做。回到这道题开始时的样子，接着自己试。',
    '此时字母会收起。只要达到目标且保住前面完成的部分，换一种转法也能过关。卡住时可点「提示一步」或「跟到完成」。'
  ]
  dialog('怎么跟练 · '+tracks[lesson.method][lesson.stage].label,
    '<div class="lessonIntro"><h3>'+title+'</h3><p>'+goal+'</p><p>'+tip+'</p></div>'+
    '<ol class="howSteps">'+steps.map((name,i)=>'<li '+(i===phase?'aria-current="step"':'')+'><b>'+(i+1)+
      '</b><div><strong>'+name+(i===phase?' · 当前':'')+'</strong><p>'+help[i]+'</p></div></li>').join('')+'</ol>'+
    '<div class="lessonNote"><b>记号以白顶、绿前、红右为准</b><p>粉色框标出要观察的小块。换握不改变字母的含义。忘记了就点「哪个中心面？」看金色提示。</p>'+
    '<p>正对要拧的面看，单个字母顺时针拧四分之一圈，带 ′ 反过来，带 2 转半圈。</p></div>'+
    '<div class="actions"><button class="primary" data-action="dismiss">继续'+steps[phase]+icon('right')+'</button></div>',
    'howCoach')
}

function tile(x,y,w,h,f){
  return '<rect x="'+x+'" y="'+y+'" rx="1.35" width="'+w+'" height="'+h+'" fill="'+(palette[f]||'#dfe6f0')+'" stroke="#1c32512b" stroke-width=".6"/>'
}
// Face D is viewed head-on. F is above, R is to its right. Border colours
// come from the same physical cubies as the perimeter of this face.
export function diagram(state,stage,mask=''){
  if(stage===1){
    const lit=new Set(['UFR','FR'].flatMap(id=>locate(state,id).cells))
    const faces=[[1,0],[2,1],[1,1],[1,2],[0,1],[3,1]]
    return '<svg aria-hidden="true" viewBox="0 0 100 75">'+[...state].map((v,i)=>{
      const [a,b]=faces[Math.floor(i/9)]
      return tile(1+a*25+i%3*8,1+b*25+Math.floor(i%9/3)*8,7,7,lit.has(i)||i%9===4?v:'-')
    }).join('')+'</svg>'
  }
  let svg='<svg aria-hidden="true" viewBox="0 0 64 64">'
  const paint=i=>stage===2&&state[i]!=='D'?'-':state[i]
  for(const {cells,slot} of cubies){
    if(!slot.includes('D'))continue
    const i=cells[slot.indexOf('D')]-27,x=10+15*(i%3),y=10+15*Math.floor(i/3)
    const mute=mask==='edges'&&slot.length===3||mask==='corners'&&slot.length===2
    svg+=tile(x,y,14,14,mute?'-':paint(i+27))
    for(let k=0;k<slot.length;k++){
      const f=slot[k]
      const color=mute?'-':paint(cells[k])
      if(f==='F'||f==='B')svg+=tile(x,f==='F'?2:56,14,6,color)
      if(f==='L'||f==='R')svg+=tile(f==='L'?2:56,y,6,14,color)
    }
  }
  return svg+'</svg>'
}

export function library({stage,live,start}){
  const body=dialog('CFOP 专项练习',
    '<nav id="caseTabs" class="mode" aria-label="专项题类型"></nav><p id="caseGuide"></p>'+
    '<div id="casePreview"></div><div id="caseList"></div>','library')
  const bank=[null,pairCases(),lastLayer.cases(2),lastLayer.cases(3)]
  const guides=['','展开图只标出白绿红角、绿红棱和六个中心。找出这一对再试着一起入槽。',
    '正看黄面，绿面在上。按黄棱形状和黄角数量分组，外圈是侧面的黄色贴纸。',
    '正看黄面，观察外圈的同色条和成对的角。练习时先认出要交换的块。']
  let selected
  function select(i){
    const item=bank[stage][i]
    selected=i
    const {state}=item,kind=kindOfCase(stage,item)
    const name=label[stage]+' · '+(item.name||kind)
    $('casePreview').innerHTML=diagram(state,stage)+'<div><strong>'+name+'</strong><small>'+
      (live?'实物陪练中仅供对照，关闭相机后可练屏幕题。':'第 '+(i+1)+' 题 · 进入屏幕练习会保存并结束当前练习。')+'</small></div>'+
      (live?'':'<button class="primary" id="startCase">练这题'+icon('right')+'</button>')
    for(const b of $('caseList').querySelectorAll('button'))b.setAttribute('aria-pressed',Number(b.dataset.case)===i)
    if(!live)$('startCase').onclick=()=>{close();start(state,name)}
  }
  function change(i){
    stage=i
    $('caseTabs').innerHTML=[1,2,3].map(n=>'<button data-bank="'+n+'" aria-pressed="'+(stage===n)+'" class="'+
      (n===stage?'active':'')+'">'+label[n]+' · '+bank[n].length+'</button>').join('')
    $('caseGuide').textContent=guides[stage]
    const groups=new Map()
    bank[stage].forEach((item,k)=>{
      const group=kindOfCase(stage,item)
      if(!groups.has(group))groups.set(group,[])
      groups.get(group).push('<button data-case="'+k+'" aria-label="'+label[stage]+' 第 '+(k+1)+' 题 · '+group+'">'+
        diagram(item.state,stage)+'<span>'+(item.name||'练习 '+(k+1))+'</span></button>')
    })
    $('caseList').innerHTML=Array.from(groups,([title,buttons])=>'<h3>'+title+'</h3><div>'+buttons.join('')+'</div>').join('')
    select(0)
    body.scrollTop=0
  }
  $('caseTabs').onclick=e=>{
    const tab=e.target.closest('[data-bank]')
    if(tab)change(Number(tab.dataset.bank))
  }
  $('caseList').onclick=e=>{
    const choice=e.target.closest('[data-case]')
    if(choice&&Number(choice.dataset.case)!==selected)select(Number(choice.dataset.case))
  }
  change(stage>=1&&stage<=3?stage:1)
}

// Only after independent work do we show a complete sequence for review.
// The presented line is the demonstration, not the user's alternate path.
export function lastFormula(task){
  if(!task?.group)return ''
  const {pattern,path}=task
  return '<details class="reviewSequence"><summary>回看本题的跟练手序'+(pattern?.name?' · '+pattern.name:'')+
    '</summary><p class="mono">'+path.map(fmt).join(' ')+'</p><small>按白顶绿前记号。自己的转法也可以达到同一目标。</small></details>'
}
