import React from 'react'
import { Zap, AlertTriangle, UserX } from 'lucide-react'
import { STATUS, STATUS_COLOR_VAR } from '../Missions/missionsConfig'
import { fmtTime } from './calendarUtils'
import styles from './Calendar.module.css'

export const colorOf = (s) => STATUS_COLOR_VAR[s] || 'var(--text-3)'
export const isScheduled = (it) => it.mission_type === 'SCHEDULED'
export const needsArtisan = (it) => !it.artisan_id && it.status === 'PENDING'

export const tip = (it) =>
  `${fmtTime(it.at)} · ${it.title || it.category_name || 'Mission'}\n${STATUS[it.status]?.label || it.status}` +
  `${it.client_name ? `\nClient : ${it.client_name}` : ''}${it.artisan_name ? `\nArtisan : ${it.artisan_name}` : '\nAucun artisan'}` +
  `${it.zone ? `\n${it.zone}` : ''}`

export const EventChip = ({ it, onOpen, compact }) => (
  <button type="button" className={`${styles.chip} ${isScheduled(it) ? '' : styles.chipImm} ${it.status === 'CANCELLED' ? styles.chipDim : ''}`}
    style={{ '--c': colorOf(it.status) }} title={tip(it)} onClick={(e) => { e.stopPropagation(); onOpen(it) }}>
    <span className={styles.chipTime}>{fmtTime(it.at)}</span>
    <span className={styles.chipTitle}>{it.title || it.category_name || 'Mission'}</span>
    {!compact && needsArtisan(it) && <UserX size={11} className={styles.chipWarn} aria-label="Sans artisan" />}
    {!compact && it.attention_reason && <AlertTriangle size={11} className={styles.chipWarn} aria-label="À surveiller" />}
    {!isScheduled(it) && <Zap size={10} className={styles.chipZap} aria-label="Immédiate" />}
  </button>
)
