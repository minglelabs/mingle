"use client";

import { useEffect } from "react";
import { isCallMicrophoneRefused, isMicrophoneRefusedSttEvent, readCallMicrophone, showMicrophoneRefused, type CallMicrophone } from "@/lib/microphone-refused";

/** Listens to the app's spoken input and voice calls, whichever screen is open (see microphone-refused.ts). */
export default function MicrophoneRefusedNotice() {
  useEffect(() => {
    let call: CallMicrophone | null = null;
    const onStt = (event: Event) => {
      if (isMicrophoneRefusedSttEvent((event as CustomEvent).detail)) void showMicrophoneRefused().catch(() => undefined);
    };
    const onVoice = (event: Event) => {
      const now = readCallMicrophone((event as CustomEvent).detail);
      if (!now) return;
      if (isCallMicrophoneRefused(call, now)) void showMicrophoneRefused().catch(() => undefined);
      call = now;
    };
    window.addEventListener("mingle:native-stt", onStt);
    window.addEventListener("mingle:native-voice", onVoice);
    return () => {
      window.removeEventListener("mingle:native-stt", onStt);
      window.removeEventListener("mingle:native-voice", onVoice);
    };
  }, []);
  return null;
}
