// camera[0..8] is the original fit in image coordinates (y points down).
// Project the whole solid, including corners that a hand may be hiding.
// Keep the part outside the image so a clipped side stays identifiable.
export function projectBounds(c,roi){
  if(!c||!(c[11]>0)||!roi||!(roi.w>0&&roi.h>0))return null
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<8;i++){
    const x=i&1?1.5:-1.5,y=i&2?1.5:-1.5,z=i&4?1.5:-1.5
    const depth=1-c[12]*(c[2]*x+c[5]*y+c[8]*z)
    if(!(depth>0))return null
    const scale=c[11]/depth
    const u=c[9]+scale*(c[0]*x+c[3]*y+c[6]*z)
    const v=c[10]+scale*(c[1]*x+c[4]*y+c[7]*z)
    // 95.5 is the optical centre of a 192 x 192 sampling window.
    const sx=roi.x+(u-95.5)*roi.w/192,sy=roi.y+(v-95.5)*roi.h/192
    left=Math.min(left,sx);top=Math.min(top,sy)
    right=Math.max(right,sx);bottom=Math.max(bottom,sy)
  }
  const box=[left,top,right,bottom]
  return box.every(Number.isFinite)&&left<right&&top<bottom?box:null
}

const sides=['top','right','bottom','left']
const enter=.085,leave=.13
export class Framing{
  constructor(){this.reset()}
  reset(){
    this.last=this.seen=-Infinity
    this.side=''
    this.pending=null
    this.box=null
  }
  // Report distances from the original picture's edges before any CSS
  // mirroring or letterboxing. This feedback never influences move tracking.
  read({t,box}){
    if(Number.isFinite(t)&&t>this.last){
      if(t-this.seen>.6)this.reset()
      this.last=t
      if(box?.length===4&&box.every(Number.isFinite)){
        if(t-this.seen>.18)this.pending=null
        this.seen=t
        this.box=box
        const gaps=[box[1],1-box[2],1-box[3],box[0]]
        const nearest=Math.min(...gaps),old=gaps[sides.indexOf(this.side)]
        // Prefer the current warning at a corner until the other side is
        // clearly closer. Only clear once the whole cube has moved inward.
        const side=old<leave&&(nearest>=enter||old<=nearest+.025)
          ?this.side:nearest<enter?sides[gaps.indexOf(nearest)]:''
        if(side===this.side)this.pending=null
        else if(this.pending?.side!==side)this.pending={side,t}
        else if(t-this.pending.t>=(side ? .05 : .14)){
          this.side=side
          this.pending=null
        }
      }else if(t-this.seen>.18){
        this.box=null
        this.pending=null
      }
    }
    return {side:this.side,box:this.box}
  }
}
