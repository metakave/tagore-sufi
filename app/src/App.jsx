import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  List,
  User,
  Home as HomeIcon,
  Type,
  Bookmark,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
  Clock,
  Sparkles,
  ExternalLink,
  X,
  Music,
  Feather,
  ScrollText,
  Calendar,
  HeartHandshake,
  CheckCircle2,
  Volume2,
  VolumeX,
  Headphones,
} from 'lucide-react';
import bookData from './book_index.json';

const toBnNum = (n) => {
  if (n === null || n === undefined) return '';
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(n).replace(/[0-9]/g, (d) => bnDigits[Number(d)]);
};

const BN_MONTHS = [
  'জানুয়ারী', 'ফেব্রুয়ারী', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

const formatDateBn = (dateStr) => {
  if (!dateStr) return '';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  const year = toBnNum(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = toBnNum(Number(m[3]));
  const month = BN_MONTHS[monthIdx] || m[2];
  return `${day} ${month} ${year}`;
};

// Cache for on-demand loaded chapters so switching back is instantaneous
const chapterMemoryCache = new Map();

// Network-aware audio preload hint for slower/metered connections
function shouldPreloadAudioAuto(autoPlayEnabled) {
  if (!autoPlayEnabled) return false;
  try {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn?.saveData) return false;
    if (conn?.effectiveType && ['slow-2g', '2g', '3g'].includes(conn.effectiveType)) return false;
  } catch {}
  return true;
}

// Lazy-load Arabic font (Amiri) only when opening a chapter with Arabic script
let amiriLoaded = false;
function ensureArabicFont() {
  if (amiriLoaded || typeof document === 'undefined') return;
  amiriLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&display=swap';
  document.head.appendChild(link);
}

const getStorage = (key, fallback) => {
  try {
    const val = localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
};

const setStorage = (key, val) => {
  try {
    localStorage.setItem(key, val);
  } catch {}
};

// Render inline **bold**, *italic*, «guillemet» -> italic (without « »), and clickable URLs cleanly
function renderInlineTokens(text, keyPrefix = '') {
  if (!text) return null;
  const parts = String(text).split(/\*\*(.+?)\*\*/g);
  return parts.map((chunk, idx) => {
    if (idx % 2 === 1) {
      return <strong key={`${keyPrefix}b${idx}`}>{renderItalicAndUrls(chunk, `${keyPrefix}b${idx}-`)}</strong>;
    }
    return <React.Fragment key={`${keyPrefix}t${idx}`}>{renderItalicAndUrls(chunk, `${keyPrefix}t${idx}-`)}</React.Fragment>;
  });
}

function renderUrlsOnly(text, keyPrefix = '') {
  const urlParts = String(text).split(/(https?:\/\/[^\s]+)/g);
  return urlParts.map((seg, ui) =>
    /^https?:\/\//.test(seg) ? (
      <a
        key={`${keyPrefix}u${ui}`}
        href={seg}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          color: 'var(--accent)',
          fontSize: 'calc(1em - 2px)',
          fontFamily: 'var(--font-ui)',
          textDecoration: 'none',
          fontWeight: 600,
        }}
      >
        {seg}
      </a>
    ) : (
      <React.Fragment key={`${keyPrefix}s${ui}`}>{seg}</React.Fragment>
    )
  );
}

function renderItalicAndUrls(text, keyPrefix = '') {
  if (!text) return null;
  // Convert closed «...» and *...* into <em>...</em> (removing guillemets & asterisks)
  const nodes = [];
  const tokenRe = /«([^»]+)»|\*([^*\n]+?)\*/g;
  let lastIndex = 0;
  let match;
  let tokenIdx = 0;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(renderPlainWithStrayGuillemets(text.slice(lastIndex, match.index), `${keyPrefix}p${tokenIdx}-`));
    }
    const inner = (match[1] ?? match[2] ?? '').replace(/[«»]/g, '');
    nodes.push(<em key={`${keyPrefix}e${tokenIdx}`}>{renderUrlsOnly(inner, `${keyPrefix}e${tokenIdx}-`)}</em>);
    lastIndex = tokenRe.lastIndex;
    tokenIdx += 1;
  }
  if (lastIndex < text.length) {
    nodes.push(renderPlainWithStrayGuillemets(text.slice(lastIndex), `${keyPrefix}tail-`));
  }
  return nodes;
}

// Handle multi-paragraph unmatched « or » cleanly: strip symbol and italicize the quoted portion
function renderPlainWithStrayGuillemets(text, keyPrefix = '') {
  if (!text.includes('«') && !text.includes('»')) {
    return <React.Fragment key={keyPrefix}>{renderUrlsOnly(text, keyPrefix)}</React.Fragment>;
  }
  const nodes = [];
  const openIdx = text.indexOf('«');
  const closeIdx = text.indexOf('»');

  if (openIdx !== -1 && (closeIdx === -1 || openIdx < closeIdx)) {
    const before = text.slice(0, openIdx).replace(/[«»]/g, '');
    const after = text.slice(openIdx + 1).replace(/[«»]/g, '');
    if (before) nodes.push(<React.Fragment key={`${keyPrefix}ob`}>{renderUrlsOnly(before, `${keyPrefix}ob-`)}</React.Fragment>);
    if (after) nodes.push(<em key={`${keyPrefix}oa`}>{renderUrlsOnly(after, `${keyPrefix}oa-`)}</em>);
    return <React.Fragment key={keyPrefix}>{nodes}</React.Fragment>;
  }

  if (closeIdx !== -1) {
    const before = text.slice(0, closeIdx).replace(/[«»]/g, '');
    const after = text.slice(closeIdx + 1).replace(/[«»]/g, '');
    if (before) nodes.push(<em key={`${keyPrefix}cb`}>{renderUrlsOnly(before, `${keyPrefix}cb-`)}</em>);
    if (after) nodes.push(<React.Fragment key={`${keyPrefix}ca`}>{renderUrlsOnly(after, `${keyPrefix}ca-`)}</React.Fragment>);
    return <React.Fragment key={keyPrefix}>{nodes}</React.Fragment>;
  }

  return <React.Fragment key={keyPrefix}>{renderUrlsOnly(text.replace(/[«»]/g, ''), keyPrefix)}</React.Fragment>;
}

function renderRichInline(text) {
  return renderInlineTokens(text, '');
}

// Render multi-line string with <br /> and italicize quote attributions (lines starting with —, –, or ~)
function renderLines(lines, italicizeAttribution = true) {
  return lines.map((line, i) => {
    const trimmed = (line || '').trim();
    const isAttr = italicizeAttribution && /^[—–~]/.test(trimmed);
    return (
      <React.Fragment key={i}>
        {i > 0 && <br />}
        {isAttr ? (
          <cite className="quote-attribution">{renderRichInline(line)}</cite>
        ) : line ? (
          renderRichInline(line)
        ) : (
          '\u00A0'
        )}
      </React.Fragment>
    );
  });
}

function getLabelIcon(label) {
  const s = label || '';
  if (s.includes('মূল গান') || s.includes('মূল পঙক্তি')) return <Music size={13} />;
  if (s.includes('ভাবানুবাদ')) return <Feather size={13} />;
  if (s.includes('টীকা') || s.includes('সুফি দৃষ্টিপাত') || s.includes('সুফি পাঠ')) return <ScrollText size={13} />;
  return null;
}

const THEMES = [
  { id: 'sepia', label: 'সেপিয়া', bg: '#fbf0d9', fg: '#3b2e1e' },
  { id: 'light', label: 'আলো', bg: '#ffffff', fg: '#11221d' },
  { id: 'midnight', label: 'মধ্যরাত', bg: '#091318', fg: '#e4ecef' },
  { id: 'dark', label: 'ডার্ক', bg: '#000000', fg: '#eff2f1' },
];

function isSohbetBookUrl() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hash.toLowerCase();
  const p = window.location.pathname.toLowerCase();
  return h === '#sohbet-book' || p === '/sohbet-book' || p === '/sohbet-book/';
}

function getDirectChapterKey() {
  if (typeof window === 'undefined') return '';
  if (isSohbetBookUrl()) return '';

  const rawHash = window.location.hash.replace(/^#/, '').trim();
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash.startsWith('?') ? rawHash.slice(1) : rawHash);
    const paramVal = hashParams.get('ch') || hashParams.get('chapter');
    if (paramVal) return paramVal.trim().toLowerCase();

    const slashMatch = rawHash.match(/^(?:ch|chapter)\/([^/?#]+)/i);
    if (slashMatch) {
      try { return decodeURIComponent(slashMatch[1]).trim().toLowerCase(); } catch { return slashMatch[1].trim().toLowerCase(); }
    }

    if (!rawHash.includes('=')) {
      try { return decodeURIComponent(rawHash).trim().toLowerCase(); } catch { return rawHash.toLowerCase(); }
    }
  }

  const searchParams = new URLSearchParams(window.location.search);
  const queryVal = searchParams.get('ch') || searchParams.get('chapter');
  if (queryVal) return queryVal.trim().toLowerCase();

  const pathMatch = window.location.pathname.match(/^\/(?:ch|chapter)\/([^/?#]+)\/?$/i);
  if (pathMatch) {
    try { return decodeURIComponent(pathMatch[1]).trim().toLowerCase(); } catch { return pathMatch[1].trim().toLowerCase(); }
  }

  return '';
}

function resolveDirectChapterIndex(chapters) {
  const key = getDirectChapterKey();
  if (!key || !Array.isArray(chapters)) return -1;

  const byId = chapters.findIndex((c) => (c.id || '').toLowerCase() === key);
  if (byId >= 0) return byId;

  if (/^\d+$/.test(key)) {
    const bySongNum = chapters.findIndex((c) => c.kind === 'song' && String(c.number) === key);
    if (bySongNum >= 0) return bySongNum;

    const byChapterId = chapters.findIndex((c) => (c.id || '').toLowerCase() === `chapter_${key}`);
    if (byChapterId >= 0) return byChapterId;

    const byAnyNum = chapters.findIndex((c) => String(c.number) === key);
    if (byAnyNum >= 0) return byAnyNum;
  }

  return -1;
}

export default function App() {
  const initialDirectChapterIndex = useMemo(
    () => (isSohbetBookUrl() ? -1 : resolveDirectChapterIndex(bookData.chapters)),
    []
  );
  const [activeTab, setActiveTab] = useState(() => {
    if (isSohbetBookUrl()) return 'sohbetBook';
    if (initialDirectChapterIndex >= 0) return 'reader';
    return 'home';
  }); // home | reader | toc | profile | sohbetBook
  const [theme, setTheme] = useState(() => getStorage('ts-reader-theme', 'sepia'));
  const [fontSize, setFontSize] = useState(() => Number(getStorage('ts-reader-font-size', 19)) || 19);
  const [fontFamily, setFontFamily] = useState(() => getStorage('ts-reader-font-family', 'serif'));
  const [autoPlayAudio, setAutoPlayAudio] = useState(() => getStorage('ts-reader-autoplay', 'true') !== 'false');
  const [currentChapterIndex, setCurrentChapterIndex] = useState(() => {
    if (initialDirectChapterIndex >= 0) return initialDirectChapterIndex;
    const saved = Number(getStorage('ts-reader-last-chapter', 0));
    return Number.isNaN(saved) ? 0 : Math.min(saved, bookData.chapters.length - 1);
  });
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const raw = getStorage('ts-reader-bookmarks', '[]');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showSplash, setShowSplash] = useState(() => {
    try {
      return sessionStorage.getItem('ts-splash-shown') !== '1';
    } catch {
      return true;
    }
  });
  const [splashFading, setSplashFading] = useState(false);
  const [currentBlocks, setCurrentBlocks] = useState(() => chapterMemoryCache.get(bookData.chapters[0]?.id) || null);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [chapterLoadError, setChapterLoadError] = useState('');
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);
  const [authorImgError, setAuthorImgError] = useState(false);
  const [apptSubmitting, setApptSubmitting] = useState(false);
  const [apptError, setApptError] = useState('');
  const [apptSubmitted, setApptSubmitted] = useState(false);
  const [showThankYouPopup, setShowThankYouPopup] = useState(false);
  const [preferredDateIso, setPreferredDateIso] = useState('');
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeAudioTrack, setActiveAudioTrack] = useState(0);
  const [trackerStats, setTrackerStats] = useState({
    totalSongViews: 0,
    totalAudioPlays: 0,
    totalUniqueVisitors: 0,
  });
  const dateInputRef = useRef(null);
  const audioRef = useRef(null);
  const trackedAudioRef = useRef('');
  const trackedViewRef = useRef('');

  const chapters = bookData.chapters || [];
  const currentChapter = chapters[currentChapterIndex] || chapters[0];

  const totalWordCount = useMemo(
    () => chapters.reduce((acc, ch) => acc + (ch.wordCount || 0), 0),
    [chapters]
  );

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chapters.map((ch, idx) => ({ ch, idx }));
    return chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch }) => {
        const hay = `${ch.title} ${ch.englishTitle || ''} ${ch.transliteration || ''} ${ch.badge || ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [chapters, searchQuery]);

  const trackEvent = async (type, chapterId = '') => {
    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, chapterId }),
      });
      if (res.ok) {
        const data = await res.json();
        setTrackerStats({
          totalSongViews: Number(data.totalSongViews) || 0,
          totalAudioPlays: Number(data.totalAudioPlays) || 0,
          totalUniqueVisitors: Number(data.totalUniqueVisitors) || 0,
        });
      }
    } catch {}
  };

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setTrackerStats({
          totalSongViews: Number(data.totalSongViews) || 0,
          totalAudioPlays: Number(data.totalAudioPlays) || 0,
          totalUniqueVisitors: Number(data.totalUniqueVisitors) || 0,
        });
      }
    } catch {}
  };

  // Track unique visitor on idle so analytics never block first paint
  useEffect(() => {
    const run = () => trackEvent('visit');
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = setTimeout(run, 2500);
    return () => clearTimeout(timer);
  }, []);

  // Keep view synced with #sohbet-book and hidden direct chapter URLs without mutating URL on normal clicks
  useEffect(() => {
    const onHashChange = () => {
      if (isSohbetBookUrl()) {
        setActiveTab('sohbetBook');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const idx = resolveDirectChapterIndex(chapters);
      if (idx >= 0) {
        setCurrentChapterIndex(idx);
        setActiveTab('reader');
        setActiveAudioTrack(0);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [chapters]);

  useEffect(() => {
    if (activeTab !== 'sohbetBook' && window.location.hash.toLowerCase() === '#sohbet-book') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [activeTab]);

  // Load current chapter JSON on demand (+ prefetch next chapter quietly)
  useEffect(() => {
    const ch = currentChapter;
    if (!ch?.id) return;

    if (ch.hasArabic) {
      ensureArabicFont();
    }

    const cached = chapterMemoryCache.get(ch.id);
    if (cached) {
      setCurrentBlocks(cached);
      setChapterLoading(false);
      setChapterLoadError('');
    } else if (activeTab === 'reader') {
      let cancelled = false;
      setCurrentBlocks(null);
      setChapterLoading(true);
      setChapterLoadError('');
      fetch(`/chapters/${encodeURIComponent(ch.id)}.json`)
        .then((res) => {
          if (!res.ok) throw new Error('অধ্যায় লোড করা যায়নি।');
          return res.json();
        })
        .then((data) => {
          const blocks = Array.isArray(data.blocks) ? data.blocks : [];
          chapterMemoryCache.set(ch.id, blocks);
          if (!cancelled) {
            setCurrentBlocks(blocks);
            setChapterLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setChapterLoadError('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
            setChapterLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    // Idle prefetch next chapter so tapping পরবর্তী feels instant
    const nextCh = chapters[currentChapterIndex + 1];
    if (activeTab === 'reader' && nextCh?.id && !chapterMemoryCache.has(nextCh.id)) {
      const prefetch = () => {
        fetch(`/chapters/${encodeURIComponent(nextCh.id)}.json`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.blocks) chapterMemoryCache.set(nextCh.id, d.blocks);
          })
          .catch(() => {});
      };
      if (typeof window.requestIdleCallback === 'function') {
        const pid = window.requestIdleCallback(prefetch, { timeout: 4000 });
        return () => window.cancelIdleCallback?.(pid);
      }
      const ptimer = setTimeout(prefetch, 1200);
      return () => clearTimeout(ptimer);
    }
  }, [activeTab, currentChapter?.id, currentChapterIndex, chapters]);

  // Track song view when reader opens a song chapter
  useEffect(() => {
    if (activeTab === 'reader' && currentChapter?.kind === 'song') {
      const key = `${currentChapter.id}`;
      if (trackedViewRef.current !== key) {
        trackedViewRef.current = key;
        trackEvent('song_view', currentChapter.id);
      }
    } else if (activeTab !== 'reader') {
      trackedViewRef.current = '';
    }
  }, [activeTab, currentChapter?.id, currentChapter?.kind]);

  // Refresh stats when visiting Profile tab
  useEffect(() => {
    if (activeTab === 'profile') {
      fetchStats();
    }
  }, [activeTab]);

  useEffect(() => {
    if (!showSplash) return;
    try {
      sessionStorage.setItem('ts-splash-shown', '1');
    } catch {}
    const fadeTimer = setTimeout(() => setSplashFading(true), 2000);
    const removeTimer = setTimeout(() => setShowSplash(false), 2700);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [showSplash]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    setStorage('ts-reader-theme', theme);
  }, [theme]);

  useEffect(() => {
    setStorage('ts-reader-font-size', String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    setStorage('ts-reader-font-family', fontFamily);
  }, [fontFamily]);

  useEffect(() => {
    setStorage('ts-reader-autoplay', String(autoPlayAudio));
  }, [autoPlayAudio]);

  useEffect(() => {
    setStorage('ts-reader-last-chapter', String(currentChapterIndex));
    setScrollProgress(0);
    setActiveAudioTrack(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentChapterIndex]);

  useEffect(() => {
    setStorage('ts-reader-bookmarks', JSON.stringify(bookmarks));
  }, [bookmarks]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (activeTab !== 'reader' || ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const total = document.documentElement.scrollHeight - window.innerHeight;
        if (total <= 0) {
          setScrollProgress(0);
        } else {
          setScrollProgress(Math.min(100, Math.round((window.scrollY / total) * 100)));
        }
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [activeTab, currentChapterIndex]);

  const currentAudioSrc = currentChapter?.audio?.tracks?.length
    ? (currentChapter.audio.tracks[activeAudioTrack] || currentChapter.audio.tracks[0]).src
    : currentChapter?.audio?.src || '';

  useEffect(() => {
    if (!autoPlayAudio || activeTab !== 'reader' || !currentAudioSrc || !audioRef.current) return;
    const el = audioRef.current;
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Browser may block autoplay before first user gesture
      });
    }
  }, [autoPlayAudio, activeTab, currentChapter?.id, currentAudioSrc]);

  const openChapter = (idx) => {
    setCurrentChapterIndex(idx);
    setActiveTab('reader');
  };

  const toggleBookmark = (chapterId) => {
    setBookmarks((prev) =>
      prev.includes(chapterId) ? prev.filter((id) => id !== chapterId) : [...prev, chapterId]
    );
  };

  const minFutureDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const formatIsoToDmy = (iso) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  };

  const openAppointmentModal = () => {
    setApptError('');
    setApptSubmitted(false);
    setPreferredDateIso('');
    setShowAppointmentModal(true);
  };

  const handleAppointmentSubmit = async (e) => {
    e.preventDefault();
    setApptError('');
    setApptSubmitting(true);

    const formData = new FormData(e.target);
    const rawDate = formData.get('preferredDate')?.toString().trim() || '';
    const formattedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? `${rawDate.slice(8, 10)}/${rawDate.slice(5, 7)}/${rawDate.slice(0, 4)}`
      : rawDate;

    const formDataPayload = {
      chapter: `${currentChapter.badge} — ${currentChapter.title}`,
      name: formData.get('name')?.toString().trim() || '',
      contact: formData.get('contact')?.toString().trim() || '',
      email: formData.get('email')?.toString().trim() || '',
      preferredDate: formattedDate,
      preferredTime: formData.get('preferredTime')?.toString().trim() || '',
      topic: formData.get('topic')?.toString().trim() || '',
      message: formData.get('message')?.toString().trim() || '',
    };
    const payload = formDataPayload;

    if (!payload.name || !payload.contact || !payload.email) {
      setApptError('অনুগ্রহ করে আপনার নাম, ফোন/WhatsApp নম্বর এবং ইমেইল দিন।');
      setApptSubmitting(false);
      return;
    }

    try {
      const res = await fetch('/api/appointment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'আবেদন সংরক্ষণ ব্যর্থ হয়েছে।');
      }
      setApptSubmitted(true);
      setShowAppointmentModal(false);
      setShowThankYouPopup(true);
    } catch (err) {
      // Save locally as backup so the user never loses their request
      try {
        const existing = JSON.parse(getStorage('ts-reader-appointments', '[]'));
        existing.push({ ...payload, submittedAt: new Date().toISOString() });
        setStorage('ts-reader-appointments', JSON.stringify(existing));
      } catch {}
      setApptError(err.message || 'সার্ভারে পাঠানো যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।');
    } finally {
      setApptSubmitting(false);
    }
  };

  const isCurrentBookmarked = currentChapter && bookmarks.includes(currentChapter.id);
  const overallProgress = Math.round(((currentChapterIndex + 1) / Math.max(1, chapters.length)) * 100);

  const renderBlock = (block, idx) => {
    switch (block.kind) {
      case 'image':
        return (
          <figure
            key={idx}
            className={`chapter-image-card${block.src === '/intro-hero.webp' ? ' chapter-image-card-full' : ''}`}
          >
            <img src={block.src} alt={block.alt || ''} loading={block.src === '/intro-hero.webp' ? 'eager' : 'lazy'} />
            {block.caption && <figcaption>{block.caption}</figcaption>}
          </figure>
        );

      case 'label':
        return (
          <div key={idx} className="section-label-pill">
            {getLabelIcon(block.text)}
            <span>{block.text}</span>
          </div>
        );

      case 'orig':
        return (
          <div key={idx} className="song-orig-card">
            {renderLines(block.lines || [], false)}
          </div>
        );

      case 'verse':
        return (
          <div key={idx} className="song-verse-card">
            {renderLines(block.lines || [], true)}
          </div>
        );

      case 'roman':
        return (
          <div key={idx} className="song-roman-block">
            {renderLines(block.lines || [])}
          </div>
        );

      case 'arabic':
        return (
          <div key={idx} className="arabic-verse-card" lang="ar">
            {renderLines(block.lines || [])}
          </div>
        );

      case 'prose': {
        const text = (block.text || '').trim();
        if (!text) return null;

        // Standalone bold subheading line
        const boldOnlyMatch = text.match(/^\*\*(.+?)\*\*$/s);
        if (boldOnlyMatch && !boldOnlyMatch[1].includes('\n')) {
          return (
            <h3 key={idx} className="reader-subheading">
              {boldOnlyMatch[1]}
            </h3>
          );
        }

        // Signature / citation line starting with em-dash, en-dash, or tilde
        if (/^[—–~]/.test(text)) {
          return (
            <p key={idx} className="reader-prose signature">
              <cite className="quote-attribution">{renderLines(text.split('\n'), false)}</cite>
            </p>
          );
        }

        return (
          <p key={idx} className="reader-prose">
            {renderLines(text.split('\n'))}
          </p>
        );
      }

      case 'source':
        return (
          <div key={idx} className="source-citation-note">
            <div>{renderRichInline(block.text)}</div>
            {currentChapter.sourceUrl && (
              <a
                className="source-link"
                href={currentChapter.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} />
                মূল ব্লগ পোস্ট দেখুন
              </a>
            )}
          </div>
        );

      case 'sources_list':
        return (
          <div key={idx} className="sources-list">
            {(block.items || []).map((item) => (
              <div key={item.number} className="sources-item">
                <div className="sources-item-title">
                  {toBnNum(item.number)}. {item.title}
                </div>
                {item.englishTitle && (
                  <div className="sources-item-en">{item.englishTitle}</div>
                )}
                {item.source && (
                  <div className="sources-item-meta">{item.source}</div>
                )}
                {item.url && (
                  <a
                    className="source-link"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={12} />
                    মূল সূত্র
                  </a>
                )}
              </div>
            ))}
          </div>
        );

      case 'faq':
        return (
          <React.Fragment key={idx}>
            <div className="faq-list">
              {(block.items || []).map((item, fi) => {
                const isOpen = openFaqIndex === fi;
                return (
                  <div key={fi} className={`faq-item ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="faq-q"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : fi)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} />
                    </button>
                    {isOpen && <div className="faq-a">{item.a}</div>}
                  </div>
                );
              })}
            </div>
            {currentChapter?.id === 'sohbet' && (
              <div className="sohbet-promo-card">
                <a
                  href="#sohbet-book"
                  className="sohbet-promo-cover-link"
                  onClick={(e) => {
                    e.preventDefault();
                    window.location.hash = '#sohbet-book';
                    setActiveTab('sohbetBook');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  aria-label="Sohbet: Conversation with Contemporary Sufis"
                >
                  <img
                    src="/sohbet-book-cover.webp"
                    alt="Sohbet: Conversation with Contemporary Sufis"
                    width="800"
                    height="1199"
                    loading="lazy"
                    decoding="async"
                  />
                </a>
                <a
                  href="https://www.amazon.com/dp/B087SJ2Y48"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sohbet-promo-amazon-link"
                >
                  <ExternalLink size={14} />
                  বইটি অ্যামাজন থেকে দেখুন
                </a>
              </div>
            )}
          </React.Fragment>
        );

      default:
        return null;
    }
  };

  const renderedBlocks = useMemo(() => {
    if (!currentBlocks) return null;
    return currentBlocks.map((block, idx) => renderBlock(block, idx));
  }, [currentBlocks, openFaqIndex, currentChapter?.sourceUrl, currentChapter?.id]);

  const audioPreloadMode = shouldPreloadAudioAuto(autoPlayAudio) ? 'auto' : 'metadata';

  return (
    <div className="app-shell">
      {showSplash && (
        <div
          className={`splash-screen ${splashFading ? 'fade-out' : ''}`}
          onClick={() => {
            setSplashFading(true);
            setTimeout(() => setShowSplash(false), 350);
          }}
          role="presentation"
        >
          <img
            src="/splash-screen.webp"
            alt="রবি ও সুফি — সাদিক মোহাম্মদ আলম"
            width="900"
            height="1200"
            decoding="async"
            fetchPriority="high"
            className="splash-image"
          />
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="top-header">
        <button
          type="button"
          className="header-home-btn"
          onClick={() => setActiveTab('home')}
          aria-label="হোমে ফিরে যান"
          title="হোমে ফিরে যান"
        >
          <img src="/fav.webp" alt={bookData.title} width="34" height="34" decoding="async" />
        </button>
        <div className="header-title">
          {activeTab === 'home' && bookData.title}
          {activeTab === 'reader' && currentChapter.title}
          {activeTab === 'toc' && 'সূচিপত্র'}
          {activeTab === 'profile' && 'পাঠকের পাতা ও সেটিংস'}
          {activeTab === 'sohbetBook' && 'Sohbet: Conversation with Contemporary Sufis'}
        </div>
        <div className="header-actions">
          {activeTab === 'reader' && (
            <button
              className={`icon-btn ${isCurrentBookmarked ? 'active' : ''}`}
              onClick={() => toggleBookmark(currentChapter.id)}
              aria-label="বুকমার্ক করুন"
              title="বুকমার্ক করুন"
            >
              <Bookmark size={17} fill={isCurrentBookmarked ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            className={`icon-btn ${autoPlayAudio ? 'active' : ''}`}
            onClick={() => setAutoPlayAudio((v) => !v)}
            aria-pressed={autoPlayAudio}
            aria-label={autoPlayAudio ? 'অডিও অটোপ্লে চালু (বন্ধ করতে ট্যাপ করুন)' : 'অডিও অটোপ্লে বন্ধ (চালু করতে ট্যাপ করুন)'}
            title={autoPlayAudio ? 'অডিও অটোপ্লে চালু' : 'অডিও অটোপ্লে বন্ধ'}
          >
            {autoPlayAudio ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button
            className="icon-btn"
            onClick={() => setShowSettingsSheet(true)}
            aria-label="পড়ার সেটিংস"
            title="পড়ার সেটিংস"
          >
            <Type size={17} />
          </button>
        </div>
        {activeTab === 'reader' && (
          <div className="header-progress-bar" style={{ width: `${scrollProgress}%` }} />
        )}
      </header>

      {/* Main Content */}
      <main className="main-content">
        {/* HOME TAB */}
        {activeTab === 'home' && (
          <>
            <section className="cover-card">
              <div className="cover-card-inner">
                <div className="cover-art-wrap">
                  <img
                    src="/cover_moon.webp"
                    alt={bookData.title}
                    width="420"
                    height="388"
                    decoding="async"
                    fetchPriority="high"
                  />
                </div>
                <div className="cover-meta">
                  <div className="cover-badge">
                    <Sparkles size={12} />
                    <span>{bookData.span} · সংস্করণ {bookData.publicationDate}</span>
                  </div>
                  <h1 className="cover-title">{bookData.title}</h1>
                  <div className="cover-en">{bookData.englishTitle}</div>
                  <div className="cover-author">
                    ভাবানুবাদ ও টীকা: <strong>{bookData.author}</strong>
                    <br />
                    মূল গান: {bookData.originalPoet}
                  </div>
                </div>
              </div>
              <div className="cover-actions">
                <button className="cover-cta" onClick={() => setActiveTab('reader')}>
                  <BookOpen size={18} />
                  পড়া শুরু করুন
                </button>
                <button className="cover-cta-secondary" onClick={() => setActiveTab('toc')}>
                  <List size={17} />
                  সূচিপত্র
                </button>
              </div>
            </section>

            {/* 3-Card Stats Grid */}
            <section className="stats-grid">
              <div className="stat-card">
                <div className="stat-value">{toBnNum(bookData.totalSongs)}</div>
                <div className="stat-label">টি রবীন্দ্রসংগীত</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{toBnNum(totalWordCount.toLocaleString('en-US'))}</div>
                <div className="stat-label">মোট শব্দ</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{toBnNum(bookData.totalPages)}</div>
                <div className="stat-label">মোট পৃষ্ঠা</div>
              </div>
            </section>

            {/* Resume Last Read */}
            <button className="resume-card" onClick={() => setActiveTab('reader')}>
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 3 }}>
                  সর্বশেষ পঠিত অধ্যায় · {currentChapter.badge}
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 17, fontWeight: 700 }}>
                  {currentChapter.title}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  আনুমানিক {toBnNum(currentChapter.readTimeMinutes)} মিনিট পাঠ
                </div>
              </div>
              <ChevronRight size={20} color="var(--accent)" />
            </button>

            {/* Book Blurb */}
            <section className="surface-card">
              <div className="card-heading">
                <Feather size={15} />
                বইটি সম্পর্কে
              </div>
              <p
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: 15.5,
                  lineHeight: 1.8,
                  color: 'var(--text-primary)',
                  textAlign: 'justify',
                }}
              >
                {bookData.description}
              </p>
              <p
                style={{
                  fontSize: 15,
                  color: 'var(--text-secondary)',
                  marginTop: 10,
                  lineHeight: 1.6,
                }}
              >
                প্রতিটি অধ্যায়ে তিনটি স্তর: <strong>মূল গান</strong>, <strong>ভাবানুবাদ</strong> এবং কুরআন-ইসলামী ঐতিহ্য ও সুফি সাধকদের উদ্ধৃতিতে সমৃদ্ধ <strong>টীকা</strong>।
              </p>
            </section>

            {/* Quick Start Note */}
            <section className="surface-card">
              <div className="card-heading">
                <BookOpen size={15} />
                প্রকাশনা তথ্য
              </div>
              <div style={{ fontSize: 13.5, lineHeight: 1.75, color: 'var(--text-secondary)' }}>
                <div>
                  <strong>প্রকাশক:</strong> টেকনোলজি অফ দ্য হার্ট (
                  <a
                    href="https://techofheart.one"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}
                  >
                    techofheart.one
                  </a>
                  )
                </div>
                <div><strong>সংকলনকাল:</strong> ৯ আগস্ট ২০০৫ – ২৫ মে ২০২০</div>
                <div><strong>অধ্যায়:</strong> ভূমিকা, {toBnNum(bookData.totalSongs)}টি গান, সূত্রপঞ্জি ও সোহবত ({toBnNum(chapters.length)}টি বিভাগ)</div>
              </div>
            </section>
          </>
        )}

        {/* READER TAB */}
        {activeTab === 'reader' && (
          <article>
            <header className="reader-chapter-header">
              <span className="reader-chapter-badge">{currentChapter.badge}</span>
              <h1 className="reader-chapter-title">{currentChapter.title}</h1>
              {currentChapter.subtitle && (
                <div className="reader-chapter-subtitle">{currentChapter.subtitle}</div>
              )}
              <div className="reader-chapter-meta">
                <span>
                  <Clock size={13} />
                  আনুমানিক {toBnNum(currentChapter.readTimeMinutes)} মিনিট পাঠ
                </span>
                {currentChapter.publishedDate && (
                  <span>প্রকাশ: {formatDateBn(currentChapter.publishedDate)}</span>
                )}
              </div>
            </header>

            {currentChapter.audio && (
              <section className="song-audio-card" aria-label={currentChapter.audio.title}>
                <div className="song-audio-head">
                  <Music size={14} />
                  <span>{currentChapter.audio.label || currentChapter.audio.title}</span>
                </div>
                {currentChapter.audio.tracks?.length > 1 && (
                  <div className="audio-track-pills" role="tablist" aria-label="রেকর্ডিং নির্বাচন">
                    {currentChapter.audio.tracks.map((tr, ti) => (
                      <button
                        key={tr.src}
                        type="button"
                        role="tab"
                        aria-selected={activeAudioTrack === ti}
                        className={`audio-track-pill ${activeAudioTrack === ti ? 'active' : ''}`}
                        onClick={() => setActiveAudioTrack(ti)}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                )}
                <audio
                  key={currentAudioSrc}
                  ref={audioRef}
                  controls
                  autoPlay={autoPlayAudio}
                  preload={audioPreloadMode}
                  src={currentAudioSrc}
                  onPlay={() => {
                    const key = `${currentChapter.id}:${currentAudioSrc}`;
                    if (trackedAudioRef.current !== key) {
                      trackedAudioRef.current = key;
                      trackEvent('audio_play', currentChapter.id);
                    }
                  }}
                >
                  আপনার ব্রাউজার অডিও প্লেব্যাক সমর্থন করে না।
                </audio>
              </section>
            )}

            <div
              className={`reader-text font-${fontFamily}`}
              style={{
                '--reader-font-size': `${fontSize}px`,
                '--line-height': '1.85',
              }}
            >
              {chapterLoading && !currentBlocks ? (
                <div className="chapter-skeleton" aria-busy="true" aria-label="অধ্যায় লোড হচ্ছে...">
                  <div className="skel-line" style={{ width: '92%' }} />
                  <div className="skel-line" style={{ width: '100%' }} />
                  <div className="skel-line" style={{ width: '84%' }} />
                  <div className="skel-line" style={{ width: '76%', marginTop: 18 }} />
                  <div className="skel-line" style={{ width: '96%' }} />
                  <div className="skel-line" style={{ width: '68%' }} />
                </div>
              ) : chapterLoadError && !currentBlocks ? (
                <div className="surface-card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <p style={{ marginBottom: 10 }}>{chapterLoadError}</p>
                  <button
                    type="button"
                    className="counseling-cta-btn"
                    style={{ width: 'auto', padding: '8px 18px', fontSize: 14 }}
                    onClick={() => {
                      chapterMemoryCache.delete(currentChapter.id);
                      setCurrentBlocks(null);
                      setChapterLoadError('');
                      setChapterLoading(true);
                      fetch(`/chapters/${encodeURIComponent(currentChapter.id)}.json`)
                        .then((r) => r.json())
                        .then((d) => {
                          const blocks = Array.isArray(d.blocks) ? d.blocks : [];
                          chapterMemoryCache.set(currentChapter.id, blocks);
                          setCurrentBlocks(blocks);
                          setChapterLoading(false);
                        })
                        .catch(() => {
                          setChapterLoadError('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
                          setChapterLoading(false);
                        });
                    }}
                  >
                    আবার চেষ্টা করুন
                  </button>
                </div>
              ) : (
                renderedBlocks
              )}
            </div>

            <nav className="chapter-nav-row" aria-label="অধ্যায় পরিবর্তন">
              <button
                className="chapter-nav-btn"
                disabled={currentChapterIndex === 0}
                onClick={() => openChapter(currentChapterIndex - 1)}
              >
                <ChevronLeft size={18} />
                <div>
                  <span className="nav-btn-sub">পূর্ববর্তী</span>
                  <span className="nav-btn-title">
                    {currentChapterIndex > 0 ? chapters[currentChapterIndex - 1].title : 'শুরু'}
                  </span>
                </div>
              </button>
              <button
                className="chapter-nav-btn next"
                disabled={currentChapterIndex >= chapters.length - 1}
                onClick={() => openChapter(currentChapterIndex + 1)}
              >
                <div>
                  <span className="nav-btn-sub">পরবর্তী</span>
                  <span className="nav-btn-title">
                    {currentChapterIndex < chapters.length - 1
                      ? chapters[currentChapterIndex + 1].title
                      : 'সমাপ্ত'}
                  </span>
                </div>
                <ChevronRight size={18} />
              </button>
            </nav>

            {(currentChapter.kind === 'song' || currentChapter.kind === 'dialogue') && (
              <section className="counseling-cta-card" aria-label="আধ্যাত্মিক সংলাপ ও সাক্ষাৎকার">
                <div className="counseling-cta-top">
                  <div className="author-avatar-frame">
                    {!authorImgError ? (
                      <img
                        src="/sadiq-profile.webp"
                        alt={bookData.author}
                        width="68"
                        height="68"
                        loading="lazy"
                        decoding="async"
                        onError={() => setAuthorImgError(true)}
                      />
                    ) : (
                      <span>স</span>
                    )}
                  </div>
                  <div>
                    <div className="counseling-cta-badge">
                      <HeartHandshake size={13} />
                      <span>একান্ত আলাপ · আধ্যাত্মিক সংলাপ (সোহবত)</span>
                    </div>
                    <h2 className="counseling-cta-title">মন কি কোনো প্রশ্নে অস্থির?</h2>
                    <div className="counseling-cta-name">{bookData.author}</div>
                  </div>
                </div>
                <p className="counseling-cta-text">
                  কোনো আধ্যাত্মিক সংকট, ধর্ম ও বিশ্বাস নিয়ে প্রশ্ন, কিংবা আপনার অন্তর ও স্রষ্টার সঙ্গে সম্পর্ক নিয়ে কথা বলতে চাইলে নির্দ্বিধায় আমার সঙ্গে যোগাযোগ করুন। ৩০ মিনিটের একটি একান্ত <strong>আধ্যাত্মিক সংলাপ (সোহবত)</strong>-এর জন্য সময় নিতে পারেন।
                </p>
                <div className="counseling-cta-actions">
                  <button className="counseling-cta-btn" onClick={openAppointmentModal}>
                    <Calendar size={17} />
                    ৩০ মিনিটের সোহবত বুক করুন
                  </button>
                  {currentChapter.kind === 'song' && (
                    <button
                      type="button"
                      className="source-link"
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontFamily: 'var(--font-sans)',
                        padding: '4px 0',
                      }}
                      onClick={() => {
                        const sohbetIdx = chapters.findIndex((c) => c.id === 'sohbet');
                        if (sohbetIdx >= 0) openChapter(sohbetIdx);
                      }}
                    >
                      সোহবত বা আধ্যাত্মিক সংলাপ সম্পর্কে আরও জানুন →
                    </button>
                  )}
                  <div className="counseling-cta-note">
                    এটি সম্পূর্ণ বিনামূল্যে (দাতব্য অনুদান উৎসাহিত) · সকল আলাপ সম্পূর্ণ গোপন থাকবে।
                  </div>
                </div>
              </section>
            )}
          </article>
        )}

        {/* TOC TAB */}
        {activeTab === 'toc' && (
          <section>
            <div className="search-box">
              <Search size={17} className="search-icon" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="গান বা অধ্যায় খুঁজুন..."
                aria-label="গান বা অধ্যায় খুঁজুন"
              />
            </div>

            <div className="toc-list">
              {filteredChapters.map(({ ch, idx }) => (
                <button
                  key={ch.id}
                  className={`toc-item ${idx === currentChapterIndex ? 'active' : ''}`}
                  onClick={() => openChapter(idx)}
                >
                  <div className="toc-num">
                    {ch.kind === 'preface' ? (
                      <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
                    ) : ch.id === 'tagore_sufi_thought' ? (
                      <Feather size={16} strokeWidth={1.8} aria-hidden="true" />
                    ) : ch.kind === 'essay' ? (
                      <Headphones size={16} strokeWidth={1.8} aria-hidden="true" />
                    ) : ch.kind === 'appendix' ? (
                      <ScrollText size={16} strokeWidth={1.8} aria-hidden="true" />
                    ) : ch.kind === 'dialogue' ? (
                      <HeartHandshake size={16} strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      toBnNum(ch.number)
                    )}
                  </div>
                  <div className="toc-body">
                    <div className="toc-title">
                      {ch.kind === 'song' ? ch.title.split(':')[0].split('—')[0].trim() : ch.title}
                    </div>
                    <div className="toc-sub">
                      <span>{toBnNum(ch.readTimeMinutes)} মিনিট</span>
                      {ch.publishedDate && <span>· {formatDateBn(ch.publishedDate)}</span>}
                    </div>
                  </div>
                  {bookmarks.includes(ch.id) && (
                    <Bookmark size={15} color="var(--accent)" fill="var(--accent)" />
                  )}
                  <ChevronRight size={17} color="var(--text-muted)" />
                </button>
              ))}
              {filteredChapters.length === 0 && (
                <div className="surface-card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  কোনো অধ্যায় পাওয়া যায়নি।
                </div>
              )}
            </div>
          </section>
        )}

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <section>
            <div className="surface-card">
              <div className="card-heading">
                <BookOpen size={15} />
                পাঠের অগ্রগতি
              </div>
              <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                বর্তমান অবস্থান: <strong>{currentChapter.badge} — {currentChapter.title}</strong>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${overallProgress}%` }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-muted)' }}>
                <span>{toBnNum(currentChapterIndex + 1)} / {toBnNum(chapters.length)} অধ্যায়</span>
                <span>{toBnNum(overallProgress)}% সম্পন্ন</span>
              </div>
            </div>

            <div className="surface-card">
              <div className="card-heading">
                <Bookmark size={15} />
                বুকমার্ক করা অধ্যায় ({toBnNum(bookmarks.length)})
              </div>
              {bookmarks.length === 0 ? (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  রিডার থেকে যেকোনো অধ্যায়ের ওপরের বুকমার্ক আইকনে ট্যাপ করে এখানে সংরক্ষণ করুন।
                </p>
              ) : (
                <div className="toc-list">
                  {bookmarks.map((id) => {
                    const idx = chapters.findIndex((c) => c.id === id);
                    if (idx === -1) return null;
                    const ch = chapters[idx];
                    return (
                      <button key={id} className="toc-item" onClick={() => openChapter(idx)}>
                        <div className="toc-num">
                          {ch.kind === 'preface' ? 'ভূ' : ch.kind === 'essay' ? 'শ্র' : ch.kind === 'appendix' ? 'প' : ch.kind === 'dialogue' ? 'সো' : toBnNum(ch.number)}
                        </div>
                        <div className="toc-body">
                          <div className="toc-title">
                      {ch.kind === 'song' ? ch.title.split(':')[0].split('—')[0].trim() : ch.title}
                    </div>
                        </div>
                        <ChevronRight size={16} color="var(--text-muted)" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="surface-card">
              <div className="card-heading">
                <Feather size={15} />
                লেখকের আধ্যাত্মিক যাত্রা
              </div>
              <div className="counseling-cta-top" style={{ marginBottom: 12 }}>
                <div className="author-avatar-frame" style={{ width: 60, height: 60 }}>
                  {!authorImgError ? (
                    <img
                      src="/sadiq-profile.webp"
                      alt={bookData.author}
                      width="68"
                      height="68"
                      loading="lazy"
                      decoding="async"
                      onError={() => setAuthorImgError(true)}
                    />
                  ) : (
                    <span>স</span>
                  )}
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {bookData.author}
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                    ধর্ম, মরমিবাদ, সুফিবাদ ও কুরআন গবেষণা
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 15, lineHeight: 1.82, color: 'var(--text-secondary)', textAlign: 'justify' }}>
                <p style={{ marginBottom: 10 }}>
                  সত্যের অনুসন্ধান আমার ভেতরে সব সময়ই ছিল। বাবার (শিল্পকলার ইতিহাসের অধ্যাপক, বেনারস হিন্দু বিশ্ববিদ্যালয় থেকে পিএইচডি) কারণে ছোটবেলা থেকেই হিন্দু, জৈন, যোগ, বেদ, বৌদ্ধ, সুফিবাদ ও তিব্বতি দর্শনসহ বিশ্বধর্মের বইপত্রের মাঝে বড় হওয়ার সৌভাগ্য হয়েছিল। সেখান থেকেই আমার ভেতরে এই বোধ জন্মায় যে, সত্য সব ধর্ম ও আধ্যাত্মিক পথেই খুঁজে পাওয়া সম্ভব।
                </p>
                <p style={{ marginBottom: 10 }}>
                  কৈশোরে তুলনামূলক ধর্মতত্ত্ব ও পরবর্তীতে ইসলামের সুফিবাদ, হিন্দু বেদান্ত ও ইহুদি কাবালার মতো মরমী ঐতিহ্য আমাকে গভীরভাবে টানে। পরে জানতে পারি, আমার ছয় প্রজন্ম আগের পূর্বপুরুষ ছিলেন বিহারে ইসলাম প্রচারকারী সুফি—শাহ সুফি সরমস্ত, যাঁর নামে সরমস্তপুর শহর পরিচিত। নানার (একজন সুফি সাধক) রাতের যিকিরের স্মৃতি এবং হযরত ইনায়েত খান, শায়খ লিউয়েলিন ভন-লি, শায়খ কবির হেলমিনস্কি, বাওয়া মুহাইউদ্দিন ও শায়খা ফারিহা জেররাহির রচনা এই পথকে আরও দৃঢ় করে।
                </p>
                <p style={{ marginBottom: 10 }}>
                  যুক্তরাষ্ট্রে অবস্থানকালে ২০০৮–২০০৯ সালে শাজিলিয়া তরিকার <strong>শায়খ মুহাম্মদ আল-জামালের</strong> হাতে বাইয়াত গ্রহণ করি এবং শায়খ নুরুদ্দিন দুর্কির জাওইয়া ও শায়খ হিশাম কাব্বানিসহ নানা আধ্যাত্মিক নেতা ও সম্প্রদায়ের সান্নিধ্য লাভ করি। পরবর্তীতে ইসলামি এসকাটোলজি (শায়খ ইমরান নজর হোসেন) থেকে শুরু করে সিস্টেম মিনিং ও ফার্স্ট প্রিন্সিপাল পদ্ধতিতে <em>কুরআন দিয়ে কুরআন অধ্যয়ন</em>-এর পথে আসি। এরই ধারাবাহিকতায় প্রতিষ্ঠা করি <strong>The Institute for Quranic Research and Application (The IQRA)</strong>—যেখান থেকে প্রায় ১৫টি অলাভজনক ও উন্মুক্ত গবেষণাধর্মী বই প্রকাশিত হয়েছে।
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '10px 0 12px' }}>
                  {['তুলনামূলক ধর্মতত্ত্ব', 'মরমিবাদ', 'সুফিবাদ', 'কুরআন গবেষণা'].map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: 'var(--accent-light)',
                        color: 'var(--accent)',
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <blockquote
                  style={{
                    fontFamily: 'var(--font-ui)',
                    fontSize: 14,
                    fontStyle: 'italic',
                    color: 'var(--text-primary)',
                    borderLeft: '3px solid var(--accent-secondary)',
                    padding: '6px 12px',
                    margin: '8px 0 14px',
                    background: 'var(--orig-bg)',
                    borderRadius: '0 8px 8px 0',
                  }}
                >
                  “We are not human beings having a spiritual experience. We are spiritual beings having a human experience.”
                </blockquote>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
                  <a
                    className="source-link"
                    href="https://www.sadiqalam.com/bn/religion"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ marginTop: 0 }}
                  >
                    <ExternalLink size={13} />
                    sadiqalam.com/bn/religion (সম্পূর্ণ পড়ুন)
                  </a>
                  <a
                    className="source-link"
                    href="https://www.techofheart.one/"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ marginTop: 0 }}
                  >
                    <ExternalLink size={13} />
                    techofheart.one
                  </a>
                </div>
              </div>
            </div>

            <section className="counseling-cta-card" style={{ marginTop: 0, marginBottom: 14 }} aria-label="আধ্যাত্মিক সংলাপ ও সাক্ষাৎকার">
              <div className="counseling-cta-top">
                <div className="author-avatar-frame">
                  {!authorImgError ? (
                    <img
                      src="/sadiq-profile.webp"
                      alt={bookData.author}
                      width="68"
                      height="68"
                      loading="lazy"
                      decoding="async"
                      onError={() => setAuthorImgError(true)}
                    />
                  ) : (
                    <span>স</span>
                  )}
                </div>
                <div>
                  <div className="counseling-cta-badge">
                    <HeartHandshake size={13} />
                    <span>একান্ত আলাপ · আধ্যাত্মিক সংলাপ (সোহবত)</span>
                  </div>
                  <h2 className="counseling-cta-title">মন কি কোনো প্রশ্নে অস্থির?</h2>
                  <div className="counseling-cta-name">{bookData.author}</div>
                </div>
              </div>
              <p className="counseling-cta-text">
                কোনো আধ্যাত্মিক সংকট, ধর্ম ও বিশ্বাস নিয়ে প্রশ্ন, কিংবা আপনার অন্তর ও স্রষ্টার সঙ্গে সম্পর্ক নিয়ে কথা বলতে চাইলে নির্দ্বিধায় আমার সঙ্গে যোগাযোগ করুন। ৩০ মিনিটের একটি একান্ত <strong>আধ্যাত্মিক সংলাপ (সোহবত)</strong>-এর জন্য সময় নিতে পারেন।
              </p>
              <div className="counseling-cta-actions">
                <button className="counseling-cta-btn" onClick={openAppointmentModal}>
                  <Calendar size={17} />
                  ৩০ মিনিটের সোহবত বুক করুন
                </button>
                <button
                  type="button"
                  className="source-link"
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontFamily: 'var(--font-sans)',
                    padding: '4px 0',
                  }}
                  onClick={() => {
                    const sohbetIdx = chapters.findIndex((c) => c.id === 'sohbet');
                    if (sohbetIdx >= 0) openChapter(sohbetIdx);
                  }}
                >
                  সোহবত বা আধ্যাত্মিক সংলাপ সম্পর্কে আরও জানুন →
                </button>
                <div className="counseling-cta-note">
                  এটি সম্পূর্ণ বিনামূল্যে (দাতব্য অনুদান উৎসাহিত) · সকল আলাপ সম্পূর্ণ গোপন থাকবে।
                </div>
              </div>
            </section>

            <div className="surface-card">
              <div className="card-heading">
                <Sparkles size={15} />
                পাঠক পরিসংখ্যান
              </div>
              <div className="stats-grid" style={{ marginBottom: 4 }}>
                <div className="stat-card" style={{ boxShadow: 'none', background: 'var(--bg-primary)' }}>
                  <div className="stat-value">{toBnNum(trackerStats.totalSongViews.toLocaleString('en-US'))}</div>
                  <div className="stat-label">মোট গান দেখা</div>
                </div>
                <div className="stat-card" style={{ boxShadow: 'none', background: 'var(--bg-primary)' }}>
                  <div className="stat-value">{toBnNum(trackerStats.totalAudioPlays.toLocaleString('en-US'))}</div>
                  <div className="stat-label">মোট অডিও প্লে</div>
                </div>
                <div className="stat-card" style={{ boxShadow: 'none', background: 'var(--bg-primary)' }}>
                  <div className="stat-value">{toBnNum(trackerStats.totalUniqueVisitors.toLocaleString('en-US'))}</div>
                  <div className="stat-label">অনন্য পাঠক</div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SOHBET BOOK VIEW (#sohbet-book) */}
        {activeTab === 'sohbetBook' && (
          <article className="sohbet-book-view" lang="en">
            <section className="sohbet-book-hero">
              <div className="sohbet-book-cover-wrap">
                <img
                  src="/sohbet-book-cover.webp"
                  alt="Sohbet: Conversation with Contemporary Sufis by Sadiq M Alam"
                  width="800"
                  height="1199"
                  decoding="async"
                />
              </div>
              <div className="sohbet-book-hero-meta">
                <span className="cover-badge">Featured Book</span>
                <h1 className="sohbet-book-title">Sohbet: Conversation with Contemporary Sufis</h1>
                <div className="sohbet-book-author">Sadiq M Alam</div>
                <p className="sohbet-book-tagline">
                  In Sufi Path, <em>Sohbet</em> signifies spiritual conversation or discourse between the master and disciple, or between seekers of God through association, conversation, or simply by the presence.
                </p>
              </div>
            </section>

            <section className="surface-card sohbet-book-card">
              <div className="card-heading">
                <Sparkles size={15} />
                Questions Explored
              </div>
              <ul className="sohbet-book-questions">
                <li>What role Sufism and Islam play among contemporary spiritual seekers?</li>
                <li>What are the circumstances that led them to come to Sufism?</li>
                <li>What teachings of the Sufi Path are the most attractive to a seeker of truth?</li>
                <li>How does surrender to the Spiritual Teacher, a core component of Sufi teaching applies to Western disciples who are more oriented towards reasons and intellect?</li>
              </ul>
            </section>

            <section className="surface-card sohbet-book-card">
              <div className="card-heading">
                <BookOpen size={15} />
                About the Book
              </div>
              <p className="sohbet-book-prose">
                The book explores these and many other questions with fifteen contemporary Sufis. The featured spiritual seekers the majority of whom are from West are engaged in conversations uncovering their unique spiritual journey, their attraction to the Sufi Path and how they met their Spiritual Mentors and Teachers. Through these conversations, invaluable life lessons and timeless wisdom is distilled for those who are interested in spiritual life.
              </p>
              <p className="sohbet-book-prose">
                In Sufi Path Sohbet signifies spiritual conversation or discourse between the master and disciple, or between seekers of God through association, conversation, or simply by the presence.
              </p>
            </section>

            <section className="surface-card sohbet-book-card">
              <div className="card-heading">
                <User size={15} />
                Featured Personalities (15)
              </div>
              <div className="sohbet-name-grid">
                {[
                  'Amatullah Armstrong Chishti',
                  'Daniel Abdal-Hayy Moore',
                  'Carol Sill',
                  'Noor-Malika Chishti',
                  'Mansur Johnson',
                  'Maryam Kabeer Faye',
                  'Denise Sati',
                  'Dr. Stewart Bitkoff',
                  'Barbara Flaherty',
                  'Asher Quinn',
                  'Hilary Hart',
                  'Dominique Dubrule',
                  'Brenda Wentworth',
                  'Naila Amat-un-Nur',
                  'Dana Hayne',
                ].map((person) => (
                  <div key={person} className="sohbet-name-pill">
                    {person}
                  </div>
                ))}
              </div>
            </section>

            <section className="surface-card sohbet-book-card">
              <div className="card-heading">
                <Feather size={15} />
                Visions &amp; Spiritual Lineage
              </div>
              <p className="sohbet-book-prose">
                Many of these seekers of truth came to the Sufi Path through veridical dreams including that of Prophet Muhammad. You will come to know, for example, how a seeker born in a British Jewish family started to have visions of Jesus from the age of five who eventually in his 20s discovered the Sufi Path and for more than last 30 years, the sacred formula <em>La ilaha Ill&apos;Allah</em> became etched in his heart as a refuge and sanctuary.
              </p>
              <p className="sohbet-book-prose">
                Through association and spiritual lineage the book features memory and teachings of some of the most important Sufi Masters of both East and West namely:
              </p>
              <div className="sohbet-lineage-wrap">
                {[
                  'Inayat Khan',
                  'Samuel L. Lewis',
                  'Vilayat Khan',
                  'Zia Inayat Khan',
                  'Bawa Muhaiyaddeen',
                  'Muhammad ibn al-Habib',
                  'Abdalqadir as-Sufi',
                  'Dr. Javad Nurbakhsh',
                ].map((master) => (
                  <span key={master} className="sohbet-lineage-chip">
                    {master}
                  </span>
                ))}
              </div>
            </section>

            <blockquote className="sohbet-book-closing">
              May these spiritual chronicles inspire and encourage you to take your journey towards the One.
            </blockquote>

            <button
              type="button"
              className="counseling-cta-btn"
              onClick={() => {
                if (window.location.hash) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
                const sohbetIdx = chapters.findIndex((c) => c.id === 'sohbet');
                if (sohbetIdx >= 0) openChapter(sohbetIdx);
                else setActiveTab('home');
              }}
            >
              <ChevronLeft size={17} />
              আধ্যাত্মিক সংলাপ (সোহবত) পাতায় ফিরে যান
            </button>
          </article>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="bottom-nav" aria-label="প্রধান নেভিগেশন">
        <button
          className={`nav-item ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => setActiveTab('home')}
        >
          <HomeIcon />
          <span>হোম</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'reader' && currentChapter?.id !== 'gobhir_shrobon' ? 'active' : ''}`}
          onClick={() => {
            const idx = chapters.findIndex((c) => c.id === 'chapter_2');
            if (idx >= 0) openChapter(idx);
            else setActiveTab('reader');
          }}
        >
          <BookOpen />
          <span>পড়ুন</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'reader' && currentChapter?.id === 'gobhir_shrobon' ? 'active' : ''}`}
          onClick={() => {
            const idx = chapters.findIndex((c) => c.id === 'gobhir_shrobon');
            if (idx >= 0) openChapter(idx);
          }}
        >
          <Headphones />
          <span>গভীর শ্রবণ</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'toc' ? 'active' : ''}`}
          onClick={() => setActiveTab('toc')}
        >
          <List />
          <span>সূচিপত্র</span>
        </button>
        <button
          className={`nav-item ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => setActiveTab('profile')}
        >
          <User />
          <span>প্রোফাইল</span>
        </button>
      </nav>

      {/* Appointment Booking Modal */}
      {showAppointmentModal && (
        <>
          <div className="bottom-sheet-backdrop" onClick={() => setShowAppointmentModal(false)} />
          <div className="modal-sheet" role="dialog" aria-modal="true" aria-label="সাক্ষাৎকার বুকিং ফর্ম">
            <div className="sheet-header">
              <div className="sheet-title">৩০ মিনিটের সোহবত</div>
              <button
                className="icon-btn"
                onClick={() => setShowAppointmentModal(false)}
                aria-label="বন্ধ করুন"
              >
                <X size={17} />
              </button>
            </div>

            {apptSubmitted ? (
              <div className="appt-success">
                <CheckCircle2 size={46} color="var(--accent)" />
                <h3>আপনার অনুরোধটি পৌঁছেছে</h3>
                <p>
                  ধন্যবাদ। আপনার আবেদনটি সংরক্ষণ করা হয়েছে। আমি শীঘ্রই আপনার ইমেইল বা WhatsApp-এ যোগাযোগ করে ৩০ মিনিটের সোহবতের সময় নিশ্চিত করব।
                </p>
                <button
                  className="counseling-cta-btn"
                  onClick={() => setShowAppointmentModal(false)}
                >
                  পাঠে ফিরে যান
                </button>
              </div>
            ) : (
              <form className="appt-form" onSubmit={handleAppointmentSubmit}>
                <div className="counseling-cta-top" style={{ marginBottom: 4 }}>
                  <div className="author-avatar-frame" style={{ width: 52, height: 52, fontSize: 21 }}>
                    {!authorImgError ? (
                      <img
                        src="/sadiq-profile.webp"
                        alt={bookData.author}
                        width="68"
                        height="68"
                        loading="lazy"
                        decoding="async"
                        onError={() => setAuthorImgError(true)}
                      />
                    ) : (
                      <span>স</span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)', fontSize: 14.5 }}>{bookData.author}</strong>
                    <br />
                    একান্ত আধ্যাত্মিক সংলাপ (সোহবত) · ৩০ মিনিট
                  </div>
                </div>

                <div className="appt-field">
                  <label htmlFor="appt-name">আপনার নাম *</label>
                  <input id="appt-name" name="name" type="text" required placeholder="পূর্ণ নাম লিখুন" />
                </div>

                <div className="appt-row-2">
                  <div className="appt-field">
                    <label htmlFor="appt-contact">ফোন / WhatsApp *</label>
                    <input id="appt-contact" name="contact" type="tel" required placeholder="+880 1..." />
                  </div>
                  <div className="appt-field">
                    <label htmlFor="appt-email">ইমেইল *</label>
                    <input id="appt-email" name="email" type="email" required placeholder="name@example.com" />
                  </div>
                </div>

                <div className="appt-row-2">
                  <div className="appt-field">
                    <label htmlFor="appt-date">পছন্দের তারিখ (dd/mm/yyyy)</label>
                    <div
                      className="appt-date-wrap"
                      onClick={() => {
                        if (dateInputRef.current?.showPicker) {
                          try {
                            dateInputRef.current.showPicker();
                          } catch {}
                        }
                        dateInputRef.current?.focus();
                      }}
                    >
                      <span className={`appt-date-display ${preferredDateIso ? 'has-value' : ''}`}>
                        {preferredDateIso ? formatIsoToDmy(preferredDateIso) : 'dd/mm/yyyy'}
                      </span>
                      <Calendar size={16} className="appt-date-icon" />
                      <input
                        ref={dateInputRef}
                        id="appt-date"
                        name="preferredDate"
                        type="date"
                        className="appt-date-native"
                        min={minFutureDate}
                        value={preferredDateIso}
                        onChange={(e) => setPreferredDateIso(e.target.value)}
                        aria-label="পছন্দের তারিখ (dd/mm/yyyy)"
                      />
                    </div>
                  </div>
                  <div className="appt-field">
                    <label htmlFor="appt-time">পছন্দের সময়</label>
                    <select id="appt-time" name="preferredTime" defaultValue="রাত ৮:০০ – ১০:০০">
                      <option value="বিকেল ৪:০০ – ৬:০০">বিকেল ৪:০০ – ৬:০০</option>
                      <option value="রাত ৮:০০ – ১০:০০">রাত ৮:০০ – ১০:০০</option>
                      <option value="যেকোনো সুবিধাজনক সময়">যেকোনো সুবিধাজনক সময়</option>
                    </select>
                  </div>
                </div>

                <div className="appt-field">
                  <label htmlFor="appt-topic">আলোচনার বিষয়</label>
                  <select id="appt-topic" name="topic" defaultValue="আধ্যাত্মিক সংকট ও মনঃশান্তি">
                    <option value="আধ্যাত্মিক সংকট ও মনঃশান্তি">আধ্যাত্মিক সংকট ও মনঃশান্তি</option>
                    <option value="ধর্ম ও বিশ্বাসের প্রশ্ন">ধর্ম ও বিশ্বাসের প্রশ্ন</option>
                    <option value="অন্তর ও স্রষ্টার সঙ্গে সম্পর্ক">অন্তর ও স্রষ্টার সঙ্গে সম্পর্ক</option>
                    <option value="রবীন্দ্রনাথ, সুফিবাদ ও অন্যান্য">রবীন্দ্রনাথ, সুফিবাদ ও অন্যান্য</option>
                  </select>
                </div>

                <div className="appt-field">
                  <label htmlFor="appt-message">সংক্ষিপ্ত বার্তা (ঐচ্ছিক)</label>
                  <textarea
                    id="appt-message"
                    name="message"
                    rows={3}
                    placeholder="আপনি কী নিয়ে কথা বলতে চান, সংক্ষেপে লিখতে পারেন..."
                  />
                </div>

                {apptError && <div className="appt-error">{apptError}</div>}

                <button className="counseling-cta-btn" type="submit" disabled={apptSubmitting}>
                  <Calendar size={17} />
                  {apptSubmitting ? 'পাঠানো হচ্ছে...' : 'সাক্ষাৎকারের আবেদন পাঠান'}
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {/* Thank You Confirmation Popup */}
      {showThankYouPopup && (
        <>
          <div className="bottom-sheet-backdrop" onClick={() => setShowThankYouPopup(false)} />
          <div className="thankyou-popup" role="alertdialog" aria-modal="true" aria-label="আবেদন সফল হয়েছে">
            <CheckCircle2 size={52} color="var(--accent)" />
            <h3>ধন্যবাদ!</h3>
            <p>
              আপনার ৩০ মিনিটের <strong>আধ্যাত্মিক সংলাপ (সোহবত)</strong>-এর আবেদন সফলভাবে <strong>hello@sadiqalam.com</strong>-এ পাঠানো হয়েছে। আপনার ইমেইলেও একটি নিশ্চিতকরণ বার্তা পাঠানো হয়েছে।
            </p>
            <button
              type="button"
              className="counseling-cta-btn"
              onClick={() => setShowThankYouPopup(false)}
            >
              ধন্যবাদ, পাঠে ফিরে যান
            </button>
          </div>
        </>
      )}

      {/* Settings Bottom Sheet */}
      {showSettingsSheet && (
        <>
          <div className="bottom-sheet-backdrop" onClick={() => setShowSettingsSheet(false)} />
          <div className="bottom-sheet" role="dialog" aria-modal="true" aria-label="পড়ার সেটিংস">
            <div className="sheet-header">
              <div className="sheet-title">পড়ার সেটিংস</div>
              <button className="icon-btn" onClick={() => setShowSettingsSheet(false)} aria-label="বন্ধ করুন">
                <X size={17} />
              </button>
            </div>

            <div className="setting-group">
              <span className="setting-label">থিম নির্বাচন</span>
              <div className="theme-grid">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    className={`theme-btn ${theme === t.id ? 'active' : ''}`}
                    style={{ background: t.bg, color: t.fg }}
                    onClick={() => setTheme(t.id)}
                  >
                    <span>Aa</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-group">
              <span className="setting-label">অক্ষরের আকার</span>
              <div className="font-size-row">
                <button
                  className="seg-btn"
                  onClick={() => setFontSize((s) => Math.max(15, s - 1))}
                >
                  A-
                </button>
                <div className="font-size-val">{toBnNum(fontSize)}px</div>
                <button
                  className="seg-btn"
                  onClick={() => setFontSize((s) => Math.min(28, s + 1))}
                >
                  A+
                </button>
              </div>
            </div>

            <div className="setting-group">
              <span className="setting-label">অডিও অটোপ্লে</span>
              <div className="seg-row">
                <button
                  type="button"
                  className={`seg-btn ${autoPlayAudio ? 'active' : ''}`}
                  onClick={() => setAutoPlayAudio(true)}
                >
                  চালু (Auto)
                </button>
                <button
                  type="button"
                  className={`seg-btn ${!autoPlayAudio ? 'active' : ''}`}
                  onClick={() => setAutoPlayAudio(false)}
                >
                  বন্ধ (Manual)
                </button>
              </div>
            </div>

            <div className="setting-group" style={{ marginBottom: 4 }}>
              <span className="setting-label">বাংলা ফন্ট</span>
              <div className="seg-row">
                <button
                  className={`seg-btn ${fontFamily === 'serif' ? 'active' : ''}`}
                  style={{ fontFamily: 'var(--font-serif)' }}
                  onClick={() => setFontFamily('serif')}
                >
                  সেরিফ (Noto Serif)
                </button>
                <button
                  className={`seg-btn ${fontFamily === 'sans' ? 'active' : ''}`}
                  style={{ fontFamily: 'var(--font-sans)' }}
                  onClick={() => setFontFamily('sans')}
                >
                  স্যান্স (Hind Siliguri)
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
