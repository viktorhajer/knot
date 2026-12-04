export function destroyAfterDialogClose(
  dialog: HTMLDialogElement,
  destroy: () => void,
): void {
  const animations = dialog.getAnimations();
  if (!animations.length) {
    if (!dialog.open) destroy();
    return;
  }
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (!dialog.open) destroy();
  });
}
