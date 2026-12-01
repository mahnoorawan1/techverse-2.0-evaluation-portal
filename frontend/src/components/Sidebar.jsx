import {
  Activity, BookOpenCheck, ClipboardCheck, FileBarChart2, LayoutDashboard,
  ListChecks, LogOut, ShieldCheck, UsersRound, X,
} from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';

const judgeNavigation = [
  { label: 'Overview', to: '/judge', icon: LayoutDashboard, end: true },
  { label: 'Assigned projects', to: '/judge#assigned-projects', icon: ClipboardCheck },
];

const adminNavigation = [
  { label: 'Monitoring', to: '/admin?view=monitoring', icon: Activity },
  { label: 'Projects', to: '/admin?view=projects', icon: BookOpenCheck },
  { label: 'Evaluations', to: '/admin?view=evaluations', icon: ListChecks },
  { label: 'Results', to: '/admin?view=results', icon: FileBarChart2 },
  { label: 'Audit history', to: '/admin?view=audit', icon: ShieldCheck },
];

function Sidebar({ user, isOpen, onClose, onLogout }) {
  const location = useLocation();
  const isJudge = user.role === 'judge';
  const links = isJudge
    ? judgeNavigation
    : [...adminNavigation, ...(user.role === 'super_admin'
      ? [{ label: 'Accounts', to: '/admin?view=accounts', icon: UsersRound }]
      : [])];

  return (
    <>
      {isOpen && <button className="sidebar-backdrop" type="button" onClick={onClose} aria-label="Close navigation menu" />}
      <aside className={`app-sidebar${isOpen ? ' is-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand-row">
          <NavLink className="brand-lockup" to="/" onClick={onClose} aria-label="TechVerse 2.0 portal home">
            <span className="brand-logo-frame"><img src="/society-logo.jpeg" alt="Society of Computer Engineers logo" /></span>
            <span className="brand-name-block"><strong>TechVerse <b>2.0</b></strong><small>Evaluation portal</small></span>
          </NavLink>
          <button className="sidebar-close" type="button" onClick={onClose} aria-label="Close navigation menu"><X size={19} /></button>
        </div>

        <div className="sidebar-section-label">{isJudge ? 'Judge workspace' : 'Administration'}</div>
        <nav className="sidebar-nav" aria-label={isJudge ? 'Judge workspace' : 'Administrative pages'}>
          {links.map(({ label, to, icon: Icon }) => {
            const [pathname, query = ''] = to.split('?');
            const expectedView = new URLSearchParams(query).get('view');
            const selected = isJudge
              ? location.pathname === '/judge'
                && (to.includes('#') ? location.hash === '#assigned-projects' : !location.hash)
              : location.pathname === pathname
                && (new URLSearchParams(location.search).get('view') || 'monitoring') === (expectedView || 'monitoring');
            return (
            <Link
              className={`sidebar-nav-link${selected ? ' is-active' : ''}`}
              to={to}
              key={label}
              onClick={onClose}
              aria-label={label}
              aria-current={selected ? 'page' : undefined}
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );})}
        </nav>

        <div className="sidebar-spacer" />
        <div className="sidebar-preview-card">
          <span className="preview-dot" />
          <div><strong>Authenticated session</strong><small>{isJudge ? 'Judge account' : user.role === 'super_admin' ? 'President account' : 'Teacher admin account'}</small></div>
        </div>
        <button className="sidebar-logout" type="button" onClick={onLogout}>
          <LogOut size={18} strokeWidth={1.8} aria-hidden="true" />
          <span>Sign out</span>
        </button>
        <div className="sidebar-footer">Society of Computer Engineers · DUET Karachi</div>
      </aside>
    </>
  );
}

export default Sidebar;
