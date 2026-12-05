import { memo, useLayoutEffect, useRef } from 'react'

function FittedText({ children, className = '', textClass = '', style }) {
  const frameRef = useRef(null)
  const textRef = useRef(null)
  const styleKey = JSON.stringify(style)

  useLayoutEffect(() => {
    const frame = frameRef.current
    const text = textRef.current
    let width
    let height
    const fit = () => {
      width = frame.clientWidth
      height = frame.clientHeight
      text.style.removeProperty('--fitted-size')
      if (!height || !width) return

      const fits = () => text.offsetHeight <= height && text.scrollWidth <= width
      if (fits()) return

      let min = 0
      let max = parseFloat(getComputedStyle(text).fontSize)
      while (max - min > 0.1) {
        const size = (min + max) / 2
        text.style.setProperty('--fitted-size', `${size}px`)
        if (fits()) min = size
        else max = size
      }
      text.style.setProperty('--fitted-size', `${Math.max(min, 0.1)}px`)
    }

    fit()
    const observer = new ResizeObserver(() => {
      if (frame.clientWidth !== width || frame.clientHeight !== height) fit()
    })
    observer.observe(frame)
    document.fonts?.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    }
  }, [children, className, textClass, styleKey])

  return (
    <span className={`fit-text ${className}`} ref={frameRef}>
      <span className={`fit-text__body ${textClass}`} style={style} ref={textRef}>{children}</span>
    </span>
  )
}

export default memo(FittedText)
