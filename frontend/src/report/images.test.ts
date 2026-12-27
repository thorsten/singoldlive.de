// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_DONE, CAPTURE_REQUEST, captureCity, ImageError, shrinkImage } from './images';

function canvasAnswering(detail: unknown): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.dataset['target'] = '0 0';
  canvas.addEventListener(CAPTURE_REQUEST, () => canvas.dispatchEvent(new CustomEvent(CAPTURE_DONE, { detail })));
  document.body.append(canvas);
  return canvas;
}

describe('captureCity', () => {
  afterEach(() => document.body.replaceChildren());

  it('is null without the city', async () => {
    await expect(captureCity()).resolves.toBeNull();
  });

  it('turns the picture of the engine into a JPEG', async () => {
    const picture = document.createElement('canvas');
    const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
    const toBlob = vi.fn((callback: BlobCallback) => callback(blob));
    picture.toBlob = toBlob;
    canvasAnswering(picture);
    await expect(captureCity()).resolves.toBe(blob);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85);
  });

  it('is null for a wrong answer or no answer in time', async () => {
    canvasAnswering('kein Bild');
    await expect(captureCity()).resolves.toBeNull();
    document.body.replaceChildren();

    const silent = document.createElement('canvas');
    silent.dataset['target'] = '0 0';
    document.body.append(silent);
    await expect(captureCity(document, 10)).resolves.toBeNull();
  });
});

describe('shrinkImage', () => {
  const context = () => ({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }) as unknown as CanvasRenderingContext2D;

  it('refuses other types than JPEG, PNG and WebP', async () => {
    await expect(shrinkImage(new File(['x'], 'bild.gif', { type: 'image/gif' }))).rejects.toThrow(new ImageError('Bitte ein Bild als JPEG, PNG oder WebP.'));
    await expect(shrinkImage(new File(['x'], 'bild.svg', { type: 'image/svg+xml' }))).rejects.toThrow(ImageError);
  });

  it('scales to 2 000 px and writes a JPEG', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve({ width: 4000, height: 2000, close })));
    const ctx = context();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const out = new Blob(['klein'], { type: 'image/jpeg' });
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => callback(out));

    await expect(shrinkImage(new File(['x'], 'foto.png', { type: 'image/png' }))).resolves.toBe(out);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2000, 1000);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85);
    expect(close).toHaveBeenCalled();
  });

  it('refuses a picture the browser cannot read or write', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.reject(new Error('kaputt'))));
    await expect(shrinkImage(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))).rejects.toThrow('Dieses Bild kann der Browser nicht lesen.');

    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve({ width: 10, height: 10, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context());
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => callback(null));
    await expect(shrinkImage(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))).rejects.toThrow('Das Bild ist zu groß, höchstens 5 MB.');
  });

  it('sends the file as it is when the browser cannot scale and it is small enough', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const small = new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
    await expect(shrinkImage(small)).resolves.toBe(small);

    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.resolve({ width: 10, height: 10, close: vi.fn() })));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(shrinkImage(small)).resolves.toBe(small);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'gross.jpg', { type: 'image/jpeg' });
    await expect(shrinkImage(big)).rejects.toThrow('Das Bild ist zu groß, höchstens 5 MB.');
  });
});
