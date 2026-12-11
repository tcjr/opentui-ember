"""Run a command inside a pseudo-terminal of a fixed size.

Usage: python3 pty-bridge.py <cols> <rows> <command> [args...]

The child's terminal output is copied to stdout and our stdin is forwarded to
the child's terminal, so a Node test can drive an interactive TUI through plain
pipes (for example, write "\\x03" to send Ctrl-C). Exits with the child's exit
code. Used by scripts/test-create-e2e.ts; works on macOS and Linux.
"""

import fcntl
import os
import pty
import select
import signal
import struct
import sys
import termios


def main() -> int:
    cols, rows = int(sys.argv[1]), int(sys.argv[2])
    command = sys.argv[3:]

    pid, fd = pty.fork()
    if pid == 0:
        os.execvp(command[0], command)

    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    os.kill(pid, signal.SIGWINCH)

    stdin_open = True
    while True:
        readable, _, _ = select.select([fd] + ([0] if stdin_open else []), [], [])
        if fd in readable:
            try:
                data = os.read(fd, 65536)
            except OSError:
                break
            if not data:
                break
            os.write(1, data)
        if 0 in readable:
            data = os.read(0, 1024)
            if data:
                os.write(fd, data)
            else:
                stdin_open = False

    _, status = os.waitpid(pid, 0)
    return os.waitstatus_to_exitcode(status)


if __name__ == "__main__":
    sys.exit(main())
