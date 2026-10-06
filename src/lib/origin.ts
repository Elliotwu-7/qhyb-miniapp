/**
 * 所有请求共用的这一个来源。
 *
 * 正式构建不带 VITE_QYB_ORIGIN，于是落到线上地址；本地联调用
 * `uni build --mode localapi`，读 .env.localapi 里的地址。
 * 接口、目录数据和头像都从这里取，不各自写死，免得本地模式只改到一处。
 */
export const QYB_ORIGIN: string = (import.meta.env.VITE_QYB_ORIGIN || 'https://qhyb.lynkco.site').replace(/\/+$/, '')

/** 本地联调才会为真：来源不是线上域名。正式构建里这个值恒为假，角标也就不会出现。 */
export const LOCAL_API = !/^https:\/\/qhyb\.lynkco\.site$/.test(QYB_ORIGIN)
