import { useEffect, useRef, useState } from 'preact/hooks'
import { Avatar, Empty, I, Med } from '../art.jsx'
import { analyze, classify, content, dateOf, hospital, itemsOf, parseItems, positive, state, words } from '../lib/logic.js'
import { extract, pdfDoc, renderPage } from '../lib/reader.js'
import { original, uid } from '../lib/vault.js'
import { Actions, app, B, Dialog, download, Field, Hint, Icon, size, today } from './base.jsx'

export function Person({ id }) {
  const { doc, save, change, close } = app(), [p, set] = useState(doc.people.find(m => m.id === id) || { id: uid(), name: '', avatar: doc.people.length % 6 }), [error, err] = useState('')
  return <Dialog title={id ? '编辑家人' : '添加家人'}><form onSubmit={e => {
    e.preventDefault()
    const name = p.name.trim()
    if (!name || doc.people.some(m => m.id !== id && m.name === name)) return err('请使用不同的称呼以便区分。')
    const item = { ...p, name }
    save({ ...doc, people: id ? doc.people.map(m => m.id === id ? item : m) : [...doc.people, item] }, [], [], () => { change(item.id); close() })
  }}>
    <div class="pad stack">
      <Field n="姓名或称呼"><input required placeholder="例如：外婆" maxLength={18} value={p.name} onInput={e => set({ ...p, name: e.target.value })} /></Field>
      <b>选择头像</b>
      <div class="avatars">{Array.from({ length: 6 }, (_, i) => <button type="button" aria-label={'头像 ' + (i + 1)} aria-pressed={i === p.avatar} onClick={() => set({ ...p, avatar: i })}><Avatar i={i} s={50} /></button>)}</div>
      <Field n="出生年份（选填）"><input type="number" min="1850" max={today().slice(0, 4)} placeholder="例如：1945" value={p.birth || ''} onInput={e => set({ ...p, birth: e.target.value })} /></Field>
      {error && <Hint warn>{error}</Hint>}
      {id && doc.people.length > 1 && (doc.records.some(r => r.owner === id) ? <small>请先移动或删除所有关联的记录，再移除家人。</small>
        : <B c="plain red" onClick={() => { if (confirm('确定移除 ' + p.name + '？')) { const people = doc.people.filter(x => x.id !== id); save({ ...doc, people }, [], [], () => { close(); change(people[0].id) }) } }}>移除家人</B>)}
    </div>
    <Actions><B c="primary" type="submit">{id ? '保存修改' : '添加家人'}</B></Actions>
  </form></Dialog>
}

export function Categories() {
  const { doc, save, cats } = app(), [n, set] = useState(''), dup = !n.trim() || Object.values(cats).includes(n.trim())
  return <Dialog title="管理分类"><div class="pad stack">
    <p>新分类适用于所有家人。报告文字包含分类名称时会自动匹配。</p>
    <form class="row" onSubmit={e => { e.preventDefault(); if (!dup) save({ ...doc, custom: { ...doc.custom, [uid()]: n.trim() } }, [], [], () => set('')) }}>
      <input aria-label="分类名称" placeholder="例如：心电图" required maxLength={14} value={n} onInput={e => set(e.target.value)} /><B c="primary" type="submit" disabled={dup} i="Plus">新增</B>
    </form>
    {Object.entries(doc.custom).map(([id, name]) => <div class="split"><span>{name}</span>{doc.records.some(r => r.cat === id) ? <small>使用中</small> : <B c="plain red" onClick={() => { const custom = { ...doc.custom }; delete custom[id]; save({ ...doc, custom }, [], [], () => {}) }}>移除</B>}</div>)}
    <small>内置分类会一直保留。没有关联记录的自定义分类可以移除。</small>
  </div></Dialog>
}

export function List({ rows, filter }) {
  const { open, cats } = app()
  return <div class="card list">{rows.length ? rows.map(r => <button class="record" onClick={() => open('detail', { id: r.id })}>
    <Med id={r.cat} /><div class="grow"><b>{r.title}</b><small>{cats[r.cat]}{r.hospital && ' · ' + r.hospital}{r.files.length ? ' · ' + r.files.length + ' 个附件' : ''}</small></div>
    {analyze(r).flags.length > 0 && <span class="flag">有标记</span>}<time>{r.date}</time><I n="ChevronRight" s={17} />
  </button>) : <div class="empty"><Empty /><div><b>{filter ? '没有找到匹配的记录' : '这里还没有记录'}</b><p>{filter ? '请尝试其他关键词，或调整分类。' : '上传第一份报告，或记下医生的嘱咐。'}</p></div></div>}</div>
}
function Buttons({ cat }) {
  const { open } = app()
  return <div class="row uploads"><B i="Upload" c="primary" onClick={() => open('editor', { initial: cat === 'visit' ? '' : cat })}>上传报告</B><B i="NotebookPen" c="secondary" onClick={() => open('editor', { visit: true })}>写就诊笔记</B></div>
}
export function Home() {
  const { p, rows, cats, open, go } = app(), notes = rows.filter(r => r.cat === 'visit').length
  return <>
    <section class="hero"><div class="info">
      <div class="row"><h1>{p.name}的健康档案</h1><Icon i="Pencil" s={18} label="编辑家人" onClick={() => open('person', { id: p.id })} /></div>
      <div class="summary">{p.birth && <><span>{p.birth} 年出生</span><i /></>}<span><b>{rows.length - notes}</b> 份检查报告</span><i /><span><b>{notes}</b> 篇就诊笔记</span></div>
      <Buttons />
    </div></section>
    <div class="section"><h2>检查分类</h2><B c="plain" i="Settings2" s={17} onClick={() => open('categories')}>管理分类</B></div>
    <div class="tiles">{Object.entries(cats).filter(([id]) => id !== 'visit').map(([id, name]) => <button class="tile card" onClick={() => go('all', id)}><Med id={id} /><div><b>{name}</b><small>{rows.filter(r => r.cat === id).length} 份</small></div></button>)}</div>
    <div class="section"><h2>最近记录</h2><B c="plain link" onClick={() => go('all')}>查看全部<I n="ChevronRight" s={17} /></B></div>
    <List rows={rows.slice(0, 5)} />
  </>
}
export function All({ filter }) {
  const { p, rows, cats } = app(), [q, set] = useState(''), [cat, choose] = useState(filter), [sort, toggle] = useState('desc')
  const list = rows.filter(r => (!cat || cat === r.cat) && (content(r) + cats[r.cat]).toLowerCase().includes(q.trim().toLowerCase()))
  if (sort === 'asc') list.reverse()
  return <div class="page stack">
    <div class="split wrap"><h1>{cats[cat] || '全部记录'} <small>共 {list.length} 条</small></h1><Buttons cat={cat} /></div>
    <div class="filters">
      <div class="search"><I n="Search" /><input type="search" aria-label="搜索记录" placeholder={'搜索' + p.name + '的报告、日期或嘱咐'} value={q} onInput={e => set(e.target.value)} /></div>
      <select aria-label="检查分类" value={cat} onChange={e => choose(e.target.value)}><option value="">全部分类</option>{Object.entries(cats).map(([k, n]) => <option value={k}>{n}</option>)}</select>
      <select aria-label="日期顺序" value={sort} onChange={e => toggle(e.target.value)}><option value="desc">最新在前</option><option value="asc">最早在前</option></select>
    </div>
    <List rows={list} filter={cat || q} />
    {(cat || q) && <B c="plain link" onClick={() => { choose(''); set('') }}>清除筛选</B>}
  </div>
}

function Status({ it }) {
  const s = state(it)
  return <>{s && <span class={'mark ' + s}>{s === 'high' ? '↑ ' : s === 'low' ? '↓ ' : ''}{s === 'abnormal' ? '异常标记' : words[s]}</span>}{it.check && <span class="mark check" title={it.check}>待核对</span>}</>
}
function Items({ items, edit }) {
  if (!items.length && !edit) return null
  const set = (i, k, v) => { const next = items.map((it, n) => n === i ? { ...it, [k]: v, flag: k === 'value' || k === 'range' ? '' : it.flag, check: '', unsure: undefined } : it); edit(next) }
  const inp = (it, i, k, label) => <input aria-label={`${it.name || '第 ' + (i + 1) + ' 行'} ${label}`} placeholder={label} maxLength={80} value={it[k]} onInput={e => set(i, k, e.target.value)} />
  const todo = items.filter(i => i.check).length
  return <div class="labs">
    <div class="split"><b>化验项目 · {items.length} 项</b>{todo > 0 && <span class="mark check">{todo} 项待核对</span>}</div>
    <div class="labrow head" aria-hidden="true"><span>项目</span><span>结果</span><span>单位</span><span>参考区间</span><span /></div>
    {items.map((it, i) => <div class={'labrow' + (it.check ? ' todo' : '')}>
      {edit ? <>{inp(it, i, 'name', '项目')}{inp(it, i, 'value', '结果')}{inp(it, i, 'unit', '单位')}{inp(it, i, 'range', '参考区间')}<span class="end"><Status it={it} /><Icon i="X" s={16} label={'删除 ' + it.name} onClick={() => edit(items.filter((_, n) => n !== i))} /></span></>
        : <><span>{it.name}{it.code && <small>{it.code}</small>}</span><span class={'val ' + state(it)}>{it.value}</span><span>{it.unit}</span><span>{it.range}</span><span class="end"><Status it={it} /></span></>}
      {it.check && <small class="why">{it.check}</small>}
    </div>)}
    {edit && <div class="split wrap"><B c="plain link" i="Plus" s={16} onClick={() => edit([...items, { name: '', code: '', value: '', unit: '', range: '', flag: '', check: '' }])}>补一行</B>
      {todo > 0 && <B c="plain link" i="Check" s={16} onClick={() => edit(items.map(i => ({ ...i, check: '', unsure: undefined })))}>已对照原件，全部无误</B>}</div>}
  </div>
}
function Summary({ r }) {
  const a = analyze(r), items = itemsOf(r)
  if (!a.summary && !a.flags.length) return null
  return <div class="report stack sm">
    {a.summary && <><b class="row"><I n="ScanText" />{a.focus ? '报告要点摘录' : '报告文字摘录'}</b><p class="pre">{a.summary}</p></>}
    {a.flags.length > 0 && <><b>待核对标记 · {a.flags.length} 项</b>{!items.length ? a.flags.map(s => <p class="flag">{s}</p>) : <p>{items.filter(i => state(i) || positive(i)).map(i => i.name + (positive(i) ? '阳性' : words[state(i)])).join('、')}</p>}</>}
    <small>自动提取可能出错或遗漏。仅按原文标记及同一行的参考区间提示，请核对原件，不可用于诊断。</small>
  </div>
}

const OK = /\.(jpe?g|png|webp|heic|heif|pdf|txt|dcm|bmp|avif|tif{1,2})$/i
export function Editor({ id, visit = false, initial = '' }) {
  const { p, doc, cats, open, close, save, ai } = app(), old = doc.records.find(r => r.id === id)
  visit ||= old?.cat === 'visit'
  const [r, set] = useState(old ? { conclusion: '', advice: '', ...old } : { id: uid(), owner: p.id, cat: visit ? 'visit' : initial || 'other', title: '', date: today(), hospital: '', text: '', note: '', conclusion: '', advice: '', files: [], warnings: [] })
  const [busy, status] = useState(''), [error, err] = useState(''), [dirty, touch] = useState(false), [cloud, useCloud] = useState(!!ai)
  const manual = useRef(new Set(old ? ['date', 'cat', 'hospital', 'title'] : initial ? ['cat'] : [])), loader = useRef(), pick = useRef(), photo = useRef()
  useEffect(() => () => loader.current?.abort(), [])
  const patch = x => { set(prev => ({ ...prev, ...x })); touch(true); err('') }
  const field = k => ({ value: r[k], onInput: e => { manual.current.add(k); patch({ [k]: e.target.value }) } })
  function suggest(text, files, got = {}) {
    const out = {}, names = files.map(f => f.name).join(' '), m = manual.current
    if (!m.has('cat')) {
      const custom = classify(text + ' ' + (got.title || ''), doc.custom), guess = classify(text, doc.custom)
      out.cat = doc.custom[custom] ? custom : got.category || (guess === 'other' ? classify(names, doc.custom) : guess)
    }
    if (!m.has('date')) out.date = got.date || dateOf(text) || dateOf(names) || today()
    if (!m.has('hospital')) out.hospital = got.hospital || hospital(text)
    if (!m.has('title') && got.title) out.title = got.title
    return out
  }
  async function run(sources, files, base) {
    loader.current = new AbortController()
    const { signal } = loader.current
    status('正在提取…')
    try {
      const src = typeof sources === 'function' ? await sources() : sources
      const out = await extract(src, { code: cloud && r.cat !== 'photo' ? ai?.code : '', signal, progress: m => { if (!signal.aborted) status(m) } })
      if (signal.aborted) return
      const text = [base.text, out.text].filter(Boolean).join('\n\n'), add = k => [...new Set([base[k], out[k]].filter(Boolean))].join('\n')
      const items = [...(base.items || []), ...out.items]
      patch({ text, conclusion: add('conclusion'), advice: add('advice'), items: items.length ? items : undefined, warnings: [...base.warnings, ...out.warnings], ...suggest(text, files, out) })
    } catch { if (!signal.aborted) patch({ warnings: ['识别未完成，请手动填写。'] }) } finally { if (!signal.aborted) status('') }
  }
  function add(src) {
    const incoming = Array.from(src || [])
    if (!incoming.length || busy) return
    for (const f of incoming) {
      if (!OK.test(f.name)) return err('请添加 PDF、常用图片、TXT 或 DICOM (.dcm) 原件。')
      if (!f.size || f.size > 52428800) return err('文件为空或超过 50 MB。')
    }
    if (r.files.length + incoming.length > 20) return err('一次检查最多添加 20 个附件。')
    const files = [...r.files, ...incoming.map(file => ({ id: uid(), file, name: file.name, type: file.type, size: file.size }))]
    patch({ files })
    run(incoming, files, r)
  }
  const again = () => confirm('重新识别会替换现有的报告文字和化验项目，医生嘱咐不受影响。继续？')
    && run(() => Promise.all(r.files.map(async f => f.file || new File([await original(f)], f.name, { type: f.type }))), r.files, { warnings: [] })
  const exit = () => { if (!dirty || confirm('放弃本次未保存的修改？')) { loader.current?.abort(); close() } }
  function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!r.files.length && !r.text.trim() && !r.note.trim() && !r.items?.length) return err('请添加附件或填写内容。')
    const adds = r.files.filter(f => f.file), files = r.files.map(({ file, ...f }) => f), removed = (old?.files || []).filter(f => !files.some(x => x.id === f.id)).map(f => f.id)
    const items = r.items?.filter(i => i.name.trim() || i.value.trim())
    const item = { ...r, items, files, updated: Date.now(), title: r.title.trim() || (r.cat === 'other' && files.length ? files[0].name.replace(/\.[^.]+$/, '') : cats[r.cat]) }
    item.a = analyze(item)   // the original app reads this field, so backups still open there
    save({ ...doc, records: [item, ...doc.records.filter(x => x.id !== r.id)] }, adds, removed, () => { close(); if (!id) open('detail', { id: r.id }) })
  }
  const auto = r.cat === 'other' && !r.files.length && !r.text && !old && !manual.current.has('cat')
  return <Dialog wide title={id ? '编辑记录' : visit ? '写就诊笔记' : '上传检查报告'} exit={exit}><form onSubmit={submit}>
    <div class="pad stack">
      <div class="pair">
        <Field n="家人"><select value={r.owner} onChange={e => patch({ owner: e.target.value })}>{doc.people.map(m => <option value={m.id}>{m.name}</option>)}</select></Field>
        {visit ? <Field n="就诊日期"><input required type="date" {...field('date')} /></Field>
          : <Field n="检查分类"><select value={r.cat} disabled={!!busy} onChange={e => { manual.current.add('cat'); patch({ cat: e.target.value }) }}>{Object.entries(cats).filter(([k]) => k !== 'visit').map(([k, n]) => <option value={k}>{k === 'other' && auto ? '自动识别' : n}</option>)}</select></Field>}
      </div>
      {!visit && <>
        <input hidden type="file" ref={pick} multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,.txt,.dcm,.avif,.bmp,.tif,.tiff" onChange={e => { add(e.target.files); e.target.value = '' }} />
        <input hidden type="file" ref={photo} accept="image/*" capture="environment" onChange={e => { add(e.target.files); e.target.value = '' }} />
        <div class="scanmode" role="group" aria-label="识别方式">
          <button type="button" disabled={!!busy} aria-pressed={cloud} onClick={() => ai ? useCloud(true) : open('settings')}><I n="Sparkles" s={18} /><span><b>AI 精读</b><small>{ai ? '表格、手写、模糊照片更准，图片会发送给 AI' : '在设置中开启后可用'}</small></span></button>
          <button type="button" disabled={!!busy} aria-pressed={!cloud} onClick={() => useCloud(false)}><I n="ShieldCheck" s={18} /><span><b>仅本机识别</b><small>图片不离开这台设备，适合清晰的打印件</small></span></button>
        </div>
        <div class="drop stack sm" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files) }}>
          {busy ? <><b role="status">{busy}</b><B c="plain link" onClick={() => { loader.current.abort(); status(''); patch({ warnings: ['已停止识别，请手动填写。'] }) }}>停止识别，手动填写</B></>
            : <><button class="dropbutton" type="button" onClick={() => pick.current.click()}><I n="CloudUpload" s={34} /><b>{r.files.length ? '继续添加同次检查的原件' : '选择文件或拖到这里'}</b></button><small>每次保存一项检查 · 照片、PDF、TXT、DICOM · 单件 ≤ 50 MB</small><B c="plain link" i="Camera" onClick={() => photo.current.click()}>拍照添加</B></>}
        </div>
        {r.files.map(f => <div class="file row"><button class="row grow" type="button" onClick={() => open('file', { f })}><I n="FileText" /><span class="grow">{f.name}</span><small>{size(f.size)}</small></button><Icon i="X" disabled={!!busy} label="移除附件" onClick={() => {
          if (r.text.trim() && !confirm('已提取的文字会保留，请手动核对和修改。继续移除附件？')) return
          const files = r.files.filter(x => x.id !== f.id); patch({ files, warnings: files.length ? r.warnings : [] })
        }} /></div>)}
        {r.files.some(f => !/\.dcm$/i.test(f.name)) && !busy && <B c="plain link" i="RotateCcw" s={16} onClick={again}>用{cloud ? ' AI 精读' : '本机识别'}重新识别原件</B>}
        {!!r.warnings.length && <Hint warn>{r.warnings.map(w => <div>{w}</div>)}</Hint>}
        {(r.text || r.files.length > 0) && !busy && <Hint>请点开附件，对照姓名、日期、数字、单位和否定词。未识别出日期时默认今天。影像与照片仅归档，不作解读。</Hint>}
      </>}
      <div class="pair">
        <Field n={visit ? '笔记标题（选填）' : '报告名称（选填）'}><input maxLength={120} placeholder={visit ? '如：呼吸科复诊' : cats[r.cat]} {...field('title')} /></Field>
        {visit ? <Field n="医院 / 科室（选填）"><input maxLength={120} {...field('hospital')} /></Field> : <Field n="检查日期"><input type="date" required disabled={!!busy} {...field('date')} /></Field>}
      </div>
      {!visit && <>
        <Field n="医院 / 科室（选填）"><input placeholder="检查机构" disabled={!!busy} maxLength={120} {...field('hospital')} /></Field>
        {!busy && (r.items?.length > 0 || r.cat === 'blood') && <Items items={r.items || []} edit={items => patch({ items })} />}
        {(r.conclusion || r.advice) && !busy && <Field n="报告结论与建议（原文）"><textarea rows={3} maxLength={8000} value={[r.conclusion, r.advice].filter(Boolean).join('\n')} onInput={e => patch({ conclusion: e.target.value, advice: '' })} /></Field>}
        <Field n="报告文字"><textarea rows={r.text ? 6 : 3} placeholder="自动识别的文字会显示在这里，也可手动输入或粘贴报告。" maxLength={1e5} value={r.text} disabled={!!busy} onInput={e => {
          const text = e.target.value, items = !r.files.length ? parseItems(text) : r.items
          patch({ text, items: items?.length ? items : undefined, ...suggest(text, r.files) })
        }} /></Field>
        {!busy && <Summary r={r} />}
      </>}
      <Field n={visit ? '医生说了什么？' : '医生嘱咐与补充说明（选填）'}><textarea rows={visit ? 7 : 3} maxLength={2e4} required={visit} placeholder="记下医生的原话、注意事项、复诊安排或想问的问题…" {...field('note')} /></Field>
      {error && <Hint warn>{error}</Hint>}
    </div>
    <Actions cancel={exit}><B type="submit" disabled={!!busy} i="Check" c="primary">{id ? '保存修改' : visit ? '保存笔记' : '确认归档'}</B></Actions>
  </form></Dialog>
}

export function Detail({ id }) {
  const { doc, save, open, go, cats, change } = app(), r = doc.records.find(x => x.id === id)
  if (!r) return null
  const p = doc.people.find(x => x.id === r.owner)
  return <Dialog title="记录详情" wide>
    <div class="pad stack">
      <div class="row"><Med id={r.cat} /><div class="grow"><h2>{r.title}</h2><small>{p.name} · {cats[r.cat]} · {r.date}</small></div></div>
      {r.hospital && <div class="row"><I n="Hospital" />{r.hospital}</div>}
      {r.files.map(f => <button class="row file" onClick={() => open('file', { f })}><I n="FileText" /><span class="grow">{f.name}</span><small>{size(f.size)}</small><I n="ChevronRight" /></button>)}
      {!!r.warnings.length && <Hint warn>{r.warnings.map(w => <div>{w}</div>)}</Hint>}
      <Summary r={r} />
      <Items items={itemsOf(r)} />
      {r.text && <details><summary>查看完整报告文字</summary><p class="pre">{r.text}</p></details>}
      {r.note ? <div class="notes"><b class="row"><I n="NotebookPen" />医生嘱咐与笔记</b><p class="pre">{r.note}</p></div> : <B c="plain link" i="Plus" onClick={() => open('editor', { id })}>补充医生嘱咐</B>}
      <B c="plain red" i="Trash2" s={16} onClick={() => { if (confirm('永久删除此记录及其全部附件？此操作无法撤销。')) save({ ...doc, records: doc.records.filter(x => x.id !== id) }, [], r.files.map(f => f.id)) }}>删除记录</B>
    </div>
    <div class="actions"><B i="Pencil" onClick={() => open('editor', { id })}>编辑记录</B><B c="primary" i="Sparkles" onClick={() => { change(r.owner); go('chat', id) }}>问助手</B></div>
  </Dialog>
}

export function FileView({ f }) {
  const [blob, set] = useState(), [error, err] = useState(''), [page, pg] = useState(1), [pdf, setPdf] = useState(), [scale, zoom] = useState(1), [txt, text] = useState(''), [url, link] = useState(''), target = useRef()
  useEffect(() => {
    let gone = false, src, reader;
    (async () => {
      try {
        const b = f.file || await original(f)
        if (gone) return
        set(b)
        if (/\.pdf$/i.test(f.name)) { reader = await pdfDoc(b); gone ? reader.destroy() : setPdf(reader) }
        else if (/\.txt$/i.test(f.name)) text(await b.slice(0, 3e5).text())
        else if (/\.dcm$/i.test(f.name)) err('DICOM 文件请下载后用专用软件查看。')
        else link(src = URL.createObjectURL(b))
      } catch { err('无法预览。请下载原件后使用相应软件打开。') }
    })()
    return () => { gone = true; if (src) URL.revokeObjectURL(src); reader?.destroy() }
  }, [])
  useEffect(() => {
    if (!pdf) return
    let active = true
    target.current.replaceChildren()
    pdf.getPage(page).then(renderPage).then(c => active && target.current.replaceChildren(c)).catch(() => active && err('此页无法预览，请下载原件。'))
    return () => { active = false }
  }, [pdf, page])
  return <Dialog title="查看原件" wide><div class="pad stack">
    <p>{f.name}</p>
    <div class="split wrap">
      {pdf && <div class="row"><Icon i="ChevronLeft" label="上一页" disabled={page === 1} onClick={() => pg(page - 1)} />{page} / {pdf.numPages}<Icon i="ChevronRight" label="下一页" disabled={page >= pdf.numPages} onClick={() => pg(page + 1)} /></div>}
      {(pdf || url) && <div class="row"><Icon i="ZoomOut" label="缩小" disabled={scale <= 1} onClick={() => zoom(scale - .5)} />{scale * 100}%<Icon i="ZoomIn" label="放大" disabled={scale >= 4} onClick={() => zoom(scale + .5)} /></div>}
      <B disabled={!blob} i="Download" onClick={() => { if (confirm('下载的原件不受档案密码保护，请妥善保管。')) download(blob, f.name) }}>下载原件</B>
    </div>
    {error ? <Hint warn>{error}</Hint> : txt ? <p class="pre">{txt}</p> : <div class="preview"><div ref={target} style={{ width: scale * 100 + '%' }}>{url && <img alt="原件" src={url} onError={() => err('该格式无法预览，请下载原件。')} />}</div></div>}
  </div></Dialog>
}
