import React, { useState, useEffect } from 'react';
import { Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { emailAPI, formatApiError } from '../../utils/api';
import { hasStaffRole } from '../../utils/staffRoles';
import { fillTemplate } from '../../utils/emailTemplates';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { cn } from '../../lib/utils';

const known = (value) => (value && value !== 'N/A' && value !== 'Not specified' ? value : '');

const EmailDialog = ({ student, studentName, email, onClose }) => {
  const { user } = useAuth();
  const studentId = student.id || student._id;
  const [templates, setTemplates] = useState([]);
  const [history, setHistory] = useState([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    emailAPI.getTemplates().then((res) => setTemplates(res.data))
      .catch((error) => toast.error('Could not load templates', { description: formatApiError(error) }));
    emailAPI.getHistory(studentId).then((res) => setHistory(res.data)).catch(() => setHistory([]));
  }, [studentId]);

  const applyTemplate = (id) => {
    const template = templates.find((t) => t.id === id);
    if (!template) return;
    const values = {
      student_name: known(studentName),
      staff_name: user?.name || '',
      university: known(student.customFields?.universityName || student.applications?.[0]?.university?.name),
      course: known(student.courseInterested || student.applications?.[0]?.courseName),
    };
    setSubject(fillTemplate(template.subject, values));
    setBody(fillTemplate(template.body, values));
  };

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      await emailAPI.send(studentId, { subject, body });
      toast.success('Email sent', { description: email });
      onClose();
    } catch (error) {
      toast.error('Email not sent', { description: formatApiError(error) });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-['Outfit']">Email {known(studentName) || 'student'}</DialogTitle>
          <DialogDescription>To {email}. Replies come to {user?.email}.</DialogDescription>
        </DialogHeader>
        <form onSubmit={send} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="email-template">Template</Label>
            <select id="email-template" defaultValue="" onChange={(e) => applyTemplate(e.target.value)} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm">
              <option value="">{templates.length ? 'Write my own, or pick a template' : 'No templates yet'}</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="email-subject">Subject</Label>
            <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={200} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email-body">Message</Label>
            <Textarea id="email-body" value={body} onChange={(e) => setBody(e.target.value)} required maxLength={5000} rows={9} />
          </div>

          {history.length > 0 && (
            <div className="border-t pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Already sent</p>
              <ul className="space-y-1 max-h-28 overflow-y-auto">
                {history.map((h) => (
                  <li key={h.id} className="text-xs text-slate-600">
                    {new Date(h.createdAt).toLocaleDateString()} · {h.subject} · {h.sentByName}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
            <Button type="submit" disabled={sending} className="gap-2 bg-[#042C53] hover:bg-[#0C447C] text-white">
              <Send size={14} /> {sending ? 'Sending...' : 'Send email'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

// Staff send an email to a student, from a template or written by hand
const EmailStudentButton = ({ student, studentName, email, className }) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!hasStaffRole(user, 'account_manager', 'head_recruitment', 'head_admission')) return null;
  const address = known(email);

  return (
    <>
      <span className="inline-flex" title={address ? `Email ${address}` : 'This student has no email address'}>
        <Button type="button" variant="outline" onClick={() => setOpen(true)} disabled={!address} className={cn('gap-2 text-xs font-semibold', className)}>
          <Mail size={16} /> Email
        </Button>
      </span>
      {open && <EmailDialog student={student} studentName={studentName} email={address} onClose={() => setOpen(false)} />}
    </>
  );
};

export default EmailStudentButton;
