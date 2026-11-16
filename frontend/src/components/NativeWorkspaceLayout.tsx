import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Activity, Bot, Boxes, Cable, ChevronLeft, ChevronRight, Code2, Command, FolderOpen, GitBranch, Home, Layers, LogOut, Menu, Moon, Search, Settings2, Shield, Sparkles, Sun, X, CloudUpload, BookOpen, CheckSquare, ChartNoAxesCombined, Workflow, History, LayoutGrid, Bell, ChevronsUpDown, ChevronDown, Plus } from 'lucide-react'
import { useTheme } from './Theme'
import { SwitchWorkspace, isBrowserWorkspace } from '../pages/WebWorkspace'
import { Brand } from './Brand'
import { api } from '../lib/api'
import type { User } from '../lib/types'
import { useQueryClient } from '@tanstack/react-query'

const groups = [
  { title: 'HOME', links: [{ label: 'Overview', path: '/app', icon: Home }, { label: 'Activity Center', path: '/app/workspace-activity', icon: Activity }] },
  { title: 'AI WORKSPACE', links: [{ label: 'Agents', path: '/app/agents', icon: Bot }, { label: 'Conversations', path: '/app/conversations', icon: Command }, { label: 'Agent Sessions', path: '/app/sessions', icon: Layers }, { label: 'Models', path: '/app/models', icon: Boxes }] },
  { title: 'DEVELOPMENT', links: [{ label: 'Projects', path: '/app/projects', icon: FolderOpen }, { label: 'Code Workspace', path: '/app/code', icon: Code2 }, { label: 'Repositories', path: '/app/repositories', icon: GitBranch }, { label: 'Git & Version Control', path: '/app/git', icon: GitBranch }] },
  { title: 'DEVPULSE', links: [{ label: 'DevPulse AI', path: '/app/assistant', icon: Sparkles }, { label: 'Tasks', path: '/app/tasks', icon: CheckSquare }, { label: 'Automation', path: '/app/automation', icon: Workflow }, { label: 'Activity', path: '/app/activity', icon: Activity }] },
  { title: 'DEPLOYMENT', links: [{ label: 'Deployment Center', path: '/app/deployments', icon: CloudUpload }, { label: 'Environments', path: '/app/environments', icon: Boxes }, { label: 'Deployment History', path: '/app/deployment-history', icon: History }] },
  { title: 'INTEGRATIONS', links: [{ label: 'Connected Apps', path: '/app/connected-apps', icon: Cable }, { label: 'Integration Manager', path: '/app/integrations', icon: LayoutGrid }, { label: 'Integration Guides', path: '/app/guides', icon: BookOpen }] },
  { title: 'INSIGHTS', links: [{ label: 'Repository Analytics', path: '/app/analytics', icon: ChartNoAxesCombined }, { label: 'Development Analytics', path: '/app/development-analytics', icon: Activity }] },
  { title: 'SYSTEM', links: [{ label: 'General', path: '/app/settings', icon: Settings2 }, { label: 'Appearance', path: '/app/appearance', icon: Sun }, { label: 'AI Providers', path: '/app/providers', icon: Cable }, { label: 'Security', path: '/app/security', icon: Shield }, { label: 'Help & Documentation', path: '/app/help', icon: BookOpen }, { label: 'About', path: '/app/about', icon: Command }] },
]

export function NativeWorkspaceLayout({ user }: { user: User }) {
  const { theme, toggleTheme } = useTheme()
  const [hidden, setHidden] = useState<Record<string, boolean>>({DEPLOYMENT:true,INTEGRATIONS:true,INSIGHTS:true,SYSTEM:true})
  const [switcher,setSwitcher]=useState(false)
  const web=isBrowserWorkspace, sample=web&&document.documentElement.dataset.workspace==='sample'
  const workspace=web?(sample?'Sample workspace':'Personal workspace'):user.login==='local'?'Personal workspace':user.login+' workspace'
  const [quick, setQuick] = useState(false)
  const [collapsed, setCollapsed] = useState(()=>localStorage.getItem('dp-rail')==='compact')
  useEffect(()=>{localStorage.setItem('dp-rail',collapsed?'compact':'expanded');document.documentElement.dataset.rail=collapsed?'compact':'expanded'},[collapsed])
  const [mobile, setMobile] = useState(false)
  const [search, setSearch] = useState<string | null>(null)
  const [error, setError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const cache = useQueryClient()
  const links = groups.flatMap(g => g.links)
  const matches=links.filter(link=>link.label.toLowerCase().includes((search||'').trim().toLowerCase()))
  const title = links.find(item => item.path === location.pathname)?.label || 'Workspace'
  useEffect(() => { const handle = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); setSearch(value => value === null ? '' : null) } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); setQuick(true) } if (e.key === 'Escape') { setSearch(null); setMobile(false); setQuick(false) } }; window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle) }, [])
  return <div className={'app-shell native-shell ' + (collapsed ? 'sidebar-collapsed' : '')}>
    {mobile && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
    <aside className={'sidebar ' + (mobile ? 'sidebar-mobile-open' : '')}><div className="sidebar-top"><Brand compact={collapsed} /><button className="icon-button sidebar-collapse" aria-label="Toggle sidebar" onClick={() => setCollapsed(!collapsed)}>{collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}</button></div>
      {!collapsed && (web?<button className="native-workspace-label" onClick={()=>setSwitcher(true)}><span className="workspace-monogram">{sample?'S':'P'}</span><span>{workspace}</span><ChevronsUpDown size={13}/></button>:<Link className="native-workspace-label" to="/app/projects"><span className="workspace-monogram">{workspace[0]}</span><span>{workspace}</span><ChevronRight size={13}/></Link>)}
      <div className="nav-scroll">{groups.map(group => <div key={group.title}><button className="nav-section-label" aria-expanded={!hidden[group.title] || collapsed} onClick={()=>setHidden(current=>({...current,[group.title]:!current[group.title]}))}>{collapsed ? '·' : group.title}{!collapsed&&<ChevronDown size={12} style={{transform:hidden[group.title]?'rotate(-90deg)':''}}/>}</button><nav className="nav-group" style={{display:hidden[group.title]&&!collapsed?'none':undefined}}> {group.links.map(({ path, label, icon: Icon }) => <NavLink to={path} end key={path} title={label} onClick={() => setMobile(false)} className={({ isActive }) => 'nav-link ' + (isActive ? 'nav-active' : '')}><Icon size={16} strokeWidth={1.6} /><span>{label}</span></NavLink>)}</nav></div>)}</div>
      <div className="sidebar-footer"><button className="quick-create" onClick={()=>setQuick(true)}><Plus size={15}/>{!collapsed&&<>Quick create <kbd>Ctrl N</kbd></>}</button><div className="native-account"><span className="avatar avatar-fallback">{user.login.slice(0,1).toUpperCase()}</span>{!collapsed && <div><strong>{user.name || user.login}</strong><small>{web?'Saved in this browser':user.login === 'local' ? 'Local session' : 'GitHub account'}</small></div>}{web?<button className="icon-button" title="Switch workspace" onClick={()=>setSwitcher(true)}><ChevronsUpDown size={15}/></button>:<button className="icon-button" title="Sign out" onClick={async () => { try { await api.logout(); cache.clear(); navigate('/connect') } catch { setError('Could not sign out.') } }}><LogOut size={15} /></button>}</div>{error && <small role="alert">{error}</small>}</div>
    </aside>
    <div className="main-column"><header className="topbar"><div className="topbar-title"><button className="icon-button mobile-menu-button" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={18} /></button><button className="icon-button desktop-toggle" aria-label="Toggle navigation" onClick={()=>setCollapsed(!collapsed)}><LayoutGrid size={16}/></button><span className="breadcrumb-root">{workspace}</span><span className="breadcrumb-separator">/</span><span>{title}</span></div><div className="topbar-actions"><button className="global-search-trigger" onClick={() => setSearch('')}><Search size={14} /><span>Search workspace…</span><kbd>Ctrl K</kbd></button><button className="icon-button" aria-label="Toggle theme" onClick={toggleTheme}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button><span className="workspace-badge">{web?(sample?'SAMPLE':'BROWSER'):user.login==='local'?'LOCAL':'GITHUB'}</span><Link className="icon-button" aria-label="Activity center" to="/app/workspace-activity"><Bell size={16}/></Link></div></header><main className="page-content" id="main-content"><Outlet context={{ user }} /></main><footer className="native-footnote"><span>{web?(sample?'Sample workspace':'Saved in this browser'):workspace}</span>{web?<nav><Link to="/app/assistant">Chat AI</Link><a href="/download">Windows download ↗</a></nav>:<span>DevPulse Desktop</span>}</footer></div>
    {switcher && <SwitchWorkspace close={()=>setSwitcher(false)}/>}
    {quick && <div className="command-backdrop" onClick={()=>setQuick(false)}><section className="command-panel" role="dialog" aria-modal="true" aria-label="Quick create" onClick={e=>e.stopPropagation()}><div className="command-search"><strong>Quick create</strong></div><div className="command-body">{[['Project','projects?create=1'],['Conversation',web?'assistant':'conversations'],['Workflow','automation?create=1'],['Task','tasks?create=1']].map(([name,path])=><button key={path} onClick={()=>{setQuick(false);navigate('/app/'+path)}}><Plus size={15}/>{name}</button>)}</div></section></div>}
    {search !== null && <div className="command-backdrop" onClick={() => setSearch(null)}><section className="command-panel" role="dialog" aria-label="Workspace navigation" onClick={e => e.stopPropagation()}><div className="command-search"><Search size={18} /><input autoFocus onKeyDown={e=>{if(e.key==='Enter'&&matches[0]){e.preventDefault();setSearch(null);navigate(matches[0].path)}}} aria-label="Search navigation" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a workspace, tool or setting…" /><button className="icon-button" onClick={() => setSearch(null)} aria-label="Close"><X size={16} /></button></div><div className="command-body">{matches.map(link => <button key={link.path} onClick={() => { setSearch(null); navigate(link.path) }}><link.icon size={16} />{link.label}</button>)}{!matches.length&&<p className="command-empty">No matching pages.</p>}</div></section></div>}
  </div>
}

