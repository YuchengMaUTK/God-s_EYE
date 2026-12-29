// A half turn may be recorded as two successive quarter turns. Never delete
// opposite turns or collapse a longer path just because the end state matches.
export function normalize(sequence){
  return normalizeEvents(sequence.map(move=>({move}))).map(x=>x.move)
}
export function normalizeEvents(sequence){
  const out=[]
  for(let i=0;i<sequence.length;i++){
    const word=sequence[i].move
    if(!word.endsWith('2')&&word===sequence[i+1]?.move){
      out.push({...sequence[++i],move:word[0]+'2'})
    }else out.push(sequence[i])
  }
  return out
}
