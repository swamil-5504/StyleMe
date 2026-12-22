import { fitWithin, validatePickedPhoto } from '@/services/images/types';

describe('fitWithin', () => {
  it('leaves small images alone', () => {
    expect(fitWithin(1200, 1500, 2048)).toBeNull();
    expect(fitWithin(2048, 2048, 2048)).toBeNull();
  });
  it('caps the longest side and keeps the aspect ratio', () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3024, 4032, 512)).toEqual({ width: 384, height: 512 });
  });
});

describe('validatePickedPhoto', () => {
  it('accepts common photo formats including HEIC', () => {
    expect(validatePickedPhoto({ uri: 'file:///a.heic', mimeType: 'image/heic', width: 10, height: 10 })).toBeNull();
    expect(validatePickedPhoto({ uri: 'file:///a.jpg' })).toBeNull();
  });
  it('rejects missing, empty or unsupported input', () => {
    expect(validatePickedPhoto({ uri: '' })).toMatch(/could not be read/);
    expect(validatePickedPhoto({ uri: 'x', mimeType: 'video/mp4' })).toMatch(/not supported/);
    expect(validatePickedPhoto({ uri: 'x', width: 0, height: 100 })).toMatch(/empty or corrupted/);
  });
});
