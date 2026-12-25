import { useMachineList } from "../api/queries";
import { MachineGrid } from "../components/MachineGrid";

export function DashboardPage() {
  const { data: machines, error } = useMachineList();
  if (error) return <p role="alert">Could not load the machines: {error.message}</p>;
  if (!machines) return <p className="text-zinc-500">Loading machines…</p>;
  return <MachineGrid machines={machines} />;
}
