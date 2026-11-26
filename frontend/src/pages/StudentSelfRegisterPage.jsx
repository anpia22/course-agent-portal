import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { studentLinkAPI, formatApiError } from '../utils/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';

const STUDENT_TYPES = ['International Student', 'Local (Malaysian) Student'];
const QUALIFICATIONS = ['SPM / O-Level', 'STPM / A-Level', 'Foundation', 'Diploma', "Bachelor's Degree", "Master's Degree", 'Other'];
const DOCUMENTS = [
  { field: 'passport', label: 'Passport / IC' },
  { field: 'photo', label: 'Photo' },
  { field: 'results', label: 'Results' },
];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const SELECT_CLASS = 'w-full h-10 rounded-md border border-input bg-white px-3 text-sm';

const EMPTY_FORM = {
  name: '', email: '', phone: '', studentType: STUDENT_TYPES[0], nationality: '',
  education: '', universityId: '', courseInterested: '', message: '',
};

const Shell = ({ children }) => (
  <div className="min-h-screen bg-slate-50 px-4 py-8">
    <div className="mx-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
      {children}
    </div>
  </div>
);

const Field = ({ id, label, required, children }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}{required && <span className="text-red-500"> *</span>}</Label>
    {children}
  </div>
);

// Public form a student opens from a staff member's link or QR code. No sign-in.
const StudentSelfRegisterPage = () => {
  const { code } = useParams();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [files, setFiles] = useState({});
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    studentLinkAPI.getForm(code)
      .then((res) => setInfo(res.data))
      .catch((err) => setLoadError(formatApiError(err)));
  }, [code]);

  const courseNames = useMemo(() => {
    const courses = (info?.courses || []).filter(
      (c) => !form.universityId || c.universityIds.length === 0 || c.universityIds.map(String).includes(form.universityId)
    );
    return [...new Set(courses.map((c) => c.name))];
  }, [info, form.universityId]);

  const set = (key) => (e) => {
    const { value } = e.target;
    setForm((prev) => ({ ...prev, [key]: value, ...(key === 'universityId' ? { courseInterested: '' } : {}) }));
  };

  const pickFile = (field) => (e) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > MAX_FILE_BYTES) {
      e.target.value = '';
      setError('Each file must be 5MB or smaller.');
      setFiles((prev) => ({ ...prev, [field]: null }));
      return;
    }
    setError('');
    setFiles((prev) => ({ ...prev, [field]: file }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = new FormData();
      Object.entries(form).forEach(([key, value]) => data.append(key, value));
      data.append('consent', String(consent));
      DOCUMENTS.forEach(({ field }) => files[field] && data.append(field, files[field]));
      await studentLinkAPI.register(code, data);
      setDone(true);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <Shell>
        <div className="text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="text-sm text-slate-700">{loadError}</p>
        </div>
      </Shell>
    );
  }

  if (!info) return <Shell><p className="text-sm text-slate-500 text-center">Loading...</p></Shell>;

  if (done) {
    return (
      <Shell>
        <div className="text-center space-y-3" data-testid="student-register-done">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-semibold text-slate-900">Thank you, {form.name}</h1>
          <p className="text-sm text-slate-600">
            Your details have been sent to {info.ownerName}{info.isAgent ? '' : ' at QStudy'}, who will contact you soon.
          </p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="text-2xl font-semibold text-slate-900 font-['Outfit']">Student registration</h1>
      <p className="text-sm text-slate-600 mt-1 mb-6">
        Study in Malaysia with QStudy. {info.isAgent ? 'Your agent' : 'Your counsellor'}: <strong>{info.ownerName}</strong>
      </p>

      <form onSubmit={submit} className="space-y-4" data-testid="student-register-form">
        <Field id="name" label="Full name (as in passport)" required>
          <Input id="name" value={form.name} onChange={set('name')} required minLength={2} maxLength={100} autoComplete="name" />
        </Field>
        <Field id="email" label="Email" required>
          <Input id="email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        </Field>
        <Field id="phone" label="Phone / WhatsApp, with country code" required>
          <Input id="phone" type="tel" value={form.phone} onChange={set('phone')} required placeholder="+60 12 345 6789" autoComplete="tel" />
        </Field>
        <Field id="studentType" label="Student category" required>
          <select id="studentType" value={form.studentType} onChange={set('studentType')} className={SELECT_CLASS}>
            {STUDENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        {form.studentType === STUDENT_TYPES[0] && (
          <Field id="nationality" label="Nationality">
            <Input id="nationality" value={form.nationality} onChange={set('nationality')} autoComplete="country-name" />
          </Field>
        )}
        <Field id="education" label="Highest qualification" required>
          <select id="education" value={form.education} onChange={set('education')} required className={SELECT_CLASS}>
            <option value="">Select...</option>
            {QUALIFICATIONS.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
        </Field>
        <Field id="universityId" label="Preferred university">
          <select id="universityId" value={form.universityId} onChange={set('universityId')} className={SELECT_CLASS}>
            <option value="">Not sure yet</option>
            {info.universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field id="courseInterested" label="Preferred course">
          <select id="courseInterested" value={form.courseInterested} onChange={set('courseInterested')} className={SELECT_CLASS}>
            <option value="">Not sure yet</option>
            {courseNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>

        <div className="space-y-3 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-900">Documents (optional, PDF, JPG or PNG, up to 5MB each)</p>
          {DOCUMENTS.map(({ field, label }) => (
            <Field key={field} id={field} label={label}>
              <input id={field} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={pickFile(field)} className="block w-full text-sm" />
            </Field>
          ))}
        </div>

        <Field id="message" label="Anything you would like to ask?">
          <Textarea id="message" value={form.message} onChange={set('message')} maxLength={1000} rows={3} />
        </Field>

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-1" />
          <span>I confirm these details are correct and agree that QStudy may keep them and contact me about my application.</span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-red-600 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </p>
        )}

        <Button type="submit" disabled={submitting} className="w-full bg-[#042C53] hover:bg-[#0C447C] text-white">
          {submitting ? 'Sending...' : 'Register'}
        </Button>
      </form>
    </Shell>
  );
};

export default StudentSelfRegisterPage;
