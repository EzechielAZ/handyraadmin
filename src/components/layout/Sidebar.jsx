import React, { useState, useEffect, useRef } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, LogOut, Search } from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'
import { mainNavigation, secondaryNavigation } from '../../constants/nav'
import styles from './Sidebar.module.css'

export const LOGO_URL = 'https://pub-ab55a0ec7dd04f088db5a4ebfbb0c957.r2.dev/logo%20(1).png'

const Sidebar = () => {
  const navigate = useNavigate()
  // Desktop : rail d'icônes ; les sous-catégories s'ouvrent dans un panneau collé au rail (survol ou clic).
  const mq = typeof window !== 'undefined' ? window.matchMedia('(min-width: 769px)') : null
  const [isDesktop, setIsDesktop] = useState(() => !!mq?.matches)
  const [railOpen, setRailOpen] = useState(false)
  const [pinnedId, setPinnedId] = useState(null)
  const leaveTimer = useRef(null)
  const asideRef = useRef(null)
  const mobileOpen = useUIStore((s) => s.mobileNavOpen)
  const setMobileOpen = useUIStore((s) => s.setMobileNavOpen)
  const [expandedGroups, setExpandedGroups] = useState({})
  const location = useLocation()
  const { user, role, permissions, logout } = useAuthStore()

  // Un item est visible si :
  //  - il n'a ni `roles` ni `permissions` (public pour tout admin), ou
  //  - le rôle admin de l'utilisateur est dans `roles`, ou
  //  - l'utilisateur a au moins une des `permissions`
  const allNavItems = [...mainNavigation, ...secondaryNavigation]
  const can = (item) => {
    const hasRoles = item.roles && item.roles.length > 0
    const hasPerms = item.permissions && item.permissions.length > 0
    if (!hasRoles && !hasPerms) return true
    if (!role) return false
    if (hasRoles && item.roles.includes(role)) return true
    if (hasPerms && item.permissions.some((p) => permissions.includes(p))) return true
    return false
  }
  const filteredNavItems = allNavItems
    .map((item) => (item.children ? { ...item, children: item.children.filter(can) } : item))
    .filter((item) => (item.children ? item.children.length > 0 : can(item)))
    .map((item) => (item.children ? { ...item, path: item.children[0].path } : item))

  useEffect(() => {
    setMobileOpen(false)
    const g = filteredNavItems.find((i) => i.children?.some((c) => location.pathname === c.path || location.pathname.startsWith(c.path + '/')))
    setPinnedId(g ? g.id : null)
  }, [location.pathname])

  useEffect(() => {
    const m = window.matchMedia('(min-width: 769px)')
    const on = () => setIsDesktop(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])

  useEffect(() => {
    if (!pinnedId) return
    const onKey = (e) => { if (e.key === 'Escape') setPinnedId(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pinnedId])

  // Rail : se déroule au survol, quel que soit l'élément survolé.
  const collapsed = isDesktop && !railOpen
  const inputRef = useRef(null)
  const [focusSearch, setFocusSearch] = useState(false)
  useEffect(() => { if (focusSearch && !collapsed) { inputRef.current?.focus(); setFocusSearch(false) } }, [focusSearch, collapsed])
  const muted = useRef(false) // après un choix : le rail reste replié tant que la souris ne l'a pas quitté
  const rail = () => { clearTimeout(leaveTimer.current); if (isDesktop && !muted.current) setRailOpen(true) }
  const unrail = () => { clearTimeout(leaveTimer.current); muted.current = false; leaveTimer.current = setTimeout(() => setRailOpen(false), 120) }
  const pick = () => { muted.current = true; setRailOpen(false) }
  const flyItem = isDesktop && pinnedId ? filteredNavItems.find((i) => i.id === pinnedId && i.children?.length) : null

  const toggleSidebar = () => {
    setMobileOpen(!mobileOpen)
  }

  const toggleGroup = (id) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const getInitials = (name) => {
    if (!name) return 'A'
    return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
  }

  const sidebarClasses = [
    styles.sidebar,
    collapsed && styles.collapsed,
    mobileOpen && styles.mobileOpen,
    isDesktop && styles.rail,
    isDesktop && railOpen && styles.railOpen,
  ].filter(Boolean).join(' ')

  return (
    <>
      {mobileOpen && !isDesktop && (
        <div className={styles.overlay} onClick={() => setMobileOpen(false)} />
      )}

      <div className={styles.dock}>
      <div className={styles.railSlot}>
      <aside ref={asideRef} className={sidebarClasses} aria-label="Navigation principale" onMouseEnter={rail} onMouseLeave={unrail}>
        {/* ── Header ── */}
        <div
          className={styles.header}
        >
          <div className={styles.brand}>
            <img className={styles.brandMark} src={LOGO_URL} alt="Handyra" draggable={false} />
            {!collapsed && (
              <div className={styles.brandText}>
                <span className={styles.brandName}>Handyra</span>
                <span className={styles.brandSub}>Admin</span>
              </div>
            )}
          </div>
          {!collapsed && !isDesktop && (
            <button
              type="button"
              className={styles.toggleBtn}
              onClick={(e) => { e.stopPropagation(); toggleSidebar() }}
              aria-label="Réduire la navigation"
            >
              <ChevronLeft size={14} />
            </button>
          )}
        </div>

        {/* ── Search ── */}
        {collapsed && (
          <div className={styles.searchWrap}>
            <button type="button" className={styles.searchRail} aria-label="Rechercher"
              onClick={() => { muted.current = false; setRailOpen(true); setFocusSearch(true) }}>
              <Search size={14} />
            </button>
          </div>
        )}
        {!collapsed && (
          <div className={styles.searchWrap}>
            <div className={styles.search}>
              <Search size={12} className={styles.searchIcon} />
              <input
                ref={inputRef}
                className={styles.searchInput}
                placeholder="Rechercher…"
                aria-label="Rechercher"
              />
              <kbd className={styles.kbd}>⌘K</kbd>
            </div>
          </div>
        )}

        {/* ── Nav ── */}
        <nav className={styles.nav}>
          {filteredNavItems.length === 0 ? (
            <div className={styles.emptyState}>
              <span className={styles.emptyTitle}>Aucun menu</span>
              {!collapsed && (
                <span className={styles.emptyHint}>
                  {role || 'Rôle non défini'}
                </span>
              )}
            </div>
          ) : (
            filteredNavItems.map((item) => {
              const Icon = item.icon
              const hasChildren = item.children && item.children.length > 0
              const isGroupOpen = expandedGroups[item.id]

              return (
                <div key={item.id} className={styles.navGroup}>

                  <NavLink
                    to={item.path}
                    end={item.exact}
                    className={({ isActive }) =>
                      [styles.navItem, isActive && styles.active, isDesktop && pinnedId === item.id && styles.navOpen]
                        .filter(Boolean).join(' ')
                    }
                    onClick={(e) => {
                      pick()
                      if (!hasChildren) setPinnedId(null)
                      if (hasChildren) {
                        e.preventDefault()
                        if (isDesktop) { setPinnedId(item.id); navigate(item.children[0].path) }
                        else toggleGroup(item.id)
                      }
                    }}
                  >
                    <span className={styles.iconWrap}>
                      <Icon size={15} strokeWidth={1.8} />
                    </span>

                    {!collapsed && (
                      <>
                        <span className={styles.navLabel}>{item.label}</span>
                        <span className={styles.navMeta}>
                          {item.badge && (
                            <span className={styles.badge}>{item.badge}</span>
                          )}
                          {hasChildren && (
                            <ChevronRight
                              size={11}
                              className={[
                                styles.chevron,
                                isGroupOpen && styles.chevronOpen,
                              ].filter(Boolean).join(' ')}
                            />
                          )}
                        </span>
                      </>
                    )}
                  </NavLink>

                  {!collapsed && hasChildren && isGroupOpen && (
                    <div className={styles.subMenu}>
                      {item.children.map((child) => (
                        <NavLink
                          key={child.id}
                          to={child.path}
                          end={child.exact}
                          className={({ isActive }) =>
                            [styles.subItem, isActive && styles.subActive]
                              .filter(Boolean).join(' ')
                          }
                        >
                          {child.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </nav>

        {/* ── Footer ── */}
        <div className={styles.footer}>
          <div className={styles.userCard}>
            <div className={styles.avatar}>{getInitials(user?.full_name)}</div>
            {!collapsed && (
              <div className={styles.userMeta}>
                <span className={styles.userName}>
                  {user?.full_name || 'Administrateur'}
                </span>
                <span className={styles.userRole}>
                  {role || 'Admin'}
                </span>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              className={styles.logoutBtn}
              onClick={() => logout()}
              aria-label="Se déconnecter"
              title="Se déconnecter"
            >
              <LogOut size={14} strokeWidth={1.8} />
            </button>
          )}
        </div>

      </aside>
      </div>
      {flyItem && (
        <div className={styles.flyout} role="menu" aria-label={flyItem.label}>
          <div className={styles.flyTitle}>{flyItem.label}</div>
          <div className={styles.flyList}>
            {flyItem.children.map((child, i) => (
              <React.Fragment key={child.id}>
                {child.section && child.section !== flyItem.children[i - 1]?.section && <div className={styles.flySection}>{child.section}</div>}
                <NavLink to={child.path} end={child.exact}
                  className={({ isActive }) => [styles.flyItem, isActive && styles.flyActive].filter(Boolean).join(' ')}>
                  {child.label}
                  {child.badge && <span className={styles.flyBadge}>{child.badge}</span>}
                </NavLink>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
      </div>
    </>
  )
}

export default Sidebar