import React, { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { emailAPI, formatApiError } from '../../utils/api';
import { hasStaffRole } from '../../utils/staffRoles';
import { PLACEHOLDERS } from '../../utils/emailTemplates';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';

const EMPTY = { name: '', subject: '', body: '' };

const EmailTemplatesPage = () => {
  const { user } = useAuth();
  const allowed = hasStaffRole(user, 'head_admission');
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      setTemplates((await emailAPI.getTemplates()).data);
    } catch (error) {
      toast.error('Could not load templates', { description: formatApiError(error) });
    } finally {
      setLoading(false);
    }
  }, [allowed]);
  useEffect(() => { load(); }, [load]);

  if (!allowed) return <Navigate to="/admin/dashboard" replace />;

  const set = (key) => (e) => setEditing((prev) => ({ ...prev, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing.id) await emailAPI.updateTemplate(editing.id, editing);
      else await emailAPI.createTemplate(editing);
      toast.success('Template saved');
      setEditing(null);
      load();
    } catch (error) {
      toast.error('Could not save the template', { description: formatApiError(error) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (template) => {
    if (!window.confirm(`Delete the template "${template.name}"?`)) return;
    try {
      await emailAPI.deleteTemplate(template.id);
      load();
    } catch (error) {
      toast.error('Could not delete the template', { description: formatApiError(error) });
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl space-y-5" data-testid="email-templates-page">
      <div className="page-banner flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#111827] font-['Outfit'] tracking-tight">Email Templates</h1>
          <p className="text-sm text-[#6B7280] mt-1">Ready-made emails staff can send to students.</p>
        </div>
        <Button onClick={() => setEditing(EMPTY)} className="gap-2 bg-[#042C53] hover:bg-[#0C447C] text-white">
          <Plus size={14} /> New template
        </Button>
      </div>

      {loading && <p className="text-sm text-slate-500 py-8 text-center">Loading...</p>}
      {!loading && templates.length === 0 && (
        <Card className="p-8 text-center text-sm text-slate-500 border-[#E5E7EB] shadow-none">No templates yet.</Card>
      )}

      <div className="space-y-3">
        {templates.map((t) => (
          <Card key={t.id} className="p-4 border-[#E5E7EB] shadow-none bg-white">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-[#111827]">{t.name}</p>
                <p className="text-sm text-slate-700 mt-0.5 truncate">{t.subject}</p>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2 whitespace-pre-line">{t.body}</p>
              </div>
              <div className="flex gap-1 shrink-0">
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(t)} aria-label={`Edit ${t.name}`}><Pencil size={14} /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => remove(t)} aria-label={`Delete ${t.name}`} className="text-red-600"><Trash2 size={14} /></Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <Dialog open onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-['Outfit']">{editing.id ? 'Edit template' : 'New template'}</DialogTitle>
              <DialogDescription>
                These are filled in for each student: {PLACEHOLDERS.map(([key, label]) => `{{${key}}} (${label.toLowerCase()})`).join(', ')}.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="template-name">Template name</Label>
                <Input id="template-name" value={editing.name} onChange={set('name')} required maxLength={100} placeholder="Welcome" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="template-subject">Subject</Label>
                <Input id="template-subject" value={editing.subject} onChange={set('subject')} required maxLength={200} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="template-body">Message</Label>
                <Textarea id="template-body" value={editing.body} onChange={set('body')} required maxLength={5000} rows={10} placeholder={'Hi {{student_name}},\n\n...\n\nRegards,\n{{staff_name}}'} />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
                <Button type="submit" disabled={saving} className="bg-[#042C53] hover:bg-[#0C447C] text-white">{saving ? 'Saving...' : 'Save'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default EmailTemplatesPage;
