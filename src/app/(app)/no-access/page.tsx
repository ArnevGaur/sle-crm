import { ButtonLink, EmptyState } from "@/components/ui";

export default function NoAccessPage() {
  return (
    <EmptyState title="You don't have access to that page">
      <p>Ask an admin to change your role if you need it.</p>
      <ButtonLink href="/" variant="secondary" className="mt-4">
        Back to dashboard
      </ButtonLink>
    </EmptyState>
  );
}
