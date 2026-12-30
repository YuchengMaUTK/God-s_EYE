import test from 'node:test'
import assert from 'node:assert/strict'
import {loopbackProxy,proxyOptions} from '../network-route.mjs'
import {measureUsage} from '../usage.mjs'
import {model} from '../tutor.mjs'
test('Resolve local Windows settings only when the process lacks its own HTTPS policy',()=>{
  const os=()=>{throw Error('unexpected lookup')}
  assert.equal(proxyOptions({NODE_USE_ENV_PROXY:'0'},os),null)
  assert.equal(proxyOptions({},()=>''),null)
  assert.deepEqual(proxyOptions({},()=>'http://localhost:1234'),{HTTPS_PROXY:'http://localhost:1234',NO_PROXY:'localhost,127.0.0.1,[::1]'})
  assert.deepEqual(proxyOptions({https_proxy:'http://localhost:1235',HTTPS_PROXY:'ignored',NO_PROXY:'test.invalid'},os),{HTTPS_PROXY:'http://localhost:1235',NO_PROXY:'test.invalid,localhost,127.0.0.1,[::1]'})
  assert.equal(loopbackProxy('http://127.0.0.1:8080/'),'http://127.0.0.1:8080')
  assert.equal(loopbackProxy('https://[::1]:7890'),'https://[::1]:7890')
  for(const x of ['not a URL','file://localhost/', 'http://localhost:3128/api','https://example.com','http://a:b@localhost:1000'])assert.equal(loopbackProxy(x),'')
})
test('Price input once, including reads, writes and reasoning already in output',()=>{
  const usage={input_tokens:12000,output_tokens:200,input_tokens_details:{cached_tokens:4000,cache_write_tokens:7000,
    cache_write_tokens_details:{ttl_30m_tokens:5000,ttl_12h_tokens:2000}},output_tokens_details:{reasoning_tokens:125}}
  assert.deepEqual(measureUsage({model,usage}),{input:12000,output:200,read:4000,write:7000,reasoning:125,usd:.1076})
  assert.equal(measureUsage({model,usage:{input_tokens:506,output_tokens:78}}).usd,.007168)
  assert.equal(measureUsage({model,usage,service_tier:'priority'}).usd,null)
  assert.equal(measureUsage({model:'unrecognized',usage}).usd,null)
  assert.equal(measureUsage({model,usage:{...usage,input_tokens:300000}}).usd,null)
  assert.equal(measureUsage({model,usage:{...usage,input_tokens:100}}),null)
  assert.equal(measureUsage({model}),null)
})
