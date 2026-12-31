import { useEffect, useRef, useState } from "react";

type Call = { id: string; name: string; args: unknown };
type EventMessage = {
  setupComplete?: object;
  toolCall?: { functionCalls: Call[] };
  toolCallCancellation?: { ids: string[] };
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text: string };
    outputTranscription?: { text: string };
    modelTurn?: { parts: { inlineData?: { data: string; mimeType: string } }[] };
  };
};
const endpoint =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

export function useLiveAssistant() {
  const [status, setStatus] = useState("");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const cleanup = useRef<(() => void) | null>(null);
  function stop() {
    cleanup.current?.();
    cleanup.current = null;
    setStatus("");
  }
  useEffect(() => () => cleanup.current?.(), []);

  async function start() {
    if (cleanup.current) return;
    setError("");
    setTranscript("");
    setStatus("실시간 음성 연결 중…");
    const controller = new AbortController();
    const { signal } = controller;
    let audio: AudioContext | undefined;
    let stream: MediaStream | undefined;
    let socket: WebSocket | undefined;
    let worklet: AudioWorkletNode | undefined;
    let playbackTime = 0;
    let newAnswer = true;
    const playing = new Set<AudioBufferSourceNode>();
    const cancelled = new Set<string>();
    const timer = setTimeout(() => fail("5분간의 실시간 음성 시험이 끝났습니다."), 300000);
    function clearPlayback() {
      for (const source of playing) source.stop();
      playing.clear();
      playbackTime = 0;
    }
    cleanup.current = () => {
      controller.abort();
      clearTimeout(timer);
      clearPlayback();
      if (worklet) {
        worklet.port.onmessage = null;
        worklet.disconnect();
      }
      stream?.getTracks().forEach((track) => track.stop());
      socket?.close();
      void audio?.close();
    };
    function fail(message: string) {
      if (signal.aborted) return;
      stop();
      setError(message);
    }
    async function request(body: object) {
      const res = await fetch("/api/assistant/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || "실시간 음성 요청에 실패했습니다.");
      return data;
    }
    function play(encoded: string) {
      if (!audio || signal.aborted) return;
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const samples = new Int16Array(bytes.buffer);
      const buffer = audio.createBuffer(1, samples.length, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      playing.add(source);
      source.onended = () => {
        playing.delete(source);
        if (!playing.size && !signal.aborted) setStatus("듣고 있어요.");
      };
      source.start(Math.max(playbackTime, audio.currentTime));
      playbackTime = Math.max(playbackTime, audio.currentTime) + buffer.duration;
    }
    async function handle(message: EventMessage) {
      if (signal.aborted) return;
      if (message.setupComplete) {
        setStatus("듣고 있어요. 답변하는 중에도 말씀하세요.");
        worklet!.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
          if (socket?.readyState !== WebSocket.OPEN || signal.aborted) return;
          const base64 = btoa(String.fromCharCode(...new Uint8Array(data)));
          socket.send(
            JSON.stringify({
              realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: base64 } },
            }),
          );
        };
      }
      const content = message.serverContent;
      if (content?.interrupted) clearPlayback();
      if (content?.interrupted || content?.turnComplete) newAnswer = true;
      if (content?.inputTranscription?.text) setStatus("듣고 있어요.");
      if (content?.outputTranscription?.text) {
        setStatus("답변 중 · 바로 끼어들 수 있어요.");
        const prefix = newAnswer ? "\n" : "";
        newAnswer = false;
        setTranscript((prev) =>
          (prev + prefix + content.outputTranscription!.text).trimStart().slice(-1200),
        );
      }
      for (const part of content?.modelTurn?.parts ?? []) {
        if (part.inlineData?.mimeType.startsWith("audio/pcm")) play(part.inlineData.data);
      }
      if (content?.turnComplete && !playing.size) setStatus("듣고 있어요.");
      for (const id of message.toolCallCancellation?.ids ?? []) cancelled.add(id);
      if (message.toolCall) {
        setStatus("기록을 조회하고 있어요.");
        const results = await Promise.all(
          message.toolCall.functionCalls.map(async ({ id, name, args }) => {
            const response = await request({ action: "lookup", name, args }).catch(() => ({
              error: "조회 실패. 조건을 다시 확인해 주세요.",
            }));
            return { id, name, response };
          }),
        );
        const functionResponses = results.filter((r) => !cancelled.has(r.id));
        if (!signal.aborted && functionResponses.length)
          socket?.send(JSON.stringify({ toolResponse: { functionResponses } }));
      }
    }
    try {
      audio = new AudioContext({ sampleRate: 16000 });
      await audio.resume();
      if (signal.aborted) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      await audio.audioWorklet.addModule("/assistant-mic.js");
      if (signal.aborted) return;
      worklet = new AudioWorkletNode(audio, "assistant-mic");
      audio.createMediaStreamSource(stream).connect(worklet);
      worklet.connect(audio.destination);
      const { token, setup } = await request({ action: "connect" });
      if (signal.aborted) return;
      socket = new WebSocket(endpoint + "?access_token=" + encodeURIComponent(token));
      socket.binaryType = "arraybuffer";
      socket.onopen = () => socket?.send(JSON.stringify({ setup }));
      socket.onmessage = ({ data }) => {
        try {
          const message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
          void handle(message).catch(() => fail("실시간 음성 처리에 실패했습니다."));
        } catch {
          fail("음성 응답을 읽지 못했습니다.");
        }
      };
      socket.onclose = () => fail("실시간 음성 연결이 종료되었습니다. 다시 시작해 주세요.");
      socket.onerror = () => fail("실시간 음성 연결을 확인해 주세요.");
    } catch (e) {
      fail(
        e instanceof DOMException
          ? "마이크 권한과 브라우저의 음성 지원을 확인해 주세요."
          : e instanceof Error && e.message.startsWith("실시간 음성")
            ? e.message
            : "실시간 음성 연결을 확인해 주세요.",
      );
    }
  }
  return { status, transcript, error, start, stop };
}
