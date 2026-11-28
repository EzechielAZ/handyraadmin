import { useState, useRef } from 'react'
import { Plus, RefreshCw, Pencil, Trash2, Download, FileUp, Loader2, Smartphone } from 'lucide-react'
import { Button, Table, ActionsMenu, Input, Select } from '../../../components/ui'
import { DocsHeader, DocsDrawer, DocsErrorState, ConfirmDialog } from '../../../components/docs'
import { useTestReleases, useTestReleaseMutations, useTestsAccess } from '../../../hooks/tests'
import { uploadAdminApk } from '../../../lib/uploadImage'
import { formatDateTime } from '../../../utils/docsFormatters'
import styles from '../Tests.module.css'

const PLATFORMS = [{ value: 'ANDROID', label: 'Android (APK)' }, { value: 'IOS', label: 'iOS (TestFlight)' }]
const ABIS = [{ value: 'UNIVERSAL', label: 'Universel (tous les téléphones)' }, { value: 'ARM64', label: '64 bits — arm64-v8a (téléphones récents)' }, { value: 'ARMV7', label: '32 bits — armeabi-v7a (anciens téléphones)' }]
const ABI_SHORT = { UNIVERSAL: 'Universel', ARM64: '64 bits', ARMV7: '32 bits' }
const size = (b) => (b ? `${(b / 1048576).toFixed(1)} Mo` : '—')
const EMPTY = { platform: 'ANDROID', abi: 'UNIVERSAL', version: '', build: '', downloadUrl: '', fileSize: null, notes: '', isPublished: true }

function ReleaseDrawer({ isOpen, onClose, release, mutations }) {
  const [form, setForm] = useState(EMPTY)
  const [prog, setProg] = useState(null)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)
  const [seed, setSeed] = useState(null)
  if (isOpen && seed !== (release?.id ?? 'new')) { setSeed(release?.id ?? 'new'); setForm(release ? { ...EMPTY, ...release, notes: release.notes || '', build: release.build || '' } : EMPTY); setErr(''); setProg(null) }
  if (!isOpen && seed !== null) setSeed(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    setProg(0); setErr('')
    try { const r = await uploadAdminApk(f, setProg, form.abi === 'UNIVERSAL' ? form.version : `${form.version}-${form.abi.toLowerCase()}`); setForm((x) => ({ ...x, downloadUrl: r.url, fileSize: r.size })) }
    catch (x) { setErr(x.message) } finally { setProg(null) }
  }
  const save = async () => {
    if (!form.version.trim()) return setErr('La version est obligatoire (ex. 1.0.0)')
    if (!/^https:\/\//.test(form.downloadUrl)) return setErr('Ajoutez le fichier ou un lien https')
    setErr('')
    try { await mutations.save.mutateAsync({ ...form, id: release?.id }); onClose() } catch { /* toast */ }
  }
  const apk = form.platform === 'ANDROID'
  return (
    <DocsDrawer isOpen={isOpen} onClose={onClose} eyebrow="Tests de validation" title={release ? 'Modifier la version' : 'Nouvelle version'}
      saveLabel="Enregistrer" onSave={save} saving={mutations.save.isPending} saveDisabled={prog !== null} width="lg">
      <div className={styles.formSection}>
        <Select label="Plateforme" value={form.platform} onChange={(v) => set('platform', v)} options={PLATFORMS} fullWidth />
        {form.platform === 'ANDROID' && <Select label="Architecture du téléphone" value={form.abi} onChange={(v) => set('abi', v)} options={ABIS} fullWidth />}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label="Version" required value={form.version} placeholder="1.0.0" onChange={(e) => set('version', e.target.value)} />
          <Input label="Build" value={form.build} placeholder="42" onChange={(e) => set('build', e.target.value)} />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>{apk ? 'Fichier APK' : 'Lien TestFlight'}</label>
          {apk && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="outline" icon={prog !== null ? Loader2 : FileUp} onClick={() => (form.version.trim() ? fileRef.current?.click() : setErr('Renseignez d’abord la version : elle sert à nommer le fichier'))} disabled={prog !== null}>
                {prog !== null ? `Envoi… ${prog} %` : form.fileSize ? 'Remplacer le fichier' : 'Choisir le fichier .apk'}
              </Button>
              {form.fileSize && prog === null && <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{size(form.fileSize)}</span>}
              <input ref={fileRef} type="file" accept=".apk,application/vnd.android.package-archive" hidden onChange={pick} />
            </div>
          )}
          {prog !== null && <div style={{ height: 6, borderRadius: 4, background: '#e3e8ef', overflow: 'hidden' }}><div style={{ width: `${prog}%`, height: '100%', background: '#1e3a5f', transition: 'width .2s' }} /></div>}
          <Input value={form.downloadUrl} placeholder="https://…" onChange={(e) => set('downloadUrl', e.target.value)}
            hint={apk ? 'Rempli automatiquement après l’envoi, ou collez un lien existant.' : 'Lien public TestFlight (https://testflight.apple.com/join/…).'} />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Notes de version <span className={styles.optional}>optionnel</span></label>
          <textarea className={styles.textarea} rows={4} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Ce qui est nouveau, ce qu’il faut tester en priorité…" />
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
          <input type="checkbox" checked={form.isPublished} onChange={(e) => set('isPublished', e.target.checked)} />
          Publiée : visible par les testeurs dont la campagne cible la version {form.version || '…'}
        </label>
        {err && <div className={`${styles.banner} ${styles.bannerDanger}`} role="alert">{err}</div>}
      </div>
    </DocsDrawer>
  )
}

export const ReleasesPage = () => {
  const { canWrite } = useTestsAccess()
  const { data, isLoading, error, refetch, isFetching } = useTestReleases()
  const mutations = useTestReleaseMutations()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [toDelete, setToDelete] = useState(null)
  const edit = (r) => { setEditing(r); setOpen(true) }

  if (error) return <div className={styles.page}><DocsHeader eyebrow="Tests de validation" title="Versions" /><DocsErrorState error={error} onRetry={refetch} title="Impossible de charger les versions" /></div>

  const columns = [
    { id: 'version', header: 'Version', accessor: 'version', cell: ({ value, row }) => (
      <div className={styles.titleCell}><span className={styles.titlePrimary}>v{value}{row.build ? ` (${row.build})` : ''}</span>
        <span className={styles.titleMeta}>{row.notes ? row.notes.slice(0, 70) : 'Sans notes'}</span></div>) },
    { id: 'platform', header: 'Plateforme', accessor: 'platform', width: '190px', cell: ({ value, row }) => (
      <span className={styles.codeCell}><Smartphone size={11} style={{ verticalAlign: -1 }} /> {value === 'ANDROID' ? `Android · ${ABI_SHORT[row.abi] || 'Universel'}` : 'iOS'}</span>) },
    { id: 'size', header: 'Taille', accessor: 'fileSize', width: '90px', cell: ({ value }) => size(value) },
    { id: 'pub', header: 'Statut', accessor: 'isPublished', width: '100px', cell: ({ value }) => (value ? 'Publiée' : 'Masquée') },
    { id: 'date', header: 'Ajoutée', accessor: 'createdAt', width: '150px', cell: ({ value }) => formatDateTime(value) },
    { id: 'actions', header: '', width: '56px', cell: ({ row }) => (
      <ActionsMenu items={[
        { label: 'Télécharger', icon: Download, onClick: () => window.open(row.downloadUrl, '_blank', 'noopener') },
        ...(canWrite ? [
          { label: 'Modifier', icon: Pencil, onClick: () => edit(row) },
          { label: 'Supprimer', icon: Trash2, danger: true, onClick: () => setToDelete(row) },
        ] : []),
      ]} />) },
  ]

  return (
    <div className={styles.page}>
      <DocsHeader eyebrow="Tests de validation" title="Versions de l’app"
        description="Les testeurs voient le téléchargement de la version ciblée par leur campagne (champ « Version de l’app »)."
        actions={<>
          <Button variant="outline" icon={RefreshCw} onClick={refetch} isLoading={isFetching} aria-label="Rafraîchir" />
          {canWrite && <Button variant="primary" icon={Plus} onClick={() => edit(null)}>Nouvelle version</Button>}
        </>} />
      <Table columns={columns} data={data || []} rowKey="id" loading={isLoading} emptyMessage="Aucune version. Ajoutez votre APK Android ou le lien TestFlight." />
      <ConfirmDialog isOpen={!!toDelete} onClose={() => setToDelete(null)} loading={mutations.remove.isPending}
        title={`Supprimer la version ${toDelete?.version ?? ''} ?`} confirmLabel="Supprimer" variant="danger"
        description="Le lien de téléchargement ne sera plus proposé aux testeurs. Le fichier reste dans le stockage."
        onConfirm={() => mutations.remove.mutate(toDelete.id, { onSettled: () => setToDelete(null) })} />
      <ReleaseDrawer isOpen={open} onClose={() => { setOpen(false); setEditing(null) }} release={editing} mutations={mutations} />
    </div>
  )
}
export default ReleasesPage
