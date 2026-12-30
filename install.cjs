// 离线安装到指定原工程。只创建空目标，不合并、不覆盖已安装的版本。
const fs=require('node:fs'),path=require('node:path')
class Installer {
    run(args){
        if(args.length!==1)throw Error('用法：node install.cjs "Creator 项目根目录"')
        const root=fs.realpathSync(args[0])
        const meta=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
        if(!/^3\.8\./.test(meta.creator?.version)||!fs.statSync(path.join(root,'assets')).isDirectory())
            throw Error('请选择包含 assets 的 Cocos Creator 3.8.x 项目根目录')
        const parent=path.join(root,'extensions'),dest=path.join(parent,'douyin-interest-card')
        if(fs.lstatSync(parent,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('extensions 是链接，请手动核对安装位置')
        if(fs.lstatSync(dest,{throwIfNoEntry:false}))throw Error('插件目录已存在，请按 README 升级，未覆盖任何文件')
        const files=['package.json','main.cjs','README.md']
        for(const dir of ['host','lib','runtime']){
            const folder=path.join(__dirname,dir)
            if(!fs.lstatSync(folder).isDirectory())throw Error('安装包目录无效 '+dir)
            for(const entry of fs.readdirSync(folder)){
                if(/^[\w-]+\.(?:mjs|cjs|css|json|tsx)$/.test(entry))files.push(dir+'/'+entry)
            }
        }
        const bodies=files.map(file=>{
            const src=path.join(__dirname,file)
            if(!fs.lstatSync(src).isFile())throw Error('安装文件无效 '+file)
            return fs.readFileSync(src)
        })
        fs.mkdirSync(parent,{recursive:true})
        fs.mkdirSync(dest)
        for(const dir of ['host','lib','runtime'])fs.mkdirSync(path.join(dest,dir))
        for(const [i,file] of files.entries())fs.writeFileSync(path.join(dest,file),bodies[i],{flag:'wx'})
        console.log('已安装 douyin-interest-card '+require('./package.json').version+' 到 '+dest)
        console.log('请在 Creator 的扩展管理器中启用该项目扩展，保存场景后选择「抖音兴趣卡 → 初始化配置」。')
    }
}
try{new Installer().run(process.argv.slice(2))}
catch(error){console.error(error.message);process.exitCode=1}
