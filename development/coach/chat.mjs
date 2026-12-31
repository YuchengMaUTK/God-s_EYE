import {stageOf,tracks,progress,colors,faceName,locate,where,FACES,names,fmt} from './cube.mjs'
import {$,icon,dialog,close,safe,notify} from './ui.mjs'
import {askTutor,setupTutor,forgetTutor,usingAI,waiting} from './assistant.mjs'
let read,recog,speechEnabled=false
const hintBtn=['hint','看动作示范'],focusBtn=['orient','看向重点块'],goalBtn=['goal','看阶段目标'],ctxBtn=['context','展开六面']
function bubble(message,action,user=false){
  const area=$('messages'),node=document.createElement('div')
  node.className='bubble'+(user?' user':'')
  node.textContent=message
  if(action){
    const el=document.createElement('button')
    el.className='action';el.dataset.action=action[0];el.innerHTML=safe(action[1])+icon('right');node.append(el)
  }
  area.append(node)
  while(area.children.length>26)area.firstElementChild.remove()
  area.scrollTop=area.scrollHeight
  return node
}
function answer(text){
  const {s,p,method,focus,steps,following,source,selected,lesson}=read()
  const panel=tracks[method][p],piece=focus[0]
  if(selected&&/这(一)?[个块格条]|选中|刚点|这是什么/.test(text)){
    const what=colors(selected)+['','中心块','棱块','角块'][selected.length]
    const targets=[...selected].map(f=>names[f]+'色').join('、')
    bubble('你选中的是'+what+'。'+(selected.length===1?'这个中心块决定了整个面的颜色。':'这 '+selected.length+' 个颜色连在同一块上，转动时总会一起移动。它最后要与'+targets+'中心对齐。'))
    return
  }
  if(!panel||!piece){
    bubble('现在六个面都同色了，魔方已经复原。可以换一关继续练习。',['course','换个练习'])
    return
  }
  const matched=progress(s,p,method),n=matched.filter(Boolean).length
  const kind=piece.length===2?'棱块':'角块'
  const color=colors(piece),part=color+kind
  const pos=locate(s,piece)
  const place=where(s,piece)
  const location='按白顶绿前看，'+part+'在'+place+'方。'+[...pos.colors].map((f,i)=>names[f]+'色朝'+faceName[pos.slot[i]]).join('，')+'。'
  const left=matched.length-n
  const stage='正在练「'+panel.label+'」，'+panel.unit+' '+n+' / '+matched.length+'。'
  const ask=text.trim()
  if(/焦点|高亮|哪里|找不到|注意|观察|看哪|哪块|关注|找哪|怎么找/.test(ask)){
    bubble(location+'\n\n可以拖动数字魔方，看看同一块上相邻的颜色。',focusBtn)
  }else if(/棱块是|是棱块|什么是棱|什么叫棱|角块是|什么是角|怎么区分|区别|中心块/.test(ask)){
    bubble('一个小块上有两个颜色，叫棱块。三个颜色的是角块。每面正中间只有一个颜色的，叫中心块。\n\n'+location,focusBtn)
  }else if(/上一|刚刚|刚才|上一步|走过|我转了|最后一/.test(ask)){
    bubble(!steps.length?'这个状态还没有记录到转动。你可以先接手练习，再试着转动一个面。':
      '最近'+Math.min(steps.length,6)+'步是 '+steps.slice(-6).map(fmt).join(' ')+'。最后转的是'+names[steps.at(-1)[0]]+'色中心所在的面。\n\n'+stage,ctxBtn)
  }else if(/手序|字母|符号|顺时针|逆时针|记号|公式怎么读|[URFDLB][′'2]?/.test(ask)){
    bubble('按白顶绿前握好，U、R、F 分别代表顶面、右面、前面，D、L、B 代表底面、左面、后面。\n\n正对要转的那个面看，单个字母是顺时针转 90°，带 ′ 就逆时针转 90°，带 2 就转半圈。',['controls','查看转动说明'])
  }else if(/为什么|关系|对齐|配对|原理|一对/.test(ask)){
    const reason=method&&p===1?'这组角块和棱块共享两种侧色。把它们看成一对，就能一起放进两个侧面之间的槽位。':
      panel.i===3||panel.i===4?'这个阶段只要黄色朝向黄色中心所在的面，侧面颜色稍后再对齐。':
      '中心块给每个面定了颜色。'+part+'最后应该夹在'+[...piece].map(f=>names[f]+'色').join('、')+'中心之间，而且每个贴纸要朝向同色中心。'
    bubble(reason+'\n\n'+location,goalBtn)
  }else if(/当前|现在|状态|进度|剩|情况|哪一关|阶段|几块/.test(ask)&&!/下一步|怎么做|怎么转/.test(ask)){
    bubble(stage+'还差 '+left+' '+(method&&p===1?'组':'个')+'。\n\n'+panel.goal,ctxBtn)
  }else if(/下一步|不知道|不会|怎么拧|怎么转|怎么做|教我|示范|演示|求解|复原|怎么拼|难/.test(ask)){
    if(lesson){
      const action=lesson.phase==='rewind'?'按下方字母退回起点，接着自己做一遍。':lesson.phase==='explore'?
        '现在轮到你自己试。达到目标后，前面拼好的部分也要保住。':'按下方字母每次拧一步，这组动作结束后再检查目标。'
      bubble(action+'\n\n'+panel.goal,['hint',following?'查看对应中心面':'提示一步'])
    }else bubble((following?'你可以继续按下方的跟练步骤操作。':'可以先从'+part+'入手。')+'\n\n'+panel.goal+' 如果想看具体转法，点下面的示范。',hintBtn)
  }else if(/你好|嗨|hello|hi|你是|做什么/i.test(ask)){
    bubble('你好！我们现在可以一起看你的魔方。你可以问我该看哪块、怎么区分棱块和角块，或者这一步的目标。',focusBtn)
  }else{
    bubble('本地教练还不能回答这个问题。你可以问「现在是什么状态」「我该看哪一块」或「为什么要对齐中心」。',ctxBtn)
  }
}
export function resetChat(){
  forgetTutor()
  $('messages').replaceChildren()
  bubble('你好，我是你的魔方教练。\n\n点一下数字魔方上的贴纸，看看哪些颜色在同一块上。')
  suggest()
}
export function suggest(){
  const {p,method}=read()
  const starter=method&&p===1?'怎样判断它们是一对？':p<1?'棱块和角块有什么区别？':'现在处在哪个阶段？'
  const options=p<0?['刚才我转了哪几步？']:['我该先看哪一块？',starter,'下一步怎么转？']
  $('prompts').innerHTML=options.map(q=>'<button data-ask="'+q+'">'+q+icon('arrow')+'</button>').join('')
}
function send(s){
  if(!s.trim()||waiting())return
  if(s.trim().length>600)return notify('请把问题缩短到 600 字以内。')
  if(/\bsk-[A-Za-z0-9_-]{15,}/.test(s))return notify('请不要把密钥填入聊天框。')
  if(recog)recog.abort()
  bubble(s.trim(),null,true)
  $('question').value=''
  input()
  $('prompts').hidden=true
  if(usingAI())askTutor(s.trim(),{read,bubble,local:answer,onDone:input})
  else answer(s)
}
function input(){
  const q=$('question')
  $('compose').querySelector('.send').disabled=waiting()||!q.value.trim()
  q.style.height='auto';q.style.height=Math.max(44,Math.min(100,q.scrollHeight))+'px'
}
export function setupChat(get){
  read=get
  setupTutor()
  resetChat()
  $('prompts').onclick=e=>{const b=e.target.closest('button');if(b)send(b.dataset.ask)}
  $('compose').onsubmit=e=>{e.preventDefault();send($('question').value)}
  $('question').onkeydown=e=>{
    if(!e.isComposing&&!e.shiftKey&&e.key==='Enter'){e.preventDefault();send(e.target.value)}
  }
  $('question').oninput=input
}
export function clearChat(){
  $('prompts').hidden=false;resetChat()
}
export function dictate(){
  if(recog){recog.stop();return}
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
  if(!Speech){
    dialog('语音输入','<p>当前浏览器未提供语音识别。可以点击输入框，使用系统听写或键盘提问。</p><div class="actions"><button class="primary" id="backText">用文字提问</button></div>')
    $('backText').onclick=()=>{close();$('question').focus()}
    return
  }
  if(!speechEnabled){
    dialog('使用语音输入','<p>语音由浏览器转成文字。浏览器可能将语音发送到自己的识别服务，需要联网和麦克风权限。</p><p>检查输入框中的文字后再发送。开启 AI 后，确认发送的文字会交给 AI 教练。</p><div class="actions"><button class="light" id="noSpeech">用文字提问</button><button class="primary" id="allowSpeech">开始听写</button></div>')
    $('noSpeech').onclick=()=>{close();$('question').focus()}
    $('allowSpeech').onclick=()=>{close();speechEnabled=true;dictate()}
    return
  }
  const q=$('question'),before=q.value
  try{
    recog=new Speech()
    recog.lang='zh-CN';recog.interimResults=true;recog.continuous=false
    recog.onstart=()=>{$('mic').classList.add('on');q.placeholder='正在听，请说话…'}
    recog.onresult=e=>{q.value=before+Array.from(e.results,r=>r[0].transcript).join('');input()}
    recog.onend=()=>{recog=null;$('mic').classList.remove('on');q.placeholder='问问教练…';q.focus()}
    recog.onerror=e=>{if(e.error!=='aborted')notify('听写未完成，可检查麦克风权限或直接输入文字。')}
    recog.start()
  }catch{recog=null;notify('浏览器未能启动语音输入，请用文字提问。')}
}
