import { timeText, useClock } from './clock'

export default function ScreenClock({ className, seconds = false }) {
  const now = useClock()
  return <time className={className}>{timeText(now, seconds)}</time>
}
