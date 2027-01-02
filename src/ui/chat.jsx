import { useEffect, useRef, useState } from 'preact/hooks'
import { I } from '../art.jsx'
import { answer, audit, buildContext, general, needsAi, NEEDS_AI, redact, unmark, URGENT, urgent } from '../lib/logic.js'
import { chat as ask } from '../lib/ai.js'
import { app, B, Hint, Icon, today } from './base.jsx'

export function Chat({ filter }) {
  const { rows, doc, p, cats, open, ai } = app()
  const [log, setLog] = useState([]), [q, write] = useState(''), [scope, choose] = useState(filter), [busy, wait] = useState(false), [cloud, useCloud] = useState(!!ai)
  const thread = useRef(), run = useRef()
  useEffect(() => () => run.current?.abort(), [])
  useEffect(() => { const t = thread.current; if (t) t.scrollTop = t.scrollHeight }, [log, busy])
  const pool = scope ? rows.filter(r => r.id === scope) : rows

  async function send(input) {
    const question = input.trim().slice(0, 1000)
    if (!question || busy) return
    write('')
    const base = [...log, { user: question }], put = m => setLog([...base, m]), smart = cloud && ai
    const other = doc.people.find(m => m.id !== p.id && m.name.length > 1 && question.includes(m.name) && !p.name.includes(m.name))
    if (urgent(question)) { const m = { text: URGENT, urgent: true }; base.push(m); if (!smart) return setLog([...base, { text: NEEDS_AI, need: true }]) }
    if (other) return put({ text: `当前仅查看${p.name}的档案。如需查询${other.name}，请先在上方切换家人。` })
    const local = () => answer(question, pool, doc.custom)
    if (!smart) return needsAi(question) ? setLog([...base, { text: NEEDS_AI, need: true }, ...(pool.length ? [local()] : [])]) : put(local())

    wait(true); put({ text: '', ai: true, live: true })
    const { signal } = run.current = new AbortController()
    let got = ''
    try {
      const turns = log.filter(m => m.user || (m.ai && !m.stopped)), last = turns.findLast(m => m.user)?.user || ''
      const context = buildContext(pool, question.length < 14 ? question + ' ' + last : question, cats).text
      const history = []
      for (const m of turns) history.push({ role: m.user ? 'user' : 'assistant', content: m.user || unmark(m.text) })
      while (history.at(-1)?.role === 'user') history.pop()
      const web = general(question), r = await ask(ai.code, { question: redact(question), context, history, web, person: p.name, today: today() }, t => { got = t; put({ text: t, ai: true, live: true }) }, signal)
      got = r.text
      const chk = audit(got, context, [question, ...history.map(h => h.content)].join(' '), pool.length, web)
      put({ text: got, ai: true, refs: chk.refs.map(i => pool[i].id), sources: r.sources, web, odd: chk.odd, uncited: chk.uncited, ids: pool.map(r => r.id) })
    } catch (e) {
      if (signal.aborted) put({ text: got ? got + '\n（已停止）' : '已停止回答。', ai: true, stopped: true, ids: pool.map(r => r.id) })
      else setLog([...base, { text: e.message + '以下改为本机检索结果。', warn: true }, local()])
    } finally { wait(false) }
  }

  // Turns [R2] into a tappable source.
  const cite = m => m.text.split(/(\[R\d+(?:[,，、]\s*R\d+)*\]|\[ref_\d+\])/).map(s => {
    const w = s.match(/^\[ref_(\d+)\]$/), from = w && m.sources?.find(x => x.n === +w[1])
    if (w) return from && <a class="cite web" href={from.url} target="_blank" rel="noopener noreferrer" title={from.title} aria-label={'网上资料：' + from.title}>网{w[1]}</a>
    if (!/^\[R\d/.test(s)) return s
    return [...s.matchAll(/R(\d+)/g)].map(x => {
      const r = rows.find(r => r.id === m.ids?.[x[1] - 1])
      return r && <button class="cite" title={r.date + ' ' + r.title} aria-label={'来源：' + r.date + ' ' + r.title} onClick={() => open('detail', { id: r.id })}>{x[1]}</button>
    })
  })
  const labelOf = m => m.warn ? '提示' : m.urgent ? '紧急情况' : m.ai ? m.web ? '安安 · AI 回答，不能代替医生诊断' : '安安 · AI 回答，请核对原文' : '安安 · 档案检索'

  return <div class="card chat">
    <div class="split wrap chatbar">
      <div class="row"><span class="spark"><I n="Sparkles" s={25} /></span><div><h2>安安 · 健康助手</h2><small>{cloud && ai ? 'AI 问答' : '本机档案检索'} · 结合{p.name}的记录</small></div></div>
      <div class="row">
        <select aria-label="选择问答范围" disabled={busy} value={scope} onChange={e => { choose(e.target.value); setLog([]) }}><option value="">全部记录</option>{rows.map(r => <option value={r.id}>{r.date} {r.title}</option>)}</select>
        <B i={cloud && ai ? 'Sparkles' : 'ShieldCheck'} disabled={busy} onClick={() => ai ? useCloud(!cloud) : open('settings')} aria-label={cloud && ai ? '当前为 AI 问答，点击改为仅本机' : '当前为仅本机，点击使用 AI'}>{cloud && ai ? 'AI 问答' : '仅本机'}</B>
        <Icon i="RotateCcw" label="清空对话" disabled={busy} onClick={() => setLog([])} />
      </div>
    </div>
    {!ai && <div class="config row wrap split"><span class="grow">现在只能按关键词查找原文。开启 AI 后，安安能读懂问题、连续追问、逐项对比报告，并标出每句话的来源。</span><B c="primary" i="Sparkles" onClick={() => open('settings')}>开启 AI</B></div>}
    <div class="thread" ref={thread} aria-live={busy ? 'off' : 'polite'}>
      {!log.length ? <div class="welcome stack"><I n="Sparkles" s={38} /><h2>想问什么都可以</h2><p>{ai && cloud ? `哪里不舒服、指标什么意思、药怎么吃、挂什么科，都可以问。我也会结合${p.name}的报告和医生的话来回答。` : '我可以查找检查结果、对照两次报告，或帮你回顾医生的嘱咐。'}</p>
        <div class="prompts">{(ai && cloud ? ['最近总是头晕，可能是什么原因？', '贫血平时吃什么好？', '感冒药和降压药能一起吃吗？', '哪些项目有异常标记？', '对比最近两次血常规', '复诊时可以问医生什么？'] : ['最近做了哪些检查？', '上次医生说了什么？', '哪些项目有异常标记？', '对比最近两次血常规', '复诊时可以问医生什么？']).map(s => <button onClick={() => send(s)}>{s}</button>)}</div></div>
        : log.map(m => m.user ? <p class="question">{m.user}</p> : <div class={'reply stack sm' + (m.urgent ? ' urgent' : '')}>
          <b class="row"><I n={m.warn || m.urgent ? 'TriangleAlert' : 'Sparkles'} s={16} />{labelOf(m)}</b>
          {m.live && !m.text ? <p class="typing">正在查资料…</p> : <p class="pre">{m.ai ? cite(m) : m.text}</p>}
          {m.odd?.length > 0 && <Hint warn>这些数字不在档案原文里，可能是计算得出或有误，请核对：{m.odd.slice(0, 8).join('、')}</Hint>}
          {m.uncited && <Hint warn>这段回答没有标出档案来源，请不要当作档案记录。</Hint>}
          {m.need && <B c="primary" i="Sparkles" onClick={() => ai ? useCloud(true) : open('settings')}>开启 AI</B>}
          {m.sources?.map(s => <a class="btn plain link source" href={s.url} target="_blank" rel="noopener noreferrer">网{s.n} · {s.site || new URL(s.url).host} · {s.title}</a>)}
          {m.refs?.map(id => { const r = rows.find(x => x.id === id); return r && <B c="plain link" i="FileText" s={16} onClick={() => open('detail', { id })}>{m.ai && m.ids.indexOf(id) + 1 + ' · '}{r.date} · {r.title}</B> })}
        </div>)}
    </div>
    <form class="row ask" onSubmit={e => { e.preventDefault(); send(q) }}>
      <input value={q} maxLength={1000} onInput={e => write(e.target.value)} placeholder="输入问题，如「最近总头晕怎么办？」" aria-label="输入问题" />
      {busy ? <B i="Square" s={16} onClick={() => run.current.abort()} aria-label="停止">停止</B> : <B type="submit" i="SendHorizontal" c="primary" disabled={!q.trim()} aria-label="发送">发送</B>}
    </form>
    <small class="center caution">助手可能出错，不能代替医生诊断，改药停药请先问医生。紧急情况请立即拨打 120。</small>
  </div>
}
