// If the sound module cannot start, the game goes on in silence.
const no = () => {}; export const silentAudio = () => new Proxy({ unlock: async () => {}, play: () => ({ stop: no }) }, { get: (t, k) => t[k] || no }); export const silentMic = () => ({ start: async () => 'unavailable', stop: no, setSensitivity: no, active: false });
