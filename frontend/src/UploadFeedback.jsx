export default function UploadFeedback({ limits, errors = [], source }) {
  let text = 'Checking upload limit…'
  if (limits === null) text = 'Upload limit unavailable.'
  if (limits) {
    text = limits.max_upload_mb == null
      ? 'Unlimited file size in this app.'
      : `Maximum ${limits.max_upload_mb} MB per file.`
  }

  return (
    <>
      <p id={`${source}-upload-limit`} className="upload-limit">{text}</p>
      {errors.length > 0 && (
        <ul className="upload-errors" role="alert">
          {errors.map((error, index) => <li key={index}>{error}</li>)}
        </ul>
      )}
    </>
  )
}
