import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { LineChart, Heatmap, HBars, dur } from '../Activity/charts'
import { useUserActivityProfile, useUserActivityLog, useUserApiLog } from '../../hooks/useActivity'
import { useUserSection } from '../../hooks/useUserDetail'
import { formatDate, formatDateTime, formatRelative, formatXOF } from '../../utils/formatters'
import m from '../Missions/Missions.module.css'
import s from './UserDetail.module.css'

/* ── Briques communes ── */
const Sk = ({ h = 140 }) => <div className={s.sk} style={{ height: h }} aria-busy="true" />
const Box = ({ title, hint, children }) => (
  <section className={s.card}>
    {(title || hint) && <header><h3>{title}</h3>{hint && <span>{hint}</span>}</header>}
    {children}
  </section>
)
const Empty = ({ children }) => <p className={s.empty}>{children}</p>
const Row = ({ k, v }) => (v === null || v === undefined || v === '' ? null : <div className={s.kv}><span>{k}</span><b>{v}</b></div>)
const Tag = ({ tone = 'neutral', children }) => <span className={`${s.pill} ${s[tone]}`}>{children}</span>

/** Charge une section ; rend children(data) ou un état de chargement / d'erreur. */
const Section = ({ id, name, h, children }) => {
  const q = useUserSection(id, name)
  if (q.isLoading) return <Sk h={h} />
  if (q.isError) {
    const denied = /Permission|denied/i.test(q.error?.message || '')
    return <div className={s.err}>{denied ? 'Vous n\'avez pas accès à cette section.' : <>Chargement impossible. <button type="button" className={s.link} onClick={() => q.refetch()}>Réessayer</button></>}</div>
  }
  return children(q.data)
}

const MISSION = { COMPLETED: ['Terminée', 'ok'], CANCELLED: ['Annulée', 'neutral'], INCIDENT: ['Incident', 'bad'] }
const missionTag = (st) => { const [l, t] = MISSION[st] || [String(st || '').replaceAll('_', ' ').toLowerCase(), 'info']; return <Tag tone={t}>{l}</Tag> }
const TONE = { success: 'ok', danger: 'bad', warning: 'warn', info: 'info', neutral: 'neutral' }

/* ── Aperçu ── */
export const Overview = ({ id, user: u, core }) => (
  <div className={s.grid}>
    <div className={s.col}>
      <Box title="Chronologie" hint="60 derniers événements">
        <Section id={id} name="timeline" h={260}>
          {(rows) => rows.length === 0 ? <Empty>Aucun événement.</Empty> : (
            <ol className={s.timeline}>
              {rows.map((e, i) => (
                <li key={i} className={s[TONE[e.tone] || 'neutral']}>
                  <i /><div><b>{e.title}</b>{e.detail && <p>{e.detail}</p>}<time>{formatDateTime(e.at)}</time></div>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </Box>
    </div>
    <div className={s.col}>
      <Box title="Compte">
        <Row k="Vérification" v={u.is_verified ? 'Vérifié' : 'Non vérifié'} />
        <Row k="Conditions acceptées" v={u.terms_accepted_at ? formatDate(u.terms_accepted_at) : 'Non'} />
        <Row k="Consentement e-mails" v={u.welcome_email_consent ? 'Oui' : 'Non'} />
        <Row k="Notifications push" v={u.has_push ? 'Activées' : 'Aucun appareil'} />
        <Row k="Dernière présence" v={core.presence?.last_seen_at ? formatRelative(core.presence.last_seen_at) : null} />
        <Row k="Mis à jour" v={formatRelative(u.updated_at)} />
        {u.deleted_at && <Row k="Supprimé le" v={`${formatDate(u.deleted_at)}${u.deletion_reason ? ' · ' + u.deletion_reason : ''}`} />}
      </Box>
      {core.artisan && (
        <Box title="Profil artisan">
          <Row k="Métier" v={core.artisan.category_name} />
          <Row k="Services proposés" v={core.artisan.services} />
          <Row k="Expérience" v={core.artisan.experience_years != null ? `${core.artisan.experience_years} an(s)` : null} />
          <Row k="Disponibilité" v={core.artisan.availability_status} />
          <Row k="IFU" v={core.artisan.ifu_number} />
          <Row k="KYC" v={core.artisan.kyc_status} />
          {core.artisan.perf && <>
            <Row k="Ponctualité" v={core.artisan.perf.on_time_rate != null ? `${Math.round(core.artisan.perf.on_time_rate <= 1 ? core.artisan.perf.on_time_rate * 100 : core.artisan.perf.on_time_rate)} %` : null} />
            <Row k="Litiges" v={`${core.artisan.disputes?.total ?? 0} (${core.artisan.disputes?.pending ?? 0} en attente)`} />
          </>}
          {core.artisan.bio && <p className={s.bio}>{core.artisan.bio}</p>}
          {core.artisan.active_suspension && (
            <div className={s.reason}>Suspension active depuis le {formatDate(core.artisan.active_suspension.since)}
              {core.artisan.active_suspension.until ? ` jusqu'au ${formatDate(core.artisan.active_suspension.until)}` : ''} · {core.artisan.active_suspension.reason_details || core.artisan.active_suspension.reason_code}</div>
          )}
        </Box>
      )}
      {core.wallet && (
        <Box title="Portefeuille">
          <Row k="Solde" v={formatXOF(core.wallet.balance || 0)} />
          <Row k="Bloqué (séquestre)" v={formatXOF(core.wallet.frozen_balance || 0)} />
          {core.wallet.kind === 'ARTISAN' && <Row k="Solde FEF" v={formatXOF(core.wallet.fef_balance || 0)} />}
          {core.wallet.kind === 'ARTISAN' && <Row k="Score HPRE" v={core.wallet.hpre_score} />}
          <Row k="Méthode de retrait" v={core.wallet.payout_method} />
          <Row k="État" v={core.wallet.is_blocked ? 'Bloqué' : 'Actif'} />
        </Box>
      )}
      {core.loyalty && (
        <Box title="Fidélité">
          <Row k="Niveau" v={core.loyalty.tier_level} />
          <Row k="Points disponibles" v={core.loyalty.current_balance} />
          <Row k="Gagnés au total" v={core.loyalty.total_earned} />
          <Row k="Dépensés" v={core.loyalty.total_spent} />
          <Row k="Expirent bientôt" v={core.loyalty.expiring_soon || null} />
        </Box>
      )}
    </div>
  </div>
)

/* ── Activité ── */
const MissionList = ({ rows, who, onOpen }) => rows.length === 0 ? <Empty>Aucune mission.</Empty> : (
  <div className={s.list}>
    {rows.map((r) => (
      <button type="button" key={r.id_mission} className={s.item} onClick={() => onOpen(r.id_mission)}>
        <div><b>{r.title || 'Mission'}</b><span>{[r.category_name, r.counterpart_name && `${who} ${r.counterpart_name}`, formatDate(r.created_at)].filter(Boolean).join(' · ')}</span></div>
        <div className={s.right}>{r.amount ? <b>{formatXOF(r.amount)}</b> : null}{missionTag(r.status)}</div>
      </button>
    ))}
  </div>
)
export const Activity = ({ id }) => {
  const nav = useNavigate()
  const open = (mid) => nav(`/missions/${mid}`)
  return (
    <Section id={id} name="activity" h={300}>
      {(d) => (
        <div className={s.grid}>
          <div className={s.col}>
            <Box title="Missions en tant que client" hint="20 dernières"><MissionList rows={d.as_client} who="avec" onOpen={open} /></Box>
            <Box title="Missions en tant qu'artisan" hint="20 dernières"><MissionList rows={d.as_artisan} who="pour" onOpen={open} /></Box>
          </div>
          <div className={s.col}>
            <Box title="Engagement">
              <Row k="Avis reçus" v={d.reviews_received?.count ?? 0} />
              <Row k="Note moyenne" v={d.reviews_received?.avg} />
              <Row k="Favoris" v={d.favorites} />
              <Row k="Recherches" v={d.searches} />
            </Box>
          </div>
        </div>
      )}
    </Section>
  )
}

/* ── Finances ── */
const PAY = (st) => (/SUCCESS|COMPLETED|APPROVED|PAID|ACTIVE/i.test(st) ? 'ok' : /FAIL|REJECT|CANCEL|EXPIRED/i.test(st) ? 'bad' : 'warn')
export const Finance = ({ id }) => (
  <Section id={id} name="money" h={320}>
    {(d) => (
      <div className={s.grid}>
        <div className={s.col}>
          <Box title="Dépôts" hint={`${d.deposits_total?.count ?? 0} au total · ${formatXOF(d.deposits_total?.success_amount || 0)} validés`}>
            {d.deposits.length === 0 ? <Empty>Aucun dépôt.</Empty> : d.deposits.map((x) => (
              <div key={x.id_deposit} className={s.line}><div><b>{formatXOF(x.amount)}</b><span>{[x.payment_method, x.network, formatDateTime(x.created)].filter(Boolean).join(' · ')}</span></div><Tag tone={PAY(x.status)}>{x.status}</Tag></div>
            ))}
          </Box>
          <Box title="Retraits" hint="15 derniers">
            {d.payouts.length === 0 ? <Empty>Aucun retrait.</Empty> : d.payouts.map((x) => (
              <div key={x.id} className={s.line}><div><b>{formatXOF(x.amount)}</b><span>{[x.payout_type, x.network, formatDateTime(x.created_at)].filter(Boolean).join(' · ')}{x.is_blocked ? ` · bloqué : ${x.blocked_reason || ''}` : ''}{x.error_message ? ` · ${x.error_message}` : ''}</span></div><Tag tone={x.is_blocked ? 'bad' : PAY(x.fedapay_status)}>{x.fedapay_status || '—'}</Tag></div>
            ))}
          </Box>
          <Box title="Mouvements du portefeuille" hint="15 derniers">
            {d.wallet_audit.length === 0 ? <Empty>Aucun mouvement.</Empty> : d.wallet_audit.map((x, i) => (
              <div key={i} className={s.line}><div><b className={x.delta_balance < 0 ? s.neg : s.pos}>{x.delta_balance > 0 ? '+' : ''}{formatXOF(x.delta_balance || 0)}</b><span>{formatXOF(x.old_balance || 0)} → {formatXOF(x.new_balance || 0)} · {formatDateTime(x.created_at)}</span></div></div>
            ))}
          </Box>
        </div>
        <div className={s.col}>
          <Box title="Abonnements">
            {d.subscriptions.length === 0 ? <Empty>Aucun abonnement.</Empty> : d.subscriptions.map((x) => (
              <div key={x.id_sub} className={s.line}><div><b>{x.plan_name}</b><span>{[x.billing_cycle, formatXOF(x.price_paid || 0), `${formatDate(x.start_date)} → ${formatDate(x.end_date)}`, x.auto_renew ? 'renouvellement auto' : null].filter(Boolean).join(' · ')}</span></div><Tag tone={PAY(x.status)}>{x.status}</Tag></div>
            ))}
          </Box>
          <Box title="Moyens de retrait">
            {d.payout_methods.length === 0 ? <Empty>Aucun moyen enregistré.</Empty> : d.payout_methods.map((x, i) => (
              <div key={i} className={s.line}><div><b>{x.type_code}{x.network ? ` · ${x.network}` : ''}</b><span>{[x.owner_name, x.phone_hint].filter(Boolean).join(' · ')}</span></div><Tag tone={x.is_verified ? 'ok' : 'warn'}>{x.is_verified ? 'Vérifié' : 'Non vérifié'}</Tag></div>
            ))}
          </Box>
          <Box title="Parrainage">
            <Row k="Filleuls récents" v={d.referral.referred.length || null} />
            <Row k="Dette de parrainage" v={d.referral.debt_remaining ? formatXOF(d.referral.debt_remaining) : null} />
            {Object.entries(d.referral.rewards || {}).map(([k, v]) => <Row key={k} k={`Récompenses ${k}`} v={`${v.count} · ${formatXOF(v.amount)}`} />)}
            {d.referral.referred.map((r) => <div key={r.id_user} className={s.line}><div><b>{r.full_name}</b><span>{r.role} · {formatDate(r.created_at)}</span></div></div>)}
            {!d.referral.referred.length && !Object.keys(d.referral.rewards || {}).length && <Empty>Aucun parrainage.</Empty>}
          </Box>
        </div>
      </div>
    )}
  </Section>
)

/* ── Messages ── */
export const Messages = ({ id }) => (
  <Section id={id} name="messages" h={300}>
    {(d) => (
      <div className={s.grid}>
        <div className={s.col}>
          <Box title="Messages" hint={`${d.totals.sent} envoyés · ${d.totals.received} reçus · ${d.totals.conversations} conversations`}>
            {d.messages.length === 0 ? <Empty>Aucun message.</Empty> : d.messages.map((x) => (
              <div key={x.id_message} className={`${s.bubble} ${x.sent_by_user ? s.out : ''}`}>
                <span>{x.sent_by_user ? 'Envoyé à' : 'Reçu de'} {x.counterpart_name || 'Inconnu'} · {formatDateTime(x.sent_at)}</span>
                <p>{x.is_deleted ? <i>Message supprimé</i> : x.content || (x.has_media ? <i>Pièce jointe</i> : '')}</p>
              </div>
            ))}
          </Box>
        </div>
        <div className={s.col}>
          <Box title="Appels" hint="20 derniers">
            {d.calls.length === 0 ? <Empty>Aucun appel.</Empty> : d.calls.map((x) => (
              <div key={x.id_call} className={s.line}><div><b>{x.outgoing ? 'Sortant' : 'Entrant'} · {x.counterpart_name || 'Inconnu'}</b><span>{formatDateTime(x.start_time)} · {x.duration_seconds ? `${Math.floor(x.duration_seconds / 60)} min ${x.duration_seconds % 60} s` : '—'}{x.is_masked ? ' · masqué' : ''}</span></div><Tag tone={PAY(x.status)}>{x.status}</Tag></div>
            ))}
          </Box>
        </div>
      </div>
    )}
  </Section>
)

/* ── Signalements ── */
const ReportList = ({ rows, label }) => rows.length === 0 ? <Empty>Aucun signalement.</Empty> : rows.map((r) => (
  <div key={r.id_report} className={s.line}><div><b>{String(r.reason_type || '').replaceAll('_', ' ')}</b><span>{label} {r.other_name || 'Inconnu'} · {formatDate(r.created_at)}</span>{r.description && <p className={s.quote}>{r.description}</p>}</div><Tag tone={/OPEN|UNDER/.test(r.status) ? 'warn' : 'neutral'}>{r.status}</Tag></div>
))
export const Reports = ({ id }) => (
  <Section id={id} name="reports" h={260}>
    {(d) => (
      <div className={s.grid}>
        <div className={s.col}>
          <Box title="Signalements reçus"><ReportList rows={d.received} label="par" /></Box>
          <Box title="Signalements déposés"><ReportList rows={d.made} label="contre" /></Box>
        </div>
        <div className={s.col}>
          <Box title="Suspensions">
            {d.suspensions.length === 0 ? <Empty>Aucune suspension.</Empty> : d.suspensions.map((x, i) => (
              <div key={i} className={s.line}><div><b>{x.type}</b><span>{x.source === 'AUTO' ? 'Automatique' : 'Administrateur'} · depuis le {formatDate(x.since)}{x.until ? ` jusqu'au ${formatDate(x.until)}` : ''}{x.lift_reason ? ` · levée : ${x.lift_reason}` : ''}</span>{x.reason_details && <p className={s.quote}>{x.reason_details}</p>}</div><Tag tone={x.is_active ? 'bad' : 'neutral'}>{x.is_active ? 'Active' : 'Terminée'}</Tag></div>
            ))}
          </Box>
          <Box title="Litiges">
            {d.disputes.length === 0 ? <Empty>Aucun litige.</Empty> : d.disputes.map((x, i) => (
              <div key={i} className={s.line}><div><b>Poids {x.weight ?? '—'}</b><span>{formatDate(x.created_at)}</span></div><Tag tone={x.status === 'PENDING' ? 'warn' : 'neutral'}>{x.status}</Tag></div>
            ))}
          </Box>
        </div>
      </div>
    )}
  </Section>
)

/* ── KYC (les documents eux-mêmes ne sont pas affichés ici) ── */
export const Kyc = ({ id }) => (
  <Section id={id} name="kyc" h={220}>
    {(d) => (
      <Box title="Vérifications d'identité" hint={d.kyc_status ? `Statut actuel : ${d.kyc_status}` : undefined}>
        {d.submissions.length === 0 ? <Empty>Aucun dossier déposé.</Empty> : d.submissions.map((x) => (
          <div key={x.id_submission} className={s.sub}>
            <div className={s.line}><div><b>Tentative n° {x.attempt_number}</b><span>Déposée le {formatDateTime(x.submitted_at)}{x.reviewed_at ? ` · examinée le ${formatDate(x.reviewed_at)}${x.reviewer_name ? ' par ' + x.reviewer_name : ''}` : ''}</span></div><Tag tone={PAY(x.status)}>{x.status}</Tag></div>
            <Row k="Pièce d'identité" v={x.identity_doc_type} />
            <Row k="IFU" v={x.ifu_number ? `${x.ifu_number}${x.ifu_verified ? ' · vérifié' : ''}` : null} />
            {x.rejection_reason && <Row k="Motif de refus" v={`${x.rejection_code ? x.rejection_code + ' · ' : ''}${x.rejection_reason}`} />}
            {x.admin_internal_note && <Row k="Note interne" v={x.admin_internal_note} />}
            <div className={s.docs}>{x.documents.map((dc, i) => <Tag key={i} tone={PAY(dc.review_status)}>{dc.doc_type} · {dc.review_status}</Tag>)}</div>
          </div>
        ))}
        <p className={s.hint}>Les pièces sont consultables depuis le module Recrutement.</p>
      </Box>
    )}
  </Section>
)

/* ── Appareils & sécurité ── */
const Dur = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : `${Math.floor((sec || 0) / 60)} min`)
export const Security = ({ id }) => (
  <Section id={id} name="security" h={260}>
    {(d) => (
      <div className={s.grid}>
        <div className={s.col}>
          <Box title="Appareils">
            {d.devices.length === 0 ? <Empty>Aucun appareil enregistré.</Empty> : d.devices.map((x, i) => (
              <div key={i} className={s.line}><div><b>{x.platform || 'Inconnu'}</b><span>Mis à jour {formatRelative(x.updated_at)}</span></div><Tag tone={x.is_active ? 'ok' : 'neutral'}>{x.is_active ? 'Actif' : 'Inactif'}</Tag></div>
            ))}
          </Box>
          <Box title="Sessions" hint={`${d.sessions.count} · ${Dur(d.sessions.total_seconds)} au total`}>
            {d.sessions.recent.map((x, i) => <div key={i} className={s.line}><div><b>{formatDateTime(x.started_at)}</b><span>{Dur(x.duration_seconds)}{x.closed_reason ? ` · ${x.closed_reason}` : ''}</span></div></div>)}
            {d.sessions.recent.length === 0 && <Empty>Aucune session.</Empty>}
          </Box>
        </div>
        <div className={s.col}>
          <Box title="Utilisateurs bloqués par ce compte">
            {d.blocked_by_user.length === 0 ? <Empty>Aucun.</Empty> : d.blocked_by_user.map((x) => <div key={x.id_user} className={s.line}><div><b>{x.full_name}</b><span>{formatDate(x.created_at)}</span></div></div>)}
          </Box>
          <Box title="Utilisateurs qui bloquent ce compte">
            {d.blocking_user.length === 0 ? <Empty>Aucun.</Empty> : d.blocking_user.map((x) => <div key={x.id_user} className={s.line}><div><b>{x.full_name}</b><span>{formatDate(x.created_at)}</span></div></div>)}
          </Box>
        </div>
      </div>
    )}
  </Section>
)

/* ── Localisations ── */
export const Places = ({ id }) => (
  <Section id={id} name="locations" h={200}>
    {(rows) => (
      <Box title="Adresses et positions">
        {rows.length === 0 ? <Empty>Aucune localisation.</Empty> : rows.map((x) => (
          <div key={x.id_location} className={s.line}><div><b>{x.address_name || x.geographic_name || 'Position'}</b><span>{x.latitude?.toFixed?.(5)}, {x.longitude?.toFixed?.(5)} · {formatRelative(x.last_updated)}</span></div>
            <div className={s.right}>{x.is_current && <Tag tone="ok">Actuelle</Tag>}<a className={s.link} target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${x.latitude},${x.longitude}`}>Carte</a></div></div>
        ))}
      </Box>
    )}
  </Section>
)

/* ── Journal d'administration ── */
const ACTION = { USER_NOTE: 'Note interne', USER_STATUS_CHANGED: 'Changement de statut' }
export const Journal = ({ id }) => (
  <Section id={id} name="journal" h={200}>
    {(rows) => (
      <Box title="Actions de l'équipe sur ce compte" hint="100 dernières">
        {rows.length === 0 ? <Empty>Aucune action enregistrée.</Empty> : rows.map((x, i) => (
          <div key={i} className={s.line}><div><b>{ACTION[x.action] || String(x.action).replaceAll('_', ' ')}</b><span>{x.admin_name || 'Admin'} · {formatDateTime(x.created_at)}</span>{(x.new_data?.note || x.new_data?.reason) && <p className={s.quote}>{x.new_data.note || x.new_data.reason}</p>}</div></div>
        ))}
      </Box>
    )}
  </Section>
)

/* ── Traçage : graphes + journal détaillé de l'activité (sans contenu des messages) ── */
const KINDS = [['', 'Tout'], ['session', 'Sessions'], ['screen', 'Écrans'], ['search', 'Recherches'], ['mission', 'Missions'], ['message', 'Messages'], ['call', 'Appels'], ['notification', 'Notifications'], ['wallet', 'Portefeuille'], ['report', 'Signalements']]
const dayKey = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Porto-Novo' })
const hm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' })
export const Trace = ({ id }) => {
  const [days, setDays] = useState(30)
  const [kind, setKind] = useState('')
  const p = useUserActivityProfile(id, days)
  const l = useUserActivityLog(id, days, kind)
  const api = useUserApiLog(id, days)
  const t = p.data?.totals
  let last = ''
  return (
    <div className={s.grid}>
      <div className={s.col}>
        <Box title="Activité" hint={<span>{[7, 30, 90].map((n) => <button key={n} type="button" className={s.link} style={{ marginLeft: 10, fontWeight: days === n ? 700 : 400 }} onClick={() => setDays(n)}>{n} j</button>)}</span>}>
          {p.isLoading ? <Sk h={190} /> : p.isError ? <div className={s.err}>{p.error?.message}</div>
            : <LineChart rows={p.data.series} keys={[{ key: 'minutes', label: 'Minutes en ligne', color: '#1e3a5f' }, { key: 'actions', label: 'Actions', color: '#d97706' }]} />}
        </Box>
        <Box title="Journal détaillé" hint="heure de Cotonou">
          <div className={s.tabsRow}>{KINDS.map(([k, lab]) => <button key={k} type="button" aria-pressed={kind === k} className={s.kind} onClick={() => setKind(k)}>{lab}</button>)}</div>
          {l.isLoading ? <Sk h={260} /> : l.isError ? <div className={s.err}>{l.error?.message}</div>
            : l.data.length === 0 ? <Empty>Aucune activité sur la période.</Empty>
            : l.data.map((e, i) => {
              const dk = dayKey(e.at); const head = dk !== last; last = dk
              return (<div key={i}>{head && <div className={s.dayHead}>{dk}</div>}
                <div className={s.line}><div><b>{e.title}</b>{e.detail && <span>{e.detail}</span>}</div><span>{hm(e.at)}</span></div></div>)
            })}
        </Box>
      </div>
      <div className={s.col}>
        <Box title="Résumé">
          {t ? <>
            <Row k="Sessions" v={t.sessions} />
            <Row k="Temps en ligne" v={dur(t.seconds)} />
            <Row k="Recherches" v={t.searches} />
            <Row k="Messages envoyés" v={t.messages} />
            <Row k="Écrans consultés" v={t.screens || 'Non suivi'} />
            <Row k="Première connexion" v={t.first_seen ? formatDate(t.first_seen) : null} />
            <Row k="Dernière connexion" v={t.last_seen ? formatRelative(t.last_seen) : null} />
          </> : <Sk h={140} />}
        </Box>
        <Box title="Heures habituelles">{p.data ? <Heatmap cells={p.data.heatmap} /> : <Sk h={150} />}</Box>
        <Box title="Appels API les plus fréquents" hint={`${days} j`}>
          {api.isLoading ? <Sk h={80} /> : api.isError ? <div className={s.err}>{api.error?.message}</div>
            : <HBars rows={(api.data?.top || []).map((r) => ({ label: r.endpoint, n: r.n, sub: r.errors ? `${r.errors} err.` : undefined }))} empty="Aucune requête archivée pour ce compte." />}
        </Box>
        <Box title="Dernières requêtes">
          {(api.data?.recent || []).slice(0, 25).map((r, i) => (
            <div key={i} className={s.line}><div><b>{r.method} {r.endpoint}</b><span>{[r.params, r.city, r.device].filter(Boolean).join(' · ')}</span></div>
              <div className={s.right}><Tag tone={r.status >= 500 ? 'bad' : r.status >= 400 ? 'warn' : 'ok'}>{r.status}</Tag><span>{r.duration_ms != null ? `${r.duration_ms} ms` : ''}</span></div></div>
          ))}
          {!(api.data?.recent || []).length && !api.isLoading && <Empty>Aucune requête archivée.</Empty>}
        </Box>
        <Box title="Écrans les plus vus">{p.data ? <HBars rows={p.data.top_screens.map((r) => ({ label: r.screen, n: r.n }))} empty="Aucun écran suivi pour ce compte." /> : <Sk h={80} />}</Box>
      </div>
    </div>
  )
}
