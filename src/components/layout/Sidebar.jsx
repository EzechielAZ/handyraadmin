import React, { useState, useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { ChevronLeft, ChevronRight, LogOut, Search } from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'
import { mainNavigation, secondaryNavigation } from '../../constants/nav'
import styles from './Sidebar.module.css'

const Sidebar = () => {
  // Desktop : rail d'icônes ; les sous-catégories s'ouvrent dans un panneau collé au rail (survol ou clic).
  const mq = typeof window !== 'undefined' ? window.matchMedia('(min-width: 769px)') : null
  const [isDesktop, setIsDesktop] = useState(() => !!mq?.matches)
  const collapsed = isDesktop
  const [hoverId, setHoverId] = useState(null)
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
  const filteredNavItems = allNavItems.filter((item) => {
    const hasRoles = item.roles && item.roles.length > 0
    const hasPerms = item.permissions && item.permissions.length > 0
    if (!hasRoles && !hasPerms) return true
    if (!role) return false
    if (hasRoles && item.roles.includes(role)) return true
    if (hasPerms && item.permissions.some((p) => permissions.includes(p))) return true
    return false
  })

  useEffect(() => {
    setMobileOpen(false)
    setHoverId(null)
    setPinnedId(null)
  }, [location.pathname])

  useEffect(() => {
    const m = window.matchMedia('(min-width: 769px)')
    const on = () => setIsDesktop(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])

  useEffect(() => {
    if (!pinnedId) return
    const onDown = (e) => { if (!asideRef.current?.contains(e.target)) setPinnedId(null) }
    const onKey = (e) => { if (e.key === 'Escape') { setPinnedId(null); setHoverId(null) } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [pinnedId])

  const [tipPos, setTipPos] = useState(null)
  const enter = (id, el) => {
    clearTimeout(leaveTimer.current)
    if (!isDesktop) return
    setHoverId(id)
    if (el) { const r = el.getBoundingClientRect(); setTipPos(r.top + r.height / 2) }
  }
  const leave = () => { clearTimeout(leaveTimer.current); leaveTimer.current = setTimeout(() => setHoverId(null), 160) }
  const flyId = isDesktop ? (pinnedId || hoverId) : null
  const leafItem = isDesktop && hoverId && !pinnedId ? filteredNavItems.find((i) => i.id === hoverId && !i.children?.length) : null
  const flyItem = flyId ? filteredNavItems.find((i) => i.id === flyId && i.children?.length) : null

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 768) setMobileOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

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
  ].filter(Boolean).join(' ')

  return (
    <>
      {mobileOpen && (
        <div className={styles.overlay} onClick={() => setMobileOpen(false)} />
      )}

      <aside ref={asideRef} className={sidebarClasses} aria-label="Navigation principale" onMouseLeave={leave}>
        {/* ── Header ── */}
        <div
          className={styles.header}
        >
          <div className={styles.brand}>
            <div className={styles.brandMark} aria-hidden="true">H</div>
            {!collapsed && (
              <div className={styles.brandText}>
                <span className={styles.brandName}>Handyra</span>
                <span className={styles.brandSub}>Admin</span>
              </div>
            )}
          </div>
          {!collapsed && (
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
        {!collapsed && (
          <div className={styles.searchWrap}>
            <div className={styles.search}>
              <Search size={12} className={styles.searchIcon} />
              <input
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
                <div key={item.id} className={styles.navGroup} onMouseEnter={(e) => enter(item.id, e.currentTarget)}>

                  <NavLink
                    to={item.path}
                    end={item.exact}
                    className={({ isActive }) =>
                      [styles.navItem, isActive && styles.active, flyId === item.id && styles.navOpen]
                        .filter(Boolean).join(' ')
                    }
                    onClick={(e) => {
                      if (hasChildren) {
                        e.preventDefault()
                        if (isDesktop) setPinnedId((v) => (v === item.id ? null : item.id))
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

        {leafItem && tipPos != null && <div className={styles.railTip} style={{ top: tipPos }}>{leafItem.label}</div>}
        {flyItem && (
          <div className={styles.flyout} role="menu" aria-label={flyItem.label} onMouseEnter={() => enter(flyItem.id)}>
            <div className={styles.flyTitle}>{flyItem.label}</div>
            <div className={styles.flyList}>
              {flyItem.children.map((child) => (
                <NavLink
                  key={child.id}
                  to={child.path}
                  end={child.exact}
                  className={({ isActive }) => [styles.flyItem, isActive && styles.flyActive].filter(Boolean).join(' ')}
                >
                  {child.label}
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </aside>
    </>
  )
}

export default Sidebar