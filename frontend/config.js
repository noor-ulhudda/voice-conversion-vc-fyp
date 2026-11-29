// Backend URL (no trailing slash) and per-voice settings.
window.VC_CONFIG = {
  API_URL: "https://flattered-drench-cocoa.ngrok-free.dev",

  // Voices that are deployed: "<gender>-<age>"
  AVAILABLE: ["male-old", "female-old", "male-adult", "female-adult"],

  // Real speaker name shown under each voice. Leave "" to show no name.
  SPEAKER_NAMES: {
    "male-old": "",                       // <- type the old man speaker's name here
    "female-old": "Farhat Hashmi",
    "male-adult": "Tuaha Ibn Jalil",
    "female-adult": "Eman",
  },
};