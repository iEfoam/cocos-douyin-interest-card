// 离线驱动真实宿主，不依赖浏览器刷新率。模拟时钟只验证调度与绘制次数。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {FrameClock,FrameMeter,CardBinding} from '../host/clock.mjs'
import {FrameDamage} from '../runtime/damage.mjs'
import {CardSession} from '../host/session.mjs'
import {CardAtlas,CardEffects} from '../host/resources.mjs'
import {Events,SafeViewport,Node,UITransform,Label} from '../runtime/nodes.mjs'
const policy=JSON.parse(fs.readFileSync(new URL('../host/policy.json',import.meta.url)))
const {CardViewport}=await import('../host/viewport.mjs')
const {default:Immersive}=await import('../lib/immersive.cjs')
const {Player}=await import('../runtime/player.mjs')
const box={width:360,height:640,anchorX:.5,anchorY:.5}
const first={x:0,y:0,sx:1,sy:1,components:{Sprite:{frame:{}},UITransform:box},children:[],scripts:[]}
const scene={children:[first],components:{UITransform:box}}
const cover=Immersive.background(scene)
assert.equal(cover.width,360)
first.components.Button={}
assert.equal(Immersive.background(scene),null)
const bg=new Node('sky'),root=new Node('stage')
bg.parent=root
const layout={viewport:new Events(),design:box,root,backgroundSprite:bg,damage:{reset(){}},host:{cover}}
for(const [w,h] of [[375,732],[320,568],[430,932],[375,732]]){
    const region=CardViewport.measure({width:w,height:h,safeArea:{left:0,right:w,top:80,bottom:h-70},
        avoidAreas:[{type:'actionBar',left:w-48,right:w,top:200,bottom:h-72}]},policy.immersive)
    assert.equal(region.button.bottom,"78px")
    Player.prototype.resize.call(layout,w,h)
    const {x,y,scale}=layout
    assert.ok(Math.abs(x+180*scale-w/2)<.001)
    assert.equal(scale,Math.min(w/360,h/640))
    assert.ok(Math.abs(y-320*scale-h/2)<.001)
    assert.ok(Math.abs(y-(320+bg.position.y)*scale-h/2)<.001)
    assert.ok(bg.scale.x===bg.scale.y&&360*bg.scale.x*scale>=w-.001&&640*bg.scale.y*scale>=h-.001)
}
assert.equal(CardViewport.measure({},policy.immersive),null)
const screen={safeArea:{top:47,left:0,right:390,bottom:810}}
const full=SafeViewport.measure({width:390,height:844,navHeight:89},screen)
const below=SafeViewport.measure({width:390,height:755,top:89},screen)
assert.deepEqual(full.insets,{left:0,right:0,top:89,bottom:34})
assert.deepEqual(below.insets,{left:0,right:0,top:0,bottom:34})
assert.deepEqual(SafeViewport.vertical(755,.5,below.insets,10),{top:735,center:34,half:701})
assert.equal(SafeViewport.measure({width:390,height:844},screen,89).navHeight,89)
// 改变宿主遮挡或入口高度，只更新原生按钮，不能取消正在进行的游戏触摸。
const area={width:393,height:854,safeArea:{top:100,left:0,right:393,bottom:680}}
const caption={left:8,right:320,top:700,bottom:810}
const side={type:'actionBar',left:325,right:393,top:250,bottom:810}
const entry=Object.assign(Object.create(CardSession.prototype),{face:true,policy,player:layout,
    cancel(){assert.fail('入口更新中断游戏触摸')}})
const anchor=entry.safeArea({...area,avoidAreas:[caption,side]})
assert.equal(anchor.bottom,'134px')
assert.equal(parseFloat(anchor.left)*2+parseFloat(anchor.width),100)
assert.equal(entry.safeArea({...area,avoidAreas:[side,caption]}),anchor)
assert.equal(entry.safeArea({...area,avoidAreas:[{...caption,top:650}]}).bottom,'184px')
assert.equal(CardViewport.measure({...area,avoidAreas:[caption]},
    {...policy.immersive,captionTextInset:0,buttonHeight:60}).button.bottom,'162px')
for(const key of ['captionTextInset','buttonBottomGap'])
    assert.throws(()=>Immersive.settings({policy:{immersive:{[key]:-1}}}))
const sizes=[]
layout.viewport.on('canvas-resize',()=>sizes.push(layout.visibleSize.height))
for(const [w,h] of [[393,854],[320,568],[393,854]]){
    Player.prototype.resize.call(layout,w,h)
    assert.equal(layout.visibleSize.height,h/layout.scale)
    assert.equal(layout.visibleSize.width,w/layout.scale)
}
assert.equal(sizes.length,3)
assert.ok(sizes[0]>640&&sizes[0]===sizes[2])
const local=new UITransform()
Object.assign(local,{node:bg,width:40,height:20,anchorX:0,anchorY:0})
bg.setScale(-2,1,1)
bg.setPosition(15,30,0)
bg.angle=90
const bounds=local.getBoundingBox()
assert.ok(Math.abs(bounds.xMin+5)<.001&&Math.abs(bounds.yMin+50)<.001)
assert.ok(Math.abs(bounds.yMax-30)<.001)
for(const bad of [null,[],{auto_play:0},{landing_behavior:'loop'},{bgm_ducking_volume:1.1},{unknown:true}])
    assert.throws(()=>Immersive.music({},bad),/BgmConfig/)
for(const face of [true,false]){
    const played=[]
    const audio=new CardEffects({createInnerAudioContext:()=>({play(){played.push(this.src)},stop(){},destroy(){}})},
        [{url:'theme'},{url:'other'},{url:'tap'}],{...policy,hostMusicUrl:'theme'})
    audio.unlocked=true
    const {AudioSource}=Player.prototype.api.call({viewport:new Events(),host:{audio,sdk:{face}}})
    const source=new AudioSource()
    source.loop=true
    source.clip={key:1}
    source.play()
    source.playOneShot({key:0})
    source.playOneShot({key:2})
    audio.visible(false)
    source.playOneShot({key:2})
    audio.visible(true)
    source.play()
    assert.deepEqual(played,['tap'])
    audio.destroy()
}
class Fixture {
    pending=new Map()
    now=0
    seq=0
    clears=0
    canvas={
        requestAnimationFrame:fn=>{this.pending.set(++this.seq,fn);return this.seq},
        cancelAnimationFrame:id=>this.pending.delete(id),
        getContext:()=>({save(){},restore(){},translate(){},scale(){},rect(){},beginPath(){},clip(){},
            measureText:()=>({width:16}),fillText(){},clearRect:()=>this.clears++})
    }
    tree={name:'Stage',id:'a',active:true,children:[],scripts:[],x:0,y:0,sx:1,sy:1,angle:0,
        components:{UITransform:{width:375,height:812,anchorX:.5,anchorY:.5}},ids:{UITransform:'u'}}
    start(){
        const api={getSystemInfoSync:()=>({pixelRatio:3}),
            createSelectorQuery:()=>({select(){return this},fields(){},exec:fn=>fn([{node:this.canvas,width:375,height:812}])})}
        const session=this.session=new CardSession(false,{tree:this.tree,media:[]},{},policy,()=>{})
        session.attach(api);session.show();session.ready()
        assert.equal(this.clears,1)
        assert.equal(this.pending.size,0)
        this.clears=0
        return session.player.root
    }
    advance(hz,count){
        const start=this.now
        for(let i=1;i<=count;i++){
            this.now=start+Math.round(i*1000/hz)
            assert.ok(this.pending.size<=1)
            for(const [id,fn] of [...this.pending]){this.pending.delete(id);fn()}
        }
    }
    run(hz){
        const root=this.start()
        this.advance(hz,hz*60)
        assert.equal(this.clears,0)
        const n=new Node('message')
        n.parent=root
        n.addComponent(UITransform).setContentSize(100,60)
        const label=n.addComponent(Label)
        Object.assign(label,{string:'hello',fontSize:20,horizontalAlign:1,lineHeight:24})
        this.advance(hz,4)
        assert.equal(this.clears,1)
        assert.equal(this.pending.size,0)
        n.position.x=10;label.string='again';label.color.r=0
        this.advance(hz,4)
        assert.equal(this.clears,2)
        n.active=false
        this.advance(hz,4)
        assert.equal(this.clears,3)
        n.active=true
        this.advance(hz,4)
        assert.equal(this.clears,4)
        this.advance(hz,hz*2)
        let fired=0
        label.scheduleOnce(()=>fired++,1)
        this.advance(hz,2)
        assert.equal(fired,0)
        this.advance(hz,hz)
        this.session.wake()
        this.advance(hz,2)
        assert.equal(fired,1)
        const before=this.clears
        let updates=0
        label.update=()=>updates++
        this.session.wake()
        this.advance(hz,hz*60)
        assert.ok(Math.abs(updates-policy.fps*60)<=1,updates)
        assert.equal(this.clears,before)
        const measured=updates
        label.cardUpdatesPaused=true
        this.advance(hz,4)
        assert.equal(this.pending.size,0)
        this.advance(hz,hz)
        assert.equal(updates,measured)
        label.cardUpdatesPaused=false
        this.advance(hz,3)
        assert.ok(updates>measured)
        this.session.hide()
        assert.equal(this.pending.size,0)
        this.session.show()
        this.advance(hz,3)
        assert.equal(this.clears,before+1)
        this.session.destroy()
        assert.equal(this.pending.size,0)
        console.log({hz,staticRedraws:0,updates:measured,unchangedRedraws:0})
    }
    damage(){
        const damage=new FrameDamage()
        const box={width:10,height:10,anchorX:.5,anchorY:.5}
        const frame=(order,mask)=>{
            damage.begin(500,200)
            for(const key of order){
                const row=damage.state(key)
                damage.commit(row,box,1,0,0,1,key*40,50,0,mask===key)
            }
            return damage.finish()
        }
        assert.equal(frame([1,2,3]),true)
        assert.equal(frame([1,2,3]),false)
        frame([2,3])
        assert.equal(damage.changes,1)
        assert.equal(damage.visible(3),false)
        frame([1,2,3])
        assert.equal(damage.visible(2),false)
        frame([3,1,2])
        assert.equal(damage.visible(1),true)
        assert.equal(damage.visible(2),true)
        frame([3,1,2],3)
        frame([1,3,2],3)
        assert.equal(damage.full,true)
    }
    async binding(){
        const gate=new CardBinding(),rows=[]
        let detached=0
        gate.defer(undefined,()=>detached++)
        gate.defer({},()=>detached++)
        await Promise.resolve()
        assert.equal(detached,0)
        gate.defer(undefined,()=>detached++)
        await Promise.resolve()
        assert.equal(detached,1)
        const meter=new FrameMeter(r=>rows.push(r),1000)
        meter.mount(true)
        for(let n=0;n<=120;n++)meter.tick(Math.round(1000*n/120),120,'动画',n%2===0,false,true)
        assert.equal(rows.length,2)
        assert.equal(rows[1].p95,9)
        assert.equal(rows[1].p99,9)
        assert.equal(rows[1].fps,120)
        assert.equal(rows[1].drawFps,60)
        meter.tick(1008,120,'休眠',false,true,true)
        assert.equal(rows[2].fps,0)
        meter.wake('触摸')
        const paint={}
        meter.beginFrame(paint)
        paint.meter.scan=1.2
        paint.meter.draw=3.4
        paint.meter.changed=15
        meter.tick(90000,120,'操作',true,false,true)
        assert.equal(rows[3].p95,null)
        assert.deepEqual([rows[3].scanPeak,rows[3].drawPeak,rows[3].changedPeak],[1.2,3.4,15])
        assert.equal(rows[3].peak,0)
        assert.equal(rows[3].reason,'触摸')
        const defaults=JSON.parse(fs.readFileSync(new URL('../host/policy.json',import.meta.url)))
        const reports=[]
        const display=new FrameMeter(row=>reports.push(row),1000,defaults.fpsDisplay)
        display.mount(true)
        display.tick(0,60,'休眠',true,true,false)
        assert.equal(reports[0].view.position,'bottom-right')
        display.setFPS(false)
        display.tick(100,60,'休眠',false,true,false)
        assert.deepEqual(reports.slice(1),[null])
        display.setFPS(true,{position:'top-left',opacity:0.45})
        assert.equal(reports[2].view.opacity,0.45)
        assert.equal(reports[2].fps,0)
        assert.equal(reports[2].wakes,1)
        assert.throws(()=>display.setFPS(true,{position:'center'}))
        display.wake('触摸')
        display.tick(60000,60,'触摸',true,false,false)
        assert.equal(reports[3].peak,0)
    }
    adaptive(){
        const policy={standard:60,preferred:120,probeMs:500,enterHz:114,exitHz:105,
            middle:{fps:90,enterHz:86,exitHz:78}}
        const clock=new FrameClock(policy,true)
        let now=0
        clock.advance(0)
        for(const hz of [120,60,90,120,90,60]){
            const start=now
            for(let i=1;i<=hz*2;i++){
                now=start+Math.round(i*1000/hz)
                const due=clock.due(now)
                if(i>hz){assert.equal(clock.fps,hz);assert.ok(due)}
                if(due)clock.advance(now)
            }
        }
        clock.reset(now+60000)
        assert.equal(clock.fps,120)
        assert.ok(clock.due(now+60001))
        assert.equal(new FrameClock(policy,false).fps,60)
    }
    layers(){
        const front=this.canvas.getContext(),rect={node:this.canvas,width:375,height:812}
        const base={...rect,node:{getContext:()=>this.canvas.getContext()}}
        assert.ok(FrameDamage.pair(rect,base,1125,2436,front))
        for(const other of [undefined,rect,{...base,width:374},{...rect,node:{getContext:()=>front}},
            {...rect,node:{getContext(){throw Error('第二层不可用')}}}])
            assert.equal(FrameDamage.pair(rect,other,1125,2436,front),undefined)
    }
    atlas(){
        const images=[]
        const a=new CardAtlas({createImage(){const image={};images.push(image);return image}},
            [{file:'a',url:'a'},{file:'b',url:'b'}],policy)
        a.begin();a.pin(0);a.lookup(0);a.lookup(1);a.end(0)
        images[0].onload()
        const late=images[1].onload
        a.begin();a.end(policy.releaseMs)
        assert.deepEqual([...a.cache.keys()],['a'])
        late()
        assert.equal(a.revision,1)
        a.pin();a.begin();a.end(2*policy.releaseMs)
        assert.equal(a.cache.size,0)
    }
}
const original=Date.now
try{
    for(const hz of [60,120]){
        const f=new Fixture()
        Date.now=()=>f.now
        f.run(hz)
        await f.binding()
        f.adaptive()
        f.layers()
        f.damage()
        f.atlas()
    }
}finally{Date.now=original}

// 首次零宽、重测成功、窗口变化、卸载后迟到的回执。
{
    const {SpriteLayer}=await import('../runtime/webgl.mjs')
    let change,reply,calls=0
    const api={
        onWindowResize(fn){change=fn},
        offWindowResize(fn){assert.equal(change,fn);change=null},
        createSelectorQuery(){return {select(){return this},fields(){return this},exec(fn){reply=fn}}}
    }
    const wait=()=>new Promise(done=>setTimeout(done,8))
    const stop=SpriteLayer.observe(api,{queryTries:4,queryDelay:5},['#front','#gpu'],true,rows=>{
        calls++
        return rows[1].width===rows[0].width
    })
    const main={node:{},width:375,height:812}
    await wait()
    reply([main,{width:0}])
    await wait()
    reply([main,{width:375}])
    assert.equal(calls,2)
    change()
    await wait()
    stop()
    reply([main,{width:375}])
    assert.equal(calls,2)
    assert.equal(change,null)
}
