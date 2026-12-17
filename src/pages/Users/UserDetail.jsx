import { Suspense, lazy, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Mail, Phone, MapPin, Shield, UserCheck, UserX, Wallet, Briefcase, Star, Flag, Bell, Users as UsersIcon, AlertTriangle, StickyNote, Copy, Crown } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Modal, Input, Spinner } from '../../components/ui'
import { usePersistedTab } from '../../hooks/usePersistedTab'
import { useUserSection, useUserActions } from '../../hooks/useUserDetail'
import { formatDate, formatRelative, formatXOF, initials } from '../../utils/formatters'
import { Kpi } from '../Missions/missionsShared'
import m from '../Missions/Missions.module.css'
import s from './UserDetail.module.css'

const tab = (name) => lazy(() => import('./UserTabs').then((x) => ({ default: x[name] })))
const Overview = tab('Overview'), Activity = tab('Activity'), Finance = tab('Finance'), Messages = tab('Messages'),
  Trace = tab('Trace'), Reports = tab('Reports'), Kyc = tab('Kyc'), Security = tab('Security'), Places = tab('Places'), Journal = tab('Journal')

const STATUS = { ACTIVE: ['Actif', 'ok'], SUSPENDED: ['Suspendu', 'warn'], BANNED: ['Banni', 'bad'], DELETED: ['Supprimé', 'bad'] }
const ROLE = { CLIENT: 'Client', ARTISAN: 'Artisan', ADMIN: 'Administrateur', SUPER_ADMIN: 'Super admin' }
const ATTN = {
  SUSPENDED: 'Compte suspendu', BANNED: 'Compte banni', DELETED: 'Compte supprimé', NOT_VERIFIED: 'Compte non vérifié',
  OPEN_REPORTS: 'Signalements ouverts', KYC_PENDING: 'KYC en attente', KYC_REJECTED: 'KYC refusé', WALLET_BLOCKED: 'Portefeuille bloqué',
}

export default function UserDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const core = useUserSection(id, 'core')
  const { setStatus, addNote } = useUserActions(id)
  const [modal, setModal] = useState(null)
  const [text, setText] = useState('')
  const u = core.data?.user
  const D = core.data || {}
  const isArtisan = u?.role === 'ARTISAN'
  const perms = core.data?.permissions || {}

  const tabs = [
    { id: 'overview', label: 'Aperçu' },
    { id: 'activity', label: 'Missions' },
    { id: 'trace', label: 'Traçage' },
    perms.money && { id: 'finance', label: 'Finances' },
    perms.messages && { id: 'messages', label: 'Messages' },
    { id: 'reports', label: 'Signalements' },
    isArtisan && { id: 'kyc', label: 'KYC' },
    { id: 'security', label: 'Appareils & sécurité' },
    { id: 'places', label: 'Localisations' },
    { id: 'journal', label: 'Actions équipe' },
  ].filter(Boolean)
  const [active, setActive] = usePersistedTab(`user:${id}:tab`, 'overview', tabs.map((t) => t.id))

  if (core.isLoading) return <div className={s.center}><Spinner size="lg" /></div>
  if (core.isError || !u) {
    return (
      <div className={s.center}>
        <AlertTriangle size={40} />
        <h2>{/Permission/i.test(core.error?.message || '') ? 'Accès refusé' : 'Utilisateur introuvable'}</h2>
        <p>{core.error?.message}</p>
        <Button onClick={() => navigate('/users')}>Retour à la liste</Button>
      </div>
    )
  }

  const [stLabel, stTone] = STATUS[u.status] || [u.status, 'neutral']
  const st = core.data.stats || {}
  const cl = st.as_client || {}, ar = st.as_artisan || {}
  const w = D.wallet, ap = D.artisan
  const close = () => { setModal(null); setText('') }
  const submit = () => {
    const call = modal === 'note' ? addNote.mutateAsync({ note: text.trim() })
      : setStatus.mutateAsync({ status: modal === 'ban' ? 'BANNED' : modal === 'suspend' ? 'SUSPENDED' : 'ACTIVE', reason: text.trim() })
    call.then(close).catch(() => {})
  }
  const needReason = modal !== 'reactivate'
  const copy = (v) => navigator.clipboard?.writeText(v).then(() => toast.success('Copié'))
  const presence = D.presence?.status

  const Body = { overview: Overview, activity: Activity, trace: Trace, finance: Finance, messages: Messages, reports: Reports, kyc: Kyc, security: Security, places: Places, journal: Journal }[active] || Overview

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Fiche utilisateur">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={active === t.id}
                  className={`${m.tab} ${active === t.id ? m.tabActive : ''}`} onClick={() => setActive(t.id)}>{t.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              {perms.note && <Button variant="outline" size="md" icon={StickyNote} onClick={() => setModal('note')}>Note</Button>}
              {perms.status && u.status === 'ACTIVE' && <>
                <Button variant="outline" size="md" icon={Shield} onClick={() => setModal('suspend')}>Suspendre</Button>
                <Button variant="danger" size="md" icon={UserX} onClick={() => setModal('ban')}>Bannir</Button>
              </>}
              {perms.status && u.status === 'SUSPENDED' && <Button variant="primary" size="md" icon={UserCheck} onClick={() => setModal('reactivate')}>Réactiver</Button>}
              {perms.unban && u.status === 'BANNED' && <Button variant="primary" size="md" icon={UserCheck} onClick={() => setModal('reactivate')}>Lever le bannissement</Button>}
            </div>
          </div>
        </div>
      </header>

      <div className={m.content}>
      <button type="button" className={s.back} onClick={() => navigate('/users')}><ArrowLeft size={14} /> Utilisateurs</button>
      {active === 'overview' && (<>
      <section className={s.hero}>
        <div className={s.avatar}>{u.avatar_url ? <img src={u.avatar_url} alt="" loading="lazy" /> : initials(u.full_name)}
          {presence === 'ONLINE' && <i className={s.online} title="En ligne" />}</div>
        <div className={s.who}>
          <div className={s.nameRow}>
            <h1>{u.full_name || 'Sans nom'}</h1>
            <span className={`${s.pill} ${s[stTone]}`}>{stLabel}</span>
            <span className={`${s.pill} ${s.neutral}`}>{ROLE[u.role] || u.role}</span>
            {ap?.is_pro_member && <span className={`${s.pill} ${s.pro}`}><Crown size={12} /> Pro</span>}
            {D.is_admin && <span className={`${s.pill} ${s.neutral}`}>Équipe</span>}
          </div>
          <div className={s.contacts}>
            {u.email && <button type="button" onClick={() => copy(u.email)} title="Copier"><Mail size={14} />{u.email}<Copy size={11} /></button>}
            {u.phone_number && <button type="button" onClick={() => copy(u.phone_number)} title="Copier"><Phone size={14} />{u.phone_number}<Copy size={11} /></button>}
            {u.country_name && <span><MapPin size={14} />{u.country_name}</span>}
          </div>
          <div className={s.meta}>
            Inscrit le {formatDate(u.created_at)} · Dernière activité {u.last_active_at ? formatRelative(u.last_active_at) : 'jamais'}
            {u.referral_code && <> · Code parrain <code>{u.referral_code}</code></>}
            {u.referred_by && <> · Parrainé par <button type="button" className={s.link} onClick={() => navigate(`/users/${u.referred_by.id_user}`)}>{u.referred_by.full_name}</button></>}
          </div>
          {core.data.attention?.length > 0 && (
            <div className={s.attn}>{core.data.attention.map((a) => <span key={a}><AlertTriangle size={12} />{ATTN[a] || a}</span>)}</div>
          )}
          {u.ban_reason && u.status !== 'ACTIVE' && <div className={s.reason}>Motif : {u.ban_reason}</div>}
        </div>
      </section>

      <div className={`${m.stats} ${s.kpis}`}>
        {isArtisan
          ? <>
            <Kpi icon={Briefcase} label="Missions réalisées" value={ar.completed ?? 0} sub={`${ar.active ?? 0} en cours · ${ar.cancelled ?? 0} annulées`} />
            <Kpi icon={Wallet} label="Gains" value={formatXOF(ar.earned || 0)} sub="Missions terminées" />
            <Kpi icon={Star} label="Note moyenne" value={ap?.average_rating ? Number(ap.average_rating).toFixed(1) : '—'} sub={ap?.perf ? `${Math.round((ap.perf.completion_rate || 0) * (ap.perf.completion_rate <= 1 ? 100 : 1))} % de complétion` : undefined} />
          </>
          : <>
            <Kpi icon={Briefcase} label="Missions" value={cl.total ?? 0} sub={`${cl.completed ?? 0} terminées · ${cl.active ?? 0} en cours`} />
            <Kpi icon={Wallet} label="Dépenses" value={formatXOF(cl.spent || 0)} sub="Missions terminées" />
            <Kpi icon={Star} label="Points fidélité" value={D.loyalty?.current_balance ?? 0} sub={D.loyalty?.tier_level || undefined} />
          </>}
        <Kpi icon={Flag} tone={st.reports_open ? 'warn' : undefined} label="Signalements" value={st.reports_received ?? 0} sub={`${st.reports_made ?? 0} déposés · ${st.reports_open ?? 0} ouverts`} />
        <Kpi icon={Bell} label="Notifications non lues" value={st.unread_notifications ?? 0} sub={u.has_push ? 'Push activé' : 'Pas de push'} />
        <Kpi icon={UsersIcon} label="Filleuls" value={D.referral_count ?? 0} sub={w ? `Solde ${formatXOF(w.balance || 0)}` : undefined} />
      </div>

      </>)}
      {active !== 'overview' && (
        <div className={s.compact}>
          <b>{u.full_name || 'Sans nom'}</b>
          <span className={`${s.pill} ${s[stTone]}`}>{stLabel}</span>
          <span className={`${s.pill} ${s.neutral}`}>{ROLE[u.role] || u.role}</span>
        </div>
      )}
      <Suspense fallback={<div className={s.sk} style={{ height: 220 }} />}>
        <Body id={id} user={u} core={core.data} />
      </Suspense>

      </div>

      <Modal isOpen={!!modal} onClose={close} title={{ note: 'Note interne', suspend: 'Suspendre le compte', ban: 'Bannir le compte', reactivate: 'Réactiver le compte' }[modal] || ''} size="md">
        <div className={s.modal}>
          {modal === 'ban' && <p className={s.banWarn}>Le compte sera banni de la plateforme. Seul un super administrateur pourra lever cette mesure.</p>}
          <Input label={modal === 'note' ? 'Note (visible de l\'équipe uniquement)' : 'Motif'} value={text} onChange={(e) => setText(e.target.value)} placeholder={needReason ? 'Minimum 5 caractères' : 'Motif (facultatif)'} fullWidth />
          <div className={s.modalActions}>
            <Button variant="outline" onClick={close}>Annuler</Button>
            <Button variant={modal === 'ban' ? 'danger' : modal === 'suspend' ? 'warning' : 'primary'}
              disabled={(needReason && text.trim().length < 5) || setStatus.isPending || addNote.isPending} onClick={submit}>Confirmer</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
