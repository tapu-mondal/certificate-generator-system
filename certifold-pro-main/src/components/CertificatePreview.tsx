import { forwardRef } from "react";
import template from "@/assets/template.png";

export interface CertificateData {
  candidateName: string;
  verificationId: string;
  signatureLeft?: string | null;
  signatureRight?: string | null;
}

// Renders the fixed ProvatSoft certificate template (template.png) with the
// dynamic candidate name, two signature images, and the verification ID
// overlaid at absolute positions. The template image itself contains the
// logo, watermark, layout, typography and decoration — nothing about the
// visual design is reproduced in code.
export const CertificatePreview = forwardRef<HTMLDivElement, { data: CertificateData }>(
  ({ data }, ref) => {
    return (
      <div
        ref={ref}
        className="certificate-canvas relative w-full overflow-hidden"
        style={{ aspectRatio: "1484 / 1060", containerType: "inline-size", backgroundColor: "#ffffff" }}
      >
        <img
          src={template}
          alt="ProvatSoft Certificate"
          className="absolute inset-0 h-full w-full select-none"
          draggable={false}
          crossOrigin="anonymous"
        />

        {/* Candidate name sits between "PROUDLY PRESENTED TO" and the workshop line */}
        <div className="absolute left-0 right-0 text-center" style={{ top: "52.5%" }}>
          <div
            style={{
              fontFamily: '"Playfair Display", "Times New Roman", serif',
              fontSize: "3.4cqw",
              fontWeight: 700,
              color: "#0b1f4d",
              letterSpacing: "0.04em",
              lineHeight: 1,
            }}
          >
            {data.candidateName || "Candidate Name"}
          </div>
          <div
            className="mx-auto"
            style={{
              marginTop: "0.8cqw",
              width: "28%",
              height: "0.18cqw",
              background: "#c9a449",
            }}
          />
        </div>

        {/* Signature images sit directly above the pre-printed name labels.
            Positions are matched to the template's signature underline zones
            (left zone: ~x 19–36%, right zone: ~x 62–79%, baseline ~83% from top). */}
        <SignatureSlot src={data.signatureLeft} side="left" />
        <SignatureSlot src={data.signatureRight} side="right" />

        {/* Verify ID — single, centered, with a small clear margin from bottom */}
        <div
          className="verify-id absolute left-0 right-0 text-center"
          style={{
            bottom: "2.17%", // nudged up ~2 pixels relative to original 1.8%
            fontFamily: '"Inter", system-ui, sans-serif',
            fontSize: "0.95cqw",
            color: "#0b1f4d",
            letterSpacing: "0.18em",
          }}
        >
          <span style={{ opacity: 0.6 }}>VERIFY ID&nbsp;&nbsp;</span>
          <strong>{data.verificationId}</strong>
        </div>
      </div>
    );
  },
);
CertificatePreview.displayName = "CertificatePreview";

function SignatureSlot({ src, side }: { src?: string | null; side: "left" | "right" }) {
  // The signature zone is the rectangle directly above the printed name label
  // and its gold underline on the template. Keep the image centered, contained,
  // and well inside the zone so it can never overlap text or borders.
  const horizontal = side === "left" ? { left: "19%" } : { right: "20%" };
  return (
    <div
      className="absolute flex items-center justify-center"
      style={{
        ...horizontal,
        bottom: "12%", // moved downward so signatures sit closer to signature lines
        width: "17%",
        height: "8%",
        // padding gives breathing room so a tall signature never touches the line below
        padding: "0.3cqw",
      }}
    >
      {src ? (
        <img
          src={src}
          alt={`${side} signature`}
          crossOrigin="anonymous"
          style={{
            maxHeight: "100%",
            maxWidth: "100%",
            width: "auto",
            height: "auto",
            objectFit: "contain",
            display: "block",
          }}
        />
      ) : null}
    </div>
  );
}
