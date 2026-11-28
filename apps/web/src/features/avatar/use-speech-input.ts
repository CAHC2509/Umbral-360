import type { Locale } from '@umbral/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, transcribe } from '../../lib/api';
import { recognitionLanguage } from './recognition-language';

export type SpeechInputState = 'idle' | 'listening' | 'transcribing';
export type SpeechInputError = 'unavailable' | 'denied' | 'no-speech' | null;

type RecognitionResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => Recognition;

const MAX_RECORDING_MS = 20_000;

const RECOGNIZER_FAILURES = new Set([
  'network',
  'language-not-supported',
  'service-not-allowed',
  'audio-capture',
]);

async function microphoneDenied(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' });
    return status.state === 'denied';
  } catch {
    return false;
  }
}

function recognitionConstructor(): RecognitionConstructor | null {
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function useSpeechInput(
  locale: Locale,
  onText: (text: string) => void,
): {
  state: SpeechInputState;
  error: SpeechInputError;
  interim: string;
  start: () => void;
  stop: () => void;
} {
  const [state, setState] = useState<SpeechInputState>('idle');
  const [error, setError] = useState<SpeechInputError>(null);
  const [interim, setInterim] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const recognizerFailed = useRef(false);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    recognition.current?.stop();
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  const startRecording = useCallback(async () => {
    if (typeof MediaRecorder === 'undefined' || !('mediaDevices' in navigator)) {
      setError('unavailable');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      setError('denied');
      return;
    }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    media.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    media.onstop = () => {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      setState('transcribing');
      void transcribe(new Blob(chunks, { type: media.mimeType }), locale)
        .then((text) => {
          if (text) onTextRef.current(text);
        })
        .catch((cause: unknown) => {
          setError(cause instanceof ApiError && cause.status === 403 ? 'denied' : 'unavailable');
        })
        .finally(() => {
          setState('idle');
        });
    };
    media.start();
    setState('listening');
    timer.current = window.setTimeout(stop, MAX_RECORDING_MS);
  }, [locale, stop]);

  const start = useCallback(() => {
    setError(null);
    setInterim('');
    const Constructor = recognitionConstructor();
    if (!Constructor || recognizerFailed.current) {
      void startRecording();
      return;
    }
    const instance = new Constructor();
    recognition.current = instance;
    instance.lang = recognitionLanguage(locale, navigator.languages);
    instance.interimResults = true;
    instance.continuous = false;
    instance.maxAlternatives = 1;
    let heard = '';
    let handedOff = false;
    instance.onresult = (event) => {
      let text = '';
      for (const result of Array.from(event.results)) text += result[0]?.transcript ?? '';
      heard = text;
      setInterim(text);
    };
    const handOff = (): void => {
      handedOff = true;
      recognizerFailed.current = true;
      recognition.current = null;
      void startRecording();
    };
    instance.onerror = (event) => {
      if (event.error === 'no-speech') setError('no-speech');
      else if (event.error === 'not-allowed') {
        handedOff = true;
        void microphoneDenied().then((denied) => {
          if (!denied) {
            handOff();
            return;
          }
          recognition.current = null;
          setState('idle');
          setError('denied');
        });
      } else if (RECOGNIZER_FAILURES.has(event.error)) handOff();
    };
    instance.onend = () => {
      if (handedOff) return;
      recognition.current = null;
      setState('idle');
      setInterim('');
      if (heard.trim()) onTextRef.current(heard.trim());
    };
    instance.start();
    setState('listening');
  }, [locale, startRecording]);

  useEffect(
    () => () => {
      recognition.current?.abort();
      if (recorder.current?.state === 'recording') recorder.current.stop();
    },
    [],
  );

  return { state, error, interim, start, stop };
}
