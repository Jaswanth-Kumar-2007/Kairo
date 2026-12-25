import { describe, expect, it } from 'vitest';
import { classifySite, decodeSiteMessage, encodeSiteMessage } from '../src/siteKinds';

describe('site kinds', () => {
  it('classifies by host, most specific rule first', () => {
    expect(classifySite('www.instagram.com')).toBe('social');
    expect(classifySite('m.facebook.com')).toBe('social');
    expect(classifySite('youtube.com')).toBe('video');
    expect(classifySite('music.youtube.com')).toBe('music');
    expect(classifySite('en.wikipedia.org')).toBe('reading');
    expect(classifySite('github.com')).toBe('work');
    expect(classifySite('notinstagram.com')).toBeNull();           // a suffix of letters is not a subdomain
    expect(classifySite('example.org')).toBeNull();
    expect(classifySite('')).toBeNull();
  });
  it('messages carry only a kind and a focus flag', () => {
    expect(encodeSiteMessage('social', true)).toBe('social|1');
    expect(encodeSiteMessage(null, true)).toBe('clear');
    expect(decodeSiteMessage('video|0')).toEqual({ kind: 'video', focusing: false });
    expect(decodeSiteMessage('https://instagram.com/x')).toBeNull();
    expect(decodeSiteMessage('social|2')).toBeNull();
  });
});
