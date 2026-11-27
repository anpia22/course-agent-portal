import React, { useState, useEffect, useCallback } from 'react';
import { PlayCircle, Plus, Trash2, ExternalLink, Video, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { knowledgeAPI, formatApiError } from '../../utils/api';
import { guidesFor, sectionKey } from '../../utils/knowledgeGuides';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { cn } from '../../lib/utils';

const AUDIENCE_LABELS = { all: 'Everyone', staff: 'Staff only', agent: 'Agents only' };
// The same limit as the server (routes/knowledgeRoutes.js)
const MAX_UPLOAD_MB = 100;

// How to show a link: a YouTube player, a video file, or (anything else) a link to open.
// Only youtube-nocookie.com may be framed (see the Content-Security-Policy in public/index.html).
const playable = (url) => {
  if (url.startsWith('/uploads/')) return { type: 'file', src: knowledgeAPI.fileUrl(url) };
  const youtube = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (youtube) return { type: 'youtube', src: `https://www.youtube-nocookie.com/embed/${youtube[1]}` };
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) return { type: 'file', src: url };
  return { type: 'link', src: url };
};

const Player = ({ video }) => {
  const { type, src } = playable(video.url);
  const frame = 'aspect-video w-full rounded-lg bg-slate-900';
  if (type === 'youtube') {
    return <iframe src={src} title={video.title} className={cn(frame, 'border-0')} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
  }
  if (type === 'file') return <video src={src} controls preload="metadata" className={frame} aria-label={video.title} />;
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" className={cn(frame, 'flex flex-col items-center justify-center gap-2 text-white hover:bg-slate-800')}>
      <PlayCircle size={40} />
      <span className="flex items-center gap-1.5 text-sm font-semibold">Watch video <ExternalLink size={13} /></span>
    </a>
  );
};

// Super admin: add a video beside a section
const AddVideo = ({ title, section, onAdded }) => {
  const [url, setUrl] = useState('');
  const [audience, setAudience] = useState('all');
  const [saving, setSaving] = useState(false);
  // Percent sent while a file is uploading, otherwise null
  const [progress, setProgress] = useState(null);

  const upload = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    // Cleared so the same file can be picked again after a failure
    const reset = () => { input.value = ''; };
    if (!file) return;
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      reset();
      toast.error(`The video must be ${MAX_UPLOAD_MB}MB or smaller.`);
      return;
    }
    const data = new FormData();
    data.append('title', title);
    data.append('audience', audience);
    data.append('section', section);
    data.append('file', file);
    setProgress(0);
    try {
      await knowledgeAPI.uploadVideo(data, (event) => event.total && setProgress(Math.round((event.loaded / event.total) * 100)));
      toast.success('Video uploaded');
      onAdded();
    } catch (error) {
      toast.error('Could not upload the video', { description: formatApiError(error) });
    } finally {
      reset();
      setProgress(null);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await knowledgeAPI.addVideo({ title, url, audience, section });
      setUrl('');
      onAdded();
    } catch (error) {
      toast.error('Could not add the video', { description: formatApiError(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={add} className="mt-2 flex flex-wrap gap-2">
      <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a YouTube or video link" aria-label={`Video link for ${title}`} required maxLength={500} className="flex-1 min-w-[160px] h-9" />
      <select value={audience} onChange={(e) => setAudience(e.target.value)} aria-label="Who sees the video" className="h-9 rounded-md border border-input bg-white px-2 text-sm">
        {Object.entries(AUDIENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <Button type="submit" size="sm" disabled={saving || progress !== null} className="h-9 gap-1 bg-[#042C53] hover:bg-[#0C447C] text-white"><Plus size={14} /> Add link</Button>
      <label className={cn(
        'w-full flex items-center justify-center gap-2 rounded-md border border-slate-300 h-9 text-sm font-semibold text-slate-700 focus-within:ring-2 focus-within:ring-[#042C53]',
        progress === null ? 'cursor-pointer hover:bg-slate-50' : 'opacity-60'
      )}>
        <Upload size={14} />
        {progress === null ? `Upload a video (MP4 or WebM, up to ${MAX_UPLOAD_MB}MB)` : `Uploading ${progress}%...`}
        <input type="file" accept="video/mp4,video/webm" onChange={upload} disabled={progress !== null} className="sr-only" />
      </label>
    </form>
  );
};

// One topic: the video on the left, how to do it on the right
const Section = ({ number, section, video, sectionId, canManage, onChanged, onRemove }) => (
  <Card className="border-[#E5E7EB] shadow-none bg-white overflow-hidden">
    <h2 className="border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 sm:px-5 py-3 text-base font-semibold text-[#111827] flex items-center gap-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#042C53] text-xs font-bold text-white">{number}</span>
      {section.heading}
    </h2>
    <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-2">
      <div>
        {video ? (
          <>
            <Player video={video} />
            {canManage && (
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>Seen by: {AUDIENCE_LABELS[video.audience]}</span>
                <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs text-red-600" onClick={() => onRemove(video)}>
                  <Trash2 size={13} /> Remove
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="aspect-video w-full rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Video size={32} />
              <span className="text-sm font-medium">Video coming soon</span>
            </div>
            {canManage && <AddVideo title={section.heading} section={sectionId} onAdded={onChanged} />}
          </>
        )}
      </div>
      <ol className="space-y-3">
        {section.steps.map((step, i) => (
          <li key={step} className="flex gap-3 text-sm leading-relaxed text-slate-700">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F1FB] text-xs font-bold text-[#0C447C]">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  </Card>
);

// Step-by-step guides for the signed-in person's role, each topic beside its video
const KnowledgeCenterPage = () => {
  const { user } = useAuth();
  const canManage = user?.role === 'admin' && !user.staffRole;
  const guides = guidesFor(user);
  const [selected, setSelected] = useState(null);
  const [videos, setVideos] = useState([]);
  const guide = guides.find((g) => g.id === selected) || guides[0];

  const load = useCallback(() => {
    knowledgeAPI.getVideos()
      .then((res) => setVideos(res.data))
      .catch((error) => toast.error('Could not load videos', { description: formatApiError(error) }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (video) => {
    if (!window.confirm(`Remove the video "${video.title}"?`)) return;
    try {
      await knowledgeAPI.deleteVideo(video.id);
      load();
    } catch (error) {
      toast.error('Could not remove the video', { description: formatApiError(error) });
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-5" data-testid="knowledge-center-page">
      <div className="page-banner">
        <h1 className="text-2xl font-semibold text-[#111827] font-['Outfit'] tracking-tight">Knowledge Center</h1>
        <p className="text-sm text-[#6B7280] mt-1">How to use the portal, step by step.</p>
      </div>

      {guides.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a guide">
          {guides.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={guide?.id === g.id}
              onClick={() => setSelected(g.id)}
              className={cn(
                'rounded-full border px-4 py-2 text-sm font-semibold',
                guide?.id === g.id ? 'bg-[#042C53] text-white border-[#042C53]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              )}
            >
              {g.title}
            </button>
          ))}
        </div>
      )}

      {guide?.sections.map((section, i) => {
        const id = sectionKey(guide, section);
        return (
          <Section
            key={id}
            number={i + 1}
            section={section}
            sectionId={id}
            video={videos.find((v) => v.section === id)}
            canManage={canManage}
            onChanged={load}
            onRemove={remove}
          />
        );
      })}
    </div>
  );
};

export default KnowledgeCenterPage;
