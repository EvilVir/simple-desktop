// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {VALUE_PLACEHOLDER} from '../shared/systemMenuCustomItems.js';

const READ_CHUNK = 4096;
const MAX_STDOUT = 65536;
const MAX_STDERR = 4096;

// The argv of a command. Without a shell the command is split like a shell
// would split it, with no shell features, and {value} is replaced in each
// argument, so the value needs no quoting.
export function commandArgv(command, {shell = false, value = null} = {}) {
    const replace = text => value === null ? text : text.replaceAll(VALUE_PLACEHOLDER, `${value}`);
    if (shell)
        return ['/bin/sh', '-c', replace(command)];

    const [, argv] = GLib.shell_parse_argv(command);
    return argv.map(replace);
}

function firstLine(text) {
    return text.split('\n').map(line => line.trim()).find(Boolean) ?? '';
}

// Reads the stream to its end and keeps at most limit bytes. Reading to the
// end keeps a process that writes a lot from blocking on a full pipe.
async function readStream(stream, limit, cancellable) {
    const chunks = [];
    let length = 0;
    try {
        for (;;) {
            // eslint-disable-next-line no-await-in-loop
            const bytes = await new Promise((resolve, reject) => {
                stream.read_bytes_async(READ_CHUNK, GLib.PRIORITY_DEFAULT, cancellable, (source, result) => {
                    try {
                        resolve(source.read_bytes_finish(result));
                    } catch (error) {
                        reject(error);
                    }
                });
            });
            const size = bytes.get_size();
            if (size === 0)
                break;
            if (length < limit) {
                const data = bytes.toArray();
                chunks.push(data.subarray(0, limit - length));
                length += Math.min(size, limit - length);
            }
        }
    } catch {
        // A cancelled or broken read keeps what was read.
    }
    const data = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
    }
    return new TextDecoder().decode(data);
}

// Resolves to whether the process ended; a cancelled wait resolves to
// false, and the process status can't be read then.
function waitProcess(process, cancellable) {
    return new Promise(resolve => {
        process.wait_async(cancellable, (source, result) => {
            try {
                source.wait_finish(result);
                resolve(true);
            } catch {
                resolve(false);
            }
        });
    });
}

// Runs argv in the session's environment and resolves to {ok, status,
// stdout, stderr, message}; message is the first line of stderr, or the
// reason the command couldn't run or was stopped.
// - timeout: milliseconds after which the process is killed (0: none);
// - cancellable: cancels the wait; with kill, it also kills the process;
// - stdout: whether to keep the output.
export async function runCommand(argv, {timeout = 0, cancellable = null, kill = true, stdout = false} = {}) {
    const launcher = new Gio.SubprocessLauncher({
        flags: Gio.SubprocessFlags.STDERR_PIPE |
            (stdout ? Gio.SubprocessFlags.STDOUT_PIPE : Gio.SubprocessFlags.STDOUT_SILENCE),
    });
    launcher.set_environ(global.create_app_launch_context(0, -1).get_environment());
    launcher.set_cwd(GLib.get_home_dir());
    let process;
    try {
        process = launcher.spawnv(argv);
    } catch (error) {
        return {ok: false, status: -1, stdout: '', stderr: '', message: error.message};
    }

    // A descendant can inherit the pipes and keep them open after the
    // command exits. Bound the reads too, without cancelling the caller.
    const reads = timeout > 0 ? new Gio.Cancellable() : cancellable;
    let timedOut = false;
    let timeoutId = 0;
    if (timeout > 0) {
        timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeout, () => {
            timeoutId = 0;
            timedOut = true;
            reads.cancel();
            process.force_exit();
            return GLib.SOURCE_REMOVE;
        });
    }
    const cancelId = cancellable?.connect(() => {
        if (reads !== cancellable)
            reads.cancel();
        if (kill)
            process.force_exit();
    }) ?? 0;
    const [out, err, ended] = await Promise.all([
        stdout ? readStream(process.get_stdout_pipe(), MAX_STDOUT, reads) : '',
        readStream(process.get_stderr_pipe(), MAX_STDERR, reads),
        waitProcess(process, cancellable),
    ]);
    if (timeoutId)
        GLib.source_remove(timeoutId);
    if (cancelId)
        cancellable.disconnect(cancelId);
    if (!ended || cancellable?.is_cancelled())
        return {ok: false, status: -1, stdout: out, stderr: err, message: ''};

    const exited = !timedOut && process.get_if_exited();
    const status = exited ? process.get_exit_status() : -1;
    let message = firstLine(err);
    if (!message && timedOut)
        message = _('The command took too long and was stopped');
    else if (!message && !exited)
        message = _('The command was stopped');
    else if (!message && status !== 0)
        message = _('The command failed with exit status %d').replace('%d', `${status}`);
    return {ok: exited && status === 0, status, stdout: out, stderr: err, message};
}

// The first number in the text, or null.
export function parseFirstNumber(text) {
    const match = /[-+]?\d+(?:[.,]\d+)?/.exec(text);
    return match ? Number.parseFloat(match[0].replace(',', '.')) : null;
}
