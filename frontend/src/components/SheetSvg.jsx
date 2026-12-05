// Draws sheet pages (from lib/sheet.js) as SVG. Units are millimetres, so printing is exact.
const FONT = "system-ui, 'Segoe UI', Roboto, Arial, sans-serif"

function SheetEls({ layout, page }) {
  return (
    <>
      <rect x="0" y="0" width={layout.w} height={layout.h} fill="#FFFFFF" />
      {page.els.map((e, i) => {
        if (e.t === 'rect') return <rect key={i} x={e.x} y={e.y} width={e.w} height={e.h} fill={e.fill || 'none'} stroke={e.stroke} strokeWidth={e.sw} />
        if (e.t === 'circle') return <circle key={i} cx={e.x} cy={e.y} r={e.r} fill={e.fill || 'none'} stroke={e.stroke} strokeWidth={e.sw} />
        if (e.t === 'line') return <line key={i} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke={e.stroke} strokeWidth={e.sw} strokeDasharray={e.dash} />
        if (e.t === 'image') return <image key={i} x={e.x} y={e.y} width={e.w} height={e.h} href={e.href} preserveAspectRatio="xMidYMid meet" />
        return (
          <text key={i} x={e.x} y={e.y} fontSize={e.size} fill={e.fill} textAnchor={e.anchor || 'start'}
                fontWeight={e.bold ? 700 : 400} fontStyle={e.italic ? 'italic' : 'normal'}>{e.text}</text>
        )
      })}
    </>
  )
}

// One sheet page.
export default function SheetSvg({ layout, page, style, className, mm = false, label }) {
  const { w, h } = layout
  const size = mm ? { width: `${w}mm`, height: `${h}mm` } : { width: '100%', height: 'auto' }
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} className={className} style={{ ...size, ...style }}
         fontFamily={FONT} role="img" aria-label={label || `Answer sheet page ${page.n}`}>
      <SheetEls layout={layout} page={page} />
    </svg>
  )
}

// One physical page: 1, 2 or 4 sheets shrunk into cells, with dashed cut lines (geo from pageGeometry).
export function PageSvg({ layout, group, geo, style, className, mm = false, label }) {
  const size = mm ? { width: `${geo.pageW}mm`, height: `${geo.pageH}mm` } : { width: '100%', height: 'auto' }
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${geo.pageW} ${geo.pageH}`} className={className} style={{ ...size, ...style }}
         fontFamily={FONT} role="img" aria-label={label || 'Printed page'}>
      <rect x="0" y="0" width={geo.pageW} height={geo.pageH} fill="#FFFFFF" />
      {group.map((pg, i) => {
        const c = geo.cells[i]
        return <g key={i} transform={`translate(${c.x} ${c.y}) scale(${c.s})`}><SheetEls layout={layout} page={pg} /></g>
      })}
      {geo.cuts.map((l, i) => <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#999999" strokeWidth="0.25" strokeDasharray="2 1.5" />)}
    </svg>
  )
}
