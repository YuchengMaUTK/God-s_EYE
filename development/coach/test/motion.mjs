// Ground truth stays on the renderer side of the test.
import {home,list,play,turn} from '../cube.mjs'
import {scanViews} from './fixture.mjs'
export const scrambled=play(home,list("D2 R' U F2 L' F' R U B2 R U D B U2 F2 D'"))
export const outer=list("R U' D2 F L' B2 D R' U2 B F' L2 U D' R2 L B' F2")
export function motionExample(moves=outer,n=9,grip=true,shade=false){
  const views=scanViews(scrambled,77),events=[]
  let current=scrambled
  let yaw=.55,pitch=.56
  function draw(item={}){
    const i=views.length,t=i/14
    views.push({state:current,t,yaw:yaw+.05*Math.cos(t*2.35),pitch:pitch+.05*Math.sin(t*1.55),
      roll:.11*Math.sin(t*2.43),x:320+36*Math.sin(t*1.82),y:230+13*Math.cos(t*1.34),
      s:644+52*Math.cos(t*2.1),light:shade?.86+Math.sin(i*.07)*.14:1,
      occlude:shade&&i%22<9,...item})
  }
  function flip(){
    for(let k=1;k<=22;k++){
      const a=k/22
      draw({yaw:yaw+a*Math.PI/2,pitch:pitch*Math.cos(a*Math.PI)})
    }
    yaw+=Math.PI/2
    pitch=-pitch
    for(let k=0;k<6;k++)draw()
  }
  for(let i=0;i<moves.length;i++){
    if(grip&&i%6===0)flip()
    const m=moves[i],steps=Math.floor(n*.56)
    for(let k=1;k<=steps;k++)draw({move:m,amount:k/(steps+1)})
    current=turn(current,m)
    events.push({move:m,t:views.length/14,state:current})
    for(let k=steps;k<n;k++)draw()
  }
  if(grip)flip()
  for(let k=0;k<8;k++)draw()
  return {views,events,end:current}
}
export function sourceRuns(){
  return {outer:motionExample(),fast:motionExample(outer,7,false,true),
    slow:motionExample(list("B' U L F2 U2 B D' R2 F L' B2 R'"),14,true,true)}
}
