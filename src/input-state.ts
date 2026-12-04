// Movement requested by the on-screen touch controls (HTML), read by the game each frame.
// Keyboard input is handled by Phaser directly.
export const virtualInput = {
  left: false,
  right: false,
  reset() {
    this.left = false;
    this.right = false;
  },
};
