// shared keyboard layout (75%-ish with function row). Units: 1u = 1.905 cm → we use 1u = 1.0
const R = [
  [['Esc', 1], [null, 0.5], ...['F1', 'F2', 'F3', 'F4'].map(k => [k, 1]), [null, 0.25], ...['F5', 'F6', 'F7', 'F8'].map(k => [k, 1]), [null, 0.25], ...['F9', 'F10', 'F11', 'F12'].map(k => [k, 1])],
  [['`', 1], ...'1234567890'.split('').map(k => [k, 1]), ['-', 1], ['=', 1], ['Backspace', 2]],
  [['Tab', 1.5], ...'QWERTYUIOP'.split('').map(k => [k, 1]), ['[', 1], [']', 1], ['\\', 1.5]],
  [['Caps', 1.75], ...'ASDFGHJKL'.split('').map(k => [k, 1]), [';', 1], ["'", 1], ['Enter', 2.25]],
  [['Shift', 2.25], ...'ZXCVBNM'.split('').map(k => [k, 1]), [',', 1], ['.', 1], ['/', 1], ['RShift', 2.75]],
  [['Ctrl', 1.25], ['Win', 1.25], ['Alt', 1.25], ['Space', 6.25], ['AltGr', 1.25], ['Fn', 1.25], ['Menu', 1.25], ['RCtrl', 1.25]],
];
export function layout() {
  const keys = []; const W = 15;
  R.forEach((row, r) => {
    let x = 0; const z = (r === 0 ? 0 : r + 0.25);
    for (const [name, w] of row) { if (name) keys.push({ name, w, x: x + w / 2 - W / 2, z: z - 2.9, row: r }); x += w; }
  });
  return { keys, W, D: 6.25 };
}
export const ACCENT = new Set(['Esc', 'Enter', 'Space']);
export const MOD = new Set(['Tab', 'Caps', 'Shift', 'RShift', 'Ctrl', 'Win', 'Alt', 'AltGr', 'Fn', 'Menu', 'RCtrl', 'Backspace', '\\', 'F1', 'F2', 'F3', 'F4', 'F9', 'F10', 'F11', 'F12']);
// common English letter frequencies for a natural typing simulation
export const FREQ = 'EEEEEEEEEEEETTTTTTTTTAAAAAAAAOOOOOOOIIIIIIINNNNNNNSSSSSSHHHHHHRRRRRRDDDDLLLLCCCUUUMMWWFFGGYYPPBVK          '.split('');
