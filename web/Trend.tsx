import { useEffect, useRef, useState } from 'react'
import { init, use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
use([BarChart, GridComponent, SVGRenderer])
export type Point = {
  month: string
  income: string
  expense: string
  debt: string
}
export default function Trend({
  data,
  labels,
  money,
}: {
  data: Point[]
  labels: string[]
  money: (n: string) => string
}) {
  const el = useRef<HTMLDivElement>(null)
  const [index, set] = useState(5)
  const keys = ['income', 'expense', 'debt'] as const
  const colors = ['#bef640', '#ad98ff', '#ff9866']
  useEffect(() => {
    const chart = init(el.current!, undefined, { renderer: 'svg' })
    chart.setOption({
      animation: false,
      grid: { left: 4, right: 4, bottom: 28, top: 10 },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.month.slice(-2)),
        axisLabel: { color: '#ccc' },
        axisTick: { show: false },
      },
      yAxis: { type: 'value', show: false },
      series: keys.map((k, i) => ({
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: { color: colors[i], borderRadius: [3, 3, 0, 0] },
        data: data.map((d, j) => ({
          value: Number(d[k]) / 100,
          itemStyle: { opacity: index === j ? 1 : 0.5 },
        })),
      })),
    })
    chart.on('click', (p) => set(p.dataIndex))
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(el.current!)
    return () => {
      resize.disconnect()
      chart.dispose()
    }
  }, [data, index])
  return (
    <section>
      <h2>
        {labels[0]}
        <select
          aria-label={labels[0]}
          style={{ width: 'auto', padding: 6 }}
          value={index}
          onChange={(e) => set(Number(e.target.value))}
        >
          {data.map((d, i) => (
            <option value={i} key={d.month}>
              {d.month}
            </option>
          ))}
        </select>
      </h2>
      <div ref={el} style={{ height: 145 }} />
      {keys.map((key, i) => (
        <div className="flex justify-between gap-2 py-1" key={key}>
          <span style={{ color: colors[i] }}>● {labels[i + 1]}</span>
          <b>{money(data[index][key])}</b>
        </div>
      ))}
    </section>
  )
}
