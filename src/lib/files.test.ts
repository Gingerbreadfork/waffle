import { describe, expect, it } from 'vitest';
import { decodeText, encodeText, fileNameFor, NotTextError, resolveLocal, shortDir } from './files';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('decodeText and encodeText', () => {
  it('keeps CRLF files as CRLF', () => {
    const disk = decodeText(bytes('# A\r\n\r\nB\r\n'));
    expect(disk).toEqual({ text: '# A\n\nB\n', eol: '\r\n', bom: false });
    expect(encodeText(disk.text + 'C\n', disk.eol, disk.bom)).toBe('# A\r\n\r\nB\r\nC\r\n');
  });

  it('keeps a byte order mark', () => {
    const disk = decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('hi\n')]));
    expect(disk).toEqual({ text: 'hi\n', eol: '\n', bom: true });
    expect(encodeText(disk.text, disk.eol, disk.bom)).toBe('\uFEFFhi\n');
  });

  it('writes LF files unchanged', () => {
    expect(encodeText('a\nb')).toBe('a\nb');
  });

  it('refuses text that is not UTF-8, and binary files', () => {
    expect(() => decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toThrow(NotTextError);
    expect(() => decodeText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00]))).toThrow(NotTextError);
  });
});

describe('resolveLocal', () => {
  const doc = '/home/me/notes/readme.md';

  it('resolves relative links against the document folder', () => {
    expect(resolveLocal('guide.md', doc)).toEqual({ path: '/home/me/notes/guide.md', fragment: '' });
    expect(resolveLocal('../img/a%20b.png', doc)).toEqual({ path: '/home/me/img/a b.png', fragment: '' });
    expect(resolveLocal('docs/setup.md#install', doc)).toEqual({ path: '/home/me/notes/docs/setup.md', fragment: 'install' });
  });

  it('passes web links by', () => {
    expect(resolveLocal('https://example.com/a.md', doc)).toBeNull();
    expect(resolveLocal('mailto:a@b.c', doc)).toBeNull();
  });

  it('needs a folder for relative links but not for absolute ones', () => {
    expect(resolveLocal('guide.md')).toBeNull();
    expect(resolveLocal('/etc/hosts')).toEqual({ path: '/etc/hosts', fragment: '' });
    expect(resolveLocal('file:///tmp/x.md')).toEqual({ path: '/tmp/x.md', fragment: '' });
  });

  it('handles Windows paths', () => {
    expect(resolveLocal('C:%5CUsers%5Cme%5Ca.png', 'C:\\Users\\me\\doc.md')).toEqual({ path: 'C:/Users/me/a.png', fragment: '' });
    expect(resolveLocal('pics/a.png', 'C:\\Users\\me\\doc.md')).toEqual({ path: 'C:/Users/me/pics/a.png', fragment: '' });
  });
});

describe('shortDir', () => {
  it('keeps a short folder whole', () => {
    expect(shortDir('/home/me/a.md')).toBe('/home/me');
    expect(shortDir('/a.md')).toBe('/');
  });

  it('cuts a long folder to its last two parts', () => {
    expect(shortDir('/home/me/Documents/notes/a.md')).toBe('…/Documents/notes');
    expect(shortDir('C:\\Users\\me\\Docs\\a.md')).toBe('…\\me\\Docs');
  });
});

describe('fileNameFor', () => {
  it('makes a tidy file name from a title', () => {
    expect(fileNameFor('Café: Notes & Plans!')).toBe('café-notes-plans.md');
    expect(fileNameFor('', 'html')).toBe('untitled.html');
  });
});
