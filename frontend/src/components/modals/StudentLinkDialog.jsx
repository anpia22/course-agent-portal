import React, { useState, useEffect, useRef } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { QRCodeCanvas } from 'qrcode.react';
import { studentLinkAPI, formatApiError } from '../../utils/api';
import ShareLinkOptions from '../common/ShareLinkOptions';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';

// The signed-in staff member's or agent's permanent registration link and QR code for direct students
const StudentLinkDialog = ({ open, onOpenChange }) => {
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const qrRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setError('');
    studentLinkAPI.getMine()
      .then((res) => setLink(res.data.link))
      .catch((err) => setError(formatApiError(err)));
  }, [open]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy failed. Select the link and copy it manually.');
    }
  };

  const regenerate = async () => {
    if (!window.confirm('Create a new link? Your current link and every printed QR code will stop working.')) return;
    setBusy(true);
    try {
      const res = await studentLinkAPI.regenerate();
      setLink(res.data.link);
      toast.success('New link created');
    } catch (err) {
      toast.error('Could not create a new link', { description: formatApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="student-link-dialog">
        <DialogHeader>
          <DialogTitle className="font-['Outfit']">My student registration link</DialogTitle>
          <DialogDescription>
            Share this link or QR code with students. Everyone who registers through it is added under your name.
          </DialogDescription>
        </DialogHeader>

        {!link ? (
          <p className="text-sm text-muted-foreground py-6 text-center">{error || 'Loading...'}</p>
        ) : (
          <div className="space-y-4">
            <div ref={qrRef} className="flex justify-center">
              {/* Drawn at 640px so the download prints sharply, shown smaller */}
              <QRCodeCanvas
                value={link}
                size={640}
                marginSize={2}
                title="Student registration QR code"
                style={{ width: 208, height: 208 }}
                className="rounded-lg border border-slate-200"
              />
            </div>
            <div className="flex gap-2">
              <Input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Student registration link" />
              <Button type="button" variant="outline" onClick={copyLink} className="gap-2 shrink-0">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <ShareLinkOptions
              link={link}
              qrRef={qrRef}
              subject="Student registration - QStudy"
              text="Register to study in Malaysia with QStudy:"
              fileName="student-registration-qr.png"
            />
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={regenerate} disabled={busy} className="gap-2 text-red-600">
                <RefreshCw size={14} /> New link
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default StudentLinkDialog;
