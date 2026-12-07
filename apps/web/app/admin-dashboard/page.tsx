import RoleDashboard from "../components/RoleDashboard";

export default function AdminDashboard() {
  return <RoleDashboard
    title="Admin Dashboard"
    eyebrow="Operations · Admin"
    description="Manage support activity, employee access, and helpdesk configuration."
    admin
  />;
}
