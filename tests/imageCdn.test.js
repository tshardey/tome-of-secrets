/**
 * @jest-environment jsdom
 */
import { toLocalOrCdnUrl } from '../assets/js/utils/imageCdn.js';

describe('toLocalOrCdnUrl base path', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    delete window.__BASEURL;
  });

  test('root-served site (empty baseurl) yields a single leading slash', () => {
    document.head.innerHTML = '<meta name="baseurl" content="">';
    expect(toLocalOrCdnUrl('assets/images/foo.png', '')).toBe('/assets/images/foo.png');
    expect(toLocalOrCdnUrl('/assets/images/foo.png')).toBe('/assets/images/foo.png');
  });

  test('a non-empty baseurl is prefixed, from the argument or the layout meta', () => {
    expect(toLocalOrCdnUrl('assets/images/foo.png', '/sub/')).toBe('/sub/assets/images/foo.png');

    document.head.innerHTML = '<meta name="baseurl" content="/sub">';
    // Callers pass window.__BASEURL, which only rewards.md sets: fall back to the meta.
    expect(toLocalOrCdnUrl('assets/images/foo.png', window.__BASEURL || '')).toBe('/sub/assets/images/foo.png');
  });

  test('a configured CDN takes precedence and strips the baseurl prefix', () => {
    document.head.innerHTML =
      '<meta name="baseurl" content="/sub"><meta name="images-cdn-base" content="https://cdn.example/bucket">';
    expect(toLocalOrCdnUrl('/sub/assets/images/foo.png')).toBe('https://cdn.example/bucket/foo.png');
  });
});
