import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts'

export default function Sparkline({ data, color }: { data: { value: number }[]; color: string }) {
  if (data.length < 2) return <div className="spark" />
  return (
    <div className="spark">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
