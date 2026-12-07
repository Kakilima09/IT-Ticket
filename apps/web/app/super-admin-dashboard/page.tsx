import RoleDashboard from "../components/RoleDashboard";

export default function SuperAdminDashboard() {
  return <RoleDashboard
    title="Super Admin Dashboard"
    eyebrow="System overview · Super Admin"
    description="Monitor ticket operations and manage the helpdesk from one place."
    admin
  />;
}
