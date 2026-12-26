import React, { useState } from 'react';
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  ThumbsUp,
  Share2,
  MoreHorizontal,
  Music2,
  Play,
  ChevronRight,
  ChevronLeft,
  Image as ImageIcon,
  Layers,
  Globe
} from 'lucide-react';
import type { ClientContentCalendarItem, SocialPostFormat } from '../../types/crm';
import { resolveEffectivePostFormat, sanitizeSocialUrl } from '../../utils/socialMediaLogic';

interface SocialPostPreviewMockupProps {
  post: Partial<ClientContentCalendarItem>;
  clientName?: string;
  clientLogo?: string;
  platformOverride?: 'Instagram' | 'Facebook' | 'TikTok' | 'LinkedIn';
  formatOverride?: SocialPostFormat;
}

export const SocialPostPreviewMockup: React.FC<SocialPostPreviewMockupProps> = ({
  post,
  clientName,
  clientLogo,
  platformOverride,
  formatOverride
}) => {
  const [slideIdx, setSlideIdx] = useState(0);

  const rawPlat = String(platformOverride || post.platform || 'Instagram').toLowerCase();
  const platform: 'Instagram' | 'Facebook' | 'TikTok' | 'LinkedIn' = rawPlat.includes('face')
    ? 'Facebook'
    : rawPlat.includes('tik')
    ? 'TikTok'
    : rawPlat.includes('link')
    ? 'LinkedIn'
    : 'Instagram';

  const format: SocialPostFormat =
    formatOverride ||
    resolveEffectivePostFormat({
      format: post.format,
      contentType: post.contentType || 'post'
    });

  const displayName = clientName || post.clientName || 'اسم العميل';
  const handle = displayName
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^\w\u0600-\u06FF_]/g, '')
    .slice(0, 20) || 'client_page';

  const slides = [
    ...(post.mediaUrl ? [post.mediaUrl] : []),
    ...((post.carouselSlides || []).filter(Boolean))
  ]
    .map(u => sanitizeSocialUrl(u))
    .filter((u): u is string => Boolean(u));

  const safeSlideIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const activeMedia = slides[safeSlideIdx];
  const caption = post.captionOrBrief || 'هنا يظهر نص الكابشن الخاص بالمنشور كما سيراه المتابعون على المنصة...';
  const hashtags = (post.hashtags || '').trim();
  const avatarInitial = displayName.trim().slice(0, 1) || 'س';

  const renderAvatar = (sizeCls = 'w-9 h-9') =>
    clientLogo ? (
      <img src={clientLogo} alt={displayName} className={`${sizeCls} rounded-full object-cover border border-slate-200 shrink-0`} />
    ) : (
      <div className={`${sizeCls} rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-black text-sm flex items-center justify-center shrink-0`}>
        {avatarInitial}
      </div>
    );

  const renderMediaCanvas = (aspectCls: string, darkFallback = false) => (
    <div className={`relative w-full ${aspectCls} ${darkFallback ? 'bg-slate-900' : 'bg-slate-100'} overflow-hidden flex items-center justify-center`}>
      {activeMedia ? (
        <img src={activeMedia} alt={post.title || 'معاينة'} className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 text-center px-6">
          {format === 'reel' || format === 'video' ? (
            <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur border border-white/30 flex items-center justify-center">
              <Play className={`w-7 h-7 ${darkFallback ? 'text-white fill-white' : 'text-indigo-600 fill-indigo-600'}`} />
            </div>
          ) : (
            <ImageIcon className={`w-10 h-10 ${darkFallback ? 'text-slate-500' : 'text-slate-400'}`} />
          )}
          <span className={`text-xs font-bold ${darkFallback ? 'text-slate-300' : 'text-slate-500'}`}>
            {post.title || 'أضف رابط صورة أو تصميم لمعاينته هنا'}
          </span>
        </div>
      )}

      {(format === 'reel' || format === 'video') && activeMedia && (
        <div className="absolute inset-0 bg-black/15 flex items-center justify-center pointer-events-none">
          <div className="w-14 h-14 rounded-full bg-black/45 backdrop-blur-sm border border-white/40 flex items-center justify-center">
            <Play className="w-7 h-7 text-white fill-white ml-0.5" />
          </div>
        </div>
      )}

      {format === 'carousel' && (
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-bold flex items-center gap-1">
          <Layers className="w-3 h-3" />
          <span>{slides.length > 0 ? `${safeSlideIdx + 1}/${slides.length}` : 'كاروسيل'}</span>
        </div>
      )}

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => setSlideIdx(i => (i - 1 + slides.length) % slides.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer hover:bg-black/75"
            aria-label="الشريحة السابقة"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx(i => (i + 1) % slides.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer hover:bg-black/75"
            aria-label="الشريحة التالية"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <span
                key={idx}
                className={`w-1.5 h-1.5 rounded-full transition-all ${
                  idx === safeSlideIdx ? 'bg-white w-4' : 'bg-white/50'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );

  // Story or TikTok / Reel vertical format preview
  if (format === 'story' || platform === 'TikTok') {
    return (
      <div className="w-full max-w-[300px] mx-auto rounded-[28px] overflow-hidden border-[6px] border-slate-900 bg-slate-950 shadow-xl relative text-white">
        {format === 'story' && (
          <div className="absolute top-3 inset-x-3 z-20 flex gap-1">
            <div className="h-1 flex-1 bg-white rounded-full" />
            <div className="h-1 flex-1 bg-white/35 rounded-full" />
            <div className="h-1 flex-1 bg-white/35 rounded-full" />
          </div>
        )}
        <div className="absolute top-6 inset-x-3 z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderAvatar('w-8 h-8')}
            <div className="min-w-0">
              <div className="text-xs font-black truncate drop-shadow">{displayName}</div>
              <div className="text-[10px] text-white/80 font-mono" dir="ltr">
                {platform === 'TikTok' ? `@${handle}` : post.publishTime || 'الآن'}
              </div>
            </div>
          </div>
          <MoreHorizontal className="w-4 h-4 text-white/90" />
        </div>

        {renderMediaCanvas('aspect-[9/16]', true)}

        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-4 pt-12 space-y-2 z-20">
          <p className="text-xs leading-relaxed line-clamp-3 whitespace-pre-line">{caption}</p>
          {hashtags && <p className="text-[11px] text-sky-300 font-bold line-clamp-2" dir="auto">{hashtags}</p>}
          {platform === 'TikTok' && (
            <div className="flex items-center gap-1.5 text-[10px] text-white/85 pt-1">
              <Music2 className="w-3 h-3" />
              <span>الصوت الأصلي - {displayName}</span>
            </div>
          )}
        </div>

        {platform === 'TikTok' && (
          <div className="absolute left-3 bottom-24 z-20 flex flex-col items-center gap-3 text-white/95">
            <div className="flex flex-col items-center gap-0.5"><Heart className="w-6 h-6" /><span className="text-[10px] font-bold">1.2K</span></div>
            <div className="flex flex-col items-center gap-0.5"><MessageCircle className="w-6 h-6" /><span className="text-[10px] font-bold">84</span></div>
            <div className="flex flex-col items-center gap-0.5"><Bookmark className="w-6 h-6" /><span className="text-[10px] font-bold">210</span></div>
            <div className="flex flex-col items-center gap-0.5"><Share2 className="w-6 h-6" /><span className="text-[10px] font-bold">45</span></div>
          </div>
        )}
      </div>
    );
  }

  // Instagram Preview
  if (platform === 'Instagram') {
    return (
      <div className="w-full max-w-[390px] mx-auto bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden text-slate-900">
        <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-0.5 rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600">
              <div className="p-0.5 bg-white rounded-full">{renderAvatar('w-8 h-8')}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">{displayName}</div>
              <div className="text-[10px] text-slate-500 font-mono" dir="ltr">{format === 'reel' ? 'Reels' : 'Instagram Post'}</div>
            </div>
          </div>
          <MoreHorizontal className="w-4 h-4 text-slate-500" />
        </div>

        {renderMediaCanvas(format === 'reel' ? 'aspect-[4/5]' : 'aspect-square', format === 'reel')}

        <div className="p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5 text-slate-800">
              <Heart className="w-5 h-5" />
              <MessageCircle className="w-5 h-5" />
              <Send className="w-5 h-5" />
            </div>
            <Bookmark className="w-5 h-5 text-slate-800" />
          </div>
          <div className="text-[11px] font-black text-slate-900">
            {post.metrics?.likes ? `${post.metrics.likes.toLocaleString('en-US')} إعجاب` : '1,240 إعجاب'}
          </div>
          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
            <strong className="ml-1.5 font-black">{displayName}</strong>
            {caption}
          </p>
          {hashtags && <p className="text-[11px] text-indigo-600 font-semibold leading-relaxed" dir="auto">{hashtags}</p>}
          <div className="text-[10px] text-slate-400 pt-1">
            {post.publishDate || 'موعد النشر'}{post.publishTime ? ` • ${post.publishTime}` : ''}
          </div>
        </div>
      </div>
    );
  }

  // LinkedIn Preview
  if (platform === 'LinkedIn') {
    return (
      <div className="w-full max-w-[430px] mx-auto bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden text-slate-900">
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {renderAvatar('w-10 h-10')}
              <div className="min-w-0">
                <div className="text-xs font-black truncate">{displayName}</div>
                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                  <span>{post.publishDate || 'الآن'}</span>
                  <span>•</span>
                  <Globe className="w-3 h-3" />
                </div>
              </div>
            </div>
            <span className="text-[11px] font-black text-sky-700">+ متابعة</span>
          </div>
          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">{caption}</p>
          {hashtags && <p className="text-[11px] text-sky-700 font-bold" dir="auto">{hashtags}</p>}
        </div>
        {renderMediaCanvas('aspect-[16/10]')}
        <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-around text-xs font-bold text-slate-600">
          <span className="flex items-center gap-1"><ThumbsUp className="w-4 h-4" /> إعجاب</span>
          <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> تعليق</span>
          <span className="flex items-center gap-1"><Share2 className="w-4 h-4" /> إعادة نشر</span>
          <span className="flex items-center gap-1"><Send className="w-4 h-4" /> إرسال</span>
        </div>
      </div>
    );
  }

  // Facebook Preview (default)
  return (
    <div className="w-full max-w-[430px] mx-auto bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden text-slate-900">
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {renderAvatar('w-10 h-10')}
            <div className="min-w-0">
              <div className="text-xs font-black truncate">{displayName}</div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <span>{post.publishDate || 'اليوم'}{post.publishTime ? ` الساعة ${post.publishTime}` : ''}</span>
                <span>•</span>
                <Globe className="w-3 h-3" />
              </div>
            </div>
          </div>
          <MoreHorizontal className="w-4 h-4 text-slate-500" />
        </div>
        <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">{caption}</p>
        {hashtags && <p className="text-[11px] text-blue-600 font-semibold" dir="auto">{hashtags}</p>}
      </div>
      {renderMediaCanvas('aspect-[4/3]')}
      <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
        <span>👍❤️ {post.metrics?.likes ?? 342}</span>
        <span>{post.metrics?.comments ?? 28} تعليق • {post.metrics?.shares ?? 14} مشاركة</span>
      </div>
      <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-around text-xs font-bold text-slate-600">
        <span className="flex items-center gap-1"><ThumbsUp className="w-4 h-4" /> أعجبني</span>
        <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> تعليق</span>
        <span className="flex items-center gap-1"><Share2 className="w-4 h-4" /> مشاركة</span>
      </div>
    </div>
  );
};
