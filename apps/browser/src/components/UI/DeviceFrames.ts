// One live display for all device types. Keep frame bytes out of React state
// and only retain the newest pending image when decoding falls behind.
type PreviewImage = ArrayBuffer | string;

export class DeviceFrames {
  private display?: HTMLImageElement;
  private url?: string;
  private pending?: PreviewImage;
  private decoding = false;

  attach = (element: HTMLImageElement | null) => {
    this.display = element ?? undefined;
    if (element && this.url) element.src = this.url;
    if (!element) this.clear();
  };

  private revoke() {
    if (this.url?.startsWith('blob:')) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }

  clear() {
    this.revoke();
    this.pending = undefined;
    this.decoding = false;
  }

  show(image: PreviewImage) {
    if (!this.display) return;
    if (this.decoding) {
      this.pending = image;
      return;
    }
    const url =
      typeof image === 'string'
        ? (image.startsWith('iVBORw0KGgo')
            ? 'data:image/png;base64,'
            : 'data:image/jpeg;base64,') + image
        : URL.createObjectURL(
            new Blob([image], {
              type:
                new Uint8Array(image)[0] === 137 ? 'image/png' : 'image/jpeg',
            }),
          );
    if (this.url === url) return;
    this.revoke();
    this.url = url;
    this.decoding = true;
    this.display.src = url;
  }

  decoded = () => {
    this.decoding = false;
    const next = this.pending;
    this.pending = undefined;
    if (next) this.show(next);
  };
}
