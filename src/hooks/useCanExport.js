import { useAuthStore } from '../store/authStore'

// Permission « export_data » : contrôle l'affichage des boutons d'export CSV.
// Les données exportées restent protégées côté serveur par les permissions de lecture de chaque page.
export const useCanExport = () => useAuthStore((s) => s.permissions.includes('export_data'))
export default useCanExport
