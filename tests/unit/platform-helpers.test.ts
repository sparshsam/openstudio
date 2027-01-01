import { describe, expect, it } from 'vitest';
import { ensurePlatformEnv, parseTasklistMemoryKb } from '../../src/process-host/src/platform.ts';

describe('platform helpers', () => {
  it('fills Windows essential env vars from host without touching POSIX envs', () => {
    const source = { SystemRoot: 'C:\\Windows', ComSpec: 'C:\\Windows\\system32\\cmd.exe', TEMP: 'C:\\Temp', SECRET: 'nope' };
    const win = ensurePlatformEnv({ PATH: 'C:\\bin' }, 'win32', source);
    expect(win.PATH).toBe('C:\\bin');
    expect(win.SystemRoot).toBe('C:\\Windows');
    expect(win.ComSpec).toBe('C:\\Windows\\system32\\cmd.exe');
    expect(win.TEMP).toBe('C:\\Temp');
    expect(win.SECRET).toBeUndefined();
    // Explicitly provided values are not overwritten.
    expect(ensurePlatformEnv({ SystemRoot: 'D:\\Win' }, 'win32', source).SystemRoot).toBe('D:\\Win');
    // POSIX env stays exactly as supplied.
    expect(ensurePlatformEnv({ PATH: '/usr/bin' }, 'linux', source)).toEqual({ PATH: '/usr/bin' });
    expect(ensurePlatformEnv({ PATH: '/usr/bin' }, 'darwin', source)).toEqual({ PATH: '/usr/bin' });
  });

  it('parses Windows tasklist memory output', () => {
    const sample = '"node.exe","1234","Console","1","45,678 K"\r\n';
    expect(parseTasklistMemoryKb(sample)).toBe(45678);
    expect(parseTasklistMemoryKb('INFO: No tasks are running which match the specified criteria.\r\n')).toBeNull();
    expect(parseTasklistMemoryKb('')).toBeNull();
    expect(parseTasklistMemoryKb('"node.exe","1","Console","1","1.234 K"')).toBe(1234);
  });
});
