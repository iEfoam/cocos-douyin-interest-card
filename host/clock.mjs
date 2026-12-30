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
    request(canvas,token,owner){
        let handle,cancel
        const tick=()=>{
            if(token!==owner.generation||owner.cancelFrame!==cancel)return
            owner.cancelFrame=undefined
            if(this.due(Date.now()))owner.frame(token)
            else this.request(canvas,token,owner)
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
