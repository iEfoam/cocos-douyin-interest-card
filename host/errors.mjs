// 只向 UI 返回稳定分类，不直接展示宿主错误里的凭据、账号和请求内容。
export class CardErrors {
    static labels={
        login:'请先登录抖音',environment:'当前环境未绑定云服务',permission:'暂无访问权限',
        cancelled:'已取消授权',timeout:'请求超时，请重试',network:'网络异常，请稍后重试',
        conflict:'其他设备已更新进度，请重新加载',session:'账号或会话已变化，请重新加载',
        disabled:'当前入口未启用此功能',invalid:'数据格式不正确',storage:'本地存档读写失败',
        unknown:'操作未完成，请稍后重试'
    }
    static describe(error){
        const detail=error?.cause??error
        const stage=error?.stage??detail?.data?.stage??detail?.stage
        const status=Number(detail?.statusCode??detail?.status??detail?.errCode??detail?.code)
        const text=String(detail?.errMsg??detail?.message??detail).toLowerCase()
        let code='unknown'
        if(['authentication','login'].includes(stage)||status===401||/not.?login|未登录|login required/.test(text))code='login'
        else if(['environment','resource_binding'].includes(stage)||/environment|audit|binding/.test(text))code='environment'
        else if(/cancel|user deny|拒绝|取消/.test(text))code='cancelled'
        else if(status===403||/permission|forbidden/.test(text))code='permission'
        else if(/session changed|account changed|reload required/.test(text))code='session'
        else if(/conflict/.test(text))code='conflict'
        else if(/timeout|timed out|超时/.test(text))code='timeout'
        else if(/network|offline|fetch failed|网络/.test(text)||status>=500&&status<600)code='network'
        else if(/disabled|unavailable/.test(text))code='disabled'
        else if(/storage/.test(text))code='storage'
        else if(/invalid/.test(text))code='invalid'
        return {code,message:this.labels[code],retryable:['network','timeout'].includes(code)}
    }
    static wrap(error){
        const info=this.describe(error)
        return Object.assign(Error(error?.message||info.message),{cause:error,code:info.code,retryable:info.retryable})
    }
}
