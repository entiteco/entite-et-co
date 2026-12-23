/** Optional spoken cues. Silently does nothing where the Web Speech API is missing. */

export const voiceSupported =
  'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

export function speak(text: string): void {
  if (!voiceSupported) return;
  try {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'fr-FR';
    speechSynthesis.speak(utterance);
  } catch {
    // Speech is a bonus: never let it interrupt the workout.
  }
}

/** iOS only allows speech after a first utterance started by a tap. */
export function unlockVoice(): void {
  if (!voiceSupported || speechSynthesis.speaking) return;
  const utterance = new SpeechSynthesisUtterance(' ');
  utterance.volume = 0;
  speechSynthesis.speak(utterance);
}

export function stopVoice(): void {
  if (voiceSupported) speechSynthesis.cancel();
}
