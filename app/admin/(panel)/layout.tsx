import { AdminShell } from "@/components/Admin";

// Every admin page except the login (which sits outside this folder).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
