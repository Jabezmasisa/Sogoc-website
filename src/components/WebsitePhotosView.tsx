import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Images,
  Link2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BUNDLED_CHURCH_GALLERY,
  DEFAULT_HERO_SLIDES,
  DEFAULT_SITE_PHOTOS,
  isValidSiteImageUrl,
  SITE_MEDIA_CONSTRAINTS,
} from '../blueprintConstraints';
import {
  resetSitePhotoToDefault,
  resetSiteSlidesToDefault,
  saveSitePhoto,
  saveSiteSlides,
} from '../services/firestoreService';
import type { SitePhotoRecord, SitePhotoSlot, SiteSlideRecord } from '../types';
import { compressImageFileForSite } from '../utils/imageCompression';

interface WebsitePhotosViewProps {
  user: User;
  siteSlides: SiteSlideRecord[];
  sitePhotos: Record<SitePhotoSlot, SitePhotoRecord | null>;
  loading: boolean;
  loadError?: string | null;
}

interface SlideDraft {
  id: string;
  imageUrl: string;
  alt: string;
  caption: string;
  sizeNote?: string;
}

interface PhotoSlotDraft {
  imageUrl: string;
  alt: string;
  caption: string;
  sizeNote?: string;
}

const SLOT_ORDER: SitePhotoSlot[] = [
  'logo',
  'aboutImage',
  'pastorsImage',
  'ctaBannerImage',
];

function createSlideId(): string {
  return `slide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function ImagePreviewBox({
  src,
  alt,
  aspectClass,
  objectContain = false,
}: {
  src: string;
  alt: string;
  aspectClass: string;
  objectContain?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center ${aspectClass}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full ${objectContain ? 'object-contain p-2 bg-white' : 'object-cover'}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-center text-slate-500">
          <ImageIcon className="w-6 h-6 text-slate-400" />
          <span className="text-xs font-medium">
            {failed ? 'Preview unavailable for this URL' : 'No image selected'}
          </span>
        </div>
      )}
    </div>
  );
}

export function WebsitePhotosView({
  user,
  siteSlides,
  sitePhotos,
  loading,
  loadError,
}: WebsitePhotosViewProps) {
  const [slidesDraft, setSlidesDraft] = useState<SlideDraft[]>(() =>
    DEFAULT_HERO_SLIDES.map((s) => ({ ...s }))
  );
  const [slidesDirty, setSlidesDirty] = useState(false);
  const [savingSlides, setSavingSlides] = useState(false);
  const [resettingSlides, setResettingSlides] = useState(false);
  const [slidesError, setSlidesError] = useState<string | null>(null);
  const [slidesNotice, setSlidesNotice] = useState<string | null>(null);
  const [openGallerySlideId, setOpenGallerySlideId] = useState<string | null>(null);
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);

  const [slotDrafts, setSlotDrafts] = useState<Record<SitePhotoSlot, PhotoSlotDraft>>(() => ({
    logo: {
      imageUrl: DEFAULT_SITE_PHOTOS.logo.imageUrl,
      alt: DEFAULT_SITE_PHOTOS.logo.alt,
      caption: DEFAULT_SITE_PHOTOS.logo.caption,
    },
    aboutImage: {
      imageUrl: DEFAULT_SITE_PHOTOS.aboutImage.imageUrl,
      alt: DEFAULT_SITE_PHOTOS.aboutImage.alt,
      caption: DEFAULT_SITE_PHOTOS.aboutImage.caption,
    },
    pastorsImage: {
      imageUrl: DEFAULT_SITE_PHOTOS.pastorsImage.imageUrl,
      alt: DEFAULT_SITE_PHOTOS.pastorsImage.alt,
      caption: DEFAULT_SITE_PHOTOS.pastorsImage.caption,
    },
    ctaBannerImage: {
      imageUrl: DEFAULT_SITE_PHOTOS.ctaBannerImage.imageUrl,
      alt: DEFAULT_SITE_PHOTOS.ctaBannerImage.alt,
      caption: DEFAULT_SITE_PHOTOS.ctaBannerImage.caption,
    },
  }));
  const [dirtySlots, setDirtySlots] = useState<Record<SitePhotoSlot, boolean>>({
    logo: false,
    aboutImage: false,
    pastorsImage: false,
    ctaBannerImage: false,
  });
  const [savingSlot, setSavingSlot] = useState<SitePhotoSlot | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<SitePhotoSlot | null>(null);
  const [openGallerySlot, setOpenGallerySlot] = useState<SitePhotoSlot | null>(null);
  const [slotErrors, setSlotErrors] = useState<Partial<Record<SitePhotoSlot, string>>>({});
  const [slotNotices, setSlotNotices] = useState<Partial<Record<SitePhotoSlot, string>>>({});

  // Sync Firestore slides into draft when not actively editing unsaved changes
  useEffect(() => {
    if (slidesDirty) return;
    if (siteSlides.length > 0) {
      setSlidesDraft(
        siteSlides.map((s) => ({
          id: s.id,
          imageUrl: s.imageUrl,
          alt: s.alt,
          caption: s.caption,
        }))
      );
    } else {
      setSlidesDraft(DEFAULT_HERO_SLIDES.map((s) => ({ ...s })));
    }
  }, [siteSlides, slidesDirty]);

  // Sync Firestore photo slots into drafts when not dirty
  useEffect(() => {
    setSlotDrafts((prev) => {
      const next = { ...prev };
      for (const slot of SLOT_ORDER) {
        if (dirtySlots[slot]) continue;
        const saved = sitePhotos[slot];
        const fallback = DEFAULT_SITE_PHOTOS[slot];
        next[slot] = {
          imageUrl: saved?.imageUrl || fallback.imageUrl,
          alt: saved?.alt || fallback.alt,
          caption: saved?.caption ?? fallback.caption,
        };
      }
      return next;
    });
  }, [sitePhotos, dirtySlots]);

  const updateSlideField = (
    id: string,
    patch: Partial<SlideDraft>
  ) => {
    setSlidesDirty(true);
    setSlidesNotice(null);
    setSlidesError(null);
    setSlidesDraft((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slidesDraft.length) return;
    setSlidesDirty(true);
    setSlidesNotice(null);
    setSlidesDraft((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleAddSlide = () => {
    if (slidesDraft.length >= SITE_MEDIA_CONSTRAINTS.maxSlides) {
      setSlidesError(`You can include up to ${SITE_MEDIA_CONSTRAINTS.maxSlides} slides in the hero slideshow.`);
      return;
    }
    setSlidesDirty(true);
    setSlidesNotice(null);
    setSlidesError(null);
    setSlidesDraft((prev) => [
      ...prev,
      {
        id: createSlideId(),
        imageUrl: '/assets/aistudio/IMG-20261117-WA0001_1d22dc7f.jpg',
        alt: `JCC Sondu worship and ministry photo ${prev.length + 1}`,
        caption: `Slide ${prev.length + 1}`,
      },
    ]);
  };

  const handleRemoveSlide = (id: string) => {
    if (slidesDraft.length <= 1) {
      setSlidesError('Keep at least 1 photo slide on the website homepage.');
      return;
    }
    setSlidesDirty(true);
    setSlidesNotice(null);
    setSlidesError(null);
    setSlidesDraft((prev) => prev.filter((s) => s.id !== id));
  };

  const handleUploadSlideFile = async (slideId: string, file: File | null) => {
    if (!file) return;
    setSlidesError(null);
    setSlidesNotice(null);
    setUploadingSlideId(slideId);
    try {
      const compressed = await compressImageFileForSite(file, { maxDimension: 1280 });
      updateSlideField(slideId, {
        imageUrl: compressed.dataUrl,
        sizeNote: `Uploaded ${compressed.width}×${compressed.height} (~${compressed.approxKb} KB)`,
      });
    } catch (err) {
      setSlidesError(err instanceof Error ? err.message : 'Unable to process uploaded image.');
    } finally {
      setUploadingSlideId(null);
    }
  };

  const handleSaveSlides = async () => {
    setSlidesError(null);
    setSlidesNotice(null);
    setSavingSlides(true);
    try {
      await saveSiteSlides(
        slidesDraft.map((s) => ({
          id: s.id,
          imageUrl: s.imageUrl,
          alt: s.alt,
          caption: s.caption,
        })),
        siteSlides,
        user
      );
      setSlidesDirty(false);
      setSlidesNotice('Hero slideshow saved and published to the public website.');
    } catch (err) {
      setSlidesError(err instanceof Error ? err.message : 'Unable to save hero slideshow.');
    } finally {
      setSavingSlides(false);
    }
  };

  const handleResetSlides = async () => {
    setSlidesError(null);
    setSlidesNotice(null);
    setResettingSlides(true);
    try {
      await resetSiteSlidesToDefault(siteSlides);
      setSlidesDirty(false);
      setSlidesDraft(DEFAULT_HERO_SLIDES.map((s) => ({ ...s })));
      setSlidesNotice('Hero slideshow restored to the original 3 church photos.');
    } catch (err) {
      setSlidesError(err instanceof Error ? err.message : 'Unable to reset hero slideshow.');
    } finally {
      setResettingSlides(false);
    }
  };

  const updateSlotField = (slot: SitePhotoSlot, patch: Partial<PhotoSlotDraft>) => {
    setDirtySlots((prev) => ({ ...prev, [slot]: true }));
    setSlotErrors((prev) => ({ ...prev, [slot]: undefined }));
    setSlotNotices((prev) => ({ ...prev, [slot]: undefined }));
    setSlotDrafts((prev) => ({
      ...prev,
      [slot]: { ...prev[slot], ...patch },
    }));
  };

  const handleUploadSlotFile = async (slot: SitePhotoSlot, file: File | null) => {
    if (!file) return;
    setSlotErrors((prev) => ({ ...prev, [slot]: undefined }));
    setSlotNotices((prev) => ({ ...prev, [slot]: undefined }));
    setUploadingSlot(slot);
    try {
      const maxDimension = slot === 'logo' ? 360 : slot === 'ctaBannerImage' ? 1280 : 900;
      const compressed = await compressImageFileForSite(file, {
        maxDimension,
        preservePngTransparency: slot === 'logo' || slot === 'pastorsImage',
      });
      updateSlotField(slot, {
        imageUrl: compressed.dataUrl,
        sizeNote: `Uploaded ${compressed.width}×${compressed.height} (~${compressed.approxKb} KB)`,
      });
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [slot]: err instanceof Error ? err.message : 'Unable to process uploaded image.',
      }));
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSaveSlot = async (slot: SitePhotoSlot) => {
    const draft = slotDrafts[slot];
    setSlotErrors((prev) => ({ ...prev, [slot]: undefined }));
    setSlotNotices((prev) => ({ ...prev, [slot]: undefined }));
    setSavingSlot(slot);
    try {
      await saveSitePhoto(
        slot,
        {
          imageUrl: draft.imageUrl,
          alt: draft.alt,
          caption: draft.caption,
        },
        user,
        sitePhotos[slot]
      );
      setDirtySlots((prev) => ({ ...prev, [slot]: false }));
      setSlotNotices((prev) => ({
        ...prev,
        [slot]: `${DEFAULT_SITE_PHOTOS[slot].title} updated on the live website.`,
      }));
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [slot]: err instanceof Error ? err.message : 'Unable to save website photo.',
      }));
    } finally {
      setSavingSlot(null);
    }
  };

  const handleResetSlot = async (slot: SitePhotoSlot) => {
    setSlotErrors((prev) => ({ ...prev, [slot]: undefined }));
    setSlotNotices((prev) => ({ ...prev, [slot]: undefined }));
    setSavingSlot(slot);
    try {
      await resetSitePhotoToDefault(slot);
      const fallback = DEFAULT_SITE_PHOTOS[slot];
      setDirtySlots((prev) => ({ ...prev, [slot]: false }));
      setSlotDrafts((prev) => ({
        ...prev,
        [slot]: {
          imageUrl: fallback.imageUrl,
          alt: fallback.alt,
          caption: fallback.caption,
        },
      }));
      setSlotNotices((prev) => ({
        ...prev,
        [slot]: `${fallback.title} restored to the default image.`,
      }));
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [slot]: err instanceof Error ? err.message : 'Unable to restore default photo.',
      }));
    } finally {
      setSavingSlot(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="h-6 w-56 bg-slate-100 rounded animate-pulse" />
          <div className="h-40 w-full bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-40 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Website Photo Manager</h2>
          <p className="text-sm text-slate-600 mt-1">
            Edit the homepage photo slideshow and every photo slot across the JCC Sondu public website.
          </p>
        </div>
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <span>View Public Website</span>
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>

      {loadError && (
        <div className="p-4 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
          Unable to sync saved website media from the database right now. Showing default website photos below.
        </div>
      )}

      {/* Section 1: Hero Slideshow */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <span>Homepage Hero Banner</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{slidesDraft.length} slides</span>
              <span aria-hidden="true">·</span>
              <span>{siteSlides.length > 0 ? 'Custom slideshow active' : 'Using default slides'}</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              Hero Photo Slideshow
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleAddSlide}
              disabled={slidesDraft.length >= SITE_MEDIA_CONSTRAINTS.maxSlides}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Slide</span>
            </button>
            <button
              type="button"
              onClick={handleResetSlides}
              disabled={resettingSlides || (siteSlides.length === 0 && !slidesDirty)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resettingSlides ? 'Resetting...' : 'Reset Defaults'}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveSlides}
              disabled={savingSlides}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingSlides
                  ? 'Saving Slides...'
                  : slidesDirty
                  ? 'Save Slideshow Changes'
                  : 'Save Slideshow'}
              </span>
            </button>
          </div>
        </div>

        {(slidesError || slidesNotice) && (
          <div className="px-5 sm:px-6 pt-4">
            {slidesError && (
              <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {slidesError}
              </div>
            )}
            {slidesNotice && (
              <div className="p-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{slidesNotice}</span>
              </div>
            )}
          </div>
        )}

        <div className="divide-y divide-slate-200">
          {slidesDraft.map((slide, index) => {
            const isDataUri = slide.imageUrl.startsWith('data:image/');
            const galleryOpen = openGallerySlideId === slide.id;
            const isUploading = uploadingSlideId === slide.id;
            const urlValid = isValidSiteImageUrl(slide.imageUrl);

            return (
              <div key={slide.id} className="p-5 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-4 space-y-2">
                    <ImagePreviewBox
                      src={slide.imageUrl}
                      alt={slide.alt || `Slide ${index + 1}`}
                      aspectClass="aspect-video w-full"
                    />
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono-tabular">
                        Slide {String(index + 1).padStart(2, '0')}
                        {index === 0 ? ' · Primary Hero' : ''}
                      </span>
                      <span>{isDataUri ? slide.sizeNote || 'Uploaded photo' : 'Image URL'}</span>
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] cursor-pointer whitespace-nowrap shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{isUploading ? 'Processing...' : 'Upload Photo'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0] ?? null;
                              void handleUploadSlideFile(slide.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenGallerySlideId(galleryOpen ? null : slide.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Images className="w-3.5 h-3.5" />
                          <span>{galleryOpen ? 'Hide Church Photos' : 'Church Photos'}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleMoveSlide(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move slide ${index + 1} up`}
                          className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSlide(index, 1)}
                          disabled={index === slidesDraft.length - 1}
                          aria-label={`Move slide ${index + 1} down`}
                          className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSlide(slide.id)}
                          disabled={slidesDraft.length <= 1}
                          aria-label={`Remove slide ${index + 1}`}
                          className="p-2 text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {galleryOpen && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                        <p className="text-xs font-medium text-slate-700">
                          Select from bundled JCC Sondu photos:
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {BUNDLED_CHURCH_GALLERY.map((asset) => (
                            <button
                              key={asset.url}
                              type="button"
                              onClick={() => {
                                updateSlideField(slide.id, {
                                  imageUrl: asset.url,
                                  caption: asset.label,
                                  sizeNote: undefined,
                                });
                                setOpenGallerySlideId(null);
                              }}
                              className={`text-left p-1.5 rounded-lg border bg-white transition-colors cursor-pointer ${
                                slide.imageUrl === asset.url
                                  ? 'border-[#123c69] ring-1 ring-[#123c69]'
                                  : 'border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <img
                                src={asset.url}
                                alt={asset.label}
                                className="w-full h-14 object-cover rounded"
                              />
                              <span className="block mt-1 text-[11px] font-medium text-slate-700 truncate">
                                {asset.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Photo Source (Upload above or enter HTTPS / /assets/ URL)
                        </label>
                        {isDataUri ? (
                          <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-700">
                            <span className="truncate font-medium">
                              {slide.sizeNote || 'Uploaded compressed photo ready'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateSlideField(slide.id, {
                                  imageUrl: '',
                                  sizeNote: undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 text-[#123c69] font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span>Use URL Instead</span>
                            </button>
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={slide.imageUrl}
                            onChange={(e) =>
                              updateSlideField(slide.id, {
                                imageUrl: e.target.value,
                                sizeNote: undefined,
                              })
                            }
                            placeholder="https://... or /assets/defaults/hero-service.jpg"
                            className={`w-full px-3 py-2 text-sm text-slate-900 bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 ${
                              slide.imageUrl && !urlValid
                                ? 'border-red-400 focus:border-red-500'
                                : 'border-slate-300 focus:border-[#123c69]'
                            }`}
                          />
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Photo Description (Alt Text)
                        </label>
                        <input
                          type="text"
                          value={slide.alt}
                          maxLength={SITE_MEDIA_CONSTRAINTS.altMax}
                          onChange={(e) =>
                            updateSlideField(slide.id, { alt: e.target.value })
                          }
                          placeholder="Describe what appears in the photo"
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Slide Label (optional)
                        </label>
                        <input
                          type="text"
                          value={slide.caption}
                          maxLength={SITE_MEDIA_CONSTRAINTS.captionMax}
                          onChange={(e) =>
                            updateSlideField(slide.id, { caption: e.target.value })
                          }
                          placeholder="e.g. Sunday Worship Service"
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Rest of the Website Photos */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Other Website Photos</h3>
          <p className="text-sm text-slate-600 mt-0.5">
            Replace or restore the church logo, About section poster, Pastors photo, and Get Involved banner background.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {SLOT_ORDER.map((slot) => {
            const meta = DEFAULT_SITE_PHOTOS[slot];
            const draft = slotDrafts[slot];
            const savedRecord = sitePhotos[slot];
            const isDirty = dirtySlots[slot];
            const isSaving = savingSlot === slot;
            const isUploading = uploadingSlot === slot;
            const galleryOpen = openGallerySlot === slot;
            const isDataUri = draft.imageUrl.startsWith('data:image/');
            const urlValid = isValidSiteImageUrl(draft.imageUrl);
            const errorMsg = slotErrors[slot];
            const noticeMsg = slotNotices[slot];

            return (
              <div
                key={slot}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <span>{meta.location}</span>
                        <span aria-hidden="true">·</span>
                        <span>{savedRecord ? 'Custom photo active' : 'Default photo'}</span>
                      </div>
                      <h4 className="text-base font-semibold text-slate-900">{meta.title}</h4>
                      <p className="text-xs text-slate-500 mt-0.5">{meta.recommendedSize}</p>
                    </div>
                  </div>

                  <ImagePreviewBox
                    src={draft.imageUrl}
                    alt={draft.alt || meta.alt}
                    aspectClass={
                      slot === 'logo'
                        ? 'h-40 w-40 mx-auto sm:mx-0'
                        : slot === 'ctaBannerImage'
                        ? 'aspect-video w-full'
                        : 'h-56 w-full'
                    }
                    objectContain={slot === 'logo' || slot === 'aboutImage' || slot === 'pastorsImage'}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] cursor-pointer whitespace-nowrap shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploading ? 'Processing...' : 'Upload Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          void handleUploadSlotFile(slot, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setOpenGallerySlot(galleryOpen ? null : slot)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Images className="w-3.5 h-3.5" />
                      <span>{galleryOpen ? 'Hide Church Photos' : 'Church Photos'}</span>
                    </button>
                  </div>

                  {galleryOpen && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <p className="text-xs font-medium text-slate-700">
                        Select from bundled JCC Sondu photos:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {BUNDLED_CHURCH_GALLERY.map((asset) => (
                          <button
                            key={asset.url}
                            type="button"
                            onClick={() => {
                              updateSlotField(slot, {
                                imageUrl: asset.url,
                                sizeNote: undefined,
                              });
                              setOpenGallerySlot(null);
                            }}
                            className={`text-left p-1.5 rounded-lg border bg-white transition-colors cursor-pointer ${
                              draft.imageUrl === asset.url
                                ? 'border-[#123c69] ring-1 ring-[#123c69]'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <img
                              src={asset.url}
                              alt={asset.label}
                              className="w-full h-12 object-cover rounded"
                            />
                            <span className="block mt-1 text-[11px] font-medium text-slate-700 truncate">
                              {asset.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Photo Source (Upload or HTTPS / /assets/ URL)
                      </label>
                      {isDataUri ? (
                        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-700">
                          <span className="truncate font-medium">
                            {draft.sizeNote || 'Uploaded compressed photo ready'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSlotField(slot, { imageUrl: '', sizeNote: undefined })
                            }
                            className="inline-flex items-center gap-1 text-[#123c69] font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Use URL Instead</span>
                          </button>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={draft.imageUrl}
                          onChange={(e) =>
                            updateSlotField(slot, {
                              imageUrl: e.target.value,
                              sizeNote: undefined,
                            })
                          }
                          placeholder={meta.imageUrl}
                          className={`w-full px-3 py-2 text-sm text-slate-900 bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 ${
                            draft.imageUrl && !urlValid
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-slate-300 focus:border-[#123c69]'
                          }`}
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Photo Description (Alt Text)
                        </label>
                        <input
                          type="text"
                          value={draft.alt}
                          maxLength={SITE_MEDIA_CONSTRAINTS.altMax}
                          onChange={(e) => updateSlotField(slot, { alt: e.target.value })}
                          placeholder={meta.alt}
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Label (optional)
                        </label>
                        <input
                          type="text"
                          value={draft.caption}
                          maxLength={SITE_MEDIA_CONSTRAINTS.captionMax}
                          onChange={(e) => updateSlotField(slot, { caption: e.target.value })}
                          placeholder={meta.caption}
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                        />
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                      {errorMsg}
                    </div>
                  )}
                  {noticeMsg && (
                    <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{noticeMsg}</span>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleResetSlot(slot)}
                    disabled={isSaving || (!savedRecord && !isDirty)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Default</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSlot(slot)}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Saving...' : isDirty ? 'Save Changes' : 'Save Photo'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
