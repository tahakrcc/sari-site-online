/** Presentation only: never changes server turns or negotiation deadlines. */
export function brokerageThinkingMs(revision: number, offer = false) {
 return (offer ? 2100 : 1200) + Math.abs(revision % 5) * 150;
}

export function revealBrokerageSpeech(text: string, onText: (value: string) => void, onDone: () => void) {
 const letters = Array.from(text);
 let index = 0, stopped = false;
 let timer: ReturnType<typeof setTimeout> | undefined;
 const finish = () => {
  if (stopped) return;
  stopped = true;
  clearTimeout(timer);
  onText(text);
  onDone();
 };
 const tick = () => {
  if (stopped) return;
  index++;
  onText(letters.slice(0, index).join(''));
  if (index >= letters.length) { finish(); return; }
  timer = setTimeout(tick, /[.,!?…]/.test(letters[index - 1]) ? 140 : 28);
 };
 onText('');
 timer = setTimeout(tick, 28);
 return { finish, cancel: () => { stopped = true; clearTimeout(timer); } };
}
