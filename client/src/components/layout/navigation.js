import { FileText, LayoutDashboard, Network, Search, Settings, ShieldCheck, Users } from 'lucide-react';

export const NAVIGATION = [
  { name: 'Dashboard', path: '/', icon: LayoutDashboard },
  { name: 'Investigations', path: '/investigations', icon: Search },
  { name: 'Intelligence Map', path: '/map', icon: Network },
  { name: 'Reports', path: '/reports', icon: FileText },
];

export const SYSTEM_NAVIGATION = [
  { name: 'Settings', path: '/settings', icon: Settings },
];

// Shown only to administrators. The server enforces the role on every
// /api/admin request; hiding these links is only navigation.
export const ADMIN_NAVIGATION = [
  { name: 'Admin Overview', path: '/admin', icon: ShieldCheck },
  { name: 'User Management', path: '/admin/users', icon: Users },
];
