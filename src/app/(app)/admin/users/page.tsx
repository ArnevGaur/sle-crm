import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/time";
import { Card, PageHeader, TableSkeleton } from "@/components/ui";
import { CreateUserForm, UserRow } from "./user-forms";

export const metadata: Metadata = { title: "Team & access" };

export default function UsersPage() {
  return (
    <>
      <PageHeader title="Team & access" subtitle="Add team members and set what each role can see. Deactivated users can't sign in, but their history is kept." />
      <Suspense fallback={<TableSkeleton rows={5} />}>
        <Users />
      </Suspense>
    </>
  );
}

async function Users() {
  const me = await requireUser("user:manage");
  const users = await db.user.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
  });
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Card title={`Users (${users.length})`} className="lg:col-span-2">
        <ul className="divide-y divide-stone-100">
          {users.map((u) => (
            <UserRow key={u.id} user={{ ...u, createdAt: formatDate(u.createdAt) }} isMe={u.id === me.id} />
          ))}
        </ul>
      </Card>
      <Card title="Add a user">
        <CreateUserForm />
        <div className="mt-6 border-t border-stone-100 pt-4 text-xs text-stone-600 space-y-1">
          <p><b>Admin</b>: everything, including this page.</p>
          <p><b>Management / Sales</b>: customers and enquiries.</p>
          <p><b>Accounts / Marketing</b>: view customers and log interactions. Their own modules arrive in later milestones.</p>
        </div>
      </Card>
    </div>
  );
}
