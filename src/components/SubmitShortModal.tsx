import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Database, Link2, Loader2, X } from 'lucide-react';
import { extractYouTubeId, fetchYouTubeOEmbed } from '../lib/youtubeApi';
import {
  checkDuplicateClip,
  submitShortClip,
  syncStarterClipsToFirestore,
} from '../services/shortsService';
import type { StoredCategory, VideoClip } from '../types/video';

const CATEGORIES: StoredCategory[] = [
  'Persian',
  'Esports',
  'Clutches',
  'Sniper',
  'Updates',
  'Comedy',
  'Squads',
];

const MAPS = ['Erangel', 'Miramar', 'Sanhok', 'Livik', 'Vikendi', 'PMGC Arena'];

interface SubmitShortModalProps {
  isOpen: boolean;
  user: User | null;
  isAdmin: boolean;
  firestoreCount: number;
  onClose: () => void;
  onSignIn: () => void;
  onClipCreated: (clip: VideoClip) => void;
  onJumpToClip: (clip: VideoClip) => void;
  onCatalogSynced: () => void;
}

export function SubmitShortModal({
  isOpen,
  user,
  isAdmin,
  firestoreCount,
  onClose,
  onSignIn,
  onClipCreated,
  onJumpToClip,
  onCatalogSynced,
}: SubmitShortModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [detectedId, setDetectedId] = useState<string | null>(null);
  const [duplicateClip, setDuplicateClip] = useState<VideoClip | null>(null);
  const [title, setTitle] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [creatorHandle, setCreatorHandle] = useState('');
  const [creatorAvatarUrl, setCreatorAvatarUrl] = useState<string | undefined>(undefined);
  const [category, setCategory] = useState<StoredCategory>('Clutches');
  const [mapTag, setMapTag] = useState('Erangel');
  const [description, setDescription] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncingStarter, setSyncingStarter] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleInspectUrl = async (rawValue: string) => {
    setUrlInput(rawValue);
    setErrorMessage(null);
    setStatusMessage(null);
    setDuplicateClip(null);
    setCreatorAvatarUrl(undefined);

    const ytId = extractYouTubeId(rawValue);
    setDetectedId(ytId);
    if (!ytId) return;

    setInspecting(true);
    try {
      const existing = await checkDuplicateClip(ytId);
      if (existing) {
        setDuplicateClip(existing);
        setTitle(existing.title);
        setCreatorName(existing.creatorName);
        setCreatorHandle(existing.creatorHandle);
        setCreatorAvatarUrl(existing.creatorAvatarUrl);
        return;
      }

      const oembed = await fetchYouTubeOEmbed(ytId);
      if (oembed) {
        setTitle((prev) => prev || oembed.title);
        setCreatorName((prev) => prev || oembed.authorName);
        setCreatorHandle((prev) =>
          prev || oembed.creatorHandle || `@${oembed.authorName.replace(/\s+/g, '')}`
        );
        if (oembed.creatorAvatarUrl) {
          setCreatorAvatarUrl(oembed.creatorAvatarUrl);
        }
      }
    } finally {
      setInspecting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    if (!detectedId) {
      setErrorMessage('Enter a valid YouTube Shorts URL or 11-character Video ID.');
      return;
    }
    if (duplicateClip) {
      setErrorMessage('Duplicate prevented: this YouTube Short is already indexed.');
      return;
    }
    if (!title.trim() || !creatorName.trim()) {
      setErrorMessage('Title and Creator Name are required.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await submitShortClip({
        youtubeId: detectedId,
        title,
        creatorName,
        creatorHandle: creatorHandle || creatorName,
        category,
        mapTag,
        description,
        uid: user.uid,
        isAdmin,
      });
      onClipCreated(
        creatorAvatarUrl ? { ...created, creatorAvatarUrl } : created
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('DUPLICATE_CLIP')) {
        setErrorMessage('Duplicate prevented: this YouTube Short already exists in Firestore.');
      } else {
        setErrorMessage('Unable to save clip right now. Please verify your connection.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncStarter = async () => {
    if (!user || syncingStarter) return;
    setSyncingStarter(true);
    setErrorMessage(null);
    try {
      const count = await syncStarterClipsToFirestore(user.uid);
      setStatusMessage(
        count > 0
          ? `Synced ${count} official PUBG Mobile Shorts to Firestore.`
          : 'All starter Shorts are already stored in Firestore.'
      );
      onCatalogSynced();
    } catch {
      setErrorMessage('Could not sync starter catalog.');
    } finally {
      setSyncingStarter(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Submit PUBG Mobile YouTube Short"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4"
    >
      <div className="w-full md:max-w-xl bg-[#0E1015] border border-white/10 rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="md:hidden pt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Submit Gameplay Short</h2>
            <p className="text-xs text-[#98A0B0]">
              Index verified PUBG Mobile vertical highlights into the Kingdom catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close submission modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#98A0B0] hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto kingdom-scroll">
          {!user && (
            <div className="p-4 rounded-xl bg-[#14171F] border border-[#E5A93C]/30 flex items-center justify-between gap-4">
              <div className="text-xs text-[#D1D5DB]">
                Sign in with Google to submit Shorts and prevent duplicate entries in the database.
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#07080A] text-xs font-semibold shrink-0 hover:bg-[#F5B731]"
              >
                Sign In
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Short URL or Clip ID
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => void handleInspectUrl(e.target.value)}
                placeholder="Paste Short link or 11-character Clip ID"
                className="w-full h-11 pl-10 pr-10 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
              />
              {inspecting && (
                <Loader2 className="w-4 h-4 text-[#E5A93C] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>
            {detectedId && !duplicateClip && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Verified Clip ID: {detectedId} · Ready to publish</span>
              </p>
            )}
            {duplicateClip && (
              <div className="mt-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Already indexed: &ldquo;{duplicateClip.title}&rdquo;</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToClip(duplicateClip);
                    onClose();
                  }}
                  className="text-xs font-semibold text-[#E5A93C] hover:underline shrink-0"
                >
                  Watch Clip
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
                Clip Title
              </label>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="1v4 Pochinki Sniper Clutch"
                className="w-full h-10 px-3.5 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
                Creator Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder="PUBG MOBILE Esports"
                className="w-full h-10 px-3.5 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
                Channel Handle
              </label>
              <input
                type="text"
                maxLength={60}
                value={creatorHandle}
                onChange={(e) => setCreatorHandle(e.target.value)}
                placeholder="@PUBGMOBILE"
                className="w-full h-10 px-3.5 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as StoredCategory)}
                className="w-full h-10 px-3 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#E5A93C]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
                Battleground Map
              </label>
              <select
                value={mapTag}
                onChange={(e) => setMapTag(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#E5A93C]"
              >
                {MAPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Tactical Summary (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Final zone rotation and bolt-action headshot."
              className="w-full p-3 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          {errorMessage && (
            <p className="text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </p>
          )}
          {statusMessage && (
            <p className="text-xs text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08]">
            {user && firestoreCount < 10 ? (
              <button
                type="button"
                onClick={handleSyncStarter}
                disabled={syncingStarter}
                className="flex items-center gap-1.5 text-xs font-medium text-[#98A0B0] hover:text-white transition-colors"
              >
                <Database className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span>{syncingStarter ? 'Syncing...' : 'Sync Starter Shorts to DB'}</span>
              </button>
            ) : (
              <span className="text-xs text-[#6B7280]">
                Duplicate protection enabled
              </span>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#98A0B0] hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!user || !detectedId || Boolean(duplicateClip) || submitting}
                className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#E5A93C] text-[#07080A] hover:bg-[#F5B731] disabled:opacity-40 transition-colors"
              >
                {submitting ? 'Indexing...' : 'Publish Short'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
