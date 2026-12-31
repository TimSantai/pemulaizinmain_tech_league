import { Link } from 'react-router-dom'
import type { Theme } from '../hooks/useTheme'
import { buttonStyles } from '../lib/buttonStyles'

const capabilities = [
  {
    title: 'Self-Healing Data Treatment',
    description:
      'Common gaps and format differences are normalized before review, with changes kept visible against the original record.',
    className: 'capability capability--lead',
  },
  {
    title: 'Zero-Hallucination Math',
    description:
      'Financial values come from explicit calculations. Inputs and assumptions stay available for inspection.',
    className: 'capability capability--math',
  },
  {
    title: 'Causal Diagnostics',
    description:
      'Trace a change back to the transaction categories and records that contributed to it.',
    className: 'capability capability--diagnostics',
  },
  {
    title: 'HITL Approval Gate',
    description:
      'Actions that require a person remain pending until an authorized reviewer decides.',
    className: 'capability capability--approval',
  },
  {
    title: 'Glass-Box Trace',
    description:
      'Review agent steps, tool activity, and outcomes in a readable run history.',
    className: 'capability capability--trace',
  },
]

interface LandingPageProps {
  theme: Theme
  toggleTheme: () => void
}

export function LandingPage({ theme, toggleTheme }: LandingPageProps) {
  const nextTheme = theme === 'light' ? 'dark' : 'light'

  return (
    <div className="landing">
      <header className="landing__header">
        <Link aria-label="PERLICA home" className="wordmark" to="/">
          PERLICA
        </Link>
        <nav aria-label="Main navigation" className="landing__nav">
          <a href="#capabilities">Capabilities</a>
          <Link to="/login">Sign in</Link>
          <button
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={theme === 'dark'}
            className="landing__theme"
            onClick={toggleTheme}
            type="button"
          >
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
        </nav>
      </header>

      <main>
        <section aria-labelledby="landing-title" className="landing-hero">
          <div className="landing-hero__copy">
            <p className="landing-hero__context">Finance operations for Indonesian MSMEs</p>
            <h1 id="landing-title">Financial decisions, with the trail intact.</h1>
            <p className="landing-hero__description">
              PERLICA helps teams review transaction data, understand changes, and keep
              consequential actions under human control.
            </p>
            <div className="landing-hero__actions">
              <Link className={buttonStyles('primary')} to="/overview">
                Review the workspace
              </Link>
              <Link className={buttonStyles('secondary')} to="/login">
                Sign in to PERLICA
              </Link>
            </div>
          </div>
          <div aria-label="PERLICA review sequence" className="review-sequence">
            <p className="review-sequence__heading">A reviewable path</p>
            <ol>
              <li>
                <span className="review-sequence__marker" />
                <span>Source records</span>
                <span className="review-sequence__note">Kept in view</span>
              </li>
              <li>
                <span className="review-sequence__marker" />
                <span>Checked calculations</span>
                <span className="review-sequence__note">Inputs shown</span>
              </li>
              <li>
                <span className="review-sequence__marker review-sequence__marker--approval" />
                <span>Human decision</span>
                <span className="review-sequence__note">Before action</span>
              </li>
              <li>
                <span className="review-sequence__marker" />
                <span>Recorded outcome</span>
                <span className="review-sequence__note">Trace retained</span>
              </li>
            </ol>
            <p className="review-sequence__footnote">
              Review is part of the workflow, not a report added later.
            </p>
          </div>
        </section>

        <section aria-labelledby="capabilities-title" className="capabilities" id="capabilities">
          <div className="capabilities__intro">
            <p className="section-kicker">What PERLICA does</p>
            <h2 id="capabilities-title">Useful automation stays accountable.</h2>
          </div>
          <div className="capabilities__list">
            {capabilities.map(({ title, description, className }) => (
              <article className={className} key={title}>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing__footer">
        <span className="wordmark wordmark--small">PERLICA</span>
        <span>Operational finance, built for careful review.</span>
      </footer>
    </div>
  )
}
