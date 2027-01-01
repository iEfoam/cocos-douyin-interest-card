const fs=require('node:fs')
const defaults=require('../host/sdk.json')
module.exports=class SDKConfig {
    static parse(input={}){
        if(!input||typeof input!=='object'||Array.isArray(input))throw Error('sdk 应为对象')
        for(const [key,value] of Object.entries(input)){
            if(!Object.hasOwn(defaults,key)||typeof defaults[key]!==typeof value)throw Error('无效 SDK 配置 '+key)
        }
        const sdk={...defaults,...input}
        const {cloud,login,ranking,challenge,shareButton,share,templateIds,rankLimit,timeoutMs}=sdk
        if(cloud&&!login||ranking&&!cloud)throw Error('排行榜依赖云存档，云存档依赖登录')
        if((challenge||shareButton)&&!share)throw Error('关卡和按钮分享依赖 share')
        if(sdk.profile&&!ranking)throw Error('公开名片依赖排行榜')
        if(!Number.isSafeInteger(sdk.rankPageLimit)||sdk.rankPageLimit<1||sdk.rankPageLimit>100)
            throw Error('排行榜最多扫描 1 至 100 页')
        if(!Number.isSafeInteger(sdk.profilePromptLimit)||sdk.profilePromptLimit<0||sdk.profilePromptLimit>2||
            !Number.isSafeInteger(sdk.profileTimeoutMs)||sdk.profileTimeoutMs<1||sdk.profileTimeoutMs>2147483647)
            throw Error('请检查排行榜名片提示次数和授权超时')
        if(!sdk.shareLabel.trim()||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||
            !Number.isSafeInteger(rankLimit)||rankLimit<1||rankLimit>100)throw Error('请检查 SDK 文案、超时和榜单数量')
        if(!Array.isArray(templateIds)||templateIds.length>3||new Set(templateIds).size!==templateIds.length||
            templateIds.some(id=>typeof id!=='string'||!/^\S+$/.test(id))||sdk.subscribe&&!templateIds.length)
            throw Error('订阅需要 1 至 3 个不同的模板 ID')
        if(sdk.rewarded&&!/^\S+$/.test(sdk.adUnitId))throw Error('激励广告需要 adUnitId')
        return sdk
    }
    // 保留模板已有的客户端，只从同一个 SDK 模块补充官方数据库入口。
    static network(template,card){
        const file=(card?'opencard/':'')+'src/network.ts'
        const source=fs.readFileSync(template.file(file),'utf8')
        const module=card?'@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard':'@open-dy/vibecoding-sdk-taro/runtime'
        const line="export { getCloudDatabase, type CloudDatabase } from '"+module+"'"
        if(source.includes(line))return source
        if(!source.includes("from '"+module+"'")||source.includes('getCloudDatabase'))throw Error('请核对网络入口 '+file)
        return source.trimEnd()+'\n\n'+line+'\n'
    }
    static connect(source,card){
        const attach=card?'session.attach(taro)':"session.attach(Taro, typeof tt === 'undefined' ? Taro : tt)"
        if(!source.includes(attach))throw Error('缺少宿主绑定入口')
        const args=card?'taro, taro, () => getCloudDatabase(taro)':"Taro, typeof tt === 'undefined' ? Taro : tt, getCloudDatabase"
        return "import { getCloudDatabase } from '@/network'\n"+source.replace(attach,'session.attach('+args+')')
    }
    static landing(source,sdk){
        const strip=(body,name)=>body.replace(new RegExp('^.*'+name+'_BEGIN.*$[^]*?^.*'+name+'_END.*$\\n?','gm'),'')
        if(!sdk.profile)source=strip(source,'PROFILE').replace('useEffect, useRef, useState','useEffect, useState')
        if(!sdk.shareButton)source=strip(source,'BUTTON')
        if(!sdk.share)source=strip(source,'SHARE')
        return source
    }
    // 只追加开启的集合。不得放宽已有权限、删掉业务集合或因关闭功能清库。
    static database(output,template,sdk){
        if(!sdk.cloud)return
        const file='cloud-database/manifest.json'
        const manifest=fs.existsSync(template.file(file))?template.read(file):{version:1,collections:[]}
        if(manifest.version!==1||!Array.isArray(manifest.collections))throw Error('请核对云数据库清单')
        const names=['card_progress']
        if(sdk.ranking)names.push('card_scores')
        for(const name of names){
            const path='cloud-database/collections/'+name+'.json'
            const type=name==='card_progress'?'only_creator_read_write':'all_read_creator_write'
            const exists=fs.existsSync(template.file(path))
            if(exists){
                const rows=template.read(path)
                if(!Array.isArray(rows)||rows.length!==1||rows[0]?.collection!==name||rows[0]?.rule?.type!==type)
                    throw Error('云集合权限冲突 '+name)
                output.set(path,fs.readFileSync(template.file(path),'utf8'))
            }else{
                if(manifest.collections.includes(name))throw Error('云集合缺少权限文件 '+name)
                output.set(path,JSON.stringify([{collection:name,rule:{type}}],null,2)+'\n')
            }
            if(!manifest.collections.includes(name))manifest.collections.push(name)
        }
        if(sdk.ranking){
            // 保留游戏原有的自定义索引，拒绝覆盖冲突定义。
            const path='cloud-database/indexes/card_scores.json'
            const indexes=fs.existsSync(template.file(path))?template.read(path):[]
            if(!Array.isArray(indexes)||indexes.some(r=>r?.collection!=='card_scores'))throw Error('请核对榜单索引')
            for(const [name,keys] of Object.entries({by_score_player:{score:-1,player:1},by_player:{player:1}})){
                const same=r=>JSON.stringify(r.keys)===JSON.stringify(keys)
                if(indexes.some(r=>r.name===name&&!same(r)))throw Error('榜单索引冲突 '+name)
                if(!indexes.some(same))indexes.push({collection:'card_scores',name,keys,unique:false})
            }
            output.set(path,JSON.stringify(indexes,null,2)+'\n')
        }
        output.set(file,JSON.stringify(manifest,null,2)+'\n')
    }
}
