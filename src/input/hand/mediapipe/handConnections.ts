/** MediaPipe's standard 21-point hand landmark topology, as pairs of
 * landmark indices to draw a line between. Fixed data describing the
 * model's own output format, not a tunable constant. */
export const HAND_CONNECTIONS: readonly (readonly [number, number])[] = [
  // Thumb
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  // Index finger
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  // Middle finger
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  // Ring finger
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  // Pinky
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  // Palm base
  [5, 9],
  [9, 13],
  [13, 17],
]
