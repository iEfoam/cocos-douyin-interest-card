// 两种适配层使用同一份小卡页面。只在构建阶段移除诊断代码，不在宿主动态生成组件。
const fs=require('node:fs'),path=require('node:path')
const defaults=require('../host/policy.json').fpsDisplay

module.exports=class CardPage {
    static display(options={}){
        if(!options||typeof options!=='object'||Array.isArray(options))throw Error('fpsDisplay 必须是对象')
        const view={...defaults,...options}
        const {visible,position,offsetX,offsetY,fontSize,color,backgroundColor,opacity}=view
        if(typeof visible!=='boolean'||!['bottom-right','bottom-left','top-right','top-left'].includes(position)||
            ![offsetX,offsetY].every(n=>Number.isFinite(n)&&n>=0&&n<=64)||
            !Number.isFinite(fontSize)||fontSize<9||fontSize>20||
            !Number.isFinite(opacity)||opacity<0||opacity>1||
            ![color,backgroundColor].every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))
            throw Error('fpsDisplay 显示参数无效')
        return view
    }
    static render(ext,include=true,callback=', reportFPS',immersive=false){
        if(ext!=='tsx'&&ext!=='css')throw Error('未知页面类型')
        let page=fs.readFileSync(path.join(__dirname,'..','host','card.'+ext),'utf8')
        // 保留旧调用契约，已有自定义导出器可继续自行插入入口。
        if(!immersive)page=page.replace(/^.*ENTRY_BEGIN.*$[^]*?^.*ENTRY_END.*$\n?/gm,'')
        else if(ext==='css'){
            page=page.replace(/^.*FRAME_BEGIN.*$[^]*?^.*FRAME_END.*$\n?/gm,'')
            page+='\n'+fs.readFileSync(path.join(__dirname,'..','host','entry.css'),'utf8')
        }
        if(include)return page.replace('/*PERF_ARGS*/',callback)
        return page.replace(/^.*PERF_BEGIN.*$[^]*?^.*PERF_END.*$\n?/gm,'').replace('/*PERF_ARGS*/','')
    }
}
