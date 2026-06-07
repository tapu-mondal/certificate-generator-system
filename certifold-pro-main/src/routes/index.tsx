import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import jsPDF from "jspdf";
import { toast } from "sonner";
import { Download, Printer, ShieldCheck, Loader2, ExternalLink, X, Pencil } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CertificatePreview } from "@/components/CertificatePreview";
import templateSrc from "@/assets/template.png";
import { formatCertificateNumber, generateVerificationId, formatIssueDate } from "@/lib/certificate-utils";

const CERT_TYPES = ["Interview Completion", "Internship", "Appreciation"] as const;
type CertType = (typeof CERT_TYPES)[number];

type CertRow = {
  id: string;
  candidate_name: string;
  certificate_type: string;
  certificate_number: string;
  verification_id: string;
  issue_date: string;
  status: string;
  created_at?: string;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load certificate image"));
    img.src = src;
  });
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  centered = false,
) {
  const previousAlign = ctx.textAlign;
  ctx.textAlign = "left";
  const chars = Array.from(text);
  const totalWidth = chars.reduce((sum, char, index) => sum + ctx.measureText(char).width + (index ? tracking : 0), 0);
  let cursor = centered ? x - totalWidth / 2 : x;
  chars.forEach((char, index) => {
    if (index) cursor += tracking;
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width;
  });
  ctx.textAlign = previousAlign;
}

async function drawSignature(
  ctx: CanvasRenderingContext2D,
  src: string | null | undefined,
  x: number,
  y: number,
  boxWidth: number,
  boxHeight: number,
  padding: number,
) {
  if (!src) return;
  const img = await loadImage(src);
  const availableWidth = boxWidth - padding * 2;
  const availableHeight = boxHeight - padding * 2;
  const ratio = Math.min(availableWidth / img.naturalWidth, availableHeight / img.naturalHeight);
  const drawWidth = img.naturalWidth * ratio;
  const drawHeight = img.naturalHeight * ratio;
  ctx.drawImage(img, x + (boxWidth - drawWidth) / 2, y + (boxHeight - drawHeight) / 2, drawWidth, drawHeight);
}

function drawVerifyId(ctx: CanvasRenderingContext2D, verificationId: string, x: number, y: number, tracking: number) {
  const label = "VERIFY ID  ";
  const fullText = `${label}${verificationId}`;
  const chars = Array.from(fullText);
  const totalWidth = chars.reduce((sum, char, index) => sum + ctx.measureText(char).width + (index ? tracking : 0), 0);
  let cursor = x - totalWidth / 2;
  ctx.fillStyle = "rgba(11, 31, 77, 0.6)";
  drawTrackedText(ctx, label, cursor, y, tracking);
  cursor += Array.from(label).reduce((sum, char, index) => sum + ctx.measureText(char).width + (index ? tracking : 0), 0);
  ctx.font = ctx.font.replace(/^(\d+(?:\.\d+)?px)/, "700 $1");
  ctx.fillStyle = "#0b1f4d";
  drawTrackedText(ctx, verificationId, cursor, y, tracking);
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ProvatSoft Certificate Generator" },
      { name: "description", content: "Generate and verify official ProvatSoft Ecosystem certificates." },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const queryClient = useQueryClient();
  const certRef = useRef<HTMLDivElement>(null);

  const [candidateName, setCandidateName] = useState("");
  const [certType, setCertType] = useState<CertType>("Appreciation");
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [signatureLeft, setSignatureLeft] = useState<string | null>(null);
  const [signatureRight, setSignatureRight] = useState<string | null>(null);

  const [previewVerifyId, setPreviewVerifyId] = useState("PRV-VER-XXXXXX");
  const [lastGenerated, setLastGenerated] = useState<CertRow | null>(null);
  const [editing, setEditing] = useState<CertRow | null>(null);

  const certsQuery = useQuery({
    queryKey: ["certificates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("certificates")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as CertRow[];
    },
  });

  const previewData = useMemo(() => {
    if (lastGenerated) {
      return {
        candidateName: lastGenerated.candidate_name,
        verificationId: lastGenerated.verification_id,
        signatureLeft,
        signatureRight,
      };
    }
    return {
      candidateName: candidateName || "Candidate Name",
      verificationId: previewVerifyId,
      signatureLeft,
      signatureRight,
    };
  }, [lastGenerated, candidateName, previewVerifyId, signatureLeft, signatureRight]);

  async function nextCertNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const { data } = await supabase
      .from("certificates")
      .select("certificate_number")
      .like("certificate_number", `PRV-${year}-%`)
      .order("certificate_number", { ascending: false })
      .limit(1);
    const last = data?.[0]?.certificate_number;
    const seq = last ? parseInt(last.split("-")[2], 10) + 1 : 1;
    return formatCertificateNumber(year, seq);
  }

  async function handleGenerate() {
    if (!candidateName.trim()) {
      toast.error("Please enter the candidate name.");
      return;
    }
    setGenerating(true);
    try {
      const certificate_number = await nextCertNumber();
      const verification_id = generateVerificationId();
      const issue_date = new Date().toISOString().slice(0, 10);

      const { data, error } = await supabase
        .from("certificates")
        .insert({
          candidate_name: candidateName.trim(),
          certificate_type: certType,
          certificate_number,
          verification_id,
          issue_date,
        })
        .select()
        .single();
      if (error) throw error;

      setPreviewVerifyId(verification_id);
      setLastGenerated(data as CertRow);
      toast.success("Certificate generated", {
        description: `${certificate_number} • ${verification_id}`,
      });
      queryClient.invalidateQueries({ queryKey: ["certificates"] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to generate";
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  }

  // Wait for all images and fonts inside the certificate to be fully loaded
  // before exporting. Otherwise the template, name font, or signatures may be
  // missing from the generated PDF/print canvas.
  async function waitForAssets(node: HTMLElement) {
    const imgs = Array.from(node.querySelectorAll("img"));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalWidth > 0) return resolve();
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    );
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    if (fonts?.ready) await fonts.ready;
  }

  async function captureCanvas() {
    const node = certRef.current;
    if (node) await waitForAssets(node);

    const width = 1484;
    const height = 1060;
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const templateImg = await loadImage(templateSrc);
    ctx.drawImage(templateImg, 0, 0, width, height);

    // Ensure Verify ID in the canvas matches the exact DOM position in the
    // preview. Query the preview node for the element with class `verify-id`
    // and map its bounding rect into canvas coordinates so the PDF is
    // pixel-identical to the on-screen preview.
    let verifyYOffset = null as null | number;
    try {
      if (node) {
        console.log('[PDF] node found, querying .verify-id element...');
        const verifyEl = node.querySelector('.verify-id') as HTMLElement | null;
        console.log('[PDF] verifyEl:', verifyEl);
        if (verifyEl) {
          const rect = verifyEl.getBoundingClientRect();
          const parentRect = node.getBoundingClientRect();
          console.log('[PDF] verifyEl rect:', { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, height: rect.height });
          console.log('[PDF] parentRect:', { top: parentRect.top, bottom: parentRect.bottom, height: parentRect.height });
          // Use the bottom edge of the verify element (closest to baseline in layout)
          const yBottomInPreview = rect.bottom - parentRect.top;
          console.log('[PDF] yBottomInPreview (DOM px):', yBottomInPreview);
          // Map the preview pixel position into the design canvas coordinate system
          // by scaling from the rendered preview height to the design height.
          verifyYOffset = (yBottomInPreview / parentRect.height) * height;
          console.log('[PDF] verifyYOffset (canvas Y, mapped):', verifyYOffset);
        } else {
          // Element not found — leave verifyYOffset null so fallback will be used
          console.log('[PDF] .verify-id element NOT found, will use fallback');
          verifyYOffset = null;
        }
      } else {
        console.log('[PDF] node is null/undefined');
      }
    } catch (e) {
      // On error leave verifyYOffset null so fallback is used
      console.log('[PDF] Error during querySelector/measurement:', e);
      verifyYOffset = null;
    }

    const name = previewData.candidateName || "Candidate Name";
    ctx.font = `700 ${width * 0.034}px "Playfair Display", "Times New Roman", serif`;
    ctx.fillStyle = "#0b1f4d";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    drawTrackedText(ctx, name, width / 2, height * 0.525, width * 0.034 * 0.04, true);
    ctx.fillStyle = "#c9a449";
    ctx.fillRect(width * 0.36, height * 0.525 + width * 0.034 + width * 0.008, width * 0.28, width * 0.0018);

    // Move signature draw boxes downward to match visual preview (bottom ~12%)
    await drawSignature(ctx, previewData.signatureLeft, width * 0.19, height * (1 - 0.12 - 0.08), width * 0.17, height * 0.08, width * 0.003);
    await drawSignature(ctx, previewData.signatureRight, width * 0.63, height * (1 - 0.12 - 0.08), width * 0.17, height * 0.08, width * 0.003);

    ctx.font = `${width * 0.0095}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = "alphabetic";
    if (verifyYOffset != null) {
      // measure descent for current font to map DOM bottom -> alphabetic baseline
      const fontSizePx = width * 0.0095; // same as later when drawVerifyId sets font
      ctx.save();
      ctx.font = `${fontSizePx}px Inter, system-ui, sans-serif`;
      const metrics = ctx.measureText(previewData.verificationId || "");
      const descent = metrics.actualBoundingBoxDescent ?? (fontSizePx * 0.12);
      ctx.restore();
      const yBaseline = verifyYOffset - descent;
      console.log('[PDF] Using calculated Y: descent=', descent, 'yBaseline=', yBaseline);
      drawVerifyId(ctx, previewData.verificationId, width / 2, yBaseline, width * 0.0095 * 0.18);
    } else {
      // fallback only used when element cannot be found or an error occurred
      console.log('[PDF] Using FALLBACK Y: height * 0.9783 =', height * 0.9783);
      drawVerifyId(ctx, previewData.verificationId, width / 2, height * 0.9783, width * 0.0095 * 0.18);
    }
    return canvas;
  }

  function fileName() {
    return lastGenerated?.certificate_number || candidateName.trim().replace(/\s+/g, "_") || "certificate";
  }

  async function downloadPDF() {
    if (exporting) return;
    setExporting(true);
    try {
      const canvas = await captureCanvas();
      const imgData = canvas.toDataURL("image/png", 1.0);
      // Match PDF page size to canvas — landscape, no cropping, no scaling loss.
      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "px",
        format: [canvas.width, canvas.height],
        compress: true,
      });
      pdf.addImage(imgData, "PNG", 0, 0, canvas.width, canvas.height, undefined, "FAST");
      pdf.save(`${fileName()}.pdf`);
      toast.success("PDF downloaded");
    } catch (e) {
      console.error("PDF export failed", e);
      toast.error(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setExporting(false);
    }
  }

  async function printCertificate() {
    if (exporting) return;
    setExporting(true);
    try {
      const canvas = await captureCanvas();
      const dataUrl = canvas.toDataURL("image/png");
      const w = window.open("", "_blank", "width=1200,height=850");
      if (!w) {
        toast.error("Please allow pop-ups to print.");
        return;
      }
      w.document.write(`<!doctype html><html><head><title>${fileName()}</title>
        <style>
          @page { size: landscape; margin: 0; }
          html,body { margin:0; padding:0; background:#fff; }
          img { display:block; width:100%; height:auto; }
          @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
        </style></head><body>
        <img src="${dataUrl}" onload="setTimeout(()=>{window.focus();window.print();}, 150)" />
      </body></html>`);
      w.document.close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setExporting(false);
    }
  }

  async function toggleStatus(id: string, current: string) {
    const next = current === "Valid" ? "Revoked" : "Valid";
    const { error } = await supabase.from("certificates").update({ status: next }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Status changed to ${next}`);
    queryClient.invalidateQueries({ queryKey: ["certificates"] });
  }

  async function saveEdit(updates: Partial<CertRow>): Promise<void> {
    if (!editing) return;
    const { error } = await supabase
      .from("certificates")
      .update({
        candidate_name: updates.candidate_name,
        certificate_type: updates.certificate_type,
        issue_date: updates.issue_date,
        status: updates.status,
      })
      .eq("id", editing.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Certificate updated");
    // Reflect the edit in the live preview if it's the currently-active one.
    if (lastGenerated?.id === editing.id) {
      setLastGenerated({ ...lastGenerated, ...updates } as CertRow);
    }
    setEditing(null);
    queryClient.invalidateQueries({ queryKey: ["certificates"] });
  }

  useEffect(() => {
    const link = document.createElement("link");
    link.href =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Playfair+Display:wght@700&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">ProvatSoft Certificate System</h1>
            <p className="text-xs text-muted-foreground">Generate & verify official credentials</p>
          </div>
          <Badge variant="secondary" className="gap-1">
            <ShieldCheck className="h-3.5 w-3.5" /> Live ledger
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
          <section className="space-y-6">
            <div className="rounded-lg border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-semibold">Generate Certificate</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Enter the candidate name. Certificate number, verification ID, and issue date are generated automatically.
              </p>

              <div className="mt-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="type">Certificate Type</Label>
                  <Select value={certType} onValueChange={(v) => setCertType(v as CertType)}>
                    <SelectTrigger id="type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CERT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="name">Candidate Name</Label>
                  <Input
                    id="name"
                    value={candidateName}
                    onChange={(e) => setCandidateName(e.target.value)}
                    placeholder="e.g. Mayesha Karim"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Left Signature (image)</Label>
                  <SignatureInput value={signatureLeft} onChange={setSignatureLeft} />
                </div>
                <div className="space-y-2">
                  <Label>Right Signature (image)</Label>
                  <SignatureInput value={signatureRight} onChange={setSignatureRight} />
                </div>

                <Button onClick={handleGenerate} disabled={generating} className="w-full">
                  {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Generate Certificate
                </Button>
              </div>

              {lastGenerated && (
                <div className="mt-6 space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Cert #</span><span className="font-mono">{lastGenerated.certificate_number}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Verify ID</span><span className="font-mono">{lastGenerated.verification_id}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Issued</span><span>{formatIssueDate(lastGenerated.issue_date)}</span></div>
                  <a
                    href={`/verify/${lastGenerated.verification_id}`}
                    target="_blank" rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Open verification page <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <Button variant="outline" className="flex-1" onClick={downloadPDF} disabled={exporting}>
                  {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                  PDF
                </Button>
                <Button variant="outline" className="flex-1" onClick={printCertificate} disabled={exporting}>
                  <Printer className="mr-2 h-4 w-4" /> Print
                </Button>
              </div>
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Live Preview</h2>
              <span className="text-xs text-muted-foreground">Uses the fixed administrator template</span>
            </div>
            <CertificatePreview ref={certRef} data={previewData} />
          </section>
        </div>

        <section className="mt-12">
          <h2 className="text-lg font-semibold">Certificate Records</h2>
          <p className="text-sm text-muted-foreground">All issued certificates ({certsQuery.data?.length ?? 0})</p>

          <div className="mt-4 overflow-hidden rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Cert #</th>
                  <th className="px-4 py-3 text-left">Candidate</th>
                  <th className="px-4 py-3 text-left">Type</th>
                  <th className="px-4 py-3 text-left">Verify ID</th>
                  <th className="px-4 py-3 text-left">Issued</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Edit</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {certsQuery.data?.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="px-4 py-3 font-mono text-xs">{c.certificate_number}</td>
                    <td className="px-4 py-3 font-medium">{c.candidate_name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{c.certificate_type}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.verification_id}</td>
                    <td className="px-4 py-3">{c.issue_date}</td>
                    <td className="px-4 py-3">
                      <Badge variant={c.status === "Valid" ? "default" : "destructive"}>{c.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                      </Button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <a href={`/verify/${c.verification_id}`} target="_blank" rel="noreferrer">
                          <Button variant="ghost" size="sm">Verify</Button>
                        </a>
                        <Button variant="ghost" size="sm" onClick={() => toggleStatus(c.id, c.status)}>
                          {c.status === "Valid" ? "Revoke" : "Restore"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {certsQuery.data?.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No certificates yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <EditDialog
        record={editing}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
      />
    </div>
  );
}

function SignatureInput({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  function handleFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onChange(reader.result as string);
    reader.readAsDataURL(file);
  }
  return (
    <div className="flex items-center gap-2">
      <label className="flex h-16 flex-1 cursor-pointer items-center justify-center rounded-md border border-dashed bg-muted/30 px-3 text-xs text-muted-foreground hover:bg-muted/50">
        {value ? (
          <img src={value} alt="signature" className="max-h-full max-w-full object-contain" />
        ) : (
          <span>Click to upload image</span>
        )}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </label>
      {value && (
        <Button type="button" variant="ghost" size="icon" onClick={() => onChange(null)} aria-label="Remove signature">
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function EditDialog({
  record,
  onClose,
  onSave,
}: {
  record: CertRow | null;
  onClose: () => void;
  onSave: (updates: Partial<CertRow>) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("Appreciation");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("Valid");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (record) {
      setName(record.candidate_name);
      setType(record.certificate_type);
      setDate(record.issue_date);
      setStatus(record.status);
    }
  }, [record]);

  return (
    <Dialog open={!!record} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Certificate</DialogTitle>
          <DialogDescription>
            Update candidate details. Changes apply to the live preview and verification page.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="e-name">Candidate Name</Label>
            <Input id="e-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="e-type">Certificate Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger id="e-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CERT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="e-date">Issue Date</Label>
              <Input id="e-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="e-status">Verification Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger id="e-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Valid">Valid</SelectItem>
                  <SelectItem value="Revoked">Revoked</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {record && (
            <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
              <div>Cert #: <span className="font-mono">{record.certificate_number}</span></div>
              <div>Verify ID: <span className="font-mono">{record.verification_id}</span></div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            onClick={async () => {
              if (!name.trim()) return toast.error("Name is required");
              setSaving(true);
              try {
                await onSave({ candidate_name: name.trim(), certificate_type: type, issue_date: date, status });
              } finally {
                setSaving(false);
              }
            }}
            disabled={saving}
          >
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
