import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { api } from './api'
import { Icon } from './icons'

const LOCAL = ['localhost', '127.0.0.1', '[::1]']

export default function RemoteQR({ onClose }) {
  const [ips, setIps] = useState([])
  const [host, setHost] = useState(LOCAL.includes(window.location.hostname) ? '' : window.location.hostname)
  const [error, setError] = useState('')

  useEffect(() => {
    if (host) return
    api
      .network()
      .then(({ ips }) => {
        setIps(ips)
        if (ips.length) setHost(ips[0])
        else setError('No network address found. Connect this computer to Wi-Fi first.')
      })
      .catch(() => setError('Cannot reach the backend.'))
  }, [host])

  const port = window.location.port ? `:${window.location.port}` : ''
  const url = host ? `${window.location.protocol}//${host}${port}/remote` : ''

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet sheet--qr" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="sheet__head">
          <span className="sheet__title">
            <Icon name="phone" /> Phone remote
          </span>
          <button className="btn btn--ghost btn--icon" onClick={onClose} autoFocus aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {url ? (
          <>
            <div className="qr">
              <QRCodeSVG value={url} size={220} marginSize={2} bgColor="#ffffff" fgColor="#0a4d26" />
            </div>
            <a className="qr__url" href={url} target="_blank" rel="noreferrer">{url}</a>
            {ips.length > 1 && (
              <label className="qr__pick">
                Network
                <select value={host} onChange={(e) => setHost(e.target.value)}>
                  {ips.map((ip) => <option key={ip}>{ip}</option>)}
                </select>
              </label>
            )}
            <ol className="qr__steps">
              <li>Connect the phone to the same Wi-Fi as this computer.</li>
              <li>Scan the code with the phone camera.</li>
              <li>Swipe the preview or tap Prev / Next to change slides.</li>
            </ol>
            <p className="muted small">
              Won't load? Allow Node.js through Windows Firewall on private networks, or try the other network
              address.
            </p>
          </>
        ) : (
          <p className="muted">{error || 'Finding this computer on the network...'}</p>
        )}
      </div>
    </div>
  )
}
