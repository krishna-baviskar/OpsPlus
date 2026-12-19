import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
export const targets = {
  P1: [5, 60],
  P2: [15, 240],
  P3: [60, 1440],
  P4: [240, 4320],
} as const
export function clock(due: number, now: number, end?: number) {
  const left = due - (end ?? now)
  return left < 0
    ? 'Breached'
    : end !== undefined
      ? 'Met'
      : left <= due * 0.2
        ? 'At risk'
        : 'On track'
}
export function useVisible() {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, set] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => set(!!e?.isIntersecting))
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return { ref, visible }
}
export function usePlayer(last: number, start = 0, delay = 2400) {
  const { ref, visible } = useVisible()
  const [step, go] = useState(start),
    [playing, play] = useState(false),
    [speed, setSpeed] = useState(1)
  useEffect(() => {
    if (!visible || !playing || step >= last) return
    const timer = setTimeout(() => {
      go(step + 1)
      if (step + 1 >= last) play(false)
    }, delay / speed)
    return () => clearTimeout(timer)
  }, [step, last, playing, speed, visible, delay])
  function seek(i: number) {
    play(false)
    go(Math.max(0, Math.min(last, i)))
  }
  return {
    ref,
    step,
    seek,
    playing,
    start: () => {
      go(0)
      play(true)
    },
    controls: (
      <div className="controls">
        <button onClick={() => seek(0)} aria-label="Reset">
          <RotateCcw />
        </button>
        <button
          onClick={() => seek(step - 1)}
          disabled={!step}
          aria-label="Previous step"
        >
          <ChevronLeft />
        </button>
        <button
          className="violet"
          onClick={() => {
            if (step >= last) go(0)
            play(!playing)
          }}
        >
          {playing ? <Pause /> : <Play />}
          {playing ? 'Pause' : step >= last ? 'Replay' : 'Play'}
        </button>
        <button
          onClick={() => seek(step + 1)}
          disabled={step >= last}
          aria-label="Next step"
        >
          <ChevronRight />
        </button>
        <small>
          {step + 1} / {last + 1}
        </small>
        <select
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => setSpeed(+e.target.value)}
        >
          {[0.5, 1, 2, 4].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
    ),
  }
}
export function Choices({
  names,
  value,
  onChange,
  label,
}: {
  names: readonly string[]
  value: number
  onChange: (i: number) => void
  label: string
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {names.map((name, i) => (
        <button
          key={name}
          aria-pressed={value === i}
          onClick={() => onChange(i)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
export function Panel({
  id,
  kicker,
  title,
  intro,
  children,
}: {
  id: string
  kicker: string
  title: string
  intro: string
  children: ReactNode
}) {
  return (
    <section id={id} className="exhibit">
      <div className="caption">
        <span className="eyebrow">{kicker}</span>
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>
      <div className="glass">{children}</div>
    </section>
  )
}
export function Flow({
  steps,
  initial = 0,
}: {
  steps: string[]
  initial?: number
}) {
  const p = usePlayer(steps.length - 1, initial)
  return (
    <div ref={p.ref}>
      <ol className="flow">
        {steps.map((name, i) => (
          <li key={i}>
            <button
              aria-current={i === p.step ? 'step' : undefined}
              data-past={i < p.step}
              onClick={() => p.seek(i)}
            >
              <b>{String(i + 1).padStart(2, '0')}</b>
              {name}
            </button>
          </li>
        ))}
      </ol>
      {p.controls}
    </div>
  )
}
export function Switcher({
  options,
  label,
  children,
}: {
  options: readonly string[]
  label: string
  children: (i: number) => ReactNode
}) {
  const [i, set] = useState(0)
  return (
    <>
      <Choices names={options} label={label} value={i} onChange={set} />
      <div className="enter" key={i}>
        {children(i)}
      </div>
    </>
  )
}
export function Wave({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1)
  const points = values.map((n, i) => [
    (i * 480) / (values.length - 1),
    113 - (100 * n) / max,
  ])
  const line = points
    .map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y)
    .join(' ')
  return (
    <svg viewBox="0 0 480 120" role="img" aria-label={label} className="wave">
      <path
        d="M0 13H480 M0 46H480 M0 80H480 M0 113H480"
        stroke="currentColor"
        opacity=".14"
        strokeDasharray="3 4"
      />
      <path d={line + ' L480 120H0Z'} fill="currentColor" opacity=".09" />
      <path
        key={line}
        className="trace"
        pathLength="1"
        d={line}
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="476" cy={points.at(-1)?.[1]} r="4" fill="currentColor" />
    </svg>
  )
}
