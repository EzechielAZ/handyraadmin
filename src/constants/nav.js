import {
  LayoutDashboard,
  Users,
  Briefcase,
  UserCircle,
  CreditCard,
  HardHat,
  Store,
  FileText,
  Settings,
  Settings2,
  Gift,
  BarChart3,
  Shield,
  Truck,
  Award,
  Calendar,
  MessageSquare,
  Bell,
  HelpCircle,
  LogOut,
  Layers,
  BookOpen,
  FlaskConical,
} from 'lucide-react'

/*
 * Visibilité des menus :
 *  - `permissions` : l'item est visible si l'utilisateur possède AU MOINS UNE de ces permissions
 *    (voir getPermissionsForRole dans store/authStore.js)
 *  - sans `permissions` : visible pour tout administrateur connecté
 *
 * Rôles admin (admin.roles) : SUPER_ADMIN, ADMIN, MODERATOR, FINANCE, OPERATIONS, MARKETING
 */

// ─── Navigation principale ───
// Rail = domaines, du plus quotidien au plus rare :
//   1. Tableau de bord · 2. Analytique (lecture)
//   3. Communauté (les personnes) · 4. Opérations (le terrain) · 5. Finance (l'argent)
//   6. Configuration (règles de la plateforme) · 7. Administration (accès et sécurité) · 8. Qualité & Docs (équipe produit)
// Un domaine regroupe ses pages (children) ; `section` = intertitre dans le panneau (affiché quand il change).
// Un domaine est visible si au moins un de ses enfants l'est. Pour ajouter une page : la placer dans le bon domaine.
export const mainNavigation = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, path: '/dashboard', permissions: ['view_dashboard'] },
  { id: 'analytics', label: 'Analytique', icon: BarChart3, path: '/analytics', permissions: ['view_analytics'] },
  {
    id: 'community',
    label: 'Communauté',
    icon: Users,
    children: [
      { id: 'artisans', section: 'Artisans', label: 'Artisans', path: '/artisans', permissions: ['view_artisans'], badge: 'KYCs en attente' },
      { id: 'onboarding', section: 'Artisans', label: 'Recrutement', path: '/onboarding', permissions: ['manage_onboarding'] },
      { id: 'users', section: 'Comptes', label: 'Utilisateurs', path: '/users', permissions: ['view_users'] },
      { id: 'activity', section: 'Comptes', label: 'Journal d\'activité', path: '/activity', permissions: ['view_activity_logs'] },
      { id: 'reports', section: 'Modération', label: 'Signalements', path: '/reports', permissions: ['view_reports', 'manage_reports'] },
      { id: 'desintermediation', section: 'Modération', label: 'Désintermédiation', path: '/desintermediation', permissions: ['view_desintermediation', 'manage_desintermediation'] },
    ],
  },
  {
    id: 'operations',
    label: 'Opérations',
    icon: Briefcase,
    children: [
      { id: 'missions', section: 'Missions', label: 'Missions', path: '/missions', permissions: ['manage_missions', 'view_missions'] },
      { id: 'calendar', section: 'Missions', label: 'Calendrier', path: '/calendar', permissions: ['manage_missions', 'view_missions'] },
      { id: 'hardware', section: 'Terrain', label: 'Quincailleries', path: '/hardware', permissions: ['manage_hardware'] },
      { id: 'supervisors', section: 'Encadrement HPO', label: 'Superviseurs', path: '/hpo/supervisors', permissions: ['manage_hpo'] },
      { id: 'agents', section: 'Encadrement HPO', label: 'Agents', path: '/hpo/agents', permissions: ['manage_hpo'] },
      { id: 'contracts', section: 'Encadrement HPO', label: 'Contrats', path: '/hpo/contracts', permissions: ['manage_hpo'] },
      { id: 'arbitrations', section: 'Encadrement HPO', label: 'Arbitrages', path: '/hpo/arbitrations', permissions: ['manage_hpo'] },
      { id: 'hpo-alerts', section: 'Encadrement HPO', label: 'Alertes', path: '/hpo/alerts', permissions: ['manage_hpo'] },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    icon: CreditCard,
    children: [
      { id: 'payments', label: 'Paiements', path: '/payments', permissions: ['manage_payments', 'view_payments'] },
      { id: 'subscriptions', label: 'Abonnements', path: '/subscriptions', permissions: ['manage_subscriptions', 'view_subscriptions'] },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    icon: Bell,
    children: [
      { id: 'notifications', label: 'Notifications', path: '/notifications', permissions: ['view_notifications', 'manage_notifications'] },
    ],
  },
  {
    id: 'configuration',
    label: 'Configuration',
    icon: Settings2,
    children: [
      { id: 'categories', section: 'Catalogue', label: 'Catégories et services', path: '/categories', permissions: ['view_categories', 'manage_categories'] },
      { id: 'app-settings', section: 'Application', label: 'Paramètres de l\'app', path: '/app-settings', permissions: ['manage_app_settings'] },
      { id: 'settings', section: 'Plateforme', label: 'Société et pays', path: '/settings', permissions: ['view_settings', 'manage_settings'] },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Shield,
    children: [
      { id: 'roles', label: 'Rôles et accès', path: '/roles', permissions: ['manage_roles'] },
      { id: 'security', label: 'Sécurité', path: '/security', permissions: ['manage_security'] },
    ],
  },
  {
    id: 'quality',
    label: 'Qualité & Docs',
    icon: FlaskConical,
    children: [
      { id: 'tests-campaigns', section: 'Tests de validation', label: 'Campagnes', path: '/tests', exact: true, permissions: ['view_tests', 'manage_tests'] },
      { id: 'tests-scenarios', section: 'Tests de validation', label: 'Scénarios', path: '/tests/scenarios', permissions: ['view_tests', 'manage_tests'] },
      { id: 'tests-findings', section: 'Tests de validation', label: 'Retours', path: '/tests/findings', permissions: ['view_tests', 'manage_tests'] },
      { id: 'tests-releases', section: 'Tests de validation', label: 'Versions testées', path: '/tests/releases', permissions: ['view_tests', 'manage_tests'] },
      { id: 'docs-features', section: 'Documentation', label: 'Fonctionnalités', path: '/docs/features', permissions: ['view_docs', 'manage_docs', 'manage_features'] },
      { id: 'docs-releases', section: 'Documentation', label: 'Versions', path: '/docs/releases', permissions: ['view_docs', 'manage_docs', 'manage_releases'] },
      { id: 'docs-issues', section: 'Documentation', label: 'Anomalies', path: '/docs/issues', permissions: ['view_docs', 'manage_docs', 'manage_issues'] },
      { id: 'docs-pages', section: 'Documentation', label: 'Pages', path: '/docs/pages', permissions: ['view_docs', 'manage_docs', 'manage_pages'] },
      { id: 'docs-adrs', section: 'Documentation', label: 'Décisions (ADR)', path: '/docs/adrs', permissions: ['view_docs', 'manage_docs', 'manage_adrs'] },
      { id: 'docs-runbooks', section: 'Documentation', label: 'Procédures', path: '/docs/runbooks', permissions: ['view_docs', 'manage_docs', 'manage_runbooks'] },
      { id: 'docs-glossary', section: 'Documentation', label: 'Glossaire', path: '/docs/glossary', permissions: ['view_docs', 'manage_docs', 'manage_glossary'] },
      { id: 'docs-activity', section: 'Documentation', label: 'Activité', path: '/docs/activity', permissions: ['view_docs', 'manage_docs'] },
    ],
  },
]

// Plus de navigation secondaire : tout est regroupé par domaine ci-dessus.
export const secondaryNavigation = []

// ─── Navigation utilisateur ───
export const userNavigation = [
  {
    id: 'profile',
    label: 'Mon profil',
    icon: UserCircle,
    path: '/profile',
  },
  {
    id: 'messages',
    label: 'Messages',
    icon: MessageSquare,
    path: '/messages',
    badge: 3,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    path: '/notifications',
    badge: 5,
  },
  {
    id: 'settings',
    label: 'Paramètres',
    icon: Settings,
    path: '/settings',
    permissions: ['view_settings', 'manage_settings'],
  },
  {
    id: 'help',
    label: 'Aide',
    icon: HelpCircle,
    path: '/help',
  },
  {
    id: 'logout',
    label: 'Déconnexion',
    icon: LogOut,
    path: '/logout',
    divider: true,
  },
]

// ─── Breadcrumbs ───
export const breadcrumbs = {
  '/dashboard': [{ label: 'Tableau de bord' }],
  '/roles': [{ label: 'Administration' }, { label: 'Rôles et accès' }],
  '/security': [{ label: 'Administration' }, { label: 'Sécurité' }],
  '/notifications': [{ label: 'Communication' }, { label: 'Notifications' }],
  '/activity': [{ label: 'Communauté' }, { label: 'Journal d\'activité' }],

  '/artisans': [{ label: 'Artisans', path: '/artisans' }],
  '/artisans/:id': [
    { label: 'Artisans', path: '/artisans' },
    { label: 'Détails artisan' },
  ],

  '/missions': [{ label: 'Missions', path: '/missions' }],
  '/calendar': [{ label: 'Calendrier', path: '/calendar' }],
  '/missions/:id': [
    { label: 'Missions', path: '/missions' },
    { label: 'Détails mission' },
  ],

  '/users': [{ label: 'Utilisateurs', path: '/users' }],
  '/users/:id': [
    { label: 'Utilisateurs', path: '/users' },
    { label: 'Détails utilisateur' },
  ],

  '/onboarding': [{ label: 'Communauté' }, { label: 'Onboarding' }],

  '/payments': [{ label: 'Paiements', path: '/payments' }],

  '/hpo': [{ label: 'HPO', path: '/hpo' }],
  '/hpo/supervisors': [
    { label: 'HPO', path: '/hpo' },
    { label: 'Superviseurs' },
  ],
  '/hpo/agents': [
    { label: 'HPO', path: '/hpo' },
    { label: 'Agents HPO' },
  ],
  '/hpo/contracts': [
    { label: 'HPO', path: '/hpo' },
    { label: 'Contrats' },
  ],

  '/hardware': [{ label: 'Quincailleries', path: '/hardware' }],

  '/reports': [{ label: 'Communauté' }, { label: 'Signalements', path: '/reports' }],

  '/subscriptions': [{ label: 'Abonnements', path: '/subscriptions' }],

  '/categories': [{ label: 'Catégories', path: '/categories' }],

  '/analytics': [{ label: 'Analytique', path: '/analytics' }],

  '/app-settings': [{ label: 'Configuration' }, { label: 'Paramètres de l\'app', path: '/app-settings' }],

  '/profile': [{ label: 'Profil', path: '/profile' }],

  '/messages': [{ label: 'Messages', path: '/messages' }],

  '/notifications': [{ label: 'Notifications', path: '/notifications' }],

  '/settings': [{ label: 'Configuration' }, { label: 'Société et pays', path: '/settings' }],

  '/help': [{ label: 'Aide', path: '/help' }],

  // ─── Documentation ───
  '/docs': [{ label: 'Documentation', path: '/docs' }],
  '/docs/features': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Features' },
  ],
  '/docs/features/:ref': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Features', path: '/docs/features' },
    { label: 'Détails feature' },
  ],
  '/docs/releases': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Releases' },
  ],
  '/docs/releases/:ref': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Releases', path: '/docs/releases' },
    { label: 'Détails release' },
  ],
  '/docs/issues': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Issues' },
  ],
  '/docs/issues/:ref': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Issues', path: '/docs/issues' },
    { label: 'Détails issue' },
  ],
  '/docs/pages': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Pages' },
  ],
  '/docs/pages/:ref': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Pages', path: '/docs/pages' },
    { label: 'Détails page' },
  ],
  '/docs/adrs': [
    { label: 'Documentation', path: '/docs' },
    { label: 'ADRs' },
  ],
  '/docs/adrs/:ref': [
    { label: 'Documentation', path: '/docs' },
    { label: 'ADRs', path: '/docs/adrs' },
    { label: 'Détails ADR' },
  ],
  '/docs/runbooks': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Runbooks' },
  ],
  '/docs/glossary': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Glossaire' },
  ],
  '/docs/activity': [
    { label: 'Documentation', path: '/docs' },
    { label: 'Activité' },
  ],

  // ─── Tests de validation ───
  '/tests': [{ label: 'Tests de validation', path: '/tests' }, { label: 'Campagnes' }],
  '/tests/campaigns/:ref': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Campagnes', path: '/tests' },
    { label: 'Détails campagne' },
  ],
  '/tests/releases': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Versions' },
  ],
  '/tests/scenarios': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Scénarios' },
  ],
  '/tests/scenarios/:ref': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Scénarios', path: '/tests/scenarios' },
    { label: 'Détails scénario' },
  ],
  '/tests/findings': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Retours' },
  ],
  '/tests/findings/:ref': [
    { label: 'Tests de validation', path: '/tests' },
    { label: 'Retours', path: '/tests/findings' },
    { label: 'Détails retour' },
  ],
}

export default mainNavigation