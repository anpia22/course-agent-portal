import React from 'react';
import { FaWhatsapp } from 'react-icons/fa6';
import { useAuth } from '../../context/AuthContext';
import { toWhatsAppNumber, mayLackCountryCode } from '../../utils/whatsapp';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';

// Opens a WhatsApp chat with a student's registered phone number, with a greeting already written.
// Nothing is sent until the person presses send in WhatsApp.
const WhatsAppButton = ({ phone, studentName, className }) => {
  const { user } = useAuth();
  const number = toWhatsAppNumber(phone);

  const open = () => {
    if (mayLackCountryCode(phone)
      && !window.confirm(`${phone} may be missing its country code, so WhatsApp could open the wrong number. Open it anyway?`)) return;
    const greeting = `Hi ${studentName && studentName !== 'N/A' ? studentName : 'there'}, this is ${user?.name || 'the team'} from QStudy.`;
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(greeting)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    // The title sits on a wrapper because a disabled button does not show its own
    <span
      className="inline-flex"
      title={number ? `WhatsApp ${phone}` : 'No usable phone number. Add it with the country code, for example +60 12 345 6789.'}
    >
      <Button type="button" variant="outline" onClick={open} disabled={!number} className={cn('gap-2 text-xs font-semibold', className)}>
        <FaWhatsapp size={16} color="#25D366" aria-hidden="true" /> WhatsApp
      </Button>
    </span>
  );
};

export default WhatsAppButton;
