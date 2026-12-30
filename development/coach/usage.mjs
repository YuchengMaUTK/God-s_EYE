// Standard short-context text pricing, checked 2026-12-30.
// https://developers.openai.com/api/docs/pricing
// Amounts are tenths of a microdollar per token. Count reasoning as part
// of output. A cache write or read replaces ordinary input for those tokens.
const rates={input:80,output:400,read:4,shortWrite:100,longWrite:200}
const count=n=>Number.isSafeInteger(n)&&n>=0
export function measureUsage(result){
  const usage=result?.usage
  if(!count(usage?.input_tokens)||!count(usage?.output_tokens))return null
  const input=usage.input_tokens,output=usage.output_tokens
  const details=usage.input_tokens_details||{}
  const read=details.cached_tokens??0,write=details.cache_write_tokens??0
  const long=details.cache_write_tokens_details?.ttl_12h_tokens??0
  const reasoning=usage.output_tokens_details?.reasoning_tokens
  if(![read,write,long].every(count)||read+write>input||long>write)return null
  const standard=['default','auto','standard'].includes(result.service_tier??'default')
  const astra=/^gpt-6\.3-astra(?:-\d{4}-\d{2}-\d{2})?$/.test(result.model)
  const price=(input-read-write)*rates.input+output*rates.output+
    read*rates.read+(write-long)*rates.shortWrite+long*rates.longWrite
  return {input,output,read,write,reasoning:count(reasoning)&&reasoning<=output?reasoning:null,
    usd:astra&&standard&&input<=272000?price/1e7:null}
}
