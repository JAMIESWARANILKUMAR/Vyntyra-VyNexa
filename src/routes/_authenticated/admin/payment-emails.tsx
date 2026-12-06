import { createFileRoute } from "@tanstack/react-router";
import { AdminPaymentEmailsView } from "@/components/admin-payment-emails";

export const Route = createFileRoute("/_authenticated/admin/payment-emails")({
  head: () => ({ meta: [{ title: "Payment & Invoice Emails - Vyntyra Admin" }] }),
  component: () => <AdminPaymentEmailsView embedded={false} />,
});
