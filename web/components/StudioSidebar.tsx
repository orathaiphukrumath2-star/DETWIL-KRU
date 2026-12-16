"use client";

import Link from "next/link";
import { X, type LucideIcon } from "lucide-react";
import { roleLabels, type Identity } from "@/lib/works";

export type StudioMenuItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  active?: boolean;
  href?: string;
  onSelect?: () => void;
};
export type StudioMenuGroup = { title: string; items: StudioMenuItem[] };

// Everything a member can do, in one menu on the left.
export function StudioSidebar({
  user,
  groups,
  busy,
  open,
  onClose,
  onSwitchRole,
}: {
  user: Identity;
  groups: StudioMenuGroup[];
  busy: boolean;
  open: boolean;
  onClose: () => void;
  onSwitchRole: (roleId: string) => void;
}) {
  const roles = user.roles?.filter((role) => role.usable) || [];
  return (
    <>
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="ปิดเมนู"
          onClick={onClose}
        />
      )}
      <aside
        id="studio-navigation"
        className={`sidebar ${open ? "sidebar--open" : ""}`}
        aria-label="เมนูจัดการผลงาน"
      >
        <button
          className="icon-button sidebar-close"
          aria-label="ปิดเมนู"
          title="ปิดเมนู"
          onClick={onClose}
        >
          <X size={19} />
        </button>
        <div className="sidebar-brand">
          <Link className="brand-name" href="/">
            DETWIL<span>พื้นที่จัดการผลงาน</span>
          </Link>
        </div>
        <div className="sidebar-user">
          <span className="sidebar-avatar" aria-hidden="true">
            {user.displayName.replace(/^(นางสาว|นาย|นาง)\s*/, "").charAt(0) ||
              "?"}
          </span>
          <strong>{user.displayName}</strong>
          <label>
            บทบาทที่ใช้งาน
            <select
              value={user.activeRoleId || ""}
              disabled={busy}
              onChange={(event) => onSwitchRole(event.target.value)}
            >
              {!user.activeRoleId && (
                <option value="">เลือกบทบาทที่อนุมัติแล้ว</option>
              )}
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {roleLabels[role.role] || role.role}
                  {role.schoolName ? ` · ${role.schoolName}` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="sidebar-menu">
          {groups.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <p className="nav-caption">{group.title}</p>
              <div className="nav-list">
                {group.items.map((item) => (
                  <MenuEntry key={item.id} item={item} busy={busy} />
                ))}
              </div>
            </nav>
          ))}
        </div>
      </aside>
    </>
  );
}

function MenuEntry({ item, busy }: { item: StudioMenuItem; busy: boolean }) {
  const { label, icon: Icon, count, active, href, onSelect } = item;
  const className = `nav-link ${active ? "nav-link--active" : ""}`;
  const body = (
    <>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
      <span>{label}</span>
      {count !== undefined && <span className="nav-count">{count}</span>}
    </>
  );
  return href ? (
    <Link href={href} className={className}>
      {body}
    </Link>
  ) : (
    <button
      type="button"
      className={className}
      disabled={busy}
      aria-current={active ? "page" : undefined}
      onClick={onSelect}
    >
      {body}
    </button>
  );
}
