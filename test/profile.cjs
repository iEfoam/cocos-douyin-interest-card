// 直接驱动编译后的授权组件，避免只匹配源字符串。
const assert=require('node:assert/strict')
const fs=require('node:fs')
const ts=require(process.env.CREATOR_TS)
const config=require('../lib/sdk.cjs')
const policy=require('../host/policy.json')
class ProfileFixture {
 async run(){
  const options=config.parse({login:true,cloud:true,ranking:true,profile:true})
  const landing=config.connect(config.landing(fs.readFileSync('host/landing.tsx','utf8'),options),false)
  const compiled=ts.transpileModule(landing,{fileName:'index.tsx',reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}})
  assert.deepEqual(compiled.diagnostics.map(d=>d.messageText),[])
  const state=[],actions=[]
  let cursor,ready,prompt
  const hooks={
    useState(value){
      const i=cursor++
      if(!(i in state))state[i]=typeof value==='function'?value():value
      return [state[i],next=>{state[i]=next}]
    },
    useRef(value){return hooks.useState({current:value})[0]},
    useEffect(){}
  }
  const taro={useReady(fn){ready=fn},useDidShow(){},useDidHide(){},useUnload(){},useShareAppMessage(){}}
  const jsx=(type,props)=>({type,...props})
  const modules={react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'@tarojs/taro':taro,
    '../../cardgame/host/policy.json':{default:policy},'../../cardgame/host/session':{CardSession:class {
      sdk={cloud:{setPrompt:fn=>{prompt=fn}}}
      attach(){}
      ready(){this.mounted=true;state[0]=''}
    }}}
  const page={}
  new Function('require','exports',compiled.outputText)(key=>modules[key]||{},page)
  const render=()=>{cursor=0;return page.default()}
  const find=(node,text)=>{
    if(!node||typeof node!=='object')return
    if(node.children===text&&node.onClick)return node.onClick
    for(const child of [].concat(node.children||[])){
      const click=find(child,text)
      if(click)return click
    }
  }
  render()
  ready()
  const request={canShare:true,shared:false,save:async hide=>{actions.push(hide)},refresh:()=>actions.push('refresh')}
  prompt(request)
  find(render(),policy.copy.profileSkip)()
  assert.deepEqual(actions,[])
  prompt(request)
  const click=find(render(),policy.copy.profileShare)
  const saving=click()
  click()
  assert.deepEqual(actions,[false])
  await saving
  assert.deepEqual(actions,[false,'refresh'])
  prompt({...request,shared:true})
  await find(render(),policy.copy.profileHide)()
  assert.deepEqual(actions,[false,'refresh',true,'refresh'])

  console.log('PASS 完整页名片弹窗、跳过授权、同步请求、防重复与匿名撤回')
 }
}
new ProfileFixture().run().catch(error=>{console.error(error);process.exitCode=1})
