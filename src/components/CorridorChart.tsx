import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { fmtNum, fmtShortDate } from '../lib/format'

function TooltipBox({ active, payload }: any) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div
      style={{
        background: '#202b34',
        border: '1px solid #2b363f',
        borderRadius: 10,
        padding: '8px 12px',
        fontSize: 12
      }}
    >
      <div style={{ color: '#87929a' }}>{p.label}</div>
      <div style={{ fontWeight: 700, fontSize: 14 }}>
        {fmtNum(p.value)} {p.unit}
      </div>
    </div>
  )
}

export default function CorridorChart({
  data,
  min,
  max,
  acceptMin,
  acceptMax,
  optimal,
  unit,
  height = 280
}: {
  data: { measured_at: string; value: number }[]
  min: number | null
  max: number | null
  acceptMin?: number | null
  acceptMax?: number | null
  optimal?: number | null
  unit: string
  height?: number
}) {
  const points = data.map((d) => ({
    t: new Date(d.measured_at).getTime(),
    label: fmtShortDate(d.measured_at),
    value: d.value,
    unit
  }))
  if (points.length === 0) return <div className="empty">Noch keine Messwerte.</div>

  const values = points.map((p) => p.value)
  const bounds = [min, max, acceptMin, acceptMax, optimal].filter((x): x is number => x != null)
  const lo = Math.min(...values, ...bounds)
  const hi = Math.max(...values, ...bounds)
  const pad = Math.max((hi - lo) * 0.12, 0.005)

  const dot = (props: any) => {
    const { cx, cy, payload } = props
    const out =
      (acceptMax != null && payload.value > acceptMax) ||
      (acceptMin != null && payload.value < acceptMin) ||
      (max != null && payload.value > max) ||
      (min != null && payload.value < min)
    return (
      <circle
        key={payload.t}
        cx={cx}
        cy={cy}
        r={out ? 4.5 : 3}
        fill={out ? '#ff9391' : '#8ed5ff'}
        stroke="#09151c"
        strokeWidth={1.5}
      />
    )
  }

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 10, right: 14, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#27323a" strokeDasharray="3 6" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={['dataMin', 'dataMax']}
            scale="time"
            tickFormatter={(t) => fmtShortDate(new Date(t).toISOString())}
            stroke="#87929a"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[lo - pad, hi + pad]}
            stroke="#87929a"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={46}
            tickFormatter={(v: number) => fmtNum(v, 1)}
          />
          {acceptMin != null && min != null && (
            <ReferenceArea y1={acceptMin} y2={min} fill="#f5c76a" fillOpacity={0.07} />
          )}
          {acceptMax != null && max != null && (
            <ReferenceArea y1={max} y2={acceptMax} fill="#f5c76a" fillOpacity={0.07} />
          )}
          {min != null && max != null && <ReferenceArea y1={min} y2={max} fill="#45dfa4" fillOpacity={0.1} />}
          {min != null && <ReferenceLine y={min} stroke="#45dfa4" strokeOpacity={0.5} strokeDasharray="4 4" />}
          {max != null && <ReferenceLine y={max} stroke="#45dfa4" strokeOpacity={0.5} strokeDasharray="4 4" />}
          {optimal != null && <ReferenceLine y={optimal} stroke="#8ed5ff" strokeOpacity={0.35} strokeDasharray="2 6" />}
          <Tooltip content={<TooltipBox />} />
          <Line
            type="monotone"
            dataKey="value"
            stroke="#8ed5ff"
            strokeWidth={2.4}
            dot={dot}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
