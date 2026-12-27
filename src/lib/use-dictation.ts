"use client";
import { useEffect, useRef, useState } from "react";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

/** Isolated adapter; an AI STT provider can later feed the same onText callback. */
export function useDictation(onText: (text: string) => void) {
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => () => {
    const r = active.current;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; r.abort(); active.current = null; }
  }, []);
  function toggle() {
    if (active.current) { active.current.stop(); return; }
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) { setMessage("이 브라우저는 음성 입력을 지원하지 않습니다. 직접 입력하거나 지원되는 Chrome/Edge에서 시도해 주세요."); return; }
    const recognition = new Constructor();
    recognition.lang = "ko-KR";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = event => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal && result[0].transcript.trim()) onText(result[0].transcript.trim());
      }
    };
    recognition.onerror = ({ error }) => {
      setMessage(error === "not-allowed" || error === "service-not-allowed"
        ? "마이크 권한 또는 음성 서비스 권한을 확인해 주세요. 직접 입력도 가능합니다."
        : "음성 인식에 실패했습니다. 다시 시도하거나 직접 입력해 주세요.");
    };
    recognition.onend = () => { if (active.current === recognition) { active.current = null; setListening(false); } };
    active.current = recognition;
    setMessage("");
    try { recognition.start(); setListening(true); }
    catch { active.current = null; setListening(false); setMessage("음성 입력을 시작하지 못했습니다. 직접 입력해 주세요."); }
  }
  return { listening, message, toggle };
}
