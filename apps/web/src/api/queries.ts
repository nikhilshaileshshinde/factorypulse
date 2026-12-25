import { machineSchema } from "@factorypulse/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "./client";

const machinesSchema = machineSchema.array();

/** The machines this user may see (operators only get their own line). They never change while the app is open. */
export function useMachineList() {
  return useQuery({ queryKey: ["machines"], queryFn: () => api("/machines", machinesSchema), staleTime: Infinity });
}
