import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Brand } from '../components/ui/Kit'
import { Choices } from './engine'
import video from '../../../../docs/opsplus-demo.mp4?url'
const images = import.meta.glob(
  '../../../../docs/screenshots/workflows/{login,dashboard,explorer,creation,investigation,verification,monitoring,notifications}.png',
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>
const gallery = [
  'login',
  'dashboard',
  'explorer',
  'creation',
  'investigation',
  'verification',
  'monitoring',
  'notifications',
]
const chapters = [
  'Overview',
  'Sign in',
  'Team access',
  'Projects & GitHub',
  'Dashboard',
  'Create & publish',
  'Investigation',
  'Independent review',
  'Mobile',
  'Monitoring',
  'SLA & notifications',
  'Recovery & closure',
]
const seconds = [0, 8, 32, 40, 80, 88, 112, 128, 144, 160, 176, 192]
const repo = 'https://github.com/krishna-baviskar/OpsPlus'
const docs = repo + '/blob/main/'
const destinations: Record<string, string> = {
  'GitHub repository': repo,
  'User handbook': docs + 'docs/handbook.md',
  Troubleshooting: docs + 'docs/troubleshooting.md',
  'Sign-in & linked accounts': docs + 'docs/oauth.md',
  'GitHub issue sync': docs + 'docs/github-bridge.md',
  'Deployment & operations': docs + 'docs/runbook.md',
  README: docs + 'README.md',
  Architecture: docs + 'docs/architecture.md',
  'Local setup': docs + 'docs/setup.md',
  'API reference': docs + 'docs/api-reference.md',
  'Demonstration guide': docs + 'docs/demonstration-guide.md',
  'Incident runbook': docs + 'docs/operations/incident-runbook.md',
  Testing: docs + 'docs/testing.md',
  'Release verification': '#quality',
  'Backup and restore': docs + 'docs/operations/backup-restore.md',
  'Known limitations': docs + 'docs/release-blockers.md',
}
const faq = [
  [
    'What is OpsPlus?',
    'An incident management and service reliability workspace that connects detection, ownership, resolution and review.',
  ],
  [
    'How are incidents detected?',
    'Scheduled checks track consecutive failures. Eligible GitHub issues and manual reports are additional sources.',
  ],
  [
    'Can I create a report manually?',
    'Administrators and engineers can enter the service, environment, description, impact and urgency.',
  ],
  [
    'How does GitHub connect?',
    'Connect repositories in project settings. The GitHub App imports issues and can publish approved changes with write permission. GitHub sign-in is separate.',
  ],
  [
    'What prevents duplicates?',
    'A repository and issue ID identify a GitHub report. Repeated monitor failures correlate with the active service incident.',
  ],
  [
    'How is priority calculated?',
    'Three impact levels and three urgency levels map to P1 through P4. The matrix above uses the application rule.',
  ],
  [
    'What happens after recovery?',
    'A recovery event records the return to health. Human resolution and review remain separate.',
  ],
  [
    'Why require independent verification?',
    'Someone other than the resolver records a test, expected result and observed outcome before closure.',
  ],
  [
    'What happens to simultaneous edits?',
    'The first matching version wins. A stale update must be reviewed against fresh data before resubmission.',
  ],
  [
    'What if the worker stops?',
    'Pending samples remain available to a replacement. A process supervisor or operator must restart the worker.',
  ],
  [
    'How do SLA deadlines work?',
    'Elapsed time starts at creation. The first human response and first resolution satisfy separate clocks. On-hold time counts.',
  ],
  [
    'Which roles are supported?',
    'Administrator, engineer, reviewer and viewer. Available actions also depend on ownership and incident status.',
  ],
  [
    'Can I explore without signing in?',
    'Yes. The public simulations use temporary data. The actual workspace requires authentication.',
  ],
  [
    'Is this live operational data?',
    'No. Examples and the local recording use synthetic records. Refreshing clears your demo edits.',
  ],
  [
    'What deployment evidence is available?',
    'Local browser and test evidence is documented. Production deployment, live webhook delivery and supervisor behavior have not been verified here.',
  ],
]
function Media() {
  const player = useRef<HTMLVideoElement>(null)
  const [index, set] = useState(1)
  const name = gallery[index]!
  return (
    <section id="recording" className="stage">
      <span className="eyebrow">Recorded walkthrough · 3 min 36 sec</span>
      <h2>Follow an incident from report to closure.</h2>
      <p>
        This silent tour uses local accounts, synthetic data and simulated
        external services.{' '}
        <a href={docs + 'docs/demo-transcript.md'}>Read the transcript</a>
      </p>
      <video
        controls
        playsInline
        preload="none"
        ref={player}
        aria-label="OpsPlus captioned product walkthrough"
        src={video}
        poster={
          Object.entries(images).find(([k]) =>
            k.endsWith('/dashboard.png'),
          )?.[1]
        }
      />
      <div className="choices">
        {chapters.map((c, i) => (
          <button
            key={c}
            onClick={() => {
              if (player.current) {
                player.current.currentTime = seconds[i]!
                void player.current.play().catch(() => {})
              }
            }}
          >
            {Math.floor(seconds[i]! / 60)}:
            {String(seconds[i]! % 60).padStart(2, '0')} {c}
          </button>
        ))}
      </div>
      <details>
        <summary>Explore eight workspace screenshots</summary>
        <Choices
          names={gallery}
          label="Screen gallery"
          value={index}
          onChange={set}
        />
        <img
          loading="lazy"
          src={
            Object.entries(images).find(([k]) =>
              k.endsWith('/' + name + '.png'),
            )?.[1]
          }
          alt={'Recorded OpsPlus ' + name + ' screen with sample data'}
        />
      </details>
    </section>
  )
}
export function Resources() {
  return (
    <>
      <Media />
      <section className="spread" id="docs">
        <div>
          <span className="eyebrow">Developer resources</span>
          <h2>Read the implementation.</h2>
          <p>
            Find a workflow, troubleshoot a problem or set up your own
            installation. The guides follow the main branch.
          </p>
        </div>
        <div className="glass directory">
          {Object.entries(destinations).map(([name, url]) => (
            <a key={name} href={url}>
              {name} ↗
            </a>
          ))}
        </div>
      </section>
      <section id="faq" className="spread">
        <h2>Frequently asked questions</h2>
        <div>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  )
}
export function Footer({ access }: { access: ReactNode }) {
  return (
    <footer className="wrap">
      <div>
        <Brand />
        <p>Detect. Automate. Resolve. Verify.</p>
      </div>
      <div>
        <strong>Product</strong>
        <a href="#product">Overview</a>
        <a href="#workflow">Incident management</a>
        <a href="#monitor">Monitoring</a>
        <a href="#sla">SLA management</a>
        <a href="#verification">Independent verification</a>
      </div>
      <div>
        <strong>Resources</strong>
        <a href="#docs">Documentation</a>
        <a href="#architecture">Architecture</a>
        <a href={destinations['API reference']}>API reference</a>
        <a href="#recording">Demonstration</a>
        <a href={repo}>GitHub</a>
      </div>
      <div>
        <strong>Application</strong>
        {access}
        <a href="#demo">Explore Demo</a>
        <a href="#faq">FAQ</a>
      </div>
      <div className="footer-legal">
        <span>OpsPlus Beta · Free to use</span>
        <nav aria-label="Legal links">
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms of Service</Link>
        </nav>
      </div>
    </footer>
  )
}
