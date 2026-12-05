"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function TicketQr({ reference }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(reference, { width: 168, margin: 1, errorCorrectionLevel: "M" })
      .then((value) => { if (active) setSrc(value); })
      .catch(() => setSrc(""));
    return () => { active = false; };
  }, [reference]);
  return <div className="ticket-qr">{src ? <img src={src} alt={`Ticket QR code for ${reference}`} /> : <div className="qr-fallback">{reference}</div>}<span>{reference}</span></div>;
}
