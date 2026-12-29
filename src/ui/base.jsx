import { createContext } from 'preact'
import { useContext, useEffect, useRef, useState } from 'preact/hooks'
import { I, Logo } from '../art.jsx'

export const Ctx = createContext(null)
export const app = () => useContext(Ctx)
export const today = () => { const d = new Date(); return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
export const size = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
export function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4)
}
export const B = ({ i, c = '', s = 19, children, ...p }) => <button type="button" class={'btn ' + c} {...p}>{i && <I n={i} s={s} />}{children}</button>
export const Icon = ({ i, label, s = 20, ...p }) => <button type="button" title={label} aria-label={label} class="icon" {...p}><I n={i} s={s} /></button>
export const Field = ({ n, children }) => <label class="field">{n}{children}</label>
export const Hint = ({ children, warn }) => <div class={'hint ' + (warn ? 'warn' : '')}><I n={warn ? 'TriangleAlert' : 'Info'} s={18} /><div>{children}</div></div>

export function Dialog({ title, children, wide, exit, disabled = false }) {
  const { close } = app(), el = useRef(), cancel = exit || close
  useEffect(() => { const d = el.current; d.showModal(); d.querySelector('button')?.focus({ preventScroll: true }); return () => d.close() }, [])
  return <dialog ref={el} aria-label={title} class={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); if (!disabled) cancel() }}>
    <div class="dlg"><h2>{title}</h2><Icon i="X" label="关闭" disabled={disabled} onClick={cancel} /></div>{children}
  </dialog>
}
export function Actions({ cancel, children, disabled }) {
  const { close } = app()
  return <div class="actions"><B disabled={disabled} onClick={cancel || close}>取消</B>{children}</div>
}
export function Password({ create, n = '档案密码', value, set }) {
  const [see, show] = useState(false)
  return <Field n={n}><div class="password"><input type={see ? 'text' : 'password'} placeholder={create ? '至少 8 个字符' : '输入档案密码'} required minLength={8} maxLength={256} autoComplete={create ? 'new-password' : 'current-password'} value={value} onInput={e => set(e.target.value)} /><Icon i={see ? 'EyeOff' : 'Eye'} label={see ? '隐藏密码' : '显示密码'} onClick={() => show(!see)} /></div></Field>
}
export function Gate({ create, submit, cancel }) {
  const [pw, set] = useState(''), [again, confirm] = useState(''), [busy, wait] = useState(false), [error, err] = useState('')
  const form = <form onSubmit={async e => {
    e.preventDefault()
    if (busy) return
    if (create && pw !== again) return err('两次输入的密码不同。')
    wait(true)
    try { await submit(pw) } catch (e) { err(e.message); wait(false) }
  }}>
    <div class="pad stack">
      {create ? <><p>第一次保存时，请为家人的档案设置一个密码。下次打开和恢复备份时都需要它。</p><Hint warn>密码无法找回。资料仅存此浏览器，请妥善保管密码并定期导出加密备份。</Hint></>
        : <div class="center"><Logo /><h2>解锁家庭健康档案</h2></div>}
      <Password create={create} value={pw} set={set} />
      {create && <Password create n="再次输入密码" value={again} set={confirm} />}
      {error && <Hint warn>{error}</Hint>}
      {!create && <B type="submit" i="LockKeyhole" c="primary" disabled={busy}>{busy ? '正在解锁…' : '解锁档案'}</B>}
    </div>
    {create && <Actions cancel={cancel} disabled={busy}><B c="primary" type="submit" i="LockKeyhole" disabled={busy}>{busy ? '正在保存…' : '加密并保存'}</B></Actions>}
  </form>
  return create ? <Dialog title="设置档案密码" exit={cancel} disabled={busy}>{form}</Dialog>
    : <div class="lock card">{form}<small>密码无法找回。请保留原始病历与加密备份。</small></div>
}
