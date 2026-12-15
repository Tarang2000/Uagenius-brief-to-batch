// Hook templates: dependable, named UA hook formats (the "template outcome" idea, as in Higgsfield's one-click apps).
export const HOOK_TEMPLATES = [
  { id: "fail-rescue", name: "Fail, then rescue", how: "Show a near-miss or mess in the first second, then the satisfying fix." },
  { id: "satisfying-merge", name: "Satisfying merge", how: "Tight close-up of a chain of merges with a pop of colour and sparkle." },
  { id: "level-1-vs-99", name: "Level 1 vs level 99", how: "Split or sequence showing a humble start against an impressive end state." },
  { id: "before-after", name: "Before and after makeover", how: "A shabby place transforms into a beautiful one." },
  { id: "pick-one", name: "Pick one", how: "Two or three choices on screen, inviting the viewer to choose." },
  { id: "asmr-close-up", name: "ASMR close-up", how: "Slow, tactile macro shot of the core object with soft motion." },
  { id: "only-x-percent", name: "Only 2% can…", how: "A challenge framed as rare skill, with a tricky board shown." },
] as const;

// Angles, as in InVideo's performance-ad framework.
export const ANGLES = ["pain", "gain", "proof", "urgency", "curiosity"] as const;

// Sample trend data for the intelligence panel. Clearly labelled as sample data in the UI:
// real data would come from a licensed source or consented client results, not resold Sensor Tower data.
export const SAMPLE_TRENDS = [
  { template: "satisfying-merge", genre: "Casual merge", share: 31, change: "+6 pts", note: "Close-up merge chains dominate top casual creatives" },
  { template: "before-after", genre: "Casual merge", share: 22, change: "+4 pts", note: "Renovation reveals keep running longest" },
  { template: "fail-rescue", genre: "Casual merge", share: 17, change: "-3 pts", note: "Fail-bait fatiguing; works only when it matches gameplay" },
  { template: "pick-one", genre: "Casual merge", share: 12, change: "+2 pts", note: "Choice hooks lift comment rates on Reels" },
  { template: "level-1-vs-99", genre: "Casual merge", share: 10, change: "flat", note: "Strong on YouTube in-stream" },
];
