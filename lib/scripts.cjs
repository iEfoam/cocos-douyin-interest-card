// 静态编译可达依赖。保留模块私有作用域，宿主不使用 eval 或动态导入。
const fs=require('node:fs'),path=require('node:path')
const api=new Set(('_decorator Component Node Vec2 Vec3 Vec4 Rect Size Color Label Sprite SpriteFrame UITransform UIOpacity Graphics Mask Widget Button BlockInputEvents ProgressBar instantiate sys game Game view JsonAsset AudioSource AudioClip isValid').split(' '))
module.exports=class Scripts {
    modules=new Map()
    constructor(root,ts){Object.assign(this,{root,ts})}
    add(file){
        if(this.modules.has(file))return file
        const {ts,root}=this
        if(!/^assets\/.+\.ts$/.test(file)||file.endsWith('.d.ts')||path.posix.normalize(file)!==file||
            !fs.realpathSync(path.join(root,file)).startsWith(root+path.sep+'assets'+path.sep))throw Error('脚本越界 '+file)
        this.modules.set(file,'')
        const source=fs.readFileSync(path.join(root,file),'utf8')
        const options={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}
        const result=ts.transpileModule(source,{fileName:file,compilerOptions:options,reportDiagnostics:true})
        if(result.diagnostics?.length)throw Error(file+' '+ts.flattenDiagnosticMessageText(result.diagnostics[0].messageText,'\n'))
        const js=ts.createSourceFile(file+'.js',result.outputText,ts.ScriptTarget.ES2020,true,ts.ScriptKind.JS)
        const edits=[],cc=new Set()
        const fail=(n,msg)=>{throw Error(file+' '+msg+' '+n.getText(js).slice(0,100))}
        const visit=n=>{
            if(ts.isCallExpression(n)){
                if(n.expression.kind===ts.SyntaxKind.ImportKeyword)fail(n,'不支持动态导入')
                if(ts.isIdentifier(n.expression)&&n.expression.text==='require'){
                    const arg=n.arguments[0]
                    if(!arg||!ts.isStringLiteral(arg)||n.arguments.length!==1)fail(n,'需要静态模块')
                    let id=arg.text
                    if(id==='cc'){
                        if(!ts.isVariableDeclaration(n.parent)||!ts.isIdentifier(n.parent.name))fail(n,'请使用具名 cc 导入')
                        cc.add(n.parent.name.text)
                    }else{
                        if(!id.startsWith('./')&&!id.startsWith('../'))fail(n,'不支持外部模块')
                        const base=path.posix.join(path.posix.dirname(file),id.replace(/\.(ts|js)$/,''))
                        id=[base+'.ts',base+'/index.ts'].find(x=>fs.existsSync(path.join(root,x)))
                        if(!id)fail(n,'依赖不存在')
                        this.add(id)
                    }
                    edits.push([n.getStart(js),n.end,'cardImport('+JSON.stringify(id)+')'])
                }
            }
            if(ts.isPropertyAccessExpression(n)&&cc.has(n.expression.text)&&!api.has(n.name.text))fail(n,'未适配 cc API')
            if(ts.isIdentifier(n)&&['window','document','globalThis','wx','tt','process','eval','Function'].includes(n.text)
                &&n.parent.name!==n)fail(n,'请通过宿主适配平台调用')
            ts.forEachChild(n,visit)
        }
        visit(js)
        let body=result.outputText
        for(const [start,end,value] of edits.reverse())body=body.slice(0,start)+value+body.slice(end)
        this.modules.set(file,body)
        return file
    }
    emit(){
        return 'export const scripts={\n'+Array.from(this.modules,([id,body])=>
            JSON.stringify(id)+':(exports,cardImport)=>{\n'+body+'\n}').join(',\n')+'\n}\n'
    }
}
