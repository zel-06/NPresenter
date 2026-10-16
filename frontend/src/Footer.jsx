import { APP_NAME, CHURCH, TAGLINE, TEAM } from './brand'

const YEAR = new Date().getFullYear()

export default function Footer({ className = '' }) {
  return (
    <footer className={`foot ${className}`}>
      <span>
        © {YEAR} <strong>{TEAM}</strong>. All rights reserved.
      </span>
      <span className="foot__church">
        {APP_NAME} for {CHURCH} · <em>{TAGLINE}</em>
      </span>
    </footer>
  )
}
