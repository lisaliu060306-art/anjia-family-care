import { UpstreamError } from './providers.js'

/** What went wrong, in words the family can act on, with the matching HTTP status. */
export function reason(e) {
  if (e.name === 'TimeoutError' || e.message === 'late') return ['AI 响应超时。', 504]
  if (e instanceof UpstreamError) {
    const tag = `（代码 ${e.status}${e.code ? ' ' + e.code : ''}）`
    if (e.code === 'key-characters') return ['AI_API_KEY 含有中文或特殊字符，不是完整的密钥。请重新粘贴完整的密钥，再重新部署。', 502]
    if (e.code === 'key-masked') return ['AI_API_KEY 是打了星号的隐藏版本，不能使用。请在控制台重新复制完整的密钥，再重新部署。', 502]
    if (e.status === 0) return ['网站服务器暂时连不上 AI，请过一会儿再试。' + tag, 502]
    if (/arrear/i.test(e.code) || e.status === 402) return ['AI 账户欠费或余额不足，请充值。' + tag, 502]
    if (/quota|FreeTier/i.test(e.code)) return ['AI 免费额度已用完或未开通，请到模型控制台查看。' + tag, 503]
    if (e.status === 401) return ['AI 密钥不正确，请重新复制 AI_API_KEY。' + tag, 502]
    if (e.status === 403) return ['AI 密钥没有使用该模型的权限。' + tag, 502]
    if (/NotOpen|NotActivat|ServiceNotOpen/i.test(e.code)) return ['豆包模型还没有开通。请到火山方舟控制台「开通管理」开通 Doubao-Seed-2.1-pro。' + tag, 502]
    if (/Overdue|Balance/i.test(e.code)) return ['AI 账户欠费或余额不足，请充值。' + tag, 502]
    if (e.status === 404) return ['AI 地址或模型名称不正确。' + tag, 502]
    if (e.status === 429) return ['AI 服务繁忙或额度用完，请稍后再试。' + tag, 503]
    return [(e.status === 400 ? 'AI 服务没有接受这次请求。' : 'AI 服务暂时不可用。') + tag, 502]
  }
  if (e.message === 'format') return ['AI 返回的内容格式不对，请再试一次。', 502]
  if (e.message === 'truncated') return ['这一页内容太多，未能完整识别。', 502]
  return ['AI 服务暂时不可用。', 502]
}
