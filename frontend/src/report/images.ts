import { fitSize, IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, IMAGE_TYPES } from './report';

/** Ereignisse am Canvas der Stadt: Bitte um ein Bild, Antwort mit einem 2D-Canvas (engine/webgl/Engine.ts) */
export const CAPTURE_REQUEST = 'capturerequest';
export const CAPTURE_DONE = 'citycapture';

/**
 * Bild der Stadt aus der Zeichenfläche. Die Engine zeichnet dafür ein Bild und kopiert es sofort danach in ein 2D-Canvas,
 * bevor der Browser den Puffer leert; preserveDrawingBuffer bleibt aus. Schilder und Karten liegen als HTML darüber
 * und sind deshalb nicht auf dem Bild. null ohne Stadt oder wenn die Engine nicht rechtzeitig antwortet (Tab im
 * Hintergrund, verlorener Kontext). 5 s: Ohne Grafikkarte unter Last dauerte ein Bild in Playwright über 2 s.
 */
export function captureCity(root: ParentNode = document, timeout = 5000): Promise<Blob | null> {
  const canvas = root.querySelector('canvas[data-target]');
  if (!(canvas instanceof HTMLCanvasElement)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const done = (event: Event) => {
      window.clearTimeout(timer);
      const picture = (event as CustomEvent<unknown>).detail;
      if (picture instanceof HTMLCanvasElement) {
        picture.toBlob((blob) => resolve(blob), 'image/jpeg', 0.85);
      } else {
        resolve(null);
      }
    };
    const timer = window.setTimeout(() => {
      canvas.removeEventListener(CAPTURE_DONE, done);
      resolve(null);
    }, timeout);
    canvas.addEventListener(CAPTURE_DONE, done, { once: true });
    canvas.dispatchEvent(new CustomEvent(CAPTURE_REQUEST));
  });
}

export class ImageError extends Error {}

/**
 * Eigenes Bild vor dem Hochladen: nur JPEG, PNG oder WebP, auf 2 000 px längste Kante verkleinert und als JPEG neu
 * geschrieben. Das hält die Anfrage unter den Grenzen von PHP (upload_max_filesize, post_max_size) und richtet Fotos
 * vom Telefon nach ihrer Drehung aus. Kann der Browser das nicht, geht die Datei, wie sie ist, wenn sie klein genug ist;
 * der Server schreibt sie ohnehin neu.
 */
export async function shrinkImage(file: File): Promise<Blob> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageError('Bitte ein Bild als JPEG, PNG oder WebP.');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    if (file.size <= IMAGE_MAX_BYTES && typeof createImageBitmap === 'undefined') {
      return file;
    }
    throw new ImageError('Dieses Bild kann der Browser nicht lesen.');
  }
  const size = fitSize(bitmap.width, bitmap.height, IMAGE_MAX_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (context === null) {
    bitmap.close();
    if (file.size <= IMAGE_MAX_BYTES) {
      return file;
    }
    throw new ImageError('Das Bild ist zu groß, höchstens 5 MB.');
  }
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (blob === null || blob.size > IMAGE_MAX_BYTES) {
    throw new ImageError('Das Bild ist zu groß, höchstens 5 MB.');
  }
  return blob;
}
