import { useEffect, useRef, type CSSProperties } from 'react'
import {
  Activity,
  GitBranch,
  ShieldCheck,
  Server,
  UsersRound,
  Layers3,
} from 'lucide-react'

const nodes = [Activity, GitBranch, ShieldCheck, Server, UsersRound, Layers3]
const points = nodes.map((Icon, i) => {
  const angle = ((i * 60 - 16) * Math.PI) / 180
  return {
    Icon,
    x: 300 + Math.cos(angle) * 246,
    y: 300 + Math.sin(angle) * 191,
    z: Math.sin(angle) * 35,
  }
})
export default function OperationalCore() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scene = ref.current!
    const fine = window.matchMedia?.('(pointer:fine)').matches
    let frame = 0
    function pause() {
      scene.classList.toggle('op-paused', document.hidden)
    }
    function move(e: PointerEvent) {
      if (frame || document.hidden) return
      frame = requestAnimationFrame(() => {
        frame = 0
        scene.style.setProperty(
          '--yaw',
          (e.clientX / innerWidth - 0.5) * 12 + 'deg',
        )
        scene.style.setProperty(
          '--pitch',
          (0.5 - e.clientY / innerHeight) * 10 + 'deg',
        )
      })
    }
    pause()
    document.addEventListener('visibilitychange', pause)
    if (fine) window.addEventListener('pointermove', move, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pause)
      window.removeEventListener('pointermove', move)
    }
  }, [])
  return (
    <div className="op-space" ref={ref}>
      <div className="op-rig">
        <svg viewBox="0 0 600 600" fill="none" className="op-network">
          <circle cx="300" cy="300" r="283" strokeDasharray="1 10" />
          <circle cx="300" cy="300" r="273" strokeDasharray="42 101" />
          {points.map(({ x, y }, i) => (
            <g key={i}>
              <path
                d={`M300 300 Q${(300 + x) / 2 + 36} ${(300 + y) / 2 - 32} ${x} ${y}`}
                pathLength="100"
              />
              <path
                className="op-packet"
                style={{ animationDelay: -i * 0.37 + 's' }}
                d={`M300 300 Q${(300 + x) / 2 + 36} ${(300 + y) / 2 - 32} ${x} ${y}`}
                pathLength="100"
              />
            </g>
          ))}
        </svg>
        {[0, 1, 2].map((i) => (
          <div key={i} className={'op-orbit orbit-' + i}>
            <span />
          </div>
        ))}
        {[0, 1, 2].map((i) => (
          <div key={i} className={'op-pane pane-' + i} />
        ))}
        {points.map(({ Icon, x, y, z }, i) => (
          <div
            className="op-node"
            key={i}
            style={{
              left: x / 6 + '%',
              top: y / 6 + '%',
              transform: 'translate(-50%,-50%) translateZ(' + z + 'px)',
              animationDelay: i * 40 + 'ms',
            }}
          >
            <Icon strokeWidth={1.65} />
          </div>
        ))}
        {Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            className="op-dust"
            style={
              {
                '--a': i * 137 + 'deg',
                '--r': 9 + (i % 8) * 1.8 + 'em',
                animationDelay: -i * 0.27 + 's',
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  )
}
