import React from 'react';
import { Download, Share2 } from 'lucide-react';
import { FaWhatsapp, FaCommentSms, FaEnvelope, FaTelegram } from 'react-icons/fa6';
import { toast } from 'sonner';
import { Button } from '../ui/button';

// Apps that can be opened with the message already written. These carry the link only, not the QR image.
const shareTargets = (link, subject, text) => {
  const message = encodeURIComponent(`${text} ${link}`);
  return [
    { label: 'WhatsApp', icon: FaWhatsapp, color: '#25D366', href: `https://wa.me/?text=${message}` },
    { label: 'Messages', icon: FaCommentSms, color: '#0C447C', href: `sms:?&body=${message}` },
    { label: 'Email', icon: FaEnvelope, color: '#EA4335', href: `mailto:?subject=${encodeURIComponent(subject)}&body=${message}` },
    { label: 'Telegram', icon: FaTelegram, color: '#229ED9', href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` },
  ];
};

// Share and download buttons for a registration link. `qrRef` wraps the QRCodeCanvas showing that link.
const ShareLinkOptions = ({ link, qrRef, subject, text, fileName }) => {
  const getCanvas = () => qrRef.current?.querySelector('canvas');

  // The device's own share menu: any installed app, with the QR image where the browser allows files
  const shareViaDevice = async () => {
    try {
      const canvas = getCanvas();
      const blob = canvas && await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const files = blob ? [new File([blob], fileName, { type: 'image/png' })] : [];
      const withQr = files.length > 0 && navigator.canShare?.({ files });
      await navigator.share(withQr
        // The link goes in the text because some apps drop the url field when a file is attached
        ? { title: subject, text: `${text} ${link}`, files }
        : { title: subject, text, url: link });
    } catch (err) {
      // Closing the share menu is not an error
      if (err?.name !== 'AbortError') toast.error('Could not open the share menu. Use one of the options below.');
    }
  };

  const downloadQr = () => {
    const canvas = getCanvas();
    if (!canvas) return;
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = fileName;
    anchor.click();
  };

  return (
    <div className="space-y-2">
      {typeof navigator.share === 'function' && (
        <Button type="button" onClick={shareViaDevice} className="w-full gap-2 bg-[#042C53] hover:bg-[#0C447C] text-white">
          <Share2 size={14} /> Share link and QR
        </Button>
      )}
      <div className="grid grid-cols-4 gap-2">
        {shareTargets(link, subject, text).map(({ label, icon: Icon, color, href }) => (
          <a
            key={label}
            href={href}
            target={href.startsWith('http') ? '_blank' : undefined}
            rel="noopener noreferrer"
            className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 hover:text-[#042C53]"
          >
            <Icon size={22} color={color} aria-hidden="true" />
            {label}
          </a>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        These four send the link. To send the QR code with them, download it and attach it.
      </p>
      <Button type="button" variant="outline" size="sm" onClick={downloadQr} className="gap-2">
        <Download size={14} /> Download QR
      </Button>
    </div>
  );
};

export default ShareLinkOptions;
