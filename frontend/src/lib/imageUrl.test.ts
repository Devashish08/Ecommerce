import { describe, expect, it } from 'vitest';
import { sizedSrcSet } from './imageUrl';

describe('sizedSrcSet', () => {
  it('asks Cloudinary for the width and for twice the width', () => {
    expect(sizedSrcSet('https://res.cloudinary.com/demo/image/upload/v17/shops/a/tea.jpg', 320)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_320/v17/shops/a/tea.jpg 1x, ' +
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v17/shops/a/tea.jpg 2x',
    );
  });

  it.each([
    'https://images.unsplash.com/photo-1',
    'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    'https://evil.example/res.cloudinary.com/demo/image/upload/v1/a.jpg',
    '/placeholder-product.png',
    '',
  ])('leaves %s alone', (src) => {
    expect(sizedSrcSet(src, 320)).toBeNull();
  });

  it.each([0, -1, 1.5, Number.NaN])('gives nothing for the width %s', (width) => {
    expect(sizedSrcSet('https://res.cloudinary.com/demo/image/upload/v1/a.jpg', width)).toBeNull();
  });
});
