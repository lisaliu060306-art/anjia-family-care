// Just enough of a renderer to write Preact SVG components to files.
import { h } from 'preact'
export { h }
const camel = /^(viewBox)$/
function str(v) {
  if (v == null || v === false || v === true) return ''
  if (Array.isArray(v)) return v.map(str).join('')
  if (typeof v !== 'object') return String(v)
  const { type, props = {} } = v, { children, style, ...a } = props
  if (typeof type === 'function') return type === h.Fragment || !type.name ? str(children) || str(type(props)) : str(type(props))
  const css = style && Object.entries(style).map(([k, x]) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ':' + x).join(';')
  const at = Object.entries({ ...a, ...(css && { style: css }) }).filter(([k, x]) => x != null && x !== false && !/^aria|^class|^key$/.test(k)).map(([k, x]) => ` ${camel.test(k) ? k : k}="${x}"`).join('')
  return `<${type}${at}>${str(children)}</${type}>`
}
export function render(el, color) {
  let s = str(el)
  s = s.slice(s.indexOf('<svg'), s.lastIndexOf('</svg>') + 6)   // drops the coloured tile around category art
  return s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, color)
}
