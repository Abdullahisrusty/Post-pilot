import { NavLink, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  LayoutDashboard,
  MessageSquare,
  BarChart3,
  Calendar,
  FileText,
  Clock,
  Settings,
  Link,
  Send,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  LogOut,
  X
} from 'lucide-react';
import { useState, useEffect } from 'react';
import './Sidebar.css';

const navItems = [
  { to: '/app', icon: LayoutDashboard, label: 'Compose', end: true },
  { to: '/app/integrations', icon: Link, label: 'Integrations' },
  { to: '/app/community', icon: MessageSquare, label: 'Community' },
  { to: '/app/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/app/calendar', icon: Calendar, label: 'Calendar' },
  { to: '/app/drafts', icon: FileText, label: 'Drafts' },
  { to: '/app/history', icon: Clock, label: 'History' },
  { to: '/app/settings', icon: Settings, label: 'Settings' },
];

export default function Sidebar({ isOpen, onClose }) {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
    });
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}
      <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${isOpen ? 'sidebar-mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo" onClick={() => navigate('/app')}>
            <div className="sidebar-logo-icon">
              <Send size={18} />
            </div>
            {!collapsed && <span className="sidebar-logo-text">PostPilot</span>}
          </div>
          <button className="sidebar-close-mobile" onClick={onClose}>
            <X size={18} />
          </button>
          <button
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {navItems.map(({ to, icon: Icon, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
              }
              onClick={onClose}
            >
              <Icon size={20} />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        {!collapsed && (
          <div className="sidebar-upgrade">
            <Sparkles size={16} />
            <div>
              <div className="sidebar-upgrade-title">PostPilot Pro</div>
              <div className="sidebar-upgrade-desc">Unlimited AI generations</div>
            </div>
          </div>
        )}

        <div className="sidebar-footer" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px' }}>
          {!collapsed ? (
            <>
              <div className="sidebar-user-info" style={{ overflow: 'hidden', flex: 1 }}>
                <span className="sidebar-user-name" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                  {user?.user_metadata?.full_name || user?.email || 'User'}
                </span>
                <span className="sidebar-user-plan" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {user?.email || ''}
                </span>
              </div>
              <button
                onClick={handleLogout}
                style={{
                  padding: '8px',
                  borderRadius: '6px',
                  background: 'transparent',
                  border: '1px solid var(--border-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                }}
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <button
              onClick={handleLogout}
              style={{
                padding: '8px',
                borderRadius: '6px',
                background: 'transparent',
                border: '1px solid var(--border-primary)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                width: '100%',
              }}
              title="Sign out"
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
