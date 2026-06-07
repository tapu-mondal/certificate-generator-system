import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, ShieldX, ArrowLeft, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatIssueDate } from "@/lib/certificate-utils";

export const Route = createFileRoute("/verify/$verificationId")({
  head: ({ params }) => ({
    meta: [
      { title: `Verify ${params.verificationId} | ProvatSoft` },
      { name: "description", content: "Verify the authenticity of a ProvatSoft certificate." },
    ],
  }),
  component: VerifyPage,
});

function VerifyPage() {
  const { verificationId } = Route.useParams();

  const q = useQuery({
    queryKey: ["verify", verificationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("certificates")
        .select("*")
        .eq("verification_id", verificationId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back to generator
          </Link>
          <span className="text-xs text-muted-foreground">ProvatSoft Credential Verification</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        {q.isLoading ? (
          <div className="flex items-center justify-center py-24 text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Verifying…
          </div>
        ) : !q.data ? (
          <div className="rounded-xl border bg-card p-10 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldX className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-bold">Certificate Not Found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              No record matches verification ID <span className="font-mono">{verificationId}</span>.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border bg-card p-10 shadow-sm">
            <div className="text-center">
              <div
                className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
                  q.data.status === "Valid" ? "bg-green-100 text-green-700" : "bg-destructive/10 text-destructive"
                }`}
              >
                {q.data.status === "Valid" ? <ShieldCheck className="h-8 w-8" /> : <ShieldX className="h-8 w-8" />}
              </div>
              <Badge
                variant={q.data.status === "Valid" ? "default" : "destructive"}
                className="mt-4"
              >
                {q.data.status === "Valid" ? "VALID CREDENTIAL" : "REVOKED CREDENTIAL"}
              </Badge>
              <h1 className="mt-3 text-2xl font-bold">
                {q.data.status === "Valid" ? "Certificate Verified" : "Certificate Revoked"}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {q.data.status === "Valid"
                  ? "This record was found in the ProvatSoft credential ledger."
                  : "This certificate has been revoked and is no longer valid."}
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <Field label="Candidate Name" value={q.data.candidate_name} />
              <Field label="Certificate Number" value={q.data.certificate_number} mono />
              <Field label="Verification ID" value={q.data.verification_id} mono />
              <Field label="Issue Date" value={formatIssueDate(q.data.issue_date)} />
              <Field label="Certificate Type" value={q.data.certificate_type} />
              <Field label="Status" value={q.data.status} />
            </div>

            <div className="mt-8 text-center">
              <Link to="/">
                <Button variant="outline">Back to Workspace</Button>
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border bg-muted/30 px-4 py-3">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold ${mono ? "font-mono" : ""}`}>{value}</div>
    </div>
  );
}
