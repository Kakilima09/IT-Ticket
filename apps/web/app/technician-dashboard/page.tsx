import RoleDashboard from "../components/RoleDashboard";

export default function TechnicianDashboard() {
  return <RoleDashboard
    title="Technician Dashboard"
    eyebrow="Support workspace · Technician"
    description="See current support activity and jump straight into ticket work."
    technician
  />;
}
