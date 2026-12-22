/**
 * `make ci-native` is the push gate. Its tests must never see the real home folder,
 * and it must check the dependencies in the lockfile.
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const describeUnix = process.platform === 'win32' ? describe.skip : describe;

describeUnix('make ci-native', () => {
  let dir: string;
  let log: string;

  const fakeTool = (name: string, body: string): void => {
    fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  };

  const runGate = (): { status: number | null; calls: string[] } => {
    const result = spawnSync('make', ['ci-native'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` },
    });
    const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [];
    return { status: result.status, calls };
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lsh-native-gate-'));
    log = path.join(dir, 'calls.log');
    fakeTool('npm', `echo "$1 $2 HOME=$HOME USERPROFILE=$USERPROFILE" >> "${log}"`);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('installs from the lockfile first, and gives the tests an empty home', () => {
    const { status, calls } = runGate();
    expect(status).toBe(0);
    expect(calls[0]).toMatch(/^ci /);
    const testCall = calls.find((call) => call.startsWith('test ')) ?? '';
    const [, home, profile] = /HOME=(\S+) USERPROFILE=(\S*)/.exec(testCall) ?? [];
    expect(home).toBeTruthy();
    expect(home).not.toBe(os.homedir());
    expect(profile).toBe(home);
  });

  it('stops before the tests when it cannot make the empty home', () => {
    fakeTool('mktemp', 'exit 1');
    const { status, calls } = runGate();
    expect(status).not.toBe(0);
    expect(calls.some((call) => call.startsWith('test '))).toBe(false);
  });
});
