// Shop pictures are stored at Cloudinary, which makes a smaller copy when the
// address asks for one. A phone then loads a card picture of some kilobytes
// instead of the full upload.
const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

function resized(prefix: string, rest: string, width: number): string {
  // f_auto and q_auto let Cloudinary pick the format and quality for the browser;
  // c_limit never makes a small upload larger.
  return `${prefix}f_auto,q_auto,c_limit,w_${width}/${rest}`;
}

// A `srcset` with the picture at `width` CSS pixels, for screens with one and with two
// device pixels per CSS pixel. Null when the picture is not stored where it can be
// resized; the caller then shows the address as it is.
export function sizedSrcSet(src: string, width: number): string | null {
  const match = CLOUDINARY_UPLOAD.exec(src);
  if (!match || !Number.isInteger(width) || width <= 0) return null;
  const [, prefix, rest] = match;
  return `${resized(prefix, rest, width)} 1x, ${resized(prefix, rest, width * 2)} 2x`;
}
