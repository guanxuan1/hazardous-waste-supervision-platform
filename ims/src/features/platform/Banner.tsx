import { useEffect, useId, useState } from 'react'
import { Icon } from '../../components/icons/Icon'

export function Banner() {
  const id = useId().replaceAll(':', '')
  return (
    <div className="pm-banner">
      <svg viewBox="0 0 760 84" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id + 'crown'} x2="0" y2="1">
            <stop stopColor="#173939" stopOpacity="0" />
            <stop offset=".7" stopColor="#144144" stopOpacity=".57" />
            <stop offset="1" stopColor="#16635f" stopOpacity=".48" />
          </linearGradient>
          <linearGradient id={id + 'edge'}>
            <stop stopColor="#28847d" stopOpacity="0" />
            <stop offset=".34" stopColor="#28847d" />
            <stop offset=".59" stopColor="var(--at-accent)" />
            <stop offset=".75" stopColor="#359e98" />
            <stop offset="1" stopColor="#adfff4" />
          </linearGradient>
          <g id={id + 'rail'} fill="none" stroke={'url(#' + id + 'edge)'}>
            <path d="M0 32H153L199 74H380" strokeWidth="1.6" />
            <path d="M25 39H145L192 80H316M34 25H161L202 62H233" opacity=".6" />
            <path d="M64 31H153L200 74H380" className="pm-ray" strokeWidth="3" strokeDasharray="32 360" />
            <path d="M87 45H137L151 57H111M173 23h25l12 10h-25Z" fill="#28847d" opacity=".5" stroke="none" />
            <path d="M151 12l10 9m4-9 10 9m4-9 10 9" stroke="var(--pm-level)" strokeWidth="5" />
            <path d="M225 79h27m6 0h9m5 0h4" stroke="#4bc9b9" strokeWidth="3" />
            <circle cx="152" cy="32" r="2.5" fill="var(--at-ink)" />
          </g>
        </defs>
        <path d="M122 0H638L561 74H199Z" fill={'url(#' + id + 'crown)'} />
        <use href={'#' + id + 'rail'} />
        <use href={'#' + id + 'rail'} transform="translate(760) scale(-1 1)" />
      </svg>
      <strong>平台管理驾驶舱</strong>
    </div>
  )
}

export function Fullscreen() {
  const [full, setFull] = useState(false)
  useEffect(() => {
    function sync() {
      setFull(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  if (!document.fullscreenEnabled) return null
  const title = full ? '退出全屏' : '全屏展示'
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={full}
      onClick={(e) => {
        const board = e.currentTarget.closest('.pm-board')
        if (document.fullscreenElement) void document.exitFullscreen()
        else void board?.requestFullscreen()
      }}
    >
      <Icon name={full ? 'X' : 'Maximize'} size={17} />
    </button>
  )
}
