import { render, h } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import './style.css'
import { Avatar, I, Logo } from './art.jsx'
import { types } from './lib/logic.js'
import * as vault from './lib/vault.js'
import { B, Ctx, Dialog, Gate, Hint, Icon } from './ui/base.jsx'
import { All, Categories, Detail, Editor, FileView, Home, Person } from './ui/records.jsx'
import { Chat } from './ui/chat.jsx'
import { Install, Restore, Settings } from './ui/settings.jsx'

const panels = { person: Person, editor: Editor, categories: Categories, settings: Settings, install: Install, restore: Restore, detail: Detail, file: FileView }

function App() {
  const [doc, update] = useState({ version: 1, people: [{ id: 'grandpa', name: '爷爷', avatar: 0 }, { id: 'grandma', name: '奶奶', avatar: 1 }], custom: {}, records: [] })
  const [phase, setPhase] = useState('loading'), [pid, choose] = useState('grandpa'), [page, nav] = useState({ key: 'home', filter: '', v: 0 })
  const [dialogs, stack] = useState([]), [gate, setGate] = useState(null), [ready, offline] = useState(false), [oops, failed] = useState(''), [saving, wait] = useState(false)
  const stored = phase === 'open', p = doc.people.find(m => m.id === pid) || doc.people[0], cats = { ...types, ...doc.custom, visit: '就诊笔记' }
  const rows = doc.records.filter(r => r.owner === p.id).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated)
  const ai = doc.ai?.on && doc.ai.code ? doc.ai : null

  useEffect(() => {
    if (!isSecureContext || !crypto.subtle) return setPhase('error')
    vault.exists().then(y => setPhase(y ? 'locked' : 'new')).catch(() => setPhase('error'))
    if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => offline(true)).catch(() => {})
  }, [])
  useEffect(() => {
    if (!stored) return
    let last = Date.now()
    const tick = () => { if (Date.now() - last >= 9e5 && !saving) location.reload() }, touch = () => { tick(); last = Date.now() }
    const events = ['keydown', 'pointerdown', 'scroll', 'input']
    events.forEach(n => addEventListener(n, touch, true)); document.addEventListener('visibilitychange', tick)
    const t = setInterval(tick, 15e3)
    return () => { events.forEach(n => removeEventListener(n, touch, true)); document.removeEventListener('visibilitychange', tick); clearInterval(t) }
  }, [stored, saving])
  useEffect(() => { document.body.classList.toggle('modal', !!dialogs.length || !!gate) }, [dialogs.length, gate])

  function go(key, filter = '') { stack([]); nav(o => ({ key, filter, v: o.v + 1 })); scrollTo(0, 0) }
  function change(id) { choose(id); nav(o => ({ ...o, filter: '', v: o.v + 1 })) }
  const open = (name, props = {}) => stack(o => [...o, { name, props, key: vault.uid() }]), close = () => stack(o => o.slice(0, -1))
  function restored(data) { update(data); choose(data.people[0].id); setPhase('open'); go('home') }
  async function save(next, adds = [], removed = [], done = close) {
    if (saving) return
    async function commit(pw) {
      wait(true)
      try {
        await vault.save(next, pw, adds, removed)
        update(next); setPhase('open'); setGate(null)
        if (page.key === 'chat') nav(o => ({ ...o, filter: '', v: o.v + 1 }))
        done()
      } finally { wait(false) }
    }
    if (!stored) return setGate(() => commit)
    try { await commit() } catch (e) { failed(e.name === 'QuotaExceededError' ? '存储空间不足，请先备份并检查本机容量。' : e.message) }
  }

  if (phase === 'error') return <div class="lock card">请使用 HTTPS 打开，并检查浏览器是否允许本地存储。</div>
  if (phase === 'loading') return <div class="lock card">正在打开安家…</div>
  if (phase === 'locked') return <Gate submit={async pw => restored(await vault.unlock(pw))} />
  return <Ctx.Provider value={{ doc, p, cats, rows, open, close, go, change, save, stored, restored, ready, ai }}>
    <header><div class="container top">
      <button class="brand" onClick={() => go('home')}><Logo /><span>安家</span><em>家庭健康档案</em></button>
      <nav>{[['home', 'House', '健康档案'], ['all', 'Files', '全部记录'], ['chat', 'Sparkles', 'AI 助手']].map(([k, i, name]) => <button class={page.key === k ? 'active' : ''} aria-current={page.key === k ? 'page' : undefined} onClick={() => go(k)}><I n={i} s={19} />{name}</button>)}</nav>
      <div class="row tools"><button class="install" title="添加到主屏幕" aria-label="安装应用" onClick={() => open('install')}><I n="Download" s={19} /><span>安装应用</span></button><Icon i="Settings" s={22} label="设置与备份" onClick={() => open('settings')} /></div>
    </div></header>
    <main class="container">
      <div class="split bar">
        <div class="members" role="group" aria-label="选择家人">{doc.people.map(m => <button aria-pressed={m.id === p.id} class="member" onClick={() => { if (m.id !== p.id) change(m.id) }}><Avatar i={m.avatar} /><span>{m.name}</span></button>)}<B c="add" i="Plus" s={18} onClick={() => open('person')}>添加家人</B></div>
        <B c="plain local" i="ShieldCheck" s={18} onClick={() => open('settings')}>{ai ? '本机加密 · AI 已开启' : stored ? '本机加密存储' : '资料仅存本机'}</B>
      </div>
      {page.key === 'home' ? <Home /> : page.key === 'all' ? <All key={page.v} filter={page.filter} /> : <Chat key={page.v} filter={page.filter} />}
    </main>
    <footer><I n="ShieldCheck" s={16} />仅供家庭资料整理，医疗决定请咨询医生</footer>
    {dialogs.map(d => h(panels[d.name], { ...d.props, key: d.key }))}
    {gate && <Gate create submit={gate} cancel={() => setGate(null)} />}
    {oops && <Dialog title="保存失败" exit={() => failed('')}><div class="pad"><Hint warn>{oops}</Hint></div></Dialog>}
    {saving && !gate && <Dialog title="正在加密保存" disabled><div class="pad">请稍候…</div></Dialog>}
  </Ctx.Provider>
}
render(<App />, document.getElementById('app'))
