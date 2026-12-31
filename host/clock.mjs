// 统计所有可见刷新回调，包含未绘制的回调。双阈值防止偶发抖动反复切档。
export class FrameClock {
    constructor(config,vsync){
        this.config=config
        this.vsync=vsync
        this.fps=vsync?config.preferred:config.standard
        this.count=0
    }
    get period(){return 1000/this.fps}
    due(now){
        if(this.vsync&&this.config.probeMs){
            const {preferred,standard,probeMs,enterHz,exitHz}=this.config
            if(this.since===undefined)this.since=now
            else this.count++
            const elapsed=now-this.since
            if(elapsed>=probeMs){
                const hz=1000*this.count/elapsed
                // 已知中间档直接跟随原生节拍，避免 90 Hz 上按 60 FPS 交替等一帧和两帧。
                const {middle}=this.config
                const previous=this.fps
                if(hz>=enterHz||previous===preferred&&hz>=exitHz)this.fps=preferred
                else if(middle&&(hz>=middle.enterHz||previous===middle.fps&&hz>=middle.exitHz))this.fps=middle.fps
                else this.fps=standard
                if(previous!==this.fps)this.next=now
                // 设备回调本身已不超过目标时，上一帧晚到不应使下一帧再被跳过。
                this.aligned=Math.round(hz)<=this.fps
                this.since=now
                this.count=0
            }
        }
        return this.aligned||now+(this.vsync?this.period/4:0)>=Math.floor(this.next)
    }
    advance(now){
        this.next=(this.aligned?now:this.next??now)+this.period
        // 慢帧不积压补画请求。已消耗的时间由动画更新一次性计入。
        if(this.next<=now)this.next=now+this.period
    }
    // 两个宿主共享同一个时钟。固定帧率时也检查画布回调，不随高刷屏超速。
    scheduleFrame(canvas,token,owner){
        let handle,cancel
        const tick=()=>{
            if(token!==owner.generation||owner.cancelFrame!==cancel)return
            owner.cancelFrame=undefined
            if(this.due(Date.now()))owner.frame(token)
            else this.scheduleFrame(canvas,token,owner)
        }
        if(owner.nativeFrame){
            handle=canvas.requestAnimationFrame(tick)
            cancel=()=>canvas.cancelAnimationFrame(handle)
        }else if(owner.globalFrame){
            handle=requestAnimationFrame(tick)
            cancel=()=>cancelAnimationFrame(handle)
        }else{
            handle=setTimeout(tick,Math.max(0,Math.ceil(this.next-Date.now())))
            cancel=()=>clearTimeout(handle)
        }
        owner.cancelFrame=cancel
    }
    reset(now){
        // 唤醒时清除休眠前的探测结果。重新探测期间允许新设备按首选频率响应。
        this.aligned=false
        this.fps=this.vsync?this.config.preferred:this.config.standard
        this.since=undefined
        this.count=0
        this.next=now
    }
}

// Hook 在同一轮清理并重新注入同一实例时复用会话。新实例和真正卸载仍隔离释放。
export class CardBinding {
    defer(api,detach){
        this.pending=undefined
        if(api)return false
        const ticket=this.pending={}
        Promise.resolve().then(()=>{
            if(this.pending!==ticket)return
            this.pending=undefined
            detach()
        })
        return true
    }
}

// 仅在宿主提供诊断回调时创建。不启动定时器、读回画布或上传采样。
export class FrameMeter {
    static serial=0
    session=++FrameMeter.serial
    mounts=0
    builds=0
    wakes=0
    updates=0
    frames=0
    peak=0
    constructor(report,intervalMs,view){
        if(!Number.isFinite(intervalMs)||intervalMs<=0)throw Error('采样间隔须为正毫秒数')
        this.report=report
        this.intervalMs=intervalMs
        if(view)this.setFPS(view.visible,view)
    }
    setFPS(visible,options={}){
        const view={...this.view,...options,visible}
        const {position,offsetX,offsetY,fontSize,color,backgroundColor,opacity}=view
        if(typeof visible!=='boolean'||!['bottom-right','bottom-left','top-right','top-left'].includes(position)||
            ![offsetX,offsetY].every(n=>Number.isFinite(n)&&n>=0&&n<=64)||
            !Number.isFinite(fontSize)||fontSize<9||fontSize>20||
            !Number.isFinite(opacity)||opacity<0||opacity>1||
            ![color,backgroundColor].every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))
            throw Error('FPS 显示配置无效')
        const previous=this.view
        this.view=view
        if(!previous)return
        if(visible!==previous.visible)this.resetWindow()
        if(!visible){
            if(previous.visible)this.publish(null)
        }else if(this.latest)this.publish({...this.latest,view})
    }
    publish(row){
        try{this.report(row)}catch{/* 诊断接收端异常不能中断游戏 */}
    }
    mount(created){
        this.mounts++
        if(created)this.builds++
        this.wake(this.mounts===1?'进入':created?'重建':'回前台')
    }
    wake(reason){
        this.reason=reason
        this.wakes++
        this.latest=undefined
        this.resetWindow()
    }
    // 复用宿主采样窗口。只在诊断打开时读时钟，记录同一逻辑帧内各画布的合计。
    intervals=[]
    beginFrame(paint){
        paint.meter=this.view?.visible===false?undefined:this
        this.backend='2D'
        this.scan=this.draw=this.changed=0
    }
    now(){return typeof performance!=='undefined'&&performance.now?performance.now():Date.now()}
    resetWindow(){
        this.intervals.length=0
        this.scanPeak=this.drawPeak=this.changedPeak=0
        this.sent=false
        this.since=this.last=undefined
        this.frames=this.updates=this.peak=0
    }
    tick(now,target,phase,painted,sleeping,layered){
        // 隐藏时跳过连续采样。保留最后的休眠快照，方便停帧后立即显示。
        if(this.view?.visible===false&&!sleeping){this.latest=undefined;return}
        if(this.since==null)this.since=now
        if(this.last!=null){
            const dt=Math.max(0,now-this.last)
            this.peak=Math.max(this.peak,dt)
            this.intervals.push(dt)
        }
        this.scanPeak=Math.max(this.scanPeak||0,this.scan||0)
        this.drawPeak=Math.max(this.drawPeak||0,this.draw||0)
        this.changedPeak=Math.max(this.changedPeak||0,this.changed||0)
        this.last=now
        this.updates++
        if(painted)this.frames++
        const span=now-this.since
        if(!sleeping&&this.sent&&span<this.intervalMs)return
        this.sent=true
        const hz=count=>span>0?Math.round(count*1000/span):0
        const times=this.intervals.sort((a,b)=>a-b)
        const percentile=p=>times[Math.ceil(times.length*p)-1]??null
        const row={phase,target,layered,backend:this.backend??'2D',session:this.session,mounts:this.mounts,
            rebuilds:Math.max(0,this.builds-1),wakes:this.wakes,reason:this.reason,
            fps:sleeping?0:span?hz(this.updates):null,drawFps:sleeping?0:span?hz(this.frames):null,
            p95:percentile(.95),p99:percentile(.99),changedPeak:this.changedPeak,
            scanPeak:Math.round(this.scanPeak*10)/10,drawPeak:Math.round(this.drawPeak*10)/10,
            peak:this.peak,sleeping}
        times.length=0
        this.scanPeak=this.drawPeak=this.changedPeak=0
        this.since=now
        this.frames=this.updates=this.peak=0
        this.latest=row
        if(!this.view)this.publish(row)
        else if(this.view.visible)this.publish({...row,view:this.view})
    }
}
