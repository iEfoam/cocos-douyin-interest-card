// 两端各自沿用原校验、备份和写后回读流程。无宿主的原图测试使用内存。
export class CardStorage {
    constructor(api,namespace){
        this.api=api
        this.prefix=namespace
        if(!api)this.trial=new Map()
    }
    getItem(key){
        if(this.trial)return this.trial.get(key)??null
        try {
            const raw=this.api.getStorageSync(this.prefix+key)
            return raw===''||raw==null?null:raw
        }catch(error){
            // 只将平台明确的缺键当作新档，读取故障必须交给 业务存档层。
            if(/data not found|key not found/i.test(error?.errMsg||error?.message))return null
            throw error
        }
    }
    setItem(key,value){
        if(this.trial)this.trial.set(key,value)
        else this.api.setStorageSync(this.prefix+key,value)
    }
    removeItem(key){
        if(this.trial)this.trial.delete(key)
        else this.api.removeStorageSync(this.prefix+key)
    }
}

// 同一张图集只解码一次。离开场景后解除引用，防止地图卷轴长期占用纹理内存。
export class CardAtlas {
    cache=new Map()
    touched=new Set()
    revision=0
    constructor(canvas,media,policy,notify){Object.assign(this,{canvas,media,policy,notify})}
    pin(key){this.pinned=this.media[key]?.file}
    // 已释放图片的迟到回调不得唤醒新页面。版本变化通知保留画面的渲染器。
    complete(file,entry,failed){
        if(this.cache.get(file)!==entry)return
        entry.ready=!failed
        entry.error=failed
        this.revision++
        this.notify?.()
    }
    begin(){
        this.waiting=false
        this.failed=false
        this.touched.clear()
    }
    lookup(key,optional=false){
        const row=this.media[key]
        if(!row)return
        const {file,url}=row
        this.touched.add(file)
        let entry=this.cache.get(file)
        if(!entry){
            const image=this.canvas.createImage()
            entry={image,frames:new Map()}
            this.cache.set(file,entry)
            image.onload=()=>this.complete(file,entry,false)
            image.onerror=()=>this.complete(file,entry,true)
            image.src=url
        }
        // 可选采样层尚未就绪或不可用时，继续用高清原图，不让它阻断输入和重试。
        if(entry.error&&!optional)this.failed=true
        if(!entry.ready){if(!optional)this.waiting=true;return}
        if(!entry.frames.has(key))entry.frames.set(key,{...row,image:entry.image})
        return entry.frames.get(key)
    }
    end(now){
        for(const [file,entry] of this.cache){
            if(file===this.pinned||this.touched.has(file))entry.used=now
            else if(now-entry.used>=this.policy.releaseMs)this.release(file,entry)
        }
    }
    release(file,entry){
        entry.image.onload=entry.image.onerror=null
        entry.frames.clear()
        this.cache.delete(file)
    }
    retry(){for(const [file,entry] of this.cache)if(entry.error)this.release(file,entry)}
    destroy(){for(const [file,entry] of this.cache)this.release(file,entry)}
}

// 配乐由信息流外壳接管。短音效由 游戏 在原动作帧触发，不抢占平台配乐。
export class CardEffects {
    tracks=new Map()
    constructor(api,media,policy){Object.assign(this,{api,media,policy})}
    play(key,volume,loop){
        if(loop||this.hidden||!this.unlocked||!this.api.createInnerAudioContext)return
        try {
            const url=this.media[key].url
            // 项目脚本可能用 playOneShot 误播宿主同一首音乐。
            if(this.policy.hostMusicUrl&&url===this.policy.hostMusicUrl)return
            let track=this.tracks.get(key)
            if(!track){
                if(this.tracks.size>=this.policy.voiceLimit)this.drop(this.tracks.keys().next().value)
                track=this.api.createInnerAudioContext()
                track.onError?.(()=>{if(this.tracks.get(key)===track)this.drop(key)})
                this.tracks.set(key,track)
                track.src=url
            }else {
                track.stop()
                this.tracks.delete(key)
                this.tracks.set(key,track)
            }
            track.volume=volume
            track.play()
        }catch{this.drop(key)}
    }
    pause(key){this.stop(key)}
    stop(key){try{this.tracks.get(key)?.stop()}catch{this.drop(key)}}
    drop(key){
        const track=this.tracks.get(key)
        this.tracks.delete(key)
        try{track?.destroy()}catch{/* 宿主已回收 */}
    }
    visible(show){
        this.hidden=!show
        if(!show)this.destroy()
    }
    destroy(){for(const key of this.tracks.keys())this.drop(key)}
}
