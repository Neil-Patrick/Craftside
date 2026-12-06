// Held movement: the on-screen touch buttons (HTML) and, behind the portal, the keyboard write here;
// the 2D game reads left/right each frame, the 3D island all four and jump. Phaser handles its own keyboard input.
export const virtualInput = {
  left: false,
  right: false,
  forward: false,
  back: false,
  jump: false,
  sprint: false,
  reset() {
    this.sprint = false;
    this.left = false;
    this.right = false;
    this.forward = false;
    this.back = false;
    this.jump = false;
  },
};
