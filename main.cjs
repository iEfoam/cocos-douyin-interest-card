// Creator 主进程只操作用户当前打开的原工程，命令行以当前目录为项目根。
const path=require('node:path')
const Exporter=require('./lib/exporter.cjs')
class Commands {
    static compiler(){
        const candidates=[process.env.CREATOR_TS,
            ...['app.asar.unpacked','app.asar'].map(dir=>process.resourcesPath&&path.join(process.resourcesPath,dir,'node_modules/typescript')),
            'typescript']
        for(const name of candidates.filter(Boolean)){
            try{return require(name)}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e}
        }
        throw Error('找不到 Creator TypeScript，请设置 CREATOR_TS')
    }
    static run(action,root){
        const result=new Exporter(root,action==='init'?null:this.compiler()).run(action)
        console.log('[抖音兴趣卡] '+JSON.stringify(result,null,2))
        return result
    }
}
exports.load=()=>{}
exports.unload=()=>{}
exports.methods={
    init:()=>Commands.run('init',Editor.Project.path),
    check:()=>Commands.run('check',Editor.Project.path),
    exportCard:()=>Commands.run('export',Editor.Project.path)
}
if(require.main===module){
    if(process.argv[2]==='workshop'){
        const Workshop=require('./lib/workshop.cjs')
        console.log(JSON.stringify(new Workshop(process.cwd()).run(process.argv.slice(3))))
    }else if(process.argv[2]==='transfer'){
        const exporter=new Exporter(process.cwd(),Commands.compiler())
        require('./lib/media.cjs').transfer(exporter,process.argv.slice(3))
            .catch(error=>{console.error(error.message);process.exitCode=1})
    }else Commands.run(process.argv[2],process.cwd())
}
