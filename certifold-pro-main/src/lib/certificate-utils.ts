export function generateVerificationId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "PRV-VER-";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function formatCertificateNumber(year: number, sequence: number): string {
  return `PRV-${year}-${String(sequence).padStart(4, "0")}`;
}

export function formatIssueDate(d: string | Date): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}
