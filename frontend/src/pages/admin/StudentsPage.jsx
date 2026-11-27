import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import {
  Search, Plus, Download, Flag, User, Mail, Phone,
  ChevronRight, ChevronLeft, FileText, CheckCircle2, AlertCircle,
  X, MessageSquare, Bell, ArrowUpRight,
  Pencil, LayoutGrid, List, Shield, Clock, XCircle,
  Check, Filter, RefreshCw, GraduationCap, Briefcase, QrCode
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { hasStaffRole } from '../../utils/staffRoles';
import { toast } from 'sonner';
import StudentRegistrationModal from '../../components/modals/StudentRegistrationModal';
import StudentLinkDialog from '../../components/modals/StudentLinkDialog';
import WhatsAppButton from '../../components/common/WhatsAppButton';
import EmailStudentButton from '../../components/common/EmailStudentButton';
import { AgencyLogo } from '../../components/common/AgencyLogo';
import DocumentReviewDialog from '../../components/modals/DocumentReviewDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../../components/ui/dialog';
import { cn } from '@/lib/utils';
import { studentVerificationAPI, agentAPI, formatApiError } from '../../utils/api';
import { getStudentStageInfo, getStudentJourneyIndex, getStageLabel, STUDENT_JOURNEY, STUDENT_FUNNEL, VISA_SUBSTAGE_CHIPS, getFunnelKey } from '../../utils/studentProgress';
import {
  STUDENT_VERIFICATION_STATUS,
  STUDENT_VERIFICATION_STATUS_LABELS
} from '../../constants/status';

const DOC_STATUS_LABELS = {
  CorrectionRequired: 'More Information Required',
  UnderReview: 'Under Review'
};


const DEFAULT_DOC_CATEGORIES = [
  { label: 'Passport', value: 'Passport', mandatory: false },
  { label: 'Academic Transcripts', value: 'Transcript', mandatory: false },
  { label: 'IELTS Score Card', value: 'LanguageTest', mandatory: false }
];

const StudentsPage = () => {
  const { user } = useAuth();
  const {
    students,
    agents,
    universities,
    deleteStudent,
    fetchStudents,
    verifyStudentDocument,
    viewStudentDocument,
    requestStudentDocument,
    loading
  } = useData();
  const navigate = useNavigate();

  // Tab: 'all' (All Students) or 'queue' (Verification). Kept in the URL so links and refreshes land on the right view
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'queue' ? 'queue' : 'all';
  const setActiveTab = (tab) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (tab === 'queue') next.set('tab', 'queue');
      else next.delete('tab');
      return next;
    }, { replace: true });
  };

  const [searchQuery, setSearchQuery] = useState('');
  // Supervisory Account Manager filter (for leadership roles)
  const [amFilter, setAmFilter] = useState(searchParams.get('am') || 'all');
  const [accountManagers, setAccountManagers] = useState([]);
  // Which agent registered the student ('all' = everyone); ?agent=<id> pre-selects it
  const [agentFilter, setAgentFilter] = useState(searchParams.get('agent') || 'all');
  const [stageFilter, setStageFilter] = useState('all');
  const [subStageFilter, setSubStageFilter] = useState('all');
  const [visaPopupOpen, setVisaPopupOpen] = useState(false);

  useEffect(() => {
    if (user?.staffRole !== 'account_manager') {
      agentAPI.getAccountManagers?.().then(res => setAccountManagers(res.data || [])).catch(() => {});
    }
  }, [user?.staffRole]);
  const [countryFilter, setCountryFilter] = useState('all');
  // 'newest' keeps the order from the server; the others sort the master list
  const [sortMode, setSortMode] = useState('newest');
  const [universityFilter, setUniversityFilter] = useState('all');
  const [docFilter, setDocFilter] = useState('all');
  const [verificationFilter, setVerificationFilter] = useState('all');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const stepperRef = useRef(null);

  // Auto-scroll the Journey Stepper to center on the student's active stage
  useEffect(() => {
    if (selectedStudentId) {
      const student = (students || []).find(s => String(s.id || s._id) === String(selectedStudentId));
      if (student) {
        const scrollToActive = () => {
          if (stepperRef.current) {
            const currentIdx = getStudentJourneyIndex(student);
            const stepWidth = 88;
            const containerWidth = stepperRef.current.clientWidth || 340;
            const targetScroll = Math.max(0, (currentIdx * stepWidth) - (containerWidth / 2) + (stepWidth / 2));
            stepperRef.current.scrollLeft = targetScroll;
          }
        };
        scrollToActive();
        const timer = setTimeout(scrollToActive, 250);
        return () => clearTimeout(timer);
      }
    }
  }, [selectedStudentId, students]);
  const paramUni = searchParams.get('university') || '';
  const paramCourse = searchParams.get('course') || '';
  const paramAction = searchParams.get('action');

  const [showAddModal, setShowAddModal] = useState(paramAction === 'register' || Boolean(paramUni || paramCourse));

  const handleCloseModal = (open) => {
    setShowAddModal(open);
    if (!open && (paramUni || paramCourse || paramAction)) {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('university');
        next.delete('course');
        next.delete('action');
        return next;
      }, { replace: true });
    }
  };
  const [showLinkDialog, setShowLinkDialog] = useState(false);
  const [displayMode, setDisplayMode] = useState('table');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  // Verification Queue State
  const [queueStudents, setQueueStudents] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueStatusFilter, setQueueStatusFilter] = useState('all');
  const [queuePage, setQueuePage] = useState(1);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueTotalPages, setQueueTotalPages] = useState(1);
  const [queueLimit] = useState(20);
  const [queueActionLoading, setQueueActionLoading] = useState(false);

  // Fetch Verification Queue
  // The queue is searched server-side, so it uses the settled text, and stale responses are dropped
  const [debouncedSearch] = useDebouncedValue(searchQuery);
  const queueRequestIdRef = useRef(0);

  const fetchQueue = useCallback(async () => {
    const requestId = ++queueRequestIdRef.current;
    try {
      setLoadingQueue(true);
      const params = {
        page: queuePage,
        limit: queueLimit,
        envelope: 'true'
      };
      if (queueStatusFilter !== 'all') {
        params.status = queueStatusFilter;
      }
      if (debouncedSearch.trim()) {
        params.search = debouncedSearch.trim();
      }
      if (agentFilter !== 'all') {
        params.agentId = agentFilter;
      }

      const res = await studentVerificationAPI.getQueue(params);
      if (requestId !== queueRequestIdRef.current) return;
      if (res.data?.students) {
        setQueueStudents(res.data.students);
        setQueueTotal(res.data.total || 0);
        setQueueTotalPages(res.data.totalPages || 1);
      } else if (Array.isArray(res.data)) {
        setQueueStudents(res.data);
        setQueueTotal(res.data.length);
        setQueueTotalPages(1);
      }
    } catch (err) {
      if (requestId !== queueRequestIdRef.current) return;
      console.error('Failed to fetch verification queue:', err);
      toast.error('Failed to load verification queue');
    } finally {
      if (requestId === queueRequestIdRef.current) setLoadingQueue(false);
    }
  }, [queuePage, queueLimit, queueStatusFilter, debouncedSearch, agentFilter]);

  useEffect(() => {
    if (activeTab === 'queue') {
      fetchQueue();
    }
  }, [activeTab, fetchQueue]);

  useEffect(() => {
    setQueuePage(1);
  }, [debouncedSearch, agentFilter]);

  // Quick initiate from queue
  const handleQuickInitiate = async (studentId) => {
    try {
      setQueueActionLoading(true);
      await studentVerificationAPI.initiate(studentId);
      toast.success('Verification initiated');
      fetchQueue();
      fetchStudents();
    } catch (err) {
      toast.error('Failed to initiate verification', { description: formatApiError(err) });
    } finally {
      setQueueActionLoading(false);
    }
  };

  // Helper Functions
  const getDocStatus = useCallback((student) => {
    if (!student) return 'missing';

    const required = DEFAULT_DOC_CATEGORIES;

    if (required.length === 0) return 'complete';

    const uploadedDocs = student.documents || [];

    const mandatoryDocs = required.filter(d => d.mandatory !== false);
    const hasMissingMandatory = mandatoryDocs.some(req => {
      const doc = uploadedDocs.find(d => (d.category || '').toLowerCase() === (req.value || '').toLowerCase());
      return !doc || (doc.status || '').toLowerCase() !== 'approved';
    });

    if (hasMissingMandatory) return 'missing';

    const hasUnapproved = uploadedDocs.some(d => (d.status || '').toLowerCase() !== 'approved');
    if (hasUnapproved) return 'pending';

    return 'complete';
  }, []);

  const getStudentName = (s) => {
    if (!s) return 'N/A';
    if (s.name) return s.name;
    const cf = s.customFields || {};
    if (cf.name) return cf.name;
    if (cf instanceof Map && cf.has('name')) return cf.get('name');
    const entries = cf instanceof Map ? Array.from(cf.entries()) : Object.entries(cf);
    for (const [k, v] of entries) {
      if (typeof v === 'string' && k.toLowerCase().includes('name')) return v;
    }
    for (const [k, v] of entries) {
      if (typeof v === 'string' && k.startsWith('field_') && !v.includes('@') && !v.match(/^[+\d\s-]{8,}$/)) return v;
    }
    return 'N/A';
  };

  const getUniversityName = useCallback((s) => {
    if (!s) return 'Not specified';
    const cf = s.customFields || {};
    const uId = s.universityId || cf.universityId || (cf instanceof Map ? cf.get('universityId') : null);
    if (uId && universities) {
      const u = universities.find(uni => String(uni.id) === String(uId) || String(uni._id) === String(uId));
      if (u) return u.name;
    }
    const uName = s.university || cf.university || cf.universityName || (cf instanceof Map ? (cf.get('university') || cf.get('universityName')) : null);
    if (uName && uName !== 'Not specified') return uName;
    if (s.applications && s.applications.length > 0) {
      const app = s.applications[0];
      return app.university?.name || app.universityName || 'Not specified';
    }
    return 'Not specified';
  }, [universities]);

  const getVerificationStatus = (s) => {
    return s?.verificationStatus || STUDENT_VERIFICATION_STATUS.PENDING;
  };

  const getVerificationBadge = (status) => {
    switch (status) {
      case STUDENT_VERIFICATION_STATUS.VERIFIED:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Verified
          </span>
        );
      case STUDENT_VERIFICATION_STATUS.UNDER_REVIEW:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-800">
            <Clock className="w-3 h-3 text-blue-600" />
            Under Review
          </span>
        );
      case STUDENT_VERIFICATION_STATUS.REJECTED:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-100 text-red-800">
            <XCircle className="w-3 h-3 text-red-600" />
            Rejected
          </span>
        );
      case STUDENT_VERIFICATION_STATUS.PENDING:
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800">
            <AlertCircle className="w-3 h-3 text-amber-600" />
            Pending
          </span>
        );
    }
  };

  const getAgentIdOf = (s) => s?.agentId?.id || s?.agentId?._id || s?.agentId || null;

  // Agents for the dropdown (scoped by Account Manager filter when set)
  const agentOptions = useMemo(() => {
    const counts = new Map();
    students.forEach(s => {
      const id = s?.agentId?.id || s?.agentId?._id || s?.agentId;
      if (id) counts.set(String(id), (counts.get(String(id)) || 0) + 1);
    });
    const pool = amFilter === 'all'
      ? agents
      : agents.filter(a => String(a.accountManagerId || a.accountManager?.id || '') === String(amFilter));
    return pool
      .map(a => {
        const id = String(a.id || a._id);
        return {
          id,
          count: counts.get(id) || 0,
          label: a.agencyName || a.name || 'Agent',
          sub: a.agentCode
        };
      })
      .sort((x, y) => x.label.localeCompare(y.label));
  }, [students, agents, amFilter]);

  // Selected agent object (for cascade student dropdown and bottom-right summary card)
  const selectedAgentObj = useMemo(() => {
    if (!agentFilter || agentFilter === 'all' || agentFilter === 'direct') return null;
    return agents.find(a => String(a.id || a._id) === String(agentFilter)) || null;
  }, [agents, agentFilter]);

  // Cascade student dropdown options for the selected agent (latest students on top)
  const cascadeStudents = useMemo(() => {
    if (!selectedAgentObj) return [];
    const aid = String(selectedAgentObj.id || selectedAgentObj._id);
    return students
      .filter(s => String(getAgentIdOf(s)) === aid)
      .sort((a, b) => new Date(b.createdAt || b.submittedAt || 0) - new Date(a.createdAt || a.submittedAt || 0));
  }, [students, selectedAgentObj]);

  const getAgentName = (agentId) => {
    if (!agentId) return 'Admin / Direct';
    if (typeof agentId === 'object' && agentId !== null) return agentId.name || 'Admin';
    const agent = agents.find(a => a.id === agentId || a._id === agentId);
    if (agent?.name) return agent.name;
    // Direct students belong to a staff member, who is not in the agents list
    const owner = students.find(s => s.agent && String(s.agent.id) === String(agentId))?.agent;
    return owner?.name || 'Unknown Agent';
  };

  // Derived Data & Filtering
  const baseFilteredStudents = useMemo(() => {
    const matches = students.filter(s => {
      if (amFilter !== 'all') {
        const aid = getAgentIdOf(s);
        const ag = agents.find(x => String(x.id || x._id) === String(aid));
        if (!ag || String(ag.accountManagerId || ag.accountManager?.id || '') !== String(amFilter)) return false;
      }
      if (agentFilter === 'direct' && getAgentIdOf(s)) return false;
      if (agentFilter !== 'all' && agentFilter !== 'direct' && String(getAgentIdOf(s)) !== String(agentFilter)) return false;
      if (stageFilter !== 'all' && getFunnelKey(s) !== stageFilter) return false;
      if (subStageFilter !== 'all' && (s.pipelineStage || 'Application') !== subStageFilter) return false;
      const name = getStudentName(s).toLowerCase();
      const cf = s.customFields || {};
      const email = (s.email || cf.email || (cf instanceof Map ? cf.get('email') : '') || '').toLowerCase();
      const phone = (s.phone || cf.phone || (cf instanceof Map ? cf.get('phone') : '') || '');
      const country = (s.country || cf.country || (cf instanceof Map ? cf.get('country') : '') || '').toLowerCase();
      const q = searchQuery.toLowerCase();

      if (searchQuery && !name.includes(q) && !email.includes(q) && !phone.includes(q) && !country.includes(q)) return false;
      if (countryFilter !== 'all' && (s.country || cf.country) !== countryFilter) return false;
      if (universityFilter !== 'all') {
        const uId = s.universityId || cf.universityId || (cf instanceof Map ? cf.get('universityId') : null);
        const uName = getUniversityName(s);
        if (String(uId) !== String(universityFilter) && uName !== universityFilter) return false;
      }
      if (docFilter !== 'all' && getDocStatus(s) !== docFilter) return false;
      if (verificationFilter !== 'all' && getVerificationStatus(s) !== verificationFilter) return false;

      return true;
    });
    if (sortMode === 'newest') return matches;
    const keyOf = {
      name: (s) => getStudentName(s),
      agent: (s) => getAgentName(s.agentId),
      country: (s) => s.country || (s.customFields || {}).country || '',
    }[sortMode];
    return [...matches].sort((a, b) => String(keyOf(a)).localeCompare(String(keyOf(b)), undefined, { sensitivity: 'base' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, agents, amFilter, agentFilter, stageFilter, subStageFilter, searchQuery, countryFilter, universityFilter, docFilter, verificationFilter, sortMode, getDocStatus, getUniversityName]);

  const funnelCounts = useMemo(() => {
    const counts = { all: students.length };
    STUDENT_FUNNEL.forEach(g => {
      counts[g.key] = students.filter(s => getFunnelKey(s) === g.key).length;
    });
    return counts;
  }, [students]);

  const subStageCounts = useMemo(() => {
    const counts = {};
    VISA_SUBSTAGE_CHIPS.forEach(ch => {
      counts[ch.key] = students.filter(s => (s.pipelineStage || 'Application') === ch.key).length;
    });
    return counts;
  }, [students]);

  const filteredStudents = baseFilteredStudents;

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredStudents, currentPage]
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, agentFilter, countryFilter, universityFilter, docFilter, verificationFilter]);

  // Verification counts per status for the chips (the queue itself is paged server-side)
  const verificationCounts = useMemo(() => {
    const counts = { all: 0, Pending: 0, UnderReview: 0, Verified: 0, Rejected: 0 };
    students.forEach(s => {
      if (agentFilter === 'direct' ? getAgentIdOf(s) : agentFilter !== 'all' && String(getAgentIdOf(s)) !== String(agentFilter)) return;
      counts.all += 1;
      const st = getVerificationStatus(s);
      if (counts[st] !== undefined) counts[st] += 1;
    });
    return counts;
  }, [students, agentFilter]);

  const kpis = useMemo(() => {
    const total = baseFilteredStudents.length;
    const missingDocs = baseFilteredStudents.filter(s => getDocStatus(s) === 'missing').length;
    const pendingDocs = baseFilteredStudents.filter(s => getDocStatus(s) === 'pending').length;
    const verifiedStudents = baseFilteredStudents.filter(s => getVerificationStatus(s) === 'Verified').length;
    const unverifiedStudents = baseFilteredStudents.filter(s => getVerificationStatus(s) === 'Pending' || getVerificationStatus(s) === 'UnderReview').length;

    return {
      total,
      missingDocs,
      pendingDocs,
      verifiedStudents,
      unverifiedStudents,
      verifiedPerc: total ? Math.round((verifiedStudents / total) * 100) : 0
    };
  }, [baseFilteredStudents, getDocStatus]);

  const uniqueCountries = useMemo(() => {
    const countries = new Set();
    students.forEach(s => {
      const cf = s.customFields || {};
      const c = s.country || cf.country || (cf instanceof Map ? cf.get('country') : null);
      if (c) countries.add(c);
    });
    return Array.from(countries);
  }, [students]);

  const getStudentValue = (student, key, fallbackLabel) => {
    if (!student) return 'N/A';
    if (student[key] && student[key] !== 'Not specified') return student[key];

    let cf = student.customFields;
    if (cf instanceof Map) cf = Object.fromEntries(cf);
    if (!cf) return 'N/A';

    if (cf[key]) return cf[key];

    return 'N/A';
  };

  const getInitials = (name) => {
    if (!name || name === 'N/A') return '??';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  // Review actions that need remarks (More Information Required / Rejected) open a dialog first
  const [reviewDialog, setReviewDialog] = useState({ open: false, studentId: null, docId: null, status: null, label: '' });

  const submitDocumentReview = async (studentId, docId, status, remarks = '') => {
    try {
      await verifyStudentDocument(studentId, docId, { status, remarks });
      toast.success(`Document marked as ${status === 'CorrectionRequired' ? 'More Information Required' : status}`);
    } catch (error) {
      toast.error(`Failed to update document status`);
    }
  };

  const handleVerifyDocument = (studentId, docId, status) => {
    if (status === 'CorrectionRequired' || status === 'Rejected') {
      const student = students.find(s => (s.id || s._id) === studentId);
      const doc = (student?.documents || []).find(d => (d.id || d._id) === docId);
      setReviewDialog({ open: true, studentId, docId, status, label: doc?.category || 'Document' });
      return;
    }
    return submitDocumentReview(studentId, docId, status);
  };

  const selectedStudent = useMemo(() => {
    return students.find(s => (s.id === selectedStudentId || s._id === selectedStudentId));
  }, [students, selectedStudentId]);

  const requiredDocs = DEFAULT_DOC_CATEGORIES;

  if (loading && students.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#042C53]"></div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 font-sans bg-[#F9FAFB] min-h-screen">
      {/* Top Row */}
      <div className="page-banner flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#111827] font-['Outfit'] tracking-tight">Student Management</h1>
          <p className="text-xs sm:text-sm text-[#6B7280] mt-0.5">
            {baseFilteredStudents.length.toLocaleString()} students across all verification states
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="inline-flex items-center text-xs font-semibold h-10 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-all hover:text-[#042C53]"
            onClick={() => toast.info('Export started...')}
          >
            <Download size={14} className="mr-2" /> Export
          </button>
          {hasStaffRole(user, 'account_manager', 'head_recruitment', 'head_admission') && (
            <button
              className="inline-flex items-center text-xs font-semibold h-10 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-all hover:text-[#042C53]"
              onClick={() => setShowLinkDialog(true)}
            >
              <QrCode size={14} className="mr-2" /> My Student Link
            </button>
          )}
          {hasStaffRole(user) && (
            <button
              className="flex items-center gap-2 text-xs font-bold h-10 px-5 rounded-lg bg-[#042C53] hover:bg-[#0C447C] text-white shadow-lg shadow-[#042C53]/10 transition-all active:scale-95"
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={14} /> Add Student
            </button>
          )}
        </div>
      </div>

      {/* Tabs: All Students vs Verification Queue */}
      <div className="flex border-b border-slate-200 mb-6 gap-4 sm:gap-6 scroll-row">
        <button
          onClick={() => setActiveTab('all')}
          className={cn(
            "pb-3 text-sm font-bold transition-all relative whitespace-nowrap shrink-0",
            activeTab === 'all'
              ? "text-[#042C53] border-b-2 border-[#042C53]"
              : "text-[#6B7280] hover:text-[#111827]"
          )}
        >
          All Students
          <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700">
            {students.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('queue')}
          className={cn(
            "pb-3 text-sm font-bold transition-all relative flex items-center gap-2 whitespace-nowrap shrink-0",
            activeTab === 'queue'
              ? "text-[#042C53] border-b-2 border-[#042C53]"
              : "text-[#6B7280] hover:text-[#111827]"
          )}
        >
          <Shield className="w-4 h-4" />
          Verification
          <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-800 font-bold">
            {verificationCounts.Pending + verificationCounts.UnderReview} to review
          </span>
        </button>
      </div>

      {activeTab === 'all' ? (
        <>
          {/* Single Row of Pipeline Cards (All Students -> Application -> Offer Letter Issued -> Fees Paid -> Visa in Process -> Visa 100%) */}
          <div className="stat-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4 mb-6">
            <div
              onClick={() => { setStageFilter('all'); setSubStageFilter('all'); }}
              className={cn(
                'cursor-pointer p-3 sm:p-4 rounded-xl border transition-all bg-white',
                stageFilter === 'all' && subStageFilter === 'all'
                  ? 'border-[#378ADD] shadow-sm ring-1 ring-[#378ADD]/20'
                  : 'border-[#E5E7EB] hover:border-slate-300'
              )}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-slate-400" />
                <span className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider">All Students</span>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-[#111827] font-['Outfit']">{funnelCounts.all}</div>
              <div className="text-xs text-[#6B7280] mt-1">All registrations</div>
            </div>
            {STUDENT_FUNNEL.map(group => (
              <div
                key={group.key}
                onClick={() => {
                  setStageFilter(group.key);
                  setSubStageFilter('all');
                  if (group.key === 'InVisa') setVisaPopupOpen(true);
                }}
                className={cn(
                  'cursor-pointer p-4 rounded-xl border transition-all bg-white',
                  stageFilter === group.key
                    ? 'border-[#378ADD] shadow-sm ring-1 ring-[#378ADD]/20'
                    : 'border-[#E5E7EB] hover:border-slate-300'
                )}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: group.color }} />
                  <span className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider">{group.label}</span>
                </div>
                <div className="text-2xl font-bold text-[#111827] font-['Outfit']">{funnelCounts[group.key] || 0}</div>
                <div className="text-xs text-[#6B7280] mt-1">{group.hint}</div>
              </div>
            ))}
          </div>

          {subStageFilter !== 'all' && (
            <div className="flex items-center gap-2 mb-4">
              <span className="text-xs text-[#4B5563]">
                Filtered by stage: <strong className="text-[#042C53]">{VISA_SUBSTAGE_CHIPS.find(c => c.key === subStageFilter)?.label || subStageFilter}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSubStageFilter('all')}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Clear filter
              </button>
            </div>
          )}

          {/* Pop-up for Visa in Process Details */}
          <Dialog open={visaPopupOpen} onOpenChange={setVisaPopupOpen}>
            <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
              <DialogHeader className="px-6 pt-6 pb-4 border-b border-[#E5E7EB] space-y-1">
                <DialogTitle className="font-['Outfit'] text-lg">Visa in process</DialogTitle>
                <DialogDescription>Select a visa stage to filter students or view stage numbers</DialogDescription>
              </DialogHeader>
              <div className="px-6 py-5 max-h-[65vh] overflow-y-auto">
                <ul className="space-y-3">
                  {VISA_SUBSTAGE_CHIPS.map((chip) => {
                    const cnt = subStageCounts[chip.key] || 0;
                    const active = subStageFilter === chip.key;
                    return (
                      <li key={chip.key}>
                        <button
                          type="button"
                          onClick={() => {
                            setStageFilter('all');
                            setSubStageFilter(active ? 'all' : chip.key);
                            setVisaPopupOpen(false);
                          }}
                          className={cn(
                            'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all',
                            active
                              ? 'bg-[#042C53] text-white border-[#042C53]'
                              : 'bg-slate-50 hover:bg-white text-[#374151] border-[#E5E7EB] hover:border-[#042C53]'
                          )}
                        >
                          <span>{chip.label}</span>
                          <span className={cn('font-bold tabular-nums', active ? 'text-white' : 'text-[#111827]')}>{cnt}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </DialogContent>
          </Dialog>

          {/* Single Unified Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 mb-5">
            <div className="relative flex-1 min-w-0">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B7280]" />
              <input
                type="text"
                placeholder="Search by student name, email, or phone…"
                className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-[#E5E7EB] outline-none focus:border-[#042C53] focus:ring-2 focus:ring-[#042C53]/5 transition-all bg-white"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              {user?.staffRole !== 'account_manager' && accountManagers.length > 0 && (
                <select
                  className={cn(
                    "text-xs font-semibold px-3 py-2 rounded-xl border bg-white outline-none w-full sm:w-auto",
                    amFilter !== 'all' ? "border-[#534AB7] text-[#534AB7] bg-[#EEEDFE]/30" : "border-[#E5E7EB]"
                  )}
                  value={amFilter}
                  onChange={(e) => { setAmFilter(e.target.value); setAgentFilter('all'); }}
                  title="Filter by Account Manager"
                >
                  <option value="all">All Account Managers</option>
                  {accountManagers.map(am => (
                    <option key={am.id} value={am.id}>AM: {am.name}</option>
                  ))}
                </select>
              )}

              <select
                className={cn(
                  "text-xs font-semibold px-3 py-2 rounded-xl border bg-white outline-none w-full sm:w-auto",
                  agentFilter !== 'all' ? "border-[#042C53] text-[#042C53]" : "border-[#E5E7EB]"
                )}
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                title="Select agent to filter students"
              >
                <option value="all">{ user?.staffRole === 'account_manager' ? 'My Assigned Agents (All)' : 'All Agents' }</option>
                {user?.staffRole !== 'account_manager' && <option value="direct">Admin / Direct</option>}
                {agentOptions.map(a => (
                  <option key={a.id} value={a.id}>{a.label}{a.sub ? ` (${a.sub})` : ''} · {a.count}</option>
                ))}
              </select>
            </div>

            {selectedAgentObj && (
              <select
                className="text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#042C53] bg-[#E6F1FB]/40 text-[#042C53] outline-none"
                value={selectedStudentId || ''}
                onChange={(e) => {
                  if (e.target.value) setSelectedStudentId(e.target.value);
                }}
                title="Students of selected agent (latest on top)"
              >
                <option value="">Jump to Student ({cascadeStudents.length})…</option>
                {cascadeStudents.map(cs => (
                  <option key={cs.id || cs._id} value={cs.id || cs._id}>
                    {getStudentName(cs)} — {getStudentStageInfo(cs).label}
                  </option>
                ))}
              </select>
            )}

            <select
              className="text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#E5E7EB] bg-white outline-none"
              value={universityFilter}
              onChange={(e) => setUniversityFilter(e.target.value)}
            >
              <option value="all">All Universities</option>
              {universities?.map(u => (
                <option key={u.id || u._id} value={u.id || u._id}>{u.name}</option>
              ))}
            </select>

            <select
              className="text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#E5E7EB] bg-white outline-none"
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
            >
              <option value="all">All Verification</option>
              <option value="Pending">Pending</option>
              <option value="UnderReview">Under Review</option>
              <option value="Verified">Verified</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              className="text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#E5E7EB] bg-white outline-none"
              value={docFilter}
              onChange={(e) => setDocFilter(e.target.value)}
            >
              <option value="all">All Docs</option>
              <option value="complete">Complete</option>
              <option value="pending">Pending</option>
              <option value="missing">Missing</option>
            </select>

            <div className="flex bg-white border border-[#E5E7EB] rounded-xl p-1 gap-1">
              <button
                onClick={() => setDisplayMode('table')}
                className={cn(
                  "h-8 w-8 flex items-center justify-center p-0 rounded-lg transition-all",
                  displayMode === 'table' ? "bg-[#E6F1FB] text-[#0C447C] shadow-sm" : "text-slate-400 hover:bg-slate-50 hover:text-[#0C447C]"
                )}
                title="Table view"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                onClick={() => setDisplayMode('grid')}
                className={cn(
                  "h-8 w-8 flex items-center justify-center p-0 rounded-lg transition-all",
                  displayMode === 'grid' ? "bg-[#E6F1FB] text-[#0C447C] shadow-sm" : "text-slate-400 hover:bg-slate-50 hover:text-[#0C447C]"
                )}
                title="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Table / Grid View */}
          {displayMode === 'table' ? (
            <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto shadow-sm mb-6">
              <table className="w-full border-collapse text-sm min-w-[760px]">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Student</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Course & University</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Pipeline Stage</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Verification</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Documents</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Agent</th>
                    <th className="text-[11px] text-[#6B7280] font-bold px-5 py-3.5 text-left uppercase tracking-wider">Registered</th>
                    <th className="w-[60px]"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-16 text-[#6B7280]">
                        <User size={48} className="mx-auto mb-4 opacity-20" />
                        <p className="font-semibold text-sm">No students match the current filters</p>
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map(s => {
                      const docStatus = getDocStatus(s);
                      const verStatus = getVerificationStatus(s);
                      return (
                        <tr
                          key={s.id || s._id}
                          className="border-b border-[#F3F4F6] last:border-0 hover:bg-[#F9FAFB] cursor-pointer transition-colors"
                          onClick={() => setSelectedStudentId(s.id || s._id)}
                        >
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold bg-[#E6F1FB] text-[#0C447C] shrink-0">
                                {getInitials(getStudentName(s))}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-[#111827] truncate">{getStudentName(s)}</div>
                                <div className="text-[11px] text-[#6B7280] truncate">{getStudentValue(s, 'email', 'Email Address') !== 'N/A' ? getStudentValue(s, 'email', 'Email Address') : 'No email'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#111827] truncate">
                                {s.applications?.[0]?.courseName || s.courseInterested || 'General Admission'}
                              </div>
                              <div className="text-[11px] text-[#6B7280] truncate mt-0.5">
                                {getUniversityName(s)}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className={`inline-block text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase tracking-wider whitespace-nowrap ${getStudentStageInfo(s).style}`}>
                              {getStudentStageInfo(s).label}
                            </span>
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            {getVerificationBadge(verStatus)}
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            {docStatus === 'complete' && <span className="inline-block text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase tracking-wider bg-[#EAF3DE] text-[#27500A]">Complete</span>}
                            {docStatus === 'missing' && <span className="inline-block text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase tracking-wider bg-[#FCEBEB] text-[#791F1F]">Missing</span>}
                            {docStatus === 'pending' && <span className="inline-block text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase tracking-wider bg-[#FAEEDA] text-[#633806]">Pending</span>}
                          </td>
                          <td className="px-5 py-4 text-xs whitespace-nowrap" title={getAgentName(s.agentId)}>
                            <button
                              className={cn("font-semibold hover:underline text-left truncate max-w-[150px]", getAgentIdOf(s) ? "text-[#042C53]" : "text-slate-500")}
                              onClick={(e) => { e.stopPropagation(); setAgentFilter(getAgentIdOf(s) ? String(getAgentIdOf(s)) : 'direct'); }}
                              title="Show only this agent's students"
                            >
                              {getAgentName(s.agentId)}
                            </button>
                          </td>
                          <td className="px-5 py-4 text-xs text-[#6B7280] whitespace-nowrap">{new Date(s.createdAt || s.submittedAt).toLocaleDateString()}</td>
                          <td className="px-5 py-4 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/admin/students/${s.id || s._id}`);
                              }}
                              className="w-8 h-8 rounded-lg border border-[#E5E7EB] flex items-center justify-center text-[#6B7280] hover:text-[#042C53] hover:border-[#042C53] transition-all"
                              title="View student profile"
                            >
                              <ChevronRight size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {filteredStudents.length === 0 ? (
                <div className="col-span-full text-center py-16 text-[#6B7280] bg-white border border-[#E5E7EB] rounded-xl">
                  <User size={48} className="mx-auto mb-4 opacity-20" />
                  <p>No students match the current filters</p>
                </div>
              ) : (
                pagedStudents.map(s => {
                  const docStatus = getDocStatus(s);
                  const verStatus = getVerificationStatus(s);
                  return (
                    <div
                      key={s.id || s._id}
                      className="bg-white border border-[#E5E7EB] rounded-2xl p-5 hover:border-[#042C53] hover:shadow-md transition-all cursor-pointer group"
                      onClick={() => setSelectedStudentId(s.id || s._id)}
                    >
                      <div className="flex items-start justify-between mb-4">
                        <div className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold bg-[#E6F1FB] text-[#0C447C] ring-4 ring-[#E6F1FB]/30">
                          {getInitials(getStudentName(s))}
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${getStudentStageInfo(s).style}`}>
                            {getStudentStageInfo(s).label}
                          </span>
                          {getVerificationBadge(verStatus)}
                        </div>
                      </div>

                      <div className="mb-4">
                        <h3 className="font-bold text-[#111827] text-base group-hover:text-[#042C53] transition-colors line-clamp-1">{getStudentName(s)}</h3>
                        <p className="text-xs text-[#6B7280] mt-0.5 truncate">{getStudentValue(s, 'email', 'Email Address')}</p>
                      </div>

                      <div className="space-y-2 mb-4">
                        <div className="flex items-center gap-2 text-[11px] text-[#4B5563] font-medium">
                          <GraduationCap size={12} className="text-[#9CA3AF]" />
                          <span className="truncate">{getUniversityName(s)}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#4B5563] font-medium">
                          <Flag size={12} className="text-[#9CA3AF]" />
                          <span>{getStudentValue(s, 'country', 'Country') || 'N/A'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#4B5563] font-medium">
                          <User size={12} className="text-[#9CA3AF]" />
                          <span>Agent: {getAgentName(s.agentId)}</span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#F3F4F6] flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-widest">{new Date(s.createdAt || s.submittedAt).toLocaleDateString()}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/admin/students/${s.id || s._id}`);
                          }}
                          className="text-[#042C53] group-hover:translate-x-1 transition-transform"
                          title="Open Student Profile"
                        >
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Pagination */}
          {filteredStudents.length > PAGE_SIZE && (
            <div className="flex items-center justify-between text-xs text-slate-600 mb-6">
              <span>
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredStudents.length)} of {filteredStudents.length.toLocaleString()} students
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                  className="px-3 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold"
                >
                  Previous
                </button>
                <span className="font-semibold">Page {currentPage} of {totalPages}</span>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  className="px-3 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50 font-semibold"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        /* Verification Queue Tab */
        <div className="space-y-4 animate-in fade-in duration-300">
          {/* Queue Filter Bar */}
          <div className="flex items-center justify-between gap-4 flex-wrap bg-white p-4 rounded-xl border border-[#E5E7EB] shadow-sm">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-[#042C53]" /> Filter Queue:
              </span>
              <div className="flex gap-1.5">
                {[
                  { label: 'All States', val: 'all', count: verificationCounts.all },
                  { label: 'Pending', val: 'Pending', count: verificationCounts.Pending },
                  { label: 'Under Review', val: 'UnderReview', count: verificationCounts.UnderReview },
                  { label: 'Rejected', val: 'Rejected', count: verificationCounts.Rejected },
                  { label: 'Verified', val: 'Verified', count: verificationCounts.Verified }
                ].map(opt => (
                  <button
                    key={opt.val}
                    onClick={() => {
                      setQueueStatusFilter(opt.val);
                      setQueuePage(1);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                      queueStatusFilter === opt.val
                        ? "bg-[#042C53] text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {opt.label}
                    <span className={cn(
                      "ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                      queueStatusFilter === opt.val ? "bg-white/20 text-white" : "bg-white text-slate-500"
                    )}>
                      {opt.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchQueue}
                className="inline-flex items-center text-xs font-semibold h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                title="Refresh Queue"
              >
                <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", loadingQueue && "animate-spin")} /> Refresh
              </button>
              <span className="text-xs text-slate-500 font-medium">
                Total: <strong className="text-slate-900">{queueTotal}</strong> records
              </span>
            </div>
          </div>

          {/* Queue Table */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full border-collapse text-sm text-left min-w-[760px]">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[22%]">Student</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[13%]">Contact</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[9%]">Country</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[14%]">Agent</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[7%]">Docs</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[13%]">Status</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider w-[9%]">Submitted</th>
                  <th className="text-[10px] text-[#6B7280] font-bold px-4 py-3 uppercase tracking-wider text-right w-[13%]">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {loadingQueue ? (
                  <tr>
                    <td colSpan="8" className="text-center py-16 text-[#6B7280]">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#042C53] mx-auto mb-3"></div>
                      <p className="font-semibold text-xs">Loading verification queue...</p>
                    </td>
                  </tr>
                ) : queueStudents.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-16 text-[#6B7280]">
                      <Shield size={48} className="mx-auto mb-3 opacity-20 text-[#042C53]" />
                      <p className="font-bold text-sm text-slate-800">No students in verification queue</p>
                      <p className="text-xs text-slate-500 mt-0.5">Students will appear here based on their verification status filter.</p>
                    </td>
                  </tr>
                ) : (
                  queueStudents.map((qs) => {
                    const vStatus = qs.verificationStatus || 'Pending';
                    return (
                      <tr key={qs.id || qs._id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-[#E6F1FB] text-[#0C447C] shrink-0">
                              {getInitials(qs.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[#111827] truncate">{qs.name || 'Unknown Student'}</div>
                              <div className="text-[10px] text-[#6B7280] truncate">{qs.email || 'No email'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {qs.phone || 'N/A'}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                          {qs.country || 'N/A'}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {getAgentName(qs.agentId || qs.agent)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {Array.isArray(qs.documents) ? qs.documents.length : 0}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="space-y-1">
                            {getVerificationBadge(vStatus)}
                            {vStatus === 'Rejected' && qs.verificationRejectionReason && (
                              <p className="text-[10px] text-red-500 truncate max-w-[140px]" title={qs.verificationRejectionReason}>
                                {qs.verificationRejectionReason}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#6B7280]">
                          {qs.createdAt ? new Date(qs.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right space-x-2">
                          {vStatus === 'Pending' && (
                            <button
                              disabled={queueActionLoading || qs.readyForVerification === false}
                              title={qs.readyForVerification === false ? 'Verification starts once the student reaches Registration in the visa pipeline' : undefined}
                              onClick={() => handleQuickInitiate(qs.id || qs._id)}
                              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-[#042C53] text-white hover:bg-[#0C447C] transition-all shadow-sm disabled:opacity-50"
                            >
                              Start Verification
                            </button>
                          )}
                          {vStatus === 'UnderReview' && (
                            <button
                              onClick={() => navigate(`/admin/students/${qs.id || qs._id}`)}
                              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-sm"
                            >
                              Review & Decide
                            </button>
                          )}
                          {vStatus === 'Rejected' && (
                            <button
                              disabled={queueActionLoading || qs.readyForVerification === false}
                              title={qs.readyForVerification === false ? 'Verification starts once the student reaches Registration in the visa pipeline' : undefined}
                              onClick={() => handleQuickInitiate(qs.id || qs._id)}
                              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-700 text-white hover:bg-slate-800 transition-all shadow-sm disabled:opacity-50"
                            >
                              Re-initiate
                            </button>
                          )}
                          <button
                            onClick={() => navigate(`/admin/students/${qs.id || qs._id}`)}
                            className="px-2 py-1 text-xs font-semibold rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 transition-all"
                            title="View student profile"
                          >
                            Profile
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Pagination Controls */}
            {queueTotalPages > 1 && (
              <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-white">
                <span>
                  Showing page {queuePage} of {queueTotalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={queuePage <= 1 || loadingQueue}
                    onClick={() => setQueuePage(p => Math.max(p - 1, 1))}
                    className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-semibold"
                  >
                    Previous
                  </button>
                  <button
                    disabled={queuePage >= queueTotalPages || loadingQueue}
                    onClick={() => setQueuePage(p => Math.min(p + 1, queueTotalPages))}
                    className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-semibold"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detail Slide-out Drawer */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-[1000] flex justify-end" onClick={() => setSelectedStudentId(null)}>
          <div
            className="w-full max-w-[500px] bg-white h-full shadow-[-4px_0_15px_rgba(0,0,0,0.1)] p-4 sm:p-6 overflow-y-auto animate-in slide-in-from-right duration-300"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-4 mb-6 pb-5 border-b border-[#F3F4F6]">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-base sm:text-lg font-bold bg-[#E6F1FB] text-[#0C447C] shrink-0">
                {getInitials(getStudentName(selectedStudent))}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-lg sm:text-xl font-bold text-[#111827] font-['Outfit'] truncate">{getStudentName(selectedStudent)}</div>
                <div className="text-sm text-[#6B7280] mt-1 flex flex-wrap gap-2 items-center">
                  <span className="flex items-center gap-1"><Mail size={12} /> {getStudentValue(selectedStudent, 'email', 'Email Address')}</span>
                  <span>·</span>
                  <span className="flex items-center gap-1"><Phone size={12} /> {getStudentValue(selectedStudent, 'phone', 'Phone Number')}</span>
                </div>
              </div>
              <div className="flex gap-2 items-center">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${getStudentStageInfo(selectedStudent).style}`}>
                  {getStudentStageInfo(selectedStudent).label}
                </span>
                <button className="p-1.5 rounded-lg hover:bg-gray-100 text-[#6B7280]" onClick={() => setSelectedStudentId(null)}><X size={18} /></button>
              </div>
            </div>

            <div className="flex gap-2 mb-4">
              <WhatsAppButton
                phone={getStudentValue(selectedStudent, 'phone', 'Phone Number')}
                studentName={getStudentName(selectedStudent)}
              />
              <EmailStudentButton
                student={selectedStudent}
                studentName={getStudentName(selectedStudent)}
                email={getStudentValue(selectedStudent, 'email', 'Email Address')}
              />
            </div>

            {/* Student Verification Summary Box */}
            <div className="p-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl mb-6 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider">Student Verification</div>
                <div className="mt-1">{getVerificationBadge(getVerificationStatus(selectedStudent))}</div>
              </div>
              <button
                onClick={() => navigate(`/admin/students/${selectedStudent.id || selectedStudent._id}`)}
                className="text-xs font-bold text-[#042C53] hover:underline flex items-center gap-1"
              >
                Manage <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {getDocStatus(selectedStudent) === 'missing' && (
              <div className="flex items-center gap-3 px-4 py-3 bg-[#FEF3C7] border-l-4 border-[#F59E0B] rounded-lg mb-6 text-sm text-[#92400E] font-medium">
                <AlertCircle size={16} />
                <span>Documents missing or rejected — follow up required.</span>
              </div>
            )}

            {/* Associated Applications & Course Status */}
            <div className="mb-6 p-4 rounded-xl border border-gray-200 bg-[#F9FAFB]">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Briefcase size={12} className="text-[#042C53]" />
                  Associated Applications
                </span>
                <span className="text-[10px] font-bold text-[#042C53] bg-[#E6F1FB] px-2 py-0.5 rounded-full">
                  {selectedStudent.applications?.length || 0} Total
                </span>
              </div>

              {selectedStudent.applications && selectedStudent.applications.length > 0 ? (
                <div className="space-y-3">
                  {selectedStudent.applications.map(app => (
                    <div key={app.id || app._id} className="p-3.5 bg-white rounded-xl border border-gray-200 hover:border-[#042C53]/40 shadow-xs transition-all space-y-2.5">
                      {/* Top row: Application ID & Status Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-[#042C53] bg-[#E6F1FB] px-2 py-0.5 rounded-md whitespace-nowrap">
                          {app.applicationNumber || (app.id ? `#${app.id.slice(-6).toUpperCase()}` : 'APP')}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/60 whitespace-nowrap">
                          {app.pipelineStage || app.status || 'Submitted'}
                        </span>
                      </div>

                      {/* Middle: Course & University */}
                      <div className="space-y-0.5">
                        <h5 className="font-bold text-[#111827] text-sm leading-snug">
                          {app.courseName || selectedStudent.courseInterested || 'Course'}
                        </h5>
                        <p className="text-xs text-gray-500 font-medium flex items-center gap-1.5">
                          <GraduationCap size={13} className="text-gray-400 shrink-0" />
                          <span className="truncate">{app.university?.name || getUniversityName(selectedStudent)}</span>
                        </p>
                      </div>

                      {/* Bottom: Date & Details action button */}
                      <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-[10px] text-gray-400 font-medium">
                          Applied: {new Date(app.createdAt || selectedStudent.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <button
                          onClick={() => navigate(`/admin/applications/${app.id || app._id}`)}
                          className="h-7 px-2.5 text-xs font-semibold rounded-lg bg-[#042C53] text-white hover:bg-[#0C447C] transition-all flex items-center gap-1 shadow-xs"
                        >
                          Details <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-dashed border-gray-200 bg-white text-center">
                  <p className="text-xs text-gray-400 italic">No applications linked yet.</p>
                </div>
              )}
            </div>

            {/* Journey Tracker */}
            <div className="p-4 sm:p-5 rounded-2xl border border-gray-200 bg-[#F9FAFB]/70 space-y-3.5 mb-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider font-['Outfit']">Journey Progress</div>
                  <p className="text-sm font-bold text-[#111827] mt-0.5 font-['Outfit']">
                    {getStageLabel(STUDENT_JOURNEY[getStudentJourneyIndex(selectedStudent)] || 'Application')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <span className="text-xs font-bold text-[#042C53] font-mono">
                      Step {getStudentJourneyIndex(selectedStudent) + 1} of {STUDENT_JOURNEY.length}
                    </span>
                    <span className="text-[10px] text-gray-500 block font-medium">
                      {Math.round(((getStudentJourneyIndex(selectedStudent) + 1) / STUDENT_JOURNEY.length) * 100)}% Completed
                    </span>
                  </div>
                  {/* Left / Right scroll arrow controls */}
                  <div className="flex items-center gap-1 pl-1">
                    <button
                      type="button"
                      onClick={() => stepperRef.current?.scrollBy({ left: -140, behavior: 'smooth' })}
                      className="w-6 h-6 rounded-md bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 flex items-center justify-center transition-colors"
                      title="Previous milestones"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepperRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
                      className="w-6 h-6 rounded-md bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 flex items-center justify-center transition-colors"
                      title="Next milestones"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Linear Progress Bar */}
              <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0C447C] to-[#27500A] transition-all duration-500 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round(((getStudentJourneyIndex(selectedStudent) + 1) / STUDENT_JOURNEY.length) * 100))}%`
                  }}
                />
              </div>

              {/* Horizontal Scrollable Stepper */}
              <div ref={stepperRef} className="overflow-x-auto scroll-row py-2 -mx-1 px-1">
                <div className="flex items-start z-10" style={{ minWidth: 'max-content' }}>
                  {STUDENT_JOURNEY.map((stage, idx) => {
                    const currentIdx = getStudentJourneyIndex(selectedStudent);
                    const isLast = idx === STUDENT_JOURNEY.length - 1;
                    // The final stage has nothing after it, so reaching it counts as complete
                    const isDone = idx < currentIdx || (isLast && idx === currentIdx);
                    const isActive = idx === currentIdx && !isLast;
                    return (
                      <div key={stage} className="w-20 sm:w-24 shrink-0 relative flex flex-col items-center">
                        {idx > 0 && (
                          <div
                            className={`absolute top-[14px] -translate-y-1/2 right-1/2 w-full h-0.5 ${
                              idx <= currentIdx ? 'bg-[#97C459]' : 'bg-gray-200'
                            }`}
                          />
                        )}
                        <div
                          className={`relative z-10 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[11px] font-bold border-2 transition-all shrink-0 ${
                            isDone
                              ? 'bg-[#EAF3DE] border-[#C0DD97] text-[#27500A]'
                              : isActive
                              ? 'bg-[#E6F1FB] border-[#0C447C] text-[#0C447C] ring-4 ring-[#E6F1FB]/60 shadow-xs'
                              : 'bg-white border-gray-200 text-gray-400'
                          }`}
                        >
                          {isDone ? <CheckCircle2 size={14} /> : idx + 1}
                        </div>
                        <span
                          className={`text-[9px] sm:text-[10px] leading-tight mt-1.5 px-0.5 font-semibold text-center max-w-[74px] sm:max-w-[84px] break-words ${
                            isDone
                              ? 'text-[#27500A]'
                              : isActive
                              ? 'text-[#0C447C] font-bold'
                              : 'text-gray-400'
                          }`}
                        >
                          {getStageLabel(stage)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6">
              {[
                { label: 'Target University', val: getUniversityName(selectedStudent) },
                { label: 'Preferred Country', val: getStudentValue(selectedStudent, 'country', 'Country of Interest') },
                { label: 'Course Interest', val: getStudentValue(selectedStudent, 'courseInterested', 'Target Course') },
                { label: 'Education', val: (() => { const val = getStudentValue(selectedStudent, 'education', 'Highest Qualification'); return val !== 'N/A' ? val : getStudentValue(selectedStudent, 'education', 'Education Level'); })() },
                { label: 'Assigned Agent', val: getAgentName(selectedStudent.agentId) },
                { label: 'Registered On', val: new Date(selectedStudent.createdAt || selectedStudent.submittedAt).toLocaleDateString() }
              ].map((item, i) => (
                <div key={i}>
                  <div className="text-[10px] text-[#6B7280] font-bold uppercase mb-1">{item.label}</div>
                  <div className="text-[13px] font-semibold text-[#111827]">{item.val || 'N/A'}</div>
                </div>
              ))}
            </div>

            <div className="text-xs font-bold text-[#111827] uppercase tracking-widest mb-3 font-['Outfit']">Documents</div>
            <div className="flex flex-col gap-2.5 mb-6">
              {requiredDocs.map(docType => {
                const doc = selectedStudent.documents?.find(d => d.category === docType.value);
                const isMandatory = docType.mandatory !== false;
                return (
                  <div key={docType.value} className="p-3 border border-[#F3F4F6] rounded-xl bg-white shadow-xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center text-[#6B7280] shrink-0 mt-0.5">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#111827] truncate">{docType.label}</span>
                            {isMandatory && <span className="text-[8px] bg-red-50 text-red-500 px-1.5 py-0.2 rounded font-bold uppercase">Mandatory</span>}
                          </div>
                          <p className="text-[10px] text-[#6B7280] mt-0.5">
                            {doc ? `Uploaded ${new Date(doc.uploadedAt).toLocaleDateString()}` : 'Not uploaded'}
                          </p>
                        </div>
                      </div>

                      {/* Status Badge */}
                      {doc ? (
                        <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                          (doc.status || '').toLowerCase() === 'approved' ? 'bg-[#EAF3DE] text-[#27500A]' :
                          (doc.status || '').toLowerCase().includes('correction') ? 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]' :
                          (doc.status || '').toLowerCase() === 'rejected' ? 'bg-[#FCEBEB] text-[#791F1F]' :
                          (doc.status || '').toLowerCase() === 'underreview' ? 'bg-[#E6F1FB] text-[#0C447C]' :
                          'bg-[#FAEEDA] text-[#633806]'
                        }`}>
                          {DOC_STATUS_LABELS[doc.status] || doc.status || 'Submitted'}
                        </span>
                      ) : (
                        <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0 ${isMandatory ? 'bg-[#FCEBEB] text-[#791F1F]' : 'bg-gray-100 text-gray-400'}`}>
                          {isMandatory ? 'Missing' : 'Optional'}
                        </span>
                      )}
                    </div>

                    {/* Actions Row */}
                    {doc && (doc.status || '').toLowerCase() !== 'approved' && (
                      <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100 flex-wrap">
                        <button
                          className="px-2.5 py-1 text-[10px] font-semibold rounded-lg border border-[#D1D5DB] hover:bg-gray-50 transition-colors"
                          onClick={() => viewStudentDocument(selectedStudent.id || selectedStudent._id, doc.id || doc._id)}
                        >
                          View
                        </button>
                        <button
                          className="px-2.5 py-1 text-[10px] font-semibold rounded-lg bg-[#EAF3DE] text-[#27500A] border border-[#C0DD97] hover:bg-[#DCEFC0] transition-colors"
                          onClick={() => handleVerifyDocument(selectedStudent.id || selectedStudent._id, doc.id || doc._id, 'Approved')}
                        >
                          Approve
                        </button>
                        <button
                          className="px-2.5 py-1 text-[10px] font-semibold rounded-lg bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A] hover:bg-[#FEF3C7] transition-colors"
                          onClick={() => handleVerifyDocument(selectedStudent.id || selectedStudent._id, doc.id || doc._id, 'CorrectionRequired')}
                        >
                          More Info
                        </button>
                        <button
                          className="px-2.5 py-1 text-[10px] font-semibold rounded-lg bg-[#FCEBEB] text-[#791F1F] border border-[#F7C1C1] hover:bg-[#FADADA] transition-colors"
                          onClick={() => handleVerifyDocument(selectedStudent.id || selectedStudent._id, doc.id || doc._id, 'Rejected')}
                        >
                          Reject
                        </button>
                      </div>
                    )}

                    {doc && (doc.status || '').toLowerCase() === 'approved' && (
                      <div className="pt-2 border-t border-gray-100 flex justify-end">
                        <button
                          className="px-3 py-1 text-[10px] font-semibold rounded-lg border border-[#D1D5DB] hover:bg-gray-50 transition-colors text-slate-700"
                          onClick={() => viewStudentDocument(selectedStudent.id || selectedStudent._id, doc.id || doc._id)}
                        >
                          View Document
                        </button>
                      </div>
                    )}

                    {!doc && (
                      <div className="pt-2 border-t border-gray-100 flex justify-end">
                        <button
                          className="inline-flex items-center gap-1 px-3 py-1 text-[10px] font-semibold rounded-lg border border-[#D1D5DB] hover:bg-gray-50 transition-colors text-slate-700"
                          onClick={() => requestStudentDocument(selectedStudent.id || selectedStudent._id, docType.value, docType.label)}
                        >
                          Request Document <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 pt-5 border-t border-[#F3F4F6]">
              <button
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-bold rounded-lg bg-[#042C53] text-white hover:bg-[#0C447C] transition-all"
                onClick={() => navigate(`/admin/students/${selectedStudent.id || selectedStudent._id}`)}
              >
                <Shield size={14} /> Full Profile & Verification <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
              </button>
              <button
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-bold rounded-lg border border-[#D1D5DB] hover:bg-gray-50 transition-all"
                onClick={() => navigate(`/admin/students/${selectedStudent.id || selectedStudent._id}/edit`)}
              >
                <Pencil size={14} /> Edit
              </button>
              <button
                className="w-full mt-2 px-4 py-2 text-[11px] font-bold rounded-lg bg-[#FCEBEB] text-[#791F1F] border border-[#F7C1C1] hover:bg-[#F7C1C1] transition-all"
                onClick={() => {
                  if (window.confirm('Are you sure you want to delete this record?')) {
                    deleteStudent(selectedStudent.id || selectedStudent._id);
                    setSelectedStudentId(null);
                    toast.success('Student record deleted');
                  }
                }}
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      <DocumentReviewDialog
        open={reviewDialog.open}
        onOpenChange={(o) => setReviewDialog(prev => ({ ...prev, open: o }))}
        mode={reviewDialog.status}
        documentLabel={reviewDialog.label}
        onConfirm={(remarks) => submitDocumentReview(reviewDialog.studentId, reviewDialog.docId, reviewDialog.status, remarks)}
      />

      {/* Bottom-Right Selected Agent Profile Summary Card (Account Manager / Admin Workspace) */}
      {selectedAgentObj && !selectedStudent && (
        <div
          className="fixed bottom-5 right-5 z-40 w-80 rounded-2xl border border-[#042C53]/20 bg-white shadow-xl p-4 animate-in slide-in-from-bottom-4 duration-300"
          data-testid="am-agent-summary-widget"
        >
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5 min-w-0">
              <AgencyLogo agent={selectedAgentObj} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#E6F1FB] text-[#0C447C] font-mono">
                    {selectedAgentObj.agentCode || 'PARTNER'}
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                    {cascadeStudents.length} {cascadeStudents.length === 1 ? 'Student' : 'Students'}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-[#111827] font-['Outfit'] truncate mt-1">
                  {selectedAgentObj.agencyName || selectedAgentObj.name}
                </h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAgentFilter('all')}
              className="text-slate-400 hover:text-slate-700 p-1 rounded"
              title="Close agent summary"
            >
              <X size={14} />
            </button>
          </div>
          <div className="py-2.5 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">PIC:</span>
              <span className="font-semibold text-slate-800 truncate max-w-[180px]">{selectedAgentObj.contactPerson || selectedAgentObj.name}</span>
            </div>
            {selectedAgentObj.phone && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Phone / WhatsApp:</span>
                <span className="font-medium text-slate-800">{selectedAgentObj.phone}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Country:</span>
              <span className="font-medium text-slate-800">{selectedAgentObj.country || '—'}</span>
            </div>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/admin/agents/${selectedAgentObj.id || selectedAgentObj._id}`)}
              className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#042C53] hover:bg-[#0C447C] text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors"
            >
              Agent Profile <ArrowUpRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/chat')}
              className="py-1.5 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold flex items-center gap-1 transition-colors"
            >
              <MessageSquare size={12} /> Chat
            </button>
          </div>
        </div>
      )}

      {/* Student Registration Modal */}
      <StudentLinkDialog open={showLinkDialog} onOpenChange={setShowLinkDialog} />

      <StudentRegistrationModal
        open={showAddModal}
        onOpenChange={handleCloseModal}
        defaultUniversityId={paramUni}
        defaultCourseId={paramCourse}
        onSuccess={fetchStudents}
      />
    </div>
  );
};

export default StudentsPage;
