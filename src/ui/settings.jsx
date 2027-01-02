import { useEffect, useState } from 'preact/hooks'
import { I, Logo } from '../art.jsx'
import { check, status } from '../lib/ai.js'
import { backup, restore } from '../lib/vault.js'
import { Actions, app, B, Dialog, download, Field, Hint, Password, size, today } from './base.jsx'

let installer
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e })

export function Install() {
  const { ready, stored } = app(), [can, set] = useState(!!installer), done = matchMedia('(display-mode: standalone)').matches || navigator.standalone
  return <Dialog title="添加到主屏幕"><div class="pad stack">
    <div class="row"><Logo /><div><b>安家 · 家庭健康档案</b><small>{done ? '已在独立应用中打开' : ready ? '基础离线资源已就绪' : '请联网完成首次加载'}</small></div></div>
    {stored && <Hint warn>主屏幕应用可能使用独立的存储空间。请在「设置与备份」先导出备份，再在新应用中恢复。</Hint>}
    {can && !done && <B c="primary" i="Download" onClick={async () => { try { await installer.prompt(); await installer.userChoice } finally { installer = null; set(false) } }}>安装安家</B>}
    {!done && <><b>iPhone / iPad</b><p>用 Safari 打开本站，轻点「分享」，选择「添加到主屏幕」，如有「作为网页 App 打开」请开启，再轻点「添加」。</p><b>安卓手机</b><p>使用系统浏览器或 Chrome，打开菜单，选择「安装应用」或「添加到主屏幕」。</p><b>电脑</b><p>用 Chrome 或 Edge 打开本站，从地址栏或浏览器菜单选择安装。</p></>}
    <Hint>首次打开请联网。在实际使用的应用内确认离线状态。请避免使用无痕浏览。</Hint>
  </div></Dialog>
}

function CloudAI() {
  const { doc, save, ai } = app(), [s, set] = useState(null), [code, write] = useState(''), [agree, ok] = useState(false), [busy, wait] = useState(false), [error, err] = useState(''), [good, pass] = useState('')
  async function probe() {
    wait(true); err(''); pass('')
    try { pass('连接正常，正在使用 ' + (await check(ai.code)).model + '。') } catch (e) { err(e.message) } finally { wait(false) }
  }
  useEffect(() => { status().then(set) }, [])
  const who = s?.label || 'AI 服务商'
  async function enable(e) {
    e.preventDefault()
    if (busy || !agree) return
    wait(true); err('')
    try { await check(code.trim()); await save({ ...doc, ai: { on: true, code: code.trim(), at: Date.now() } }, [], [], () => {}) } catch (e) { err(e.message) } finally { wait(false) }
  }
  return <>
    <b class="row"><I n="Sparkles" />AI 精读与问答</b>
    {ai ? <><p>已开启{s?.scan ? `，识别使用 ${s.scan}，问答使用 ${s.chat}` : ''}。上传和提问时仍可随时改为「仅本机」。</p>
      {s && !s.ready && <Hint warn>{s.offline ? '目前没有网络，会自动使用本机识别和检索。' : 'AI 服务还没有配置好，会自动使用本机识别和检索。'}</Hint>}
      {good && <Hint>{good}</Hint>}{error && <Hint warn>{error}</Hint>}
      <div class="row wrap"><B c="primary" disabled={busy} onClick={probe}>{busy ? '正在测试…' : '测试 AI 连接'}</B><B disabled={busy} onClick={() => save({ ...doc, ai: undefined }, [], [], () => {})}>关闭 AI</B></div></>
      : !s ? <p>正在检查…</p> : !s.ready ? <Hint>{s.offline ? '连接网络后可以开启。' : '这个网站的服务器还没有配置 AI 密钥和访问码，步骤见项目 README。现在使用本机识别和检索。'}</Hint>
        : <form class="stack" onSubmit={enable}>
          <p>开启后，识别更准，助手也能真正读懂问题。请先了解资料会去哪里：</p>
          <ul><li><b>上传报告时</b>，报告图片会发送给{who}识别，图上的姓名等信息也会一并发送。</li><li><b>提问时</b>，问题、家人的称呼，以及相关记录的文字会发送给{who}。身份证号、手机号会先隐去。健康类问题还会由{who}在医学网站上搜索资料。</li><li>本站服务器只转发，不保存。{who}如何保留数据，以它的服务条款为准。</li><li>档案本身仍然加密保存在这台设备上。</li></ul>
          <Field n="访问码"><input type="password" required autoComplete="off" value={code} onInput={e => write(e.target.value)} placeholder="向搭建网站的家人索取" /></Field>
          <label class="row"><input type="checkbox" required checked={agree} onChange={e => ok(e.target.checked)} /><span>我了解并同意，也征得了家人的同意</span></label>
          {error && <Hint warn>{error}</Hint>}
          <B c="primary" type="submit" i="Sparkles" disabled={busy || !agree || !code.trim()}>{busy ? '正在验证…' : '开启 AI'}</B>
        </form>}
  </>
}

export function Settings() {
  const { doc, stored, open, ready } = app(), [busy, wait] = useState(false), [error, err] = useState('')
  return <Dialog title="设置与备份"><div class="pad stack">
    <CloudAI /><hr />
    <b class="row"><I n="ShieldCheck" />本机隐私</b>
    <p>档案仅存此浏览器或安装的应用，不会自动跨设备同步。15 分钟无操作会锁定并放弃未保存的修改。离开时请主动锁定。</p>
    <small>{doc.people.length} 位家人 · {doc.records.length} 条记录 · 附件 {size(doc.records.flatMap(r => r.files).reduce((n, f) => n + f.size, 0))}</small>
    {stored && <B i="LockKeyhole" onClick={() => location.reload()}>立即锁定</B>}
    <hr />
    <b class="row"><I n="HardDrive" />加密备份与迁移</b>
    <p>清除网站数据、卸载应用或本机存储不足可能导致记录丢失。请定期备份到其他安全位置并保留医院原件。</p>
    <div class="row wrap">
      <B c="primary" disabled={!stored || busy} i="Download" onClick={async () => { wait(true); err(''); try { download(await backup(doc), '安家档案-' + today() + '.anjia') } catch (e) { err(e.message) } finally { wait(false) } }}>{busy ? '正在打包…' : '导出加密备份'}</B>
      <B i="Upload" onClick={() => open('restore')}>恢复备份</B>
    </div>
    {error && <Hint warn>{error}</Hint>}
    {!stored && <small>保存第一条记录或家人后即可导出。</small>}
    <hr />
    <b class="row"><I n="Smartphone" />安装与离线使用</b>
    <p>{ready ? '基础应用与本机识别资源已缓存。' : '尚未确认离线资源就绪。请保持联网，稍后再检查。'}</p>
    <B i="MonitorSmartphone" onClick={() => open('install')}>添加到主屏幕</B>
    <details><summary>识别和问答范围</summary><p>PDF 自动读取前 25 页。无论用哪种方式，文字、分类和标记都可能有误，数字请以原件为准。系统不判读 CT 原片、病理切片或症状照片，不能替代医师诊疗。选择「症状照片」分类时，图片不会发送给 AI。</p></details>
  </div></Dialog>
}

export function Restore() {
  const { stored, restored } = app(), [f, file] = useState(), [pw, set] = useState(''), [checked, tick] = useState(false), [error, err] = useState(''), [busy, wait] = useState(false)
  return <Dialog title="恢复备份" disabled={busy}><form onSubmit={async e => {
    e.preventDefault()
    if (!f || busy || (stored && !checked)) return
    wait(true)
    try { restored(await restore(f, pw)) } catch (e) { err(e.message); wait(false) }
  }}>
    <div class="pad stack">
      <Hint warn>备份将完整替换本机的家人和记录，不会合并。请先导出现有档案。恢复后请使用备份的密码。</Hint>
      <Field n="选择 .anjia 备份"><input type="file" required onChange={e => file(e.target.files[0])} /></Field>
      <Password n="导出时的密码" value={pw} set={set} />
      {stored && <label class="row"><input required type="checkbox" checked={checked} onChange={e => tick(e.target.checked)} />我确认用备份替换现有档案</label>}
      {error && <Hint warn>{error}</Hint>}
    </div>
    <Actions disabled={busy}><B type="submit" c="primary" disabled={busy || !f || (stored && !checked)}>{busy ? '验证与恢复中…' : '恢复档案'}</B></Actions>
  </form></Dialog>
}
