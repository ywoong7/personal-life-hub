"use client";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { useDictation } from "@/lib/use-dictation";
import { echoTailMs, useLiveAssistant } from "./live-assistant";

type Card = {
  id: string;
  label: string;
  before?: string;
  after: string;
  expires: string;
  state?: string;
};
type Entry = { role: "user" | "assistant"; content: string; card?: Card };
const normalizeSpeech = (text: string) => text.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
const examples = ["이번 주 일정 알려줘", "대전청사 근처 식당 찾아줘", "새 일정 추가하기"];

export function Assistant() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [conversation, setConversation] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const live = useLiveAssistant(handsFree);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [trial, setTrial] = useState(false);
  const [nextTurn, setNextTurn] = useState(0);
  const session = useRef<AbortController | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const dictation = useDictation((text) => {
    setDraft((previous) => [previous.trim(), text].filter(Boolean).join(" ").slice(0, 2000));
  });

  function stopSpeech() {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = null;
    if (!speech.current) return;
    speech.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(null);
  }
  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
      if (speech.current) {
        speech.current = null;
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  function stopConversation() {
    live.stop();
    session.current?.abort();
    session.current = null;
    setConversation(false);
    stopSpeech();
    dictation.cancel();
  }

  function startConversation() {
    if (session.current) {
      stopConversation();
      return;
    }
    if (draft.trim()) {
      setError("질문창의 내용을 먼저 전송하거나 지운 뒤 대화 모드를 시작해 주세요.");
      return;
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setError("대화 모드에는 음성 읽기를 지원하는 브라우저가 필요합니다.");
      return;
    }
    stopSpeech();
    setError("");
    input.current?.blur();
    session.current = new AbortController();
    setConversation(true);
    setNextTurn((value) => value + 1);
  }

  function readAnswer(index: number, content: string, resume = false) {
    stopSpeech();
    if (speaking === index) return;
    setError("");
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setError("이 브라우저는 답변 읽기를 지원하지 않습니다.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = "ko-KR";
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ko"));
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
      setSpeaking(null);
      if (resume && !handsFree && session.current) resumeListening();
    };
    utterance.onerror = () => {
      if (speech.current !== utterance) return;
      stopConversation();
      setError("답변을 읽지 못했습니다. 기기의 한국어 음성과 소리 설정을 확인해 주세요.");
    };
    speech.current = utterance;
    setSpeaking(index);
    window.speechSynthesis.speak(utterance);
    if (resume && handsFree && session.current) setNextTurn((value) => value + 1);
  }

  function resumeListening() {
    const voice = session.current;
    resumeTimer.current = setTimeout(() => {
      resumeTimer.current = null;
      if (voice && session.current === voice) setNextTurn((value) => value + 1);
    }, echoTailMs);
  }
  const [height, setHeight] = useState(0);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!open) return;
    const view = window.visualViewport;
    const resize = () => {
      setHeight(view?.height ?? window.innerHeight);
      setOffset(view?.offsetTop ?? 0);
    };
    resize();
    view?.addEventListener("resize", resize);
    view?.addEventListener("scroll", resize);
    return () => {
      view?.removeEventListener("resize", resize);
      view?.removeEventListener("scroll", resize);
    };
  }, [open]);
  useEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [entries, busy, error, height, open]);
  async function send(action: "chat" | "execute" | "cancel", text: string, voice?: AbortController) {
    if (live.status || busy || (!voice && dictation.listening) || !text.trim()) return;
    stopSpeech();
    dictation.cancel();
    setBusy(true);
    setError("");
    const chat = action === "chat";
    if (chat) {
      setDraft("");
      setEntries((prev) => [...prev, { role: "user", content: text }]);
    }
    try {
      const history = entries.slice(-10).map(({ role, content, card }) => ({
        role,
        content: (card?.state ? card.label + "\n" + card.after + "\n" + content : content).slice(
          0,
          2000,
        ),
      }));
      const response = await fetch("/api/assistant", {
        method: "POST",
        signal: voice?.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          chat
            ? { action, text, history, voice: !!voice, ...(trial ? { model: "gemini-3.8-flash" } : {}) }
            : { action, id: text },
        ),
      });
      const data = await response.json();
      if (voice?.signal.aborted) throw new Error("대화를 중지했습니다.");
      if (response.status === 401) {
        location.replace("/login");
        return;
      }
      if (!response.ok && !data.state) throw new Error(data.message);
      if (chat) {
        const card = data.card as Card | undefined;
        setEntries((prev) => [
          ...prev,
          { role: "assistant", content: card ? card.label + "\n" + card.after : data.message, card },
        ]);
        if (voice) {
          if (card) {
            stopConversation();
            readAnswer(
              entries.length + 1,
              "확인 카드가 준비되었습니다. 화면에서 내용을 확인하고 실행 또는 취소를 눌러 주세요.",
            );
          } else {
            readAnswer(entries.length + 1, data.message, true);
          }
        }
      } else {
        setEntries((prev) =>
          prev.map((e) =>
            e.card?.id === text
              ? { ...e, card: { ...e.card, state: data.state }, content: data.message }
              : e,
          ),
        );
        if (data.state === "done") {
          window.dispatchEvent(new Event("hub-contacts-updated"));
          window.dispatchEvent(new Event("hub-schedule-updated"));
        }
      }
    } catch (error) {
      const stopped = voice?.signal.aborted;
      if (voice && session.current === voice) stopConversation();
      if (chat) {
        setEntries((prev) => prev.slice(0, -1));
        if (!stopped) setDraft(text);
      }
      if (stopped) return;
      setError(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "연결을 확인하고 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const voice = session.current;
    if (!voice) return;
    const reading = speech.current;
    const spoken = normalizeSpeech(reading?.text ?? "");
    let heardDuringPlayback = false;
    const isEcho = (text: string) => {
      const part = normalizeSpeech(text);
      return !!spoken && !!part && spoken.includes(part);
    };
    const listenAgain = () => setNextTurn((value) => value + 1);
    dictation.start(
      (text, failure) => {
        if (voice.signal.aborted) return;
        if (
          (heardDuringPlayback && isEcho(text)) ||
          (!text && speech.current && (!failure || failure === "no-speech"))
        ) {
          listenAgain();
          return;
        }
        if (!text) {
          session.current = null;
          setConversation(false);
          return;
        }
        stopSpeech();
        const next = text.replace(/^(잠깐만?|그만|멈춰|스톱)(?:요)?(?:[\s,.!?]+|$)/u, "").trim();
        if (!next) {
          listenAgain();
          return;
        }
        void send("chat", next.slice(0, 2000), voice);
      },
      (partial) => {
        if (voice.signal.aborted || !reading || speech.current !== reading) return;
        heardDuringPlayback = true;
        if (!isEcho(partial)) stopSpeech();
      },
    );
  }, [nextTurn]);

  useEffect(() => () => session.current?.abort(), []);
  useEffect(() => {
    if (!conversation && !live.status) return;
    const pause = () => {
      if (document.hidden) stopConversation();
    };
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, [conversation, live.status]);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
          input.current?.focus();
        }}
        className="fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[31] flex items-center gap-2 rounded-full bg-action px-4 py-3 text-sm font-bold text-white shadow-lg md:bottom-5 md:right-5"
      >
        <MessageCircle size={18} />
        AI 비서
      </button>
      <dialog
        ref={dialog}
        aria-label="AI 비서"
        onClose={() => {
          setOpen(false);
          stopConversation();
        }}
        className="fixed inset-auto right-0 m-0 w-full max-w-none rounded-t-2xl bg-surface text-ink shadow-xl md:right-5 md:w-[420px] md:rounded-2xl"
        style={{
          height: Math.min(650, height || 650),
          maxHeight: "none",
          top: offset + Math.max(0, height - 650),
        }}
      >
        <div className="flex h-full flex-col">
          <header className="flex items-center justify-between border-b border-line px-4 py-1">
            <h2 className="font-bold text-brand-700">AI 비서</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="min-h-11 px-2 text-sm font-semibold text-brand-700"
                aria-pressed={conversation}
                disabled={!!live.status || (!conversation && (busy || dictation.listening))}
                onClick={startConversation}
              >
                {conversation ? "대화 중지" : "대화 모드"}
              </button>
              <button
                className="min-h-11 px-2 text-sm font-semibold"
                disabled={!!live.status || busy || dictation.listening || conversation}
                onClick={() => {
                  stopSpeech();
                  dictation.cancel();
                  setEntries([]);
                  setError("");
                  setDraft("");
                  input.current?.focus();
                }}
              >
                새 대화
              </button>
              <button className="icon-button" aria-label="닫기" onClick={() => dialog.current?.close()}>
                <X size={19} />
              </button>
            </div>
          </header>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1">
            <button
              type="button"
              aria-pressed={!!live.status}
              className="flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand-700"
              disabled={conversation || busy || dictation.listening}
              onClick={() => {
                if (live.status) {
                  live.stop();
                  return;
                }
                stopSpeech();
                dictation.cancel();
                setError("");
                input.current?.blur();
                void live.start();
              }}
            >
              {live.status ? <MicOff size={17} /> : <Mic size={17} />}
              {live.status ? "실시간 음성 종료" : "실시간 음성"}
            </button>
            <label className="flex items-center gap-1 text-xs text-muted">
              <input type="checkbox" checked={handsFree}
                disabled={!!live.status || conversation || busy || dictation.listening}
                onChange={(e) => setHandsFree(e.target.checked)} />
              말로 끼어들기 (헤드폰)
            </label>
            {process.env.NODE_ENV === "development" && !live.status && (
              <label className="flex items-center gap-1 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={trial}
                  disabled={busy || conversation || dictation.listening}
                  onChange={(e) => setTrial(e.target.checked)}
                />
                3.8 Flash 시험
              </label>
            )}
          </div>
          {live.status && (
            <div className="space-y-2 px-4 py-3 text-sm">
              <p role="status" className="font-semibold text-brand-700">
                {live.status}
              </p>
              {live.speaking && (
                <button type="button" className="secondary-button min-h-10 px-3 py-2 text-xs" onClick={live.interrupt}>
                  끊고 말하기
                </button>
              )}
              <p className="text-xs text-muted">조회 전용 · 최대 5분 · 음성이 Gemini로 전송됩니다.</p>
              <p className="max-h-36 overflow-y-auto whitespace-pre-wrap">{live.transcript}</p>
            </div>
          )}
          {!live.status && live.error && (
            <p className="p-3 text-sm text-red-700 dark:text-red-300" role="alert">
              {live.error}
            </p>
          )}
          <div className="flex gap-2 overflow-x-auto px-3 py-2">
            {examples.map((q) => (
              <button
                key={q}
                disabled={!!live.status || busy || dictation.listening || conversation}
                onClick={() => send("chat", q)}
                className="shrink-0 rounded-full bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700"
              >
                {q}
              </button>
            ))}
          </div>
          <div
            ref={log}
            role="log"
            aria-label="대화 내용"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm leading-relaxed"
          >
            {entries.map(({ role, content, card }, index) => (
              <div
                key={index}
                className={
                  role === "user"
                    ? "ml-auto w-fit max-w-[90%] rounded-2xl bg-action px-3 py-2 text-white"
                    : "rounded-2xl bg-canvas p-3"
                }
              >
                {card ? (
                  <section className="space-y-2">
                    <h3 className="font-bold">{card.label}</h3>
                    {card.before && (
                      <p className="whitespace-pre-wrap break-words text-muted">
                        변경 전{"\n"}
                        {card.before}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words">
                      {card.before ? "변경 후\n" : ""}
                      {card.after}
                    </p>
                    {card.state && card.state !== "retry" ? (
                      <p role="status" className="font-semibold">
                        {content}
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-muted">
                          {card.state
                            ? content
                            : new Date(card.expires).toLocaleTimeString("ko-KR", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Seoul",
                              }) + "까지 확인해 주세요."}
                        </p>
                        <div className="flex gap-2">
                          <button
                            className="primary-button flex-1"
                            disabled={!!live.status || busy || dictation.listening || conversation}
                            onClick={() => send("execute", card.id)}
                          >
                            {card.state ? "다시 실행" : "실행"}
                          </button>
                          <button
                            className="secondary-button flex-1"
                            disabled={
                              !!live.status ||
                              busy ||
                              dictation.listening ||
                              conversation ||
                              !!card.state
                            }
                            onClick={() => send("cancel", card.id)}
                          >
                            취소
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap break-words">{content}</p>
                    {role === "assistant" && (
                      <button
                        type="button"
                        className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-brand-700"
                        onClick={() => readAnswer(index, content)}
                        disabled={!!live.status || busy || dictation.listening || conversation}
                      >
                        {speaking === index ? <VolumeX size={17} /> : <Volume2 size={17} />}
                        {speaking === index ? "읽기 중지" : "답변 읽기"}
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            {busy && <p role="status">처리 중…</p>}
            {error && (
              <p role="alert" className="text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
          </div>
          {conversation && (
            <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-brand-700">
              <p role="status">
                {busy
                  ? "답변을 준비하고 있어요."
                  : speaking !== null
                    ? handsFree ? "말씀하시면 읽기를 멈춰요." : "답변을 읽고 있어요. 중간에 끊으려면 버튼을 눌러 주세요."
                    : dictation.listening ? "듣고 있어요. 말을 마치면 자동으로 전송합니다." : "듣기 준비 중…"}
              </p>
              {(speaking !== null || busy) && (
                <button
                  type="button"
                  className="secondary-button min-h-10 shrink-0 px-3 py-2 text-xs"
                  onClick={() => {
                    if (busy) {
                      session.current?.abort();
                      session.current = new AbortController();
                      setBusy(false);
                    }
                    stopSpeech();
                    dictation.cancel();
                    resumeListening();
                  }}
                >
                  끊고 말하기
                </button>
              )}
            </div>
          )}
          {!conversation && (dictation.listening || dictation.message) && (
            <p role="status" className="px-4 py-2 text-xs text-brand-700">
              {dictation.message || "듣고 있어요. 마이크를 다시 눌러 종료한 뒤 전송하세요."}
            </p>
          )}
          <form
            className="flex gap-2 border-t border-line p-3"
            style={{ paddingBottom: "max(0.75rem,env(safe-area-inset-bottom))" }}
            onSubmit={(e) => {
              e.preventDefault();
              void send("chat", draft.trim());
            }}
          >
            <button
              type="button"
              aria-label={dictation.listening ? "음성 입력 종료" : "음성 입력"}
              aria-pressed={dictation.listening}
              className={dictation.listening ? "icon-button text-red-700 dark:text-red-300" : "icon-button text-brand-700"}
              disabled={!!live.status || busy || conversation}
              onClick={() => {
                stopSpeech();
                setError("");
                dictation.toggle();
              }}
            >
              {dictation.listening ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <input
              ref={input}
              className="field min-w-0 flex-1"
              aria-label="질문"
              placeholder="질문을 입력하세요"
              value={draft}
              maxLength={2000}
              readOnly={!!live.status || busy || conversation}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              aria-label="전송"
              className="primary-button"
              disabled={!!live.status || busy || conversation || dictation.listening || !draft.trim()}
            >
              <Send size={19} />
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
