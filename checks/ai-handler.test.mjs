import assert from "node:assert/strict"
import { test } from "node:test"
import { handle } from "../ai/src/chat.js"
import { askAI } from "../office/src/ai.js"

const origin = "https://ai.example"
const provider = "Cloudflare Workers AI"
const messages = [{role:"user",content:"Hello"}]
const request = (body={provider,messages},from=origin) => new Request(origin+"/api/ai", {
  method:"POST", headers:{Origin:from,"Content-Type":"application/json","Cookie":"unrelated=demo"},
  body:JSON.stringify(body)
})
const mock = (overrides={}) => ({
  ASKS:{limit:async()=>({success:true})},
  BUDGET:{getByName:()=>({reserve:async units=>units>0})},
  AI:{run:async()=>({choices:[{message:{content:"Hi"}}]})},...overrides
})

test("Provider is visible before submission and invalid inputs never reach the model",async()=>{
  let calls=0
  const env=mock({AI:{run:async()=>{calls++}}})
  const config=await handle(new Request(origin+"/api/ai"),env)
  assert.equal((await config.json()).provider,provider)
  assert.equal((await handle(request(undefined,"https://wrong.example"),env)).status,403)
  for(const list of [null,[],[{role:"system",content:"Hi"}],[{role:"user",content:"x".repeat(12001)}],Array(13).fill(messages[0]),[{role:"assistant",content:"hello"}]]) {
    const response=await handle(request({provider,messages:list}),env)
    assert.equal(response.status,400)
  }
  assert.equal((await handle(request({provider:"unknown",messages}),env)).status,409)
  assert.equal(calls,0)
})
test("Model receives only clean roles and content, without cookies or other client fields",async()=>{
  const env=mock({AI:{run:async (id,payload)=>{
    assert.equal(payload.messages[0].role,"system")
    assert.deepEqual(payload.messages.slice(1),messages)
    return {choices:[{message:{content:"Hi"}}]}
  }}})
  const data=await handle(request({provider,messages:[{...messages[0],id:"ignore",tools:["ignore"]}]}),env)
  assert.equal(data.headers.get("cache-control"),"no-store")
  assert.equal((await data.json()).reply,"Hi")
})
test("Office forwards only the selected request body, without its session",async()=>{
  const r=request()
  const result=await askAI(r,{ASSISTANT:{async fetch(url,options){
    assert.equal(new URL(url).origin,options.headers.get("Origin"))
    assert.equal(options.headers.get("Cookie"),null)
    assert.deepEqual(await new Response(options.body).json(),{provider,messages})
    return new Response("done")
  }}})
  assert.equal(await result.text(),"done")
})
test("Quotas, provider errors and partial bridge setup fail closed",async()=>{
  assert.equal((await handle(request(),mock({ASKS:{limit:async()=>({success:false})}}))).status,429)
  assert.equal((await handle(request(),mock({BUDGET:{getByName:()=>({reserve:async()=>false})}}))).status,429)
  assert.equal((await handle(request(),mock({AI_BRIDGE_URL:"https://example.org/v1/chat"}))).status,503)
  const response=await handle(request(),mock({AI:{run(){throw Error("private data")}}}))
  assert.equal(response.status,503)
  assert.doesNotMatch(await response.text(),/private data/)
})
test("SDK bridge is explicit, uses a bearer secret, and does not switch to another provider on failure",async t=>{
  const env=mock({AI_BRIDGE_TOKEN:"s".repeat(48),AI_BRIDGE_URL:"https://bridge.example/v1/chat"})
  const handler=t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(url,env.AI_BRIDGE_URL)
    assert.equal(init.redirect,"error")
    assert.equal(init.headers.Authorization,"Bearer "+env.AI_BRIDGE_TOKEN)
    assert.deepEqual(JSON.parse(init.body).messages,messages)
    return Response.json({reply:"Sample"})
  })
  assert.equal((await handle(request(),env)).status,409)
  assert.equal(handler.mock.callCount(),0)
  assert.equal((await (await handle(request({provider:"Codebuff SDK",messages}),env)).json()).reply,"Sample")
  handler.mock.mockImplementation(async()=>new Response("",{status:500}))
  assert.equal((await handle(request({provider:"Codebuff SDK",messages}),env)).status,503)
})
