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
  function abort() {
    const r = active.current;
    if (!r) return;
    r.onresult = null;
    r.onerror = null;
    r.onend = null;
    active.current = null;
    r.abort();
  }
  useEffect(() => abort, []);
  function cancel() {
    abort();
    setListening(false);
    setMessage("");
  }
  function toggle() {
    if (active.current) { active.current.stop(); return; }
    start();
  }
  function start(onTurn?: (text: string, error?: string) => void, onPartial?: (text: string) => void) {
    if (active.current) return;
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) {
      setMessage("이 브라우저는 음성 입력을 지원하지 않습니다. 직접 입력하거나 지원되는 Chrome/Edge에서 시도해 주세요.");
      onTurn?.("", "unavailable");
      return;
    }
    const recognition = new Constructor();
    recognition.lang = "ko-KR";
    recognition.continuous = !onTurn;
    let turn = "";
    let failure: string | undefined;
    recognition.interimResults = !!onPartial;
    let partial = "";
    recognition.onresult = event => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript.trim();
        if (!text) continue;
        onPartial?.(text);
        if (!result.isFinal) {
          partial = text;
          continue;
        }
        partial = "";
        if (onTurn) turn = [turn, text].filter(Boolean).join(" ");
        else onText(text);
      }
    };
    recognition.onerror = ({ error }) => {
      failure = error;
      if (error === "audio-capture") {
        setMessage("마이크가 연결되어 있는지 확인해 주세요.");
        return;
      }
      if (error === "no-speech") {
        setMessage("음성이 들리지 않았습니다. 다시 말씀해 주세요.");
        return;
      }
      setMessage(error === "not-allowed" || error === "service-not-allowed"
        ? "마이크 권한 또는 음성 서비스 권한을 확인해 주세요. 직접 입력도 가능합니다."
        : "음성 인식에 실패했습니다. 다시 시도하거나 직접 입력해 주세요.");
    };
    recognition.onend = () => {
      if (active.current !== recognition) return;
      active.current = null;
      setListening(false);
      if (onTurn && !turn && !failure && !partial) setMessage("음성이 들리지 않았습니다. 대화 모드를 다시 시작해 주세요.");
      onTurn?.(failure ? "" : turn || partial, failure);
    };
    active.current = recognition;
    setMessage("");
    try { recognition.start(); setListening(true); }
    catch {
      active.current = null;
      setListening(false);
      setMessage("음성 입력을 시작하지 못했습니다. 직접 입력해 주세요.");
      onTurn?.("", "unavailable");
    }
  }
  return { listening, message, toggle, cancel, start };
}
