import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

interface QrCodeProps {
  value: string;
  size?: number;
}

export function QrCode({ value, size = 220 }: QrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0B0D11',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setError('Không tạo được mã QR.');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (error) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-[#232A36] bg-[#0F131A] p-4 text-xs text-[#9AA4B8]"
        style={{ width: size, height: size }}
      >
        {error}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className="rounded-lg border border-[#232A36] bg-[#161B24]"
        style={{ width: size, height: size }}
        aria-label="Đang tạo mã QR"
      />
    );
  }

  return (
    <div className="inline-block rounded-lg bg-white p-2.5">
      <img
        src={dataUrl}
        alt="Mã QR ghép nối Orca"
        width={size}
        height={size}
        className="block rounded-sm"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
