// 只复用目标模板的身份和分享链接。游戏可提供自己的主题色、音乐与入口样式。
const fs=require('node:fs')
const defaults=require('../host/policy.json').immersive
const schema=require('../host/immersive-card-schema.json')
module.exports=class Immersive {
    static feed='feed/feed-card.json'
    static legacy='feed/custom-card-schema.json'
    static settings(config){
        const mode=config.cardMode===undefined?'immersive':config.cardMode
        if(!['immersive','classic'].includes(mode))throw Error('cardMode 应为 immersive 或 classic')
        if(mode==='classic')return null
        const input=config.policy?.immersive
        if(input!==undefined&&(!input||typeof input!=='object'||Array.isArray(input)||
            Object.keys(input).some(k=>!Object.hasOwn(defaults,k))))throw Error('请检查 policy.immersive')
        const options={...defaults,...input}
        const {gap,buttonWidth,buttonHeight,label,motion}=options
        if(![gap,options.buttonBottomGap,options.captionTextInset].every(v=>Number.isFinite(v)&&v>=0)||
            !Number.isFinite(buttonWidth)||!Number.isFinite(buttonHeight)||
            buttonHeight<40||buttonWidth<Math.max(buttonHeight,144)||typeof motion!=='boolean'||typeof options.coverBackground!=='boolean'||
            typeof label!=='string'||!/^\S{2,6}$/u.test(label))throw Error('沉浸式入口尺寸或文案无效')
        return options
    }
    // 仅自动识别无交互、无子节点、覆盖设计画面的静态精灵。
    static background(tree){
        const first=tree.children[0],size=tree.components.UITransform
        const box=first?.components.UITransform
        if(!box||!first.components.Sprite?.frame||first.children.length||first.scripts.length||
            first.angle||first.x||first.y||first.sx<=0||first.sy<=0||
            [box.anchorX,box.anchorY,size.anchorX,size.anchorY].some(v=>v!==.5)||
            Object.keys(first.components).some(k=>!['UITransform','Sprite','UIOpacity'].includes(k))||
            box.width*first.sx<size.width||box.height*first.sy<size.height)return null
        return {sx:first.sx,sy:first.sy,width:box.width*first.sx,height:box.height*first.sy}
    }
    static prepare(template,config,options){
        const file=this.feed
        if(!options){
            if(fs.existsSync(template.file(file))&&template.read(file).CardRenderMode===1)
                throw Error('模板已为沉浸式，不能只将页面切回小屏')
            return
        }
        const route=template.read('config/card-routing.json'),feed=template.read(file)
        if(route.cardType!=='post'||route.cardData?.serviceDomain!=='open'||feed.TemplateType!==5||
            feed.TemplateStyleType!==6||feed.DataFetchMode!=='dynamic'||
            ![undefined,0,1].includes(feed.CardRenderMode))throw Error('沉浸式仅支持开放域 post 动态自定义卡')
        const {AppID,CardAppID,ContentInfoList}=feed
        if(![AppID,CardAppID].every(id=>typeof id==='string'&&/^\S+$/.test(id))||AppID===CardAppID)
            throw Error('请核对完整页 AppID 和卡面 CardAppID')
        const page=ContentInfoList?.[0]
        if(!Array.isArray(ContentInfoList)||ContentInfoList.length!==1||page?.PageIndex!=='pages/index/index'||
            !this.https(page.PageURL)||Object.keys(page).some(k=>!['PageIndex','PageURL'].includes(k)))
            throw Error('请核对完整页 PageIndex 和工坊分享链接 PageURL')
        if(fs.existsSync(template.file('scripts/schemas/custom-card-schema.json')))
            throw Error('请先更新旧版工坊校验器')
        for(const key of ['CardBackgroundUrl','RecommendReasonPrefix','RecommendReasonSuffix','CustomDetailEntryButton'])delete feed[key]
        feed.BgmConfig=this.music(feed.BgmConfig,config.bgmConfig)
        feed.CardRenderMode=1
        feed.Button=options.label
        feed.PrimaryColor=config.primaryColor??feed.PrimaryColor??'#FFFFFF'
        feed.BgMusicUrl=config.bgMusicUrl??feed.BgMusicUrl
        if(!this.https(feed.BgMusicUrl))throw Error('请提供当前作品已授权的 HTTPS 背景音乐 bgMusicUrl')
        if(typeof feed.PrimaryColor!=='string'||!/^#[a-f\d]{6}$/i.test(feed.PrimaryColor))throw Error('请检查 primaryColor')
        for(const key of Object.keys(feed))if(key!=='__timestamp'&&!Object.hasOwn(schema.properties,key))
            throw Error('请先核对沉浸式不支持的字段 '+key)
        return feed
    }
    // 只补缺省值，已有暂停、自动播放和音量策略由项目显式覆盖。
    static music(existing={},override={}){
        const result={landing_behavior:'continue'}
        const fields=schema.properties.BgmConfig.properties
        for(const input of [existing,override]){
            if(!input||typeof input!=='object'||Array.isArray(input))throw Error('BgmConfig 必须是对象')
            for(const [key,value] of Object.entries(input)){
                const rule=fields[key]
                if(!Object.hasOwn(fields,key)||typeof value!==rule.type||rule.enum&&!rule.enum.includes(value)||
                    rule.type==='number'&&(!Number.isFinite(value)||value<rule.minimum||value>rule.maximum))
                    throw Error('请检查 BgmConfig.'+key)
                result[key]=value
            }
        }
        return result
    }
    static https(value){
        try{return typeof value==='string'&&value.startsWith('https://')&&!!new URL(value).hostname}
        catch{return false}
    }
    static emit(output,feed){
        if(!feed)return
        output.set(this.feed,JSON.stringify(feed,null,2)+'\n')
        output.set('feed/immersive-card-schema.json',JSON.stringify(schema,null,2)+'\n')
    }
}
