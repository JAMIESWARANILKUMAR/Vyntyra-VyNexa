import { createFileRoute } from "@tanstack/react-router";
import { AdminMarksheetManager } from "@/components/admin-marksheet-manager";

export const Route = createFileRoute("/_authenticated/admin/marksheets")({
  head: () => ({ meta: [{ title: "Intern Marksheets - Vyntyra Admin" }] }),
  component: () => <AdminMarksheetManager embedded={false} />,
});
