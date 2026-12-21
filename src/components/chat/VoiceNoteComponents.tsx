import React, { useState, useRef, useEffect } from 'react';
import { Mic, Play, Pause, Trash2, Send, Loader2 } from 'lucide-react';
import type { ChatAttachment } from '../../types/crm';
import { formatAudioDuration } from '../../utils/chatFiles';

interface VoiceNoteRecorderProps {
  onSendAudio: (blob: Blob, durationSec: number) => Promise<void>;
  onError: (msg: string) => void;
  disabled?: boolean;
  onRecordingStateChange?: (isRecording: boolean) => void;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg'
];

function getSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {}
  }
  return '';
}

export const VoiceNoteRecorder: React.FC<VoiceNoteRecorderProps> = ({
  onSendAudio,
  onError,
  disabled,
  onRecordingStateChange
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);
  const cancelFlagRef = useRef<boolean>(false);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelFlagRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {}
      }
      cleanup();
    };
  }, []);

  const updateRecordingState = (val: boolean) => {
    setIsRecording(val);
    onRecordingStateChange?.(val);
  };

  const startRecording = async () => {
    if (disabled || isSending || isRecording) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('متصفحك لا يدعم تسجيل الرسائل الصوتية.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelFlagRef.current = false;

      const mimeType = getSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const wasCanceled = cancelFlagRef.current;
        const durationSec = Math.max(1, (Date.now() - startedAtRef.current) / 1000);
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const recordedChunks = [...chunksRef.current];
        chunksRef.current = [];
        cleanup();
        updateRecordingState(false);
        setElapsedSec(0);

        if (wasCanceled || recordedChunks.length === 0) return;

        const blob = new Blob(recordedChunks, { type: finalMime });
        if (blob.size < 100) {
          onError('التسجيل قصير جداً، حاول مرة أخرى.');
          return;
        }

        setIsSending(true);
        try {
          await onSendAudio(blob, durationSec);
        } catch (err: any) {
          onError(err?.message || 'تعذر إرسال الرسالة الصوتية.');
        } finally {
          setIsSending(false);
        }
      };

      startedAtRef.current = Date.now();
      setElapsedSec(0);
      updateRecordingState(true);
      recorder.start(250);

      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 500);
    } catch (err: any) {
      cleanup();
      updateRecordingState(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        onError('يرجى السماح بصلاحية الميكروفون من إعدادات المتصفح لإرسال رسالة صوتية.');
      } else {
        onError('تعذر تشغيل الميكروفون. تأكد من توصيل الميكروفون والمحاولة مجدداً.');
      }
    }
  };

  const stopAndSend = () => {
    if (!recorderRef.current || recorderRef.current.state === 'inactive') return;
    cancelFlagRef.current = false;
    try {
      recorderRef.current.stop();
    } catch {
      cleanup();
      updateRecordingState(false);
    }
  };

  const cancelRecording = () => {
    if (!recorderRef.current || recorderRef.current.state === 'inactive') {
      cleanup();
      updateRecordingState(false);
      setElapsedSec(0);
      return;
    }
    cancelFlagRef.current = true;
    try {
      recorderRef.current.stop();
    } catch {
      cleanup();
      updateRecordingState(false);
      setElapsedSec(0);
    }
  };

  if (isSending) {
    return (
      <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  if (isRecording) {
    return (
      <div className="flex-1 flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-2xl px-3 py-1.5 shadow-2xs">
        <button
          type="button"
          onClick={cancelRecording}
          aria-label="إلغاء التسجيل الصوتي"
          title="إلغاء"
          className="p-2 rounded-full bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
          <span className="text-xs font-black text-rose-800 tabular-nums" dir="ltr">
            {formatAudioDuration(elapsedSec)}
          </span>
          <div className="hidden sm:flex items-center gap-0.5 h-5" aria-hidden="true">
            {[40, 80, 55, 100, 65, 90, 45, 75, 60, 85, 50, 70].map((h, i) => (
              <span
                key={i}
                className="w-0.5 bg-rose-500 rounded-full animate-pulse"
                style={{ height: `${h}%`, animationDelay: `${(i % 4) * 120}ms` }}
              />
            ))}
          </div>
          <span className="text-[11px] font-bold text-rose-700 truncate">جاري التسجيل...</span>
        </div>

        <button
          type="button"
          onClick={stopAndSend}
          aria-label="إرسال الرسالة الصوتية"
          title="إرسال الفويس نوت"
          className="w-9 h-9 rounded-full bg-[#00a884] hover:bg-[#008f70] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          <Send className="w-4 h-4 rotate-180" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={disabled}
      aria-label="تسجيل رسالة صوتية"
      title="تسجيل فويس نوت"
      className="w-11 h-11 rounded-full bg-[#00a884] hover:bg-[#008f70] disabled:bg-slate-300 text-white flex items-center justify-center transition-all shrink-0 cursor-pointer shadow-xs"
    >
      <Mic className="w-5 h-5" />
    </button>
  );
};

interface VoiceNotePlayerProps {
  attachment: ChatAttachment;
  isMe?: boolean;
}

const SPEED_OPTIONS = [1, 1.5, 2] as const;

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({ attachment, isMe }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(attachment.durationSec || 0);
  const [speedIdx, setSpeedIdx] = useState(0);

  const speed = SPEED_OPTIONS[speedIdx];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = speed;
  }, [speed]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const val = Number(e.target.value);
    setCurrentTime(val);
    if (audio && Number.isFinite(val)) {
      audio.currentTime = val;
    }
  };

  const cycleSpeed = () => {
    setSpeedIdx(prev => (prev + 1) % SPEED_OPTIONS.length);
  };

  const safeDuration = duration > 0 ? duration : Math.max(attachment.durationSec || 1, 1);

  return (
    <div
      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl min-w-[220px] sm:min-w-[250px] max-w-xs border ${
        isMe
          ? 'bg-emerald-900/5 border-emerald-600/20'
          : 'bg-slate-50 border-slate-200'
      }`}
    >
      <audio
        ref={audioRef}
        src={attachment.url}
        preload="metadata"
        onLoadedMetadata={e => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={e => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'إيقاف الرسالة الصوتية' : 'تشغيل الرسالة الصوتية'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer shadow-2xs ${
          isMe
            ? 'bg-[#00a884] hover:bg-[#008f70] text-white'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
        }`}
      >
        {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current mr-[-2px]" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center gap-1.5" dir="ltr">
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.1}
            value={Math.min(currentTime, safeDuration)}
            onChange={handleSeek}
            aria-label="تقديم أو تأخير الرسالة الصوتية"
            className="w-full h-1.5 accent-[#00a884] cursor-pointer rounded-full"
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600" dir="ltr">
          <span className="tabular-nums">
            {isPlaying || currentTime > 0
              ? formatAudioDuration(currentTime)
              : formatAudioDuration(safeDuration)}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Mic className="w-3 h-3" />
            <span>رسالة صوتية</span>
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={`سرعة التشغيل ${speed}x`}
        title="تغيير سرعة التشغيل"
        className="px-1.5 py-0.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-[10px] font-black text-slate-700 shrink-0 cursor-pointer tabular-nums"
        dir="ltr"
      >
        {speed}x
      </button>
    </div>
  );
};
